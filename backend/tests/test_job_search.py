"""Live job search for a resume (JSearch): query, filters, ranking, errors and ownership."""

from __future__ import annotations

import io
import json
import urllib.error
import urllib.parse
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import Settings, get_settings
from app.jobsearch import jsearch
from app.jobsearch.ranking import broaden, default_query, rank
from app.main import create_app
from app.resumes.content import ResumeContent
from app.resumes.parser import parse_resume
from tests.conftest import login_as, register
from tests.fixtures import SAMPLE_TEXT
from tests.test_jobs import JD
from tests.test_resumes import import_and_confirm

RESULTS: dict[str, Any] = {
    "status": "OK",
    "request_id": "r-1",
    "data": {
        "cursor": "next-page-1",
        "jobs": [
            {
                "job_id": "1",
                "job_title": "Data Analyst",
                "employer_name": "Northwind",
                "job_publisher": "LinkedIn",
                "job_description": "Excel and Tableau reporting.",
                "job_apply_link": "https://www.linkedin.com/jobs/view/1",
                "job_city": "Bengaluru",
                "job_state": "Karnataka",
                "job_employment_type": "Full-time",
                "job_is_remote": False,
            },
            {
                "job_id": "2",
                "job_title": "Backend <strong>Engineer</strong>",
                "employer_name": "Acme",
                "job_publisher": "Naukri.com",
                "job_description": "Python, PostgreSQL and Kubernetes on AWS.",
                "job_apply_link": "https://www.naukri.com/job-listings-2",
                "job_location": "Remote, India",
                "job_posted_at_datetime_utc": "2026-11-20T10:00:00.000Z",
                "job_min_salary": 2000000,
                "job_salary_period": "YEAR",
                "job_employment_type": "Full-time",
                "job_is_remote": True,
            },
            {"job_id": "3", "job_title": "No link", "job_apply_link": "javascript:alert(1)"},
        ],
    },
}
EMPTY: dict[str, Any] = {"status": "OK", "data": {"jobs": []}}


class _Response(io.BytesIO):
    def __enter__(self) -> _Response:
        return self

    def __exit__(self, *args: object) -> None:
        self.close()


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    seen: list[Any] = []

    def fake_urlopen(request: Any, timeout: float) -> _Response:
        seen.append(request)
        return _Response(json.dumps(RESULTS).encode())

    monkeypatch.setattr(jsearch.urllib.request, "urlopen", fake_urlopen)
    return seen


def _sent(request: Any) -> dict[str, list[str]]:
    return urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)


@pytest.fixture
def search_settings() -> Settings:
    return get_settings().model_copy(update={"jsearch_api_key": SecretStr("key-secret-1")})


@pytest.fixture
def search_client(search_settings: Settings) -> TestClient:
    application = create_app(search_settings)
    application.dependency_overrides[get_settings] = lambda: search_settings
    client = TestClient(application, raise_server_exceptions=False)
    response = register(client)
    client.headers["x-csrf-token"] = response.json()["csrf_token"]
    return client


def _content() -> ResumeContent:
    return parse_resume(SAMPLE_TEXT).content


def test_default_query_uses_latest_title_and_city() -> None:
    assert default_query(_content()) == ("Senior Software Engineer", "Bengaluru")


def test_broaden_drops_level_words_only() -> None:
    assert broaden("Associate GenAI Engineer") == "GenAI Engineer"
    assert broaden("Sr. Software Engineer II") == "Software Engineer"
    assert broaden("Data Engineer") == ""  # nothing to drop
    assert broaden("Senior") == ""  # nothing left


def test_parse_skips_unsafe_links_and_reads_the_fields() -> None:
    page = jsearch.parse(RESULTS)
    assert [item.id for item in page.listings] == ["1", "2"]
    first, second = page.listings
    assert second.title == "Backend Engineer"
    assert first.location == "Bengaluru, Karnataka" and second.location == "Remote, India"
    assert second.remote and not first.remote
    assert second.publisher == "Naukri.com" and second.salary_period == "YEAR"
    assert page.cursor == "next-page-1"
    # The older endpoint's plain list also reads, without a cursor.
    old = jsearch.parse({"data": RESULTS["data"]["jobs"]})
    assert len(old.listings) == 2 and old.cursor is None
    assert jsearch.parse(EMPTY).cursor is None


def test_rank_puts_backed_up_skills_first() -> None:
    ranked = rank(jsearch.parse(RESULTS).listings, _content())
    assert ranked[0].listing.id == "2"
    assert "Python" in ranked[0].shown and "PostgreSQL" in ranked[0].shown
    assert "AWS" in ranked[0].missing


def test_search_for_a_resume(search_client: TestClient, calls: list[Any]) -> None:
    resume = import_and_confirm(search_client)
    response = search_client.get(f"/api/v1/resumes/{resume['id']}/jobs")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["query"] == {"what": "Senior Software Engineer", "where": "Bengaluru"}
    assert body["provider"] == "jsearch" and body["country"] == "in"
    assert [r["id"] for r in body["results"]] == ["2", "1"]
    assert body["results"][0]["publisher"] == "Naukri.com" and body["results"][0]["remote"]
    assert body["next_cursor"] == "next-page-1"
    request = calls[0]
    assert request.full_url.startswith("https://api.openwebninja.com/jsearch/search-v2?")
    sent = _sent(request)
    assert sent["query"] == ["Senior Software Engineer in Bengaluru"]
    assert sent["country"] == ["in"] and sent["num_pages"] == ["1"]
    # The key travels in a header, never in the address.
    assert request.get_header("X-api-key") == "key-secret-1"
    assert "key-secret-1" not in request.full_url


def test_filters_and_next_page(search_client: TestClient, calls: list[Any]) -> None:
    resume = import_and_confirm(search_client)
    url = f"/api/v1/resumes/{resume['id']}/jobs"
    params = {"what": "data engineer", "where": "", "job_type": "internship", "work_mode": "remote"}
    assert search_client.get(url, params=params).status_code == 200
    sent = _sent(calls[-1])
    assert sent["query"] == ["data engineer"]
    assert sent["employment_types"] == ["INTERN"] and sent["work_from_home"] == ["true"]

    search_client.get(url, params={"what": "data engineer", "work_mode": "hybrid"})
    assert _sent(calls[-1])["query"] == ["data engineer in Bengaluru hybrid"]

    onsite = search_client.get(url, params={"work_mode": "onsite"}).json()
    assert [r["id"] for r in onsite["results"]] == ["1"]  # the remote job is left out
    assert "work_from_home" not in _sent(calls[-1])

    search_client.get(url, params={"cursor": "next-page-1"})
    assert _sent(calls[-1])["cursor"] == ["next-page-1"]

    assert search_client.get(url, params={"job_type": "permanent"}).status_code == 422
    blank = search_client.get(url, params={"what": " "})
    assert blank.status_code == 422 and blank.json()["code"] == "JOB_SEARCH_NO_QUERY"


def test_rapidapi_headers(search_settings: Settings, calls: list[Any]) -> None:
    settings = search_settings.model_copy(
        update={
            "jsearch_api_base": "https://jsearch.p.rapidapi.com",
            "jsearch_key_header": "X-RapidAPI-Key",
        }
    )
    jsearch.search(settings, "Data Engineer", "Pune")
    request = calls[0]
    assert request.full_url.startswith("https://jsearch.p.rapidapi.com/search-v2?")
    assert request.get_header("X-rapidapi-key") == "key-secret-1"
    assert request.get_header("X-rapidapi-host") == "jsearch.p.rapidapi.com"


def test_not_configured(user_client: TestClient) -> None:
    resume = import_and_confirm(user_client)
    response = user_client.get(f"/api/v1/resumes/{resume['id']}/jobs")
    assert response.status_code == 503
    assert response.json()["code"] == "JOB_SEARCH_NOT_CONFIGURED"
    caps = user_client.get("/api/v1/system/capabilities").json()
    assert caps["job_search"] == {"configured": False, "provider": None}


def test_provider_error_never_leaks_the_key(
    search_client: TestClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    def failing(request: Any, timeout: float) -> None:
        raise urllib.error.HTTPError(request.full_url, 401, "Unauthorized", None, None)  # type: ignore[arg-type]

    monkeypatch.setattr(jsearch.urllib.request, "urlopen", failing)
    resume = import_and_confirm(search_client)
    response = search_client.get(f"/api/v1/resumes/{resume['id']}/jobs")
    assert response.status_code == 502 and response.json()["code"] == "JOB_SEARCH_FAILED"
    assert "key-secret-1" not in response.text and "key-secret-1" not in caplog.text


def test_another_users_resume_is_not_found(search_client: TestClient, calls: list[Any]) -> None:
    resume = import_and_confirm(search_client)
    other = login_as(search_client.app, "eve@example.com")
    assert other.get(f"/api/v1/resumes/{resume['id']}/jobs").status_code == 404
    assert calls == []


def test_no_results_retries_without_level_words(
    search_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[str] = []

    def fake_urlopen(request: Any, timeout: float) -> _Response:
        words = _sent(request)["query"][0]
        seen.append(words)
        return _Response(json.dumps(RESULTS if words.startswith("GenAI") else EMPTY).encode())

    monkeypatch.setattr(jsearch.urllib.request, "urlopen", fake_urlopen)
    resume = import_and_confirm(search_client)
    url = f"/api/v1/resumes/{resume['id']}/jobs"
    body = search_client.get(url, params={"what": "Associate GenAI Engineer"}).json()
    assert seen == ["Associate GenAI Engineer in Bengaluru", "GenAI Engineer in Bengaluru"]
    assert body["broadened_from"] == "Associate GenAI Engineer"
    assert body["query"]["what"] == "GenAI Engineer" and len(body["results"]) == 2
    # A later page with nothing is the end of the list, not a reason to widen.
    seen.clear()
    later = search_client.get(
        url, params={"what": "Associate GenAI Engineer", "cursor": "c"}
    ).json()
    assert len(seen) == 1 and later["broadened_from"] is None and later["next_cursor"] is None


def test_tailored_resume_searches_for_its_target_job(
    search_client: TestClient, calls: list[Any]
) -> None:
    import_and_confirm(search_client)
    job = search_client.post(
        "/api/v1/jobs", json={"text": JD, "company": "Acme Analytics", "location": "Pune, India"}
    ).json()
    session = search_client.post("/api/v1/tailoring", json={"job_id": job["id"]}).json()
    skills = next(c for c in session["changes"] if c["kind"] == "reorder_skills")
    search_client.post(
        f"/api/v1/tailoring/{session['id']}/changes/{skills['id']}/decision",
        json={"decision": "accepted"},
    )
    tailored_id = search_client.post(f"/api/v1/tailoring/{session['id']}/finalize", json={}).json()[
        "result_resume_id"
    ]

    body = search_client.get(f"/api/v1/resumes/{tailored_id}/jobs").json()
    assert body["query"] == {"what": job["title"], "where": "Pune"}
    assert body["target_job"] == {
        "id": job["id"],
        "title": job["title"],
        "company": "Acme Analytics",
    }
    master_id = next(
        r["id"] for r in search_client.get("/api/v1/resumes").json() if r["kind"] == "master"
    )
    assert search_client.get(f"/api/v1/resumes/{master_id}/jobs").json()["target_job"] is None
