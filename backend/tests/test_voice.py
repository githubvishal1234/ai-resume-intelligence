"""Ananya's own voice: the endpoint in front of our speech server. Needs no database."""

from __future__ import annotations

import io
import json
import urllib.error
import uuid
from collections.abc import Iterator
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.auth.deps import get_auth
from app.core.config import Settings, get_settings
from app.interview import voice
from app.interview.router import _speech_limiter
from app.main import create_app

URL = "/api/v1/interview/speech"
WAV = b"RIFF....WAVE"


@pytest.fixture
def sent(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[Any]]:
    seen: list[Any] = []

    def fake_urlopen(request: Any, timeout: float) -> io.BytesIO:
        seen.append((request.full_url, json.loads(request.data)))
        return io.BytesIO(WAV)

    monkeypatch.setattr(voice.urllib.request, "urlopen", fake_urlopen)
    voice._say.cache_clear()
    _speech_limiter.reset()
    yield seen
    voice._say.cache_clear()


def _client(settings: Settings, *, signed_in: bool = True) -> TestClient:
    app = create_app(settings)
    app.dependency_overrides[get_settings] = lambda: settings
    if signed_in:
        auth = SimpleNamespace(actor=SimpleNamespace(user_id=uuid.uuid4()))
        app.dependency_overrides[get_auth] = lambda: auth
    return TestClient(app, raise_server_exceptions=False)


def _on() -> Settings:
    return get_settings().model_copy(update={"voice_url": "http://voice:9931/"})


def test_she_says_a_sentence_and_remembers_it(sent: list[Any]) -> None:
    client = _client(_on())
    for _ in range(2):
        response = client.post(URL, json={"text": "Good luck!"})
        assert (response.status_code, response.content) == (200, WAV)
        assert response.headers["content-type"] == "audio/wav"
        assert response.headers["cache-control"] == "no-store"
    assert len(sent) == 1  # the second time from memory
    assert sent[0][0] == "http://voice:9931/tts"
    assert sent[0][1]["input"] == "Good luck!" and sent[0][1]["voice"] == "Ananya"
    assert client.get("/api/v1/system/capabilities").json()["voice"] == {"configured": True}


def test_without_a_speech_server_the_browser_takes_over(sent: list[Any]) -> None:
    client = _client(get_settings())
    response = client.post(URL, json={"text": "Good luck!"})
    assert (response.status_code, response.json()["code"]) == (503, "VOICE_UNAVAILABLE")
    assert sent == []
    assert client.get("/api/v1/system/capabilities").json()["voice"] == {"configured": False}


def test_a_failure_or_a_wait_is_a_503_and_is_not_remembered(
    sent: list[Any], monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    client = _client(_on())
    works = voice.urllib.request.urlopen

    def fails(*_: Any, **__: Any) -> None:
        raise urllib.error.URLError("down")

    monkeypatch.setattr(voice.urllib.request, "urlopen", fails)
    assert client.post(URL, json={"text": "Hello Priya."}).status_code == 503
    assert "Priya" not in caplog.text
    monkeypatch.setattr(voice.urllib.request, "urlopen", works)
    monkeypatch.setattr(voice, "WAIT", 0.01)
    with voice._ONE:  # she is busy with someone else
        assert client.post(URL, json={"text": "Hello Priya."}).status_code == 503
    assert client.post(URL, json={"text": "Hello Priya."}).status_code == 200


def test_only_for_signed_in_people_and_within_reason(sent: list[Any]) -> None:
    client = _client(_on())
    assert client.post(URL, json={"text": ""}).status_code == 422
    assert client.post(URL, json={"text": "a" * 401}).status_code == 422
    codes = [client.post(URL, json={"text": "Hi."}).status_code for _ in range(151)]
    assert set(codes[:150]) == {200} and codes[150] == 429
    assert _client(_on(), signed_in=False).post(URL, json={"text": "Hi."}).status_code == 401
