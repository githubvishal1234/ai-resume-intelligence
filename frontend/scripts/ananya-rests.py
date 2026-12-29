"""Finds where the interviewer rests in her talking clip, and writes ananya-rests.json.

Only needed for a new face or a new clip. Run it in a Python 3.12 of its own:

    pip install mediapipe==0.10.21
    python frontend/scripts/ananya-rests.py

"rests": when her lips are together in ananya-talk.mp4 (from, to, in seconds), and where her eyes
and her chin are in the picture as it ends. "calm": the same places in ananya-listen.mp4, four times
a second, so that the app can go from one clip to the other where her head is in the same spot.
Both clips start and end on her portrait.
"""

import json
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

HER = Path(__file__).parent.parent / "src/assets/interviewer"
SHUT = 0.018  # how far the lips may be apart, as a part of the distance between the eyes
SKULL = [168, 6, 197, 195, 5, 4, 1, 2, 98, 327, 64, 294, 33, 133, 362, 263, 10, 151, 9, 8, 127, 356, 234, 454]


def faces(clip):
    """The points of her face in every frame, in pixels, and the frames a second."""
    film, found = cv2.VideoCapture(str(HER / clip)), []
    with mp.solutions.face_mesh.FaceMesh(refine_landmarks=True) as mesh:
        while (read := film.read())[0]:
            high, wide = read[1].shape[:2]
            points = mesh.process(cv2.cvtColor(read[1], cv2.COLOR_BGR2RGB)).multi_face_landmarks[0].landmark
            found.append([(p.x * wide, p.y * high) for p in points])
    return np.array(found), film.get(cv2.CAP_PROP_FPS)


def places(face, like):
    """Where her eyes and chin are in each frame: from the points that don't move when she talks."""
    eyes, chin = (like[33] + like[263]) / 2, like[152]
    out = []
    for points in face:
        a, b = like[SKULL], points[SKULL]
        x, y = a - a.mean(0), b - b.mean(0)
        cos = (x * y).sum() / (x**2).sum()
        sin = (x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0]).sum() / (x**2).sum()
        turn = np.array([[cos, -sin], [sin, cos]])
        out.append(np.concatenate([turn @ (p - a.mean(0)) + b.mean(0) for p in (eyes, chin)]))
    near = np.exp(-0.5 * (np.arange(-4, 5) / 1.5) ** 2)
    return np.array([np.convolve(np.pad(c, 4, "edge"), near / near.sum(), "valid") for c in np.array(out).T]).T


talk, rate = faces("ananya-talk.mp4")
calm, calm_rate = faces("ananya-listen.mp4")
where = places(talk, talk[0])
apart = np.linalg.norm(talk[:, 13] - talk[:, 14], axis=1) / np.linalg.norm(talk[0][33] - talk[0][263])
shut = np.concatenate([[False], apart < SHUT, [False]])
edges = np.flatnonzero(np.diff(shut.astype(int))).reshape(-1, 2)
rests = [(a, b) for a, b in edges if b - a >= 2]
line = lambda rows: ",\n    ".join(json.dumps(row) for row in rows)
(HER / "ananya-rests.json").write_text(
    f'{{\n  "seconds": {round(len(talk) / rate, 2)},\n'
    f'  "rests": [\n    {line([[round(a / rate, 2), round(b / rate, 2), *where[b - 1].round().astype(int).tolist()] for a, b in rests])}\n  ],\n'
    f'  "calm": [\n    {line(places(calm, talk[0])[:: round(calm_rate / 4)].round().astype(int).tolist())}\n  ]\n}}\n',
    encoding="utf-8", newline="\n",
)
print(len(rests), "rests in", round(len(talk) / rate, 1), "seconds:", [(round(a / rate, 2), round(b / rate, 2)) for a, b in rests])
