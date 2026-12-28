"""Records sentences that never change, so that the home page needs no speech server.

    python voice/record.py < sentences.txt        (one a line, numbers in words; needs ffmpeg)

The speech server must be running (README.md). When a sentence on the home page changes, the test
in frontend/src/pages/landing/ananyaSamples.test.ts names the ones to record.
"""

import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

LINES = Path(__file__).parent.parent / "frontend/src/assets/interviewer/lines"
LINES.mkdir(exist_ok=True)
for text in filter(None, (line.strip() for line in sys.stdin)):
    # The same settings as backend/app/interview/voice.py, so that she sounds the same.
    body = {"input": text, "voice": "Ananya", "lang": "en", "seed": 1, "speed": 0.92}
    ask = urllib.request.Request("http://127.0.0.1:9931/tts", json.dumps(body).encode(), {"Content-Type": "application/json"})
    sound = urllib.request.urlopen(ask, timeout=60).read()
    file = LINES / (re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60] + ".mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "-", "-ac", "1", "-b:a", "64k", str(file)], input=sound, check=True)
    print(file.name)
