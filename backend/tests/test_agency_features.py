"""Agency features: teams, contact history, interviews, requirement details, pool search,
reports, and the client's contact-free profile PDF."""

from __future__ import annotations

import io

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pypdf import PdfReader

from tests.conftest import STRONG_PASSWORD
from tests.fixtures import SAMPLE_TEXT
from tests.test_jobs import JD
from tests.test_recruiting import R, recruiter
from tests.test_vendor_clients import CL, client_staff, upload

DATA_ENGINEER = (
    SAMPLE_TEXT.replace("Priya Raman", "Arjun Rao")
    .replace("priya.raman@", "arjun.rao@")
    .replace("FastAPI", "Spark")
)


def team_member(app: FastAPI, token: str, email: str = "sam@acme.example") -> TestClient:
    member = TestClient(app, raise_server_exceptions=False)
    response = member.post(
        "/api/v1/auth/register/recruiter-team",
        json={
            "invite_token": token,
            "email": email,
            "password": STRONG_PASSWORD,
            "display_name": "Sam Colleague",
        },
    )
    assert response.status_code == 201, response.text
    member.headers["x-csrf-token"] = response.json()["csrf_token"]
    return member


def forwarded_candidate(hr: TestClient, client_id: str) -> tuple[dict, dict]:  # type: ignore[type-arg]
    job = hr.post(
        R + "/jobs",
        json={
            "title": "Senior Backend Engineer",
            "description": JD,
            "client_id": client_id,
            "openings": 2,
            "deadline": "2026-12-31",
            "priority": "urgent",
        },
    ).json()
    upload(hr, ("priya.txt", SAMPLE_TEXT))
    pool_id = hr.get(f"{R}/jobs/{job['id']}/matches").json()[0]["candidate"]["id"]
    person = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": pool_id}).json()
    hr.patch(f"{R}/applicants/{person['id']}", json={"status": "contacted"})
    hr.post(f"{R}/applicants/{person['id']}/consent", json={"note": "Call on 3 Dec"})
    hr.post(f"{R}/applicants/{person['id']}/forward")
    return job, person


def test_a_colleague_joins_the_agency_and_shares_its_work(app: FastAPI) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind Retail"}).json()
    team = hr.get(R + "/team").json()
    assert team["members"] == [] and len(team["invite_token"]) >= 30
    invite = TestClient(app).get(f"/api/v1/team-invites/{team['invite_token']}").json()
    assert invite == {"company_name": "Acme Analytics", "owner_name": "Rhea Recruiter"}
    assert TestClient(app).get("/api/v1/team-invites/not-a-real-token").status_code == 404

    sam = team_member(app, team["invite_token"])
    me = sam.get("/api/v1/auth/me").json()["user"]
    assert me["account_type"] == "recruiter" and me["team_owner_id"]
    assert me["company_name"] == "Acme Analytics"
    # The colleague works on the agency's clients and requirements, and is named in history.
    assert [c["name"] for c in sam.get(R + "/clients").json()] == ["Northwind Retail"]
    job, person = forwarded_candidate(sam, northwind["id"])
    assert [j["id"] for j in hr.get(R + "/jobs").json()] == [job["id"]]
    history = hr.get(f"{R}/applicants/{person['id']}/activities").json()
    assert {a["author"] for a in history} == {"Sam Colleague"}
    # Only the owner manages the team.
    assert sam.get(R + "/team").status_code == 404
    assert [m["display_name"] for m in hr.get(R + "/team").json()["members"]] == ["Sam Colleague"]

    old = team["invite_token"]
    fresh = hr.post(R + "/team/invite").json()["invite_token"]
    assert fresh != old
    assert TestClient(app).get(f"/api/v1/team-invites/{old}").status_code == 404

    member_id = hr.get(R + "/team").json()["members"][0]["id"]
    assert hr.delete(f"{R}/team/{member_id}").status_code == 204
    assert sam.get(R + "/jobs").json() == []  # back to their own, empty agency


def test_history_interviews_and_details(app: FastAPI) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind Retail"}).json()
    maya = client_staff(app, northwind["invite_token"])
    job, person = forwarded_candidate(hr, northwind["id"])
    assert (job["openings"], job["deadline"], job["priority"]) == (2, "2026-12-31", "urgent")

    # Requirement details: change, clear, validate.
    patched = hr.patch(f"{R}/jobs/{job['id']}", json={"deadline": None, "priority": "high"}).json()
    assert (patched["openings"], patched["deadline"], patched["priority"]) == (2, None, "high")
    assert hr.patch(f"{R}/jobs/{job['id']}", json={"priority": "asap"}).status_code == 422
    assert hr.patch(f"{R}/jobs/{job['id']}", json={"openings": 0}).status_code == 422
    assert maya.get(CL + "/jobs").json()[0]["openings"] == 2

    # Contact history: logged calls plus the events the app records, newest first.
    logged = hr.post(
        f"{R}/applicants/{person['id']}/activities",
        json={"kind": "call", "text": "Discussed notice period"},
    )
    assert logged.status_code == 201 and logged.json()["author"] == "Rhea Recruiter"
    assert (
        hr.post(f"{R}/applicants/{person['id']}/activities", json={"kind": "event", "text": "x"})
    ).status_code == 422
    texts = [a["text"] for a in hr.get(f"{R}/applicants/{person['id']}/activities").json()]
    assert texts[0] == "Discussed notice period"
    assert "Status: Contacted" in texts and "Forwarded to Northwind Retail" in texts
    assert "Consent recorded: Call on 3 Dec" in texts

    # Interviews: the client schedules one; both sides see it, and it's in the history.
    scheduled = maya.patch(
        f"{CL}/candidates/{person['id']}",
        json={
            "client_status": "interview",
            "interview_at": "2026-12-05T10:00:00+05:30",
            "interview_round": "Round 1",
            "interview_note": "Google Meet",
        },
    ).json()
    assert scheduled["interview_round"] == "Round 1" and scheduled["interview_at"]
    seen = hr.get(f"{R}/applicants/{person['id']}").json()
    assert seen["interview_note"] == "Google Meet"
    texts = [a["text"] for a in hr.get(f"{R}/applicants/{person['id']}/activities").json()]
    assert any(t.startswith("Interview: Round 1 · Sat 05 Dec 2026, 10:00") for t in texts)
    assert "Client decision: Interview" in texts
    cleared = hr.patch(f"{R}/applicants/{person['id']}", json={"interview_at": None}).json()
    assert cleared["interview_at"] is None and cleared["interview_round"] == "Round 1"


def test_pool_search_reports_and_the_clients_pdf(app: FastAPI) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind Retail"}).json()
    maya = client_staff(app, northwind["invite_token"])
    job, person = forwarded_candidate(hr, northwind["id"])
    upload(hr, ("arjun.txt", DATA_ENGINEER))

    # Pool search: every word must match name, skills, titles or location; years filter.
    assert [c["name"] for c in hr.get(R + "/pool?q=spark").json()] == ["Arjun Rao"]
    assert {c["name"] for c in hr.get(R + "/pool?q=python%20bengaluru").json()} == {
        "Priya Raman",
        "Arjun Rao",
    }
    assert hr.get(R + "/pool?min_years=50").json() == []
    card = hr.get(R + "/pool?q=priya").json()[0]
    assert card["location"] and card["years"] and card["years"] > 5

    # Reports: per client, how candidates moved.
    maya.patch(f"{CL}/candidates/{person['id']}", json={"client_status": "selected"})
    rows = hr.get(R + "/reports").json()
    assert len(rows) == 1
    row = rows[0]
    assert row["client_name"] == "Northwind Retail" and row["openings"] == 2
    assert (row["pipeline"], row["contacted"], row["forwarded"], row["selected"]) == (1, 1, 1, 1)
    assert row["avg_days_to_forward"] is not None

    # The client's PDF has the profile but no contact details; vendors can't use that route.
    pdf = maya.get(f"{CL}/candidates/{person['id']}/resume")
    assert pdf.status_code == 200 and pdf.headers["content-type"] == "application/pdf"
    text = "".join(page.extract_text() for page in PdfReader(io.BytesIO(pdf.content)).pages)
    assert "Priya Raman" in text and "priya.raman@example.com" not in text and "98765" not in text
    assert hr.get(f"{CL}/candidates/{person['id']}/resume").status_code == 404
