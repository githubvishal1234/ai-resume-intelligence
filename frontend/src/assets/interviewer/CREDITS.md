# Ananya, the practice interviewer

She is not a real person. Her portrait and both clips were generated for this app through OpenArt,
on 2026-12-24 and, the talking clip, on 2026-12-28: the portrait with GPT Image 2.5 Sunburst, the
clips from that portrait with Vivix W1. Each clip starts and ends on the portrait, so it loops, and
has no sound; the browser speaks.

| File | Shown while |
|---|---|
| `ananya.webp` | the clips load, or motion is reduced |
| `ananya-small.webp` | the menu, in place of an icon (her face, cut from the portrait) |
| `ananya-listen.mp4` | she listens or thinks |
| `ananya-talk.mp4` | she speaks |

`ananya-rests.json` says when her lips are together in the talking clip, and where her head is in both.

To give her a new face, replace the portrait and the clips with files of the same names (1280x720,
and 72x72 for the small one), and run `frontend/scripts/ananya-rests.py`. In a good talking clip she
is calm, and her lips come together every second or two.
