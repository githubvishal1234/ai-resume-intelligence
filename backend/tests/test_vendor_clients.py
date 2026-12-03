"""Staffing vendor flow: clients and their logins, talent pool matching, consent, forwarding."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import STRONG_PASSWORD
from tests.fixtures import SAMPLE_TEXT
from tests.test_jobs import JD
from tests.test_recruiting import R, apply, post_job, recruiter

CL = "/api/v1/client"
NO_EMAIL = SAMPLE_TEXT.replace(" | priya.raman@example.com", "").replace(
    "Priya Raman", "Kiran Das", 1
)


def upload(client: TestClient, *docs: tuple[str, str]):  # type: ignore[no-untyped-def]
    return client.post(
        R + "/pool", files=[("files", (name, text.encode(), "text/plain")) for name, text in docs]
    )


def client_staff(app: FastAPI, token: str, email: str = "maya@northwind.example") -> TestClient:
    staff = TestClient(app, raise_server_exceptions=False)
    response = staff.post(
        "/api/v1/auth/register/client",
        json={
            "invite_token": token,
            "email": email,
            "password": STRONG_PASSWORD,
            "display_name": "Maya Client",
        },
    )
    assert response.status_code == 201, response.text
    staff.headers["x-csrf-token"] = response.json()["csrf_token"]
    return staff


def test_vendor_to_client_flow(app: FastAPI, user_client: TestClient) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind Retail"}).json()
    assert northwind["members"] == 0 and len(northwind["invite_token"]) >= 30
    job = hr.post(
        R + "/jobs",
        json={"title": "Senior Backend Engineer", "description": JD, "client_id": northwind["id"]},
    ).json()
    assert job["client_name"] == "Northwind Retail" and job["company"] == "Northwind Retail"

    # The talent pool, matched against the requirement, best first.
    data_engineer = (
        SAMPLE_TEXT.replace("Priya Raman", "Arjun Rao")
        .replace("priya.raman@", "arjun.rao@")
        .replace("FastAPI", "Spark")
        .replace("PostgreSQL", "Hadoop")
    )
    pool = upload(hr, ("priya.txt", SAMPLE_TEXT), ("arjun.txt", data_engineer)).json()
    assert [c["name"] for c in pool["added"]] == ["Priya Raman", "Arjun Rao"] and pool[
        "failed"
    ] == []
    matches = hr.get(f"{R}/jobs/{job['id']}/matches").json()
    assert [m["candidate"]["name"] for m in matches] == ["Priya Raman", "Arjun Rao"]
    assert matches[0]["score"] > matches[1]["score"]

    priya = matches[0]["candidate"]["id"]
    person = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": priya}).json()
    assert person["source"] == "pool" and person["status"] == "new"
    remaining = hr.get(f"{R}/jobs/{job['id']}/matches").json()
    assert [m["candidate"]["name"] for m in remaining] == ["Arjun Rao"]
    again = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": priya})
    assert again.status_code == 409

    # Forwarding needs the candidate's recorded consent.
    blocked = hr.post(f"{R}/applicants/{person['id']}/forward")
    assert blocked.status_code == 409 and blocked.json()["code"] == "FORWARD_NOT_ALLOWED"
    consented = hr.post(
        f"{R}/applicants/{person['id']}/consent", json={"note": "Agreed on a call, 2 Dec"}
    ).json()
    assert consented["status"] == "interested" and consented["consent_at"]
    forwarded = hr.post(f"{R}/applicants/{person['id']}/forward").json()
    assert forwarded["status"] == "forwarded" and forwarded["client_status"] == "pending"

    # The client joins through the invite and sees only what was forwarded, without contacts.
    invite = TestClient(app).get(f"/api/v1/client-invites/{northwind['invite_token']}").json()
    assert invite == {"client_name": "Northwind Retail", "vendor_company": "Acme Analytics"}
    maya = client_staff(app, northwind["invite_token"])
    me = maya.get("/api/v1/auth/me").json()["user"]
    assert me["account_type"] == "client" and me["company_name"] == "Northwind Retail"
    jobs = maya.get(CL + "/jobs").json()
    assert [(j["title"], j["forwarded"], j["decided"]) for j in jobs] == [
        ("Senior Backend Engineer", 1, 0)
    ]
    shown = maya.get(f"{CL}/jobs/{job['id']}/candidates").json()
    assert [c["name"] for c in shown] == ["Priya Raman"]
    profile = maya.get(f"{CL}/candidates/{person['id']}").json()
    flat = str(profile)
    assert "priya.raman@example.com" not in flat and "98765" not in flat
    assert profile["profile"]["experience"] and profile["match"]["requirements"]

    decided = maya.patch(
        f"{CL}/candidates/{person['id']}",
        json={"client_status": "interview", "client_feedback": "Strong on Python, schedule a call"},
    ).json()
    assert decided["client_status"] == "interview"
    seen = hr.get(f"{R}/applicants/{person['id']}").json()
    assert seen["client_status"] == "interview" and seen["client_feedback"].startswith("Strong")

    # Each side stays in its own portal.
    assert maya.get(R + "/jobs").status_code == 404
    assert hr.get(CL + "/jobs").status_code == 404
    assert user_client.get(CL + "/jobs").status_code == 404
    assert maya.get(f"{R}/applicants/{person['id']}/resume").status_code == 404


def test_clients_only_see_their_own_requirements(app: FastAPI) -> None:
    hr = recruiter(app)
    a = hr.post(R + "/clients", json={"name": "Northwind"}).json()
    b = hr.post(R + "/clients", json={"name": "Globex"}).json()
    job = hr.post(
        R + "/jobs", json={"title": "Backend", "description": JD, "client_id": a["id"]}
    ).json()
    upload(hr, ("priya.txt", SAMPLE_TEXT))
    pid = hr.get(f"{R}/jobs/{job['id']}/matches").json()[0]["candidate"]["id"]
    person = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": pid}).json()
    hr.post(f"{R}/applicants/{person['id']}/consent", json={})
    hr.post(f"{R}/applicants/{person['id']}/forward")
    globex = client_staff(app, b["invite_token"], "sam@globex.example")
    assert globex.get(CL + "/jobs").json() == []
    assert globex.get(f"{CL}/jobs/{job['id']}").status_code == 404
    assert globex.get(f"{CL}/candidates/{person['id']}").status_code == 404
    # A new invite link stops the old one; deleting a client removes its staff accounts.
    old = a["invite_token"]
    hr.post(f"{R}/clients/{a['id']}/invite")
    assert TestClient(app).get(f"/api/v1/client-invites/{old}").status_code == 404
    assert hr.delete(f"{R}/clients/{b['id']}").status_code == 204
    assert globex.get("/api/v1/auth/me").status_code == 401
    assert hr.get(f"{R}/jobs/{job['id']}").json()["client_name"] == "Northwind"


def test_pool_needs_an_email_before_the_pipeline_and_applying_joins_the_pool(
    app: FastAPI,
) -> None:
    hr = recruiter(app)
    job = post_job(hr)
    added = upload(hr, ("kiran.txt", NO_EMAIL)).json()["added"][0]
    assert added["name"] == "Kiran Das" and added["email"] is None
    missing = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": added["id"]})
    assert missing.status_code == 422 and missing.json()["code"] == "CANDIDATE_EMAIL_NEEDED"
    hr.patch(f"{R}/pool/{added['id']}", json={"email": "Kiran@Example.com"})
    ok = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": added["id"]})
    assert ok.status_code == 201 and ok.json()["email"] == "kiran@example.com"

    apply(app, job["apply_token"])
    pool = hr.get(R + "/pool").json()
    assert {c["name"]: c["source"] for c in pool} == {
        "Kiran Das": "upload",
        "Priya Raman": "applied",
    }
    assert hr.get(R + "/pool", params={"q": "priya"}).json()[0]["email"] == "priya@example.com"
    bad = upload(hr, ("empty.txt", "x"))
    assert bad.json()["added"] == [] and bad.json()["failed"][0]["file_name"] == "empty.txt"
    assert hr.delete(f"{R}/pool/{added['id']}").status_code == 204
    # The pipeline keeps its own copy after the pool entry is deleted.
    assert len(hr.get(f"{R}/jobs/{job['id']}/applicants").json()) == 2


def test_deleting_a_vendor_removes_its_clients_staff(app: FastAPI) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind"}).json()
    maya = client_staff(app, northwind["invite_token"])
    upload(hr, ("priya.txt", SAMPLE_TEXT))
    gone = hr.post("/api/v1/account/delete", json={"password": STRONG_PASSWORD})
    assert gone.status_code in (200, 204), gone.text
    assert maya.get("/api/v1/auth/me").status_code == 401
