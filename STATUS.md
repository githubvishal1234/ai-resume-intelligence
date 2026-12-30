# Status

Phase status, exit checks and the progress log now live in [`PHASES.md`](PHASES.md).

## Ananya, the AI interviewer (2026-12-30)

In `main`: her talking clip, her own voice made clearer, natural questions and honest feedback, and short
skills such as SQL kept when a job post is read (pull requests 32 to 35).

Also in `main` (pull request 36): films with lips that match, a second AI model that takes over at the first
one's limit (`LLM_FALLBACK_MODEL`), and an optional ElevenLabs voice (`ELEVENLABS_API_KEY`).

Also in `main` (pull request 38, merged 2026-12-30): she speaks more slowly, 150 words a minute instead of 183,
and the caption, the question and her tips show each word as she says it. The user asked for this after a real
interview with a microphone.

- One number sets the pace of every voice: `SLOWER` in `frontend/src/lib/words.ts`. Don't slow the speech
  model instead: it then stops in odd places.
- Known limit: about 3 words in 100 are more than a quarter of a second off.

**The films are on one PC only**, not in git: `frontend/src/assets/interviewer/films`, with a copy in
`documents/ananya-home-page-films` beside this repository. Its `films.json` has a time for each word; with an older
one her recordings play instead. There are 15: the home page's lines and the 11 usual HR and behavioral questions. A
website build made on that PC contains them, so don't deploy one before step 1 is decided.

What is next, in this order:

1. **Decide on publishing the films.** The models that made them trace back to MIT and Apache 2.0 licences,
   but their makers have not confirmed it (`documents/ananya-lip-sync-tool/ditto/README.txt`).
2. **The Ritika voice** (ElevenLabs), if there is money for it: $1 for the first month, then $6 a month. Add the
   key, then make the recordings and films again in her voice, and check the pace and the word
   times (`frontend/src/lib/wordTimes.ts` is tuned to her present voice). Not tried with ElevenLabs itself yet.
3. **On hold, no budget:** a live avatar, whose lips match everything she says. The plan is in
   `documents/ananya-live-avatar-plan.md`.

To hear her on the development PC: `documents/ananya-practice-tools/README.txt` beside this repository starts a
practice interview without signing in. Not tried yet: a real phone, a screen reader.

Before she goes live: `LLM_FALLBACK_MODEL=openai/gpt-oss-20b` on the server (100 free AI requests a day for
each model, 200 in all, for the whole site), and her own voice tried on a Linux server (8 GB of memory). Without
that server the browser speaks for her. The rest is in [`docs/DEPLOY_GUIDE.md`](docs/DEPLOY_GUIDE.md),
"Handover: what's left".
