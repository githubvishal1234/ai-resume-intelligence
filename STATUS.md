# Status

Phase status, exit checks and the progress log now live in [`PHASES.md`](PHASES.md).

## Ananya, the AI interviewer (2026-12-29)

In `main`: her talking clip, her own voice made clearer, natural questions and honest feedback, and short
skills such as SQL kept when a job post is read (pull requests 32 to 35).

Pull request 36 (branch `ananya-films`) adds films with lips that match, a
second AI model that takes over at the first one's limit (`LLM_FALLBACK_MODEL`), and an optional
ElevenLabs voice (`ELEVENLABS_API_KEY`).

**The films are on one PC only**, not in git: `frontend/src/assets/interviewer/films`, with a copy in
`documents/ananya-home-page-films` beside this repository. There are 15: the home page's lines and the 11
usual HR and behavioral questions. A website build made on that PC contains them, so don't deploy one before
step 2 is decided.

What is next, in this order:

1. **One interview with a real microphone.** Choose "HR questions only" to see the films. So far spoken
   answers were only tested with a stand-in for speech recognition.
2. **Decide on publishing the films.** The models that made them trace back to MIT and Apache 2.0 licences,
   but their makers have not confirmed it (`documents/ananya-lip-sync-tool/ditto/README.txt`).
3. **The Ritika voice** (ElevenLabs), if there is money for it: $1 for the first month, then $6 a month. Add the
   key, then make the recordings and films again in her voice. Not tried with ElevenLabs itself yet.
4. **On hold, no budget:** a live avatar, whose lips match everything she says. The plan is in
   `documents/ananya-live-avatar-plan.md`.

Before she goes live: `LLM_FALLBACK_MODEL=openai/gpt-oss-20b` on the server (100 free AI requests a day for
each model, 200 in all, for the whole site), and her own voice tried on a Linux server (8 GB of memory). Without
that server the browser speaks for her. The rest is in [`docs/DEPLOY_GUIDE.md`](docs/DEPLOY_GUIDE.md),
"Handover: what's left".
