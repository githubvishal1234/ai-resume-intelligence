# Ananya's own voice

The voice of the 15 second clip she was generated with, copied by a free speech model
([ZONOS3-Mini](https://huggingface.co/Zyphra/ZONOS3-Mini), Apache 2.0) that runs on our own
computer: no account, no cost per interview, and her words go nowhere else. She is not a real person.

Optional. With `VOICE_URL` empty the browser speaks for her as before. When this server
fails, the browser finishes the line; after two failures in a row, the interview. The home page needs no server: its ten sentences are recordings.

## On this PC

`voice/var/` (2 GB, not in git) holds the engine and the models. With an NVIDIA card (4 GB) the script
uses that, which is nearly twice as fast and leaves the processor free for her picture; give it half a
minute to warm up. To start it, in its own terminal:

```powershell
powershell -ExecutionPolicy Bypass -File voice\start.ps1
```

and in `backend/.env`: `VOICE_URL=http://127.0.0.1:9931`. Then restart the backend.

On another PC, make `voice/var/` first: unpack `llama-b13743-bin-win-cpu-x64.zip` from the
[llama.cpp release](https://github.com/ggml-org/llama.cpp/releases/tag/b13743) into `var/engine`
(and `llama-b13743-bin-win-vulkan-x64.zip` into `var/engine-gpu` for an NVIDIA card),
get both model files named in the `Dockerfile` (save the first as `var/q8.gguf`), and run
`add_voice.py` as its first lines say, with `var/mmproj-her.gguf` as the result.

## On the server

`docs/DEPLOY_GUIDE.md`, step 10. It takes about 2 GB of memory and 4 processor cores while she speaks.

## Good to know

- It uses 2 GB of the graphics card. While another program draws a lot on the same card, a sentence can
  take several times as long. She then looks on and waits, for up to 15 seconds.
- Measured on the development PC, 2026-12-28: a sentence is made in about half the time it takes to
  say, and on its graphics card (GTX 1650) in a third. Only one is made at a time, so when several people practise at once some hear the browser's voice.
- Eighteen interview sentences were checked with a speech-to-text model: every word was there with
  `seed` 1. With other seeds she dropped or changed one now and then, so keep it.
- The settings are in `backend/app/interview/voice.py`; `record.py` uses the same for the home page.
