"""Recruiter portal: separate accounts, job postings, the public apply link, ranked applicants."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import STRONG_PASSWORD
from tests.fixtures import SAMPLE_TEXT
from tests.test_jobs import JD

R = "/api/v1/recruiter"
C = "/api/v1/careers"


def recruiter(app: FastAPI, email: str = "hr@acme.example") -> TestClient:
    client = TestClient(app, raise_server_exceptions=False)
    response = client.post(
        "/api/v1/auth/register/recruiter",
        json={
            "email": email,
            "password": STRONG_PASSWORD,
            "display_name": "Rhea Recruiter",
            "company_name": "Acme Analytics",
        },
    )
    assert response.status_code == 201, response.text
    client.headers["x-csrf-token"] = response.json()["csrf_token"]
    return client


def post_job(client: TestClient) -> dict:  # type: ignore[type-arg]
    response = client.post(
        R + "/jobs",
        json={"title": "Senior Backend Engineer", "location": "Pune", "description": JD},
    )
    assert response.status_code == 201, response.text
    return response.json()  # type: ignore[no-any-return]


def apply(app: FastAPI, token: str, email: str = "priya@example.com", consent: bool = True):  # type: ignore[no-untyped-def]
    return TestClient(app, raise_server_exceptions=False).post(
        f"{C}/{token}/apply",
        data={
            "name": "Priya Raman",
            "email": email,
            "phone": "+91 98765 43210",
            "consent": str(consent).lower(),
        },
        files={"file": ("priya.txt", SAMPLE_TEXT.encode(), "text/plain")},
    )


def test_recruiter_accounts_are_separate(app: FastAPI, user_client: TestClient) -> None:
    hr = recruiter(app)
    me = hr.get("/api/v1/auth/me").json()["user"]
    assert me["account_type"] == "recruiter" and me["company_name"] == "Acme Analytics"
    assert user_client.get("/api/v1/auth/me").json()["user"]["account_type"] == "candidate"
    # Job seekers never reach the recruiter API.
    assert user_client.get(R + "/jobs").status_code == 404
    assert hr.get(R + "/jobs").json() == []
    blank = hr.post(
        "/api/v1/auth/register/recruiter",
        json={
            "email": "x@y.example",
            "password": STRONG_PASSWORD,
            "display_name": "X",
            "company_name": " ",
        },
    )
    assert blank.status_code == 422


def test_post_a_job_and_share_its_link(app: FastAPI) -> None:
    hr = recruiter(app)
    job = post_job(hr)
    assert job["company"] == "Acme Analytics" and job["status"] == "open"
    assert job["requirements"] and "Python" in job["required_skills"]
    assert len(job["apply_token"]) >= 30
    public = TestClient(app).get(f"{C}/{job['apply_token']}")
    assert public.status_code == 200
    body = public.json()
    assert body["title"] == "Senior Backend Engineer" and body["open"] is True
    assert "apply_token" not in body and "id" not in body
    assert TestClient(app).get(f"{C}/not-a-real-token").status_code == 404
    assert hr.get(R + "/jobs").json()[0]["applicants"] == 0


def test_applicants_are_scored_ranked_and_managed(app: FastAPI) -> None:
    hr = recruiter(app)
    job = post_job(hr)
    applied = apply(app, job["apply_token"])
    assert applied.status_code == 201, applied.text
    assert applied.json() == {
        "job_title": "Senior Backend Engineer",
        "company": "Acme Analytics",
        "agency": "Acme Analytics",
    }

    listed = hr.get(f"{R}/jobs/{job['id']}/applicants").json()
    assert len(listed) == 1
    person = listed[0]
    assert person["name"] == "Priya Raman" and person["email"] == "priya@example.com"
    assert person["score"] > 0 and person["status"] == "new"
    assert person["required_total"] >= person["required_met"] >= 1

    detail = hr.get(f"{R}/applicants/{person['id']}").json()
    assert detail["match"]["requirements"] and detail["resume"]["experience"]
    assert detail["file_name"] == "priya.txt"
    resume = hr.get(f"{R}/applicants/{person['id']}/resume")
    assert resume.status_code == 200 and resume.content == SAMPLE_TEXT.encode()

    updated = hr.patch(
        f"{R}/applicants/{person['id']}", json={"status": "contacted", "notes": "Call on Monday"}
    ).json()
    assert updated["status"] == "contacted" and updated["notes"] == "Call on Monday"
    assert hr.get(f"{R}/jobs/{job['id']}/applicants", params={"status": "new"}).json() == []
    summary = hr.get(R + "/jobs").json()[0]
    assert summary["applicants"] == 1 and summary["new_applicants"] == 0


def test_apply_rules(app: FastAPI) -> None:
    hr = recruiter(app)
    job = post_job(hr)
    assert apply(app, job["apply_token"], consent=False).json()["code"] == "CONSENT_REQUIRED"
    assert apply(app, job["apply_token"]).status_code == 201
    again = apply(app, job["apply_token"], email="PRIYA@example.com")
    assert again.status_code == 409 and again.json()["code"] == "ALREADY_APPLIED"
    hr.patch(f"{R}/jobs/{job['id']}", json={"status": "closed"})
    closed = apply(app, job["apply_token"], email="other@example.com")
    assert closed.status_code == 409 and closed.json()["code"] == "JOB_CLOSED"
    assert TestClient(app).get(f"{C}/{job['apply_token']}").json()["open"] is False


def test_recruiters_only_see_their_own_jobs(app: FastAPI) -> None:
    hr, other = recruiter(app), recruiter(app, "hr@globex.example")
    job = post_job(hr)
    apply(app, job["apply_token"])
    person = hr.get(f"{R}/jobs/{job['id']}/applicants").json()[0]
    assert other.get(f"{R}/jobs/{job['id']}").status_code == 404
    assert other.get(f"{R}/jobs/{job['id']}/applicants").status_code == 404
    assert other.get(f"{R}/applicants/{person['id']}").status_code == 404
    assert other.get(f"{R}/applicants/{person['id']}/resume").status_code == 404
    assert (
        other.patch(f"{R}/applicants/{person['id']}", json={"status": "rejected"}).status_code
        == 404
    )
    assert other.delete(f"{R}/jobs/{job['id']}").status_code == 404


def test_editing_the_description_scores_applicants_again_and_delete_removes_all(
    app: FastAPI,
) -> None:
    hr = recruiter(app)
    job = post_job(hr)
    apply(app, job["apply_token"])
    before = hr.get(f"{R}/jobs/{job['id']}/applicants").json()[0]["score"]
    new_jd = (
        "Senior Data Engineer\nRequirements\n- 8+ years with Scala and Spark.\n"
        "- Strong Hadoop and Kafka experience.\n- Snowflake and dbt in production."
    )
    edited = hr.patch(f"{R}/jobs/{job['id']}", json={"description": new_jd}).json()
    assert "Scala" in edited["required_skills"] or "Spark" in edited["required_skills"]
    after = hr.get(f"{R}/jobs/{job['id']}/applicants").json()[0]["score"]
    assert after != before
    assert hr.delete(f"{R}/jobs/{job['id']}").status_code == 204
    assert hr.get(R + "/jobs").json() == []
    assert hr.get(f"{R}/jobs/{job['id']}").status_code == 404
