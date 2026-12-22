"""Staffing vendor flow: clients and their logins, talent pool matching, consent, forwarding."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.config import get_settings
from app.db.session import get_engine
from tests.conftest import STRONG_PASSWORD
from tests.fixtures import SAMPLE_TEXT
from tests.test_jobs import JD
from tests.test_password_reset import _smtp_settings, smtp  # noqa: F401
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


def test_a_new_client_never_sees_who_agreed_to_the_old_one(app: FastAPI) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind"}).json()
    globex = hr.post(R + "/clients", json={"name": "Globex"}).json()
    sam = client_staff(app, globex["invite_token"], "sam@globex.example")
    job = hr.post(
        R + "/jobs", json={"title": "Backend", "description": JD, "client_id": northwind["id"]}
    ).json()
    upload(hr, ("priya.txt", SAMPLE_TEXT))
    pid = hr.get(f"{R}/jobs/{job['id']}/matches").json()[0]["candidate"]["id"]
    person = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": pid}).json()
    hr.post(f"{R}/applicants/{person['id']}/consent", json={})
    hr.post(f"{R}/applicants/{person['id']}/forward")
    hr.patch(f"{R}/applicants/{person['id']}", json={"interview_round": "Round 1 at Northwind"})

    # The requirement moves to Globex: nobody is sent until consent is recorded again.
    moved = hr.patch(f"{R}/jobs/{job['id']}", json={"client_id": globex["id"]})
    assert moved.status_code == 200 and moved.json()["client_name"] == "Globex"
    assert sam.get(f"{CL}/jobs/{job['id']}/candidates").json() == []
    assert sam.get(f"{CL}/candidates/{person['id']}").status_code == 404
    now = hr.get(f"{R}/applicants/{person['id']}").json()
    assert (now["status"], now["consent_at"], now["forwarded_at"]) == ("contacted", None, None)
    assert (now["client_status"], now["interview_round"]) == (None, None)
    history = [a["text"] for a in hr.get(f"{R}/applicants/{person['id']}/activities").json()]
    assert "Client changed from Northwind to Globex: record consent again before forwarding" in (
        history
    )

    # Removing the client clears what was agreed for it, too.
    hr.post(f"{R}/applicants/{person['id']}/consent", json={})
    hr.post(f"{R}/applicants/{person['id']}/forward")
    assert len(sam.get(f"{CL}/jobs/{job['id']}/candidates").json()) == 1
    assert hr.delete(f"{R}/clients/{globex['id']}").status_code == 204
    gone = hr.get(f"{R}/applicants/{person['id']}").json()
    assert (gone["status"], gone["consent_at"], gone["forwarded_at"]) == ("contacted", None, None)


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
    # Deleting from the pool deletes the person everywhere, their pipeline entry included.
    remaining = hr.get(f"{R}/jobs/{job['id']}/applicants").json()
    assert [p["name"] for p in remaining] == ["Priya Raman"]


def test_remove_from_one_requirement_or_delete_everywhere(app: FastAPI) -> None:
    hr, other = recruiter(app), recruiter(app, "hr@globex.example")
    northwind = hr.post(R + "/clients", json={"name": "Northwind"}).json()
    maya = client_staff(app, northwind["invite_token"])
    first = hr.post(
        R + "/jobs",
        json={"title": "Backend Engineer", "description": JD, "client_id": northwind["id"]},
    ).json()
    second = post_job(hr)
    # The apply page and its answer name the agency that receives the details.
    public = TestClient(app).get(f"/api/v1/careers/{first['apply_token']}").json()
    assert (public["company"], public["agency"]) == ("Northwind", "Acme Analytics")
    assert apply(app, first["apply_token"]).json()["agency"] == "Acme Analytics"
    pool_id = hr.get(R + "/pool").json()[0]["id"]
    hr.post(f"{R}/jobs/{second['id']}/pipeline", json={"pool_candidate_id": pool_id})
    one = hr.get(f"{R}/jobs/{first['id']}/applicants").json()[0]["id"]
    assert hr.get(f"{R}/applicants/{one}").json()["in_pool"] is True
    hr.post(f"{R}/applicants/{one}/activities", json={"kind": "call", "text": "Keen on Northwind"})
    hr.post(f"{R}/applicants/{one}/consent", json={})
    hr.post(f"{R}/applicants/{one}/forward")
    assert maya.get(f"{CL}/candidates/{one}").status_code == 200

    # One requirement: that entry, its history and its resume copy go; the pool keeps her.
    assert other.delete(f"{R}/applicants/{one}").status_code == 404
    assert hr.delete(f"{R}/applicants/{one}").status_code == 204
    assert hr.get(f"{R}/applicants/{one}").status_code == 404
    assert maya.get(f"{CL}/candidates/{one}").status_code == 404
    with get_engine().connect() as conn:
        left = conn.scalar(
            text("select count(*) from applicant_activities where applicant_id = :id"), {"id": one}
        )
    assert left == 0
    assert [c["id"] for c in hr.get(R + "/pool").json()] == [pool_id]
    two = hr.get(f"{R}/jobs/{second['id']}/applicants").json()[0]["id"]

    # From the pool: everywhere, every pipeline and resume copy included.
    assert other.delete(f"{R}/pool/{pool_id}").status_code == 404
    assert hr.delete(f"{R}/pool/{pool_id}").status_code == 204
    assert hr.get(R + "/pool").json() == []
    assert hr.get(f"{R}/jobs/{second['id']}/applicants").json() == []
    assert hr.get(f"{R}/applicants/{two}/resume").status_code == 404


def test_deleting_a_vendor_removes_its_clients_staff(app: FastAPI) -> None:
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind"}).json()
    maya = client_staff(app, northwind["invite_token"])
    upload(hr, ("priya.txt", SAMPLE_TEXT))
    gone = hr.post("/api/v1/account/delete", json={"password": STRONG_PASSWORD})
    assert gone.status_code in (200, 204), gone.text
    assert maya.get("/api/v1/auth/me").status_code == 401


def test_client_adds_requirements_and_everyone_is_alerted(  # type: ignore[no-untyped-def]
    app: FastAPI,
    settings,
    smtp,  # noqa: F811  (the imported fixture)
) -> None:
    app.dependency_overrides[get_settings] = lambda: _smtp_settings(settings, smtp)
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind Retail"}).json()
    maya = client_staff(app, northwind["invite_token"])

    # The client adds a role from its portal: it lands with the vendor, marked as theirs.
    added = maya.post(
        CL + "/jobs", json={"title": "Data Engineer", "location": "Pune", "description": JD}
    )
    assert added.status_code == 201, added.text
    job = added.json()
    assert job["requirements"] and job["forwarded"] == 0
    listed = hr.get(R + "/jobs").json()
    assert [(j["title"], j["client_name"], j["added_by_client"]) for j in listed] == [
        ("Data Engineer", "Northwind Retail", True)
    ]
    assert smtp.messages[-1]["To"] == "hr@acme.example"
    assert "Northwind Retail" in smtp.messages[-1]["Subject"]
    assert hr.post(CL + "/jobs", json={"title": "x", "description": JD}).status_code == 404

    # Submission details travel with the profile; forwarding alerts the client's team.
    upload(hr, ("priya.txt", SAMPLE_TEXT))
    pool_id = hr.get(f"{R}/jobs/{job['id']}/matches").json()[0]["candidate"]["id"]
    person = hr.post(f"{R}/jobs/{job['id']}/pipeline", json={"pool_candidate_id": pool_id}).json()
    patched = hr.patch(
        f"{R}/applicants/{person['id']}",
        json={"current_ctc": "18 LPA", "expected_ctc": "24 LPA", "notice_period": "30 days"},
    ).json()
    assert (patched["current_ctc"], patched["notice_period"]) == ("18 LPA", "30 days")
    hr.post(f"{R}/applicants/{person['id']}/consent", json={})
    sent = len(smtp.messages)
    hr.post(f"{R}/applicants/{person['id']}/forward")
    assert len(smtp.messages) == sent + 1 and smtp.messages[-1]["To"] == "maya@northwind.example"
    hr.post(f"{R}/applicants/{person['id']}/forward")  # forwarding again sends nothing new
    assert len(smtp.messages) == sent + 1
    seen = maya.get(f"{CL}/candidates/{person['id']}").json()
    assert (seen["current_ctc"], seen["expected_ctc"], seen["notice_period"]) == (
        "18 LPA",
        "24 LPA",
        "30 days",
    )
    cleared = hr.patch(f"{R}/applicants/{person['id']}", json={"current_ctc": ""}).json()
    assert cleared["current_ctc"] is None and cleared["expected_ctc"] == "24 LPA"

    # The client's decision alerts the vendor.
    maya.patch(f"{CL}/candidates/{person['id']}", json={"client_status": "interview"})
    assert smtp.messages[-1]["To"] == "hr@acme.example"
    assert "Interview" in smtp.messages[-1]["Subject"]


def test_alerts_never_block_the_action(app: FastAPI) -> None:
    # No email set up in tests by default: everything still works.
    hr = recruiter(app)
    northwind = hr.post(R + "/clients", json={"name": "Northwind Retail"}).json()
    maya = client_staff(app, northwind["invite_token"])
    assert maya.post(CL + "/jobs", json={"title": "QA", "description": JD}).status_code == 201
