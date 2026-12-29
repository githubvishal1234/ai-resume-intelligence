"""Ananya's own voice: a speech model on our own server (voice/README.md), a sentence at a time.

Optional: without VOICE_URL she speaks with the browser's voice. The words can include the user's
name and facts from their resume, so they go to our own server only and are never logged or stored
(the last sentences are kept in memory, because the questions and tips are the same for everyone).
"""

from __future__ import annotations

import json
import logging
import threading
import urllib.error
import urllib.request
from functools import lru_cache

from app.core.config import Settings
from app.core.errors import AppError

logger = logging.getLogger(__name__)

# One at a time is about twice as fast as she speaks, so more at once would make everyone wait.
_ONE = threading.BoundedSemaphore(1)
# How long to wait for a turn. The browser waits 15 seconds in all (interviewService.speech); a
# sentence that was finished after that is still remembered for the next try.
WAIT = 6
TIMEOUT = 25


class VoiceUnavailable(AppError):
    status_code = 503
    code = "VOICE_UNAVAILABLE"
    message = "Her voice is not available right now."


def configured(settings: Settings) -> bool:
    return settings.voice_url is not None


def say(text: str, settings: Settings) -> bytes:
    """The sentence in her voice, as a WAV file."""
    if settings.voice_url is None:
        raise VoiceUnavailable()
    return _say(text, settings.voice_url)


# ponytail: 44.1 kHz WAV, about 90 KB a second; make it MP3 if phones on slow lines struggle.
@lru_cache(maxsize=100)
def _say(text: str, url: str) -> bytes:
    body = {"input": text, "voice": "Ananya", "lang": "en", "seed": 1, "speed": 0.92}
    request = urllib.request.Request(  # noqa: S310 - URL comes from server config
        f"{url.rstrip('/')}/tts",
        json.dumps({**body, "response_format": "wav"}).encode(),
        {"Content-Type": "application/json"},
    )
    if not _ONE.acquire(timeout=WAIT):
        raise VoiceUnavailable()
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:  # noqa: S310
            sound: bytes = response.read()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        logger.warning("voice_failed: %s", type(exc).__name__)
        raise VoiceUnavailable() from None
    finally:
        _ONE.release()
    if sound[:4] != b"RIFF":
        raise VoiceUnavailable()
    return sound
