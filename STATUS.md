# Status

Phase status, exit checks and the progress log now live in [`PHASES.md`](PHASES.md).

## Ananya, the AI interviewer (2026-12-29)

In `main`: her talking clip, her own voice, natural questions and honest feedback (pull requests 32
and 33, merged 2026-12-29).

What is next, in this order:

1. **The clearer voice** is approved, in the pull request from `ananya-clear`. It is done once that is
   merged.
2. **Her picture stays as it is for now.** Lips made to match her words with free software were shown
   (`documents/ananya-before-after.mp4`) and not chosen. The tool stays in
   `documents/ananya-lip-sync-tool`.
3. **Live avatar and a new clip**, in the other Claude account, which has OpenArt. Say there:
   "Read documents/ananya-live-avatar-plan.md and start with part 1."

Before she goes live: one interview with a real microphone, her voice on a Linux server (8 GB of
memory, never tried), and a paid Groq plan (the key in use allows 100 AI requests a day). The rest of
what is left before launch is in [`docs/DEPLOY_GUIDE.md`](docs/DEPLOY_GUIDE.md), "Handover: what's left".
