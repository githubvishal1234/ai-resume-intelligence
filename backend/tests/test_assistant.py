"""Career assistant: answers from the user's own data, safe links, metering, privacy."""

from __future__ import annotations

import pathlib
import re
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.ai.provider import LLMCapabilities, LLMMessage, LLMProvider, LLMUsage, StructuredResult
from app.ai.registry import register_provider, unregister_provider
from app.assistant.router import INSTRUCTIONS, PAGES, Link, clean_reply, safe_links
from app.core.config import Settings, get_settings
from tests.conftest import login_as
from tests.test_jobs import JD
from tests.test_resumes import import_and_confirm

API = "/api/v1/assistant/chat"


class _Assistant(LLMProvider):
    name = "fake"
    seen: list[LLMMessage] = []
    answer: dict[str, Any] = {}

    @property
    def model(self) -> str:
        return "fake-1"

    @property
    def capabilities(self) -> LLMCapabilities:
        return LLMCapabilities(structured_output=True)

    def generate_structured(self, schema, messages, *, max_output_tokens=None):  # type: ignore[no-untyped-def]
        _Assistant.seen = messages
        return StructuredResult(
            parsed=schema.model_validate(_Assistant.answer),
            usage=LLMUsage(),
            provider="fake",
            model="fake-1",
            latency_ms=1.0,
        )


@pytest.fixture
def fake_ai(app: FastAPI, settings: Settings) -> Iterator[None]:
    register_provider("fake", lambda s: _Assistant())
    app.dependency_overrides[get_settings] = lambda: settings.model_copy(
        update={"llm_provider": "fake", "llm_model": "fake-1"}
    )
    yield
    unregister_provider("fake")


def test_safe_links_keep_only_real_pages_of_this_user() -> None:
    mine, other = str(uuid.uuid4()), str(uuid.uuid4())
    links = [
        Link(label="Match", path=f"/jobs/{mine}/match"),
        Link(label="Someone else's job", path=f"/jobs/{other}"),
        Link(label="Find jobs", path="/find-jobs"),
        Link(label="Find jobs again", path="/find-jobs"),
        Link(label="Outside", path="https://evil.example.com"),
        Link(label="Script", path="javascript:alert(1)"),
        Link(label="Apply", path=f"/apply?job={mine}"),
    ]
    kept = [lk.path for lk in safe_links(links, {mine})]
    assert kept == [f"/jobs/{mine}/match", "/find-jobs", f"/apply?job={mine}"]


def test_page_names_are_the_ones_the_site_shows() -> None:
    site = pathlib.Path(__file__).parents[2] / "frontend/src/constants"
    names = dict(re.findall(r'^  (\w+): "(.+)",$', (site / "pages.ts").read_text("utf-8"), re.M))
    menu = re.findall(
        r'label: PAGE\.(\w+).* to: "(.+?)"', (site / "navigation.ts").read_text("utf-8")
    )
    shown = {path: names[key] for key, path in menu} | {"/resumes/new": names["quick"]}
    assert {path: name for path, (name, _) in PAGES.items()} == shown
    assert f"/tailor = {names['tailor']}: " in INSTRUCTIONS


def test_ids_never_show_in_the_reply_text() -> None:
    job = "28ff4084-22ed-4386-9bce-1a7d13358679"
    assert clean_reply(f"- Backend role (job ID {job}): missing Django.") == (
        "- Backend role: missing Django."
    )
    assert clean_reply(f"Edit it at /resumes/{job}/edit today.") == "Edit it at today."
    assert clean_reply("Open Find Jobs (page /find-jobs).") == "Open Find Jobs (page /find-jobs)."


def test_answers_from_the_users_own_data(user_client: TestClient, fake_ai: None) -> None:
    import_and_confirm(user_client)
    job = user_client.post("/api/v1/jobs", json={"text": JD}).json()
    user_client.post(f"/api/v1/jobs/{job['id']}/matches", json={})
    _Assistant.answer = {
        "reply": "Add Terraform evidence.",
        "links": [
            {"label": "Skill gaps", "path": f"/jobs/{job['id']}/gaps"},
            {"label": "Made up", "path": f"/jobs/{uuid.uuid4()}"},
        ],
    }
    response = user_client.post(
        API, json={"messages": [{"role": "user", "content": "Which skills am I missing?"}]}
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["reply"] == "Add Terraform evidence."
    assert body["links"] == [{"label": "Skill gaps", "path": f"/jobs/{job['id']}/gaps"}]
    system = [m for m in _Assistant.seen if m.role == "system"]
    data = next(m for m in _Assistant.seen if m.content.startswith("USER'S DATA"))
    assert len(system) == 1 and "Priya" not in system[0].content  # data never in the prompt
    assert "Senior Software Engineer at Acme Analytics" in data.content
    assert "Senior Backend Engineer" in data.content and "match score" in data.content
    assert _Assistant.seen[-1].content == "Which skills am I missing?"
    usage = user_client.get("/api/v1/ai/usage").json()
    assert usage["used_today"] == 1


def test_another_users_data_never_reaches_the_model(
    user_client: TestClient, fake_ai: None, app: FastAPI
) -> None:
    import_and_confirm(user_client)
    other = login_as(app, "eve@example.com")
    _Assistant.answer = {"reply": "You have no resume yet.", "links": []}
    assert (
        other.post(API, json={"messages": [{"role": "user", "content": "hi"}]}).status_code == 200
    )
    data = next(m for m in _Assistant.seen if m.content.startswith("USER'S DATA"))
    assert "Priya" not in data.content and "MASTER RESUME: none yet" in data.content


def test_validation_and_not_configured(user_client: TestClient) -> None:
    ask = {"messages": [{"role": "user", "content": "hi"}]}
    assert user_client.post(API, json=ask).json()["code"] == "AI_PROVIDER_NOT_CONFIGURED"
    last_not_user = {"messages": [{"role": "assistant", "content": "hello"}]}
    assert user_client.post(API, json=last_not_user).status_code == 422
    assert user_client.post(API, json={"messages": []}).status_code == 422
