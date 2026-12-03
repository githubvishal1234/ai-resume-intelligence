"""Platform admin: hidden from non-admins, usage counts, suspend/reactivate/delete, audit trail."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.admin.grant import set_admin
from app.db.session import get_sessionmaker
from app.models import AiUsage, AuditLog, JobSearchUsage, User
from tests.conftest import STRONG_PASSWORD, login_as

API = "/api/v1/admin"


def _make_admin(client: TestClient, email: str = "ada@example.com") -> TestClient:
    assert set_admin(email, True) == f"{email} is now an admin."
    return client


def _id(email: str) -> str:
    with get_sessionmaker()() as db:
        return str(db.scalar(select(User.id).where(User.email == email)))


def _use(email: str, ai: int, searches: int) -> None:
    with get_sessionmaker()() as db:
        owner = db.scalar(select(User.id).where(User.email == email))
        assert owner is not None
        db.add_all(
            [
                AiUsage(owner_id=owner, feature="t", provider="p", model="m", outcome="ok")
                for _ in range(ai)
            ]
            + [JobSearchUsage(owner_id=owner) for _ in range(searches)]
        )
        db.commit()


def test_hidden_from_non_admins(user_client: TestClient) -> None:
    for path in ("/overview", "/users", "/audit"):
        assert user_client.get(API + path).status_code == 404
    other = _id("ada@example.com")
    response = user_client.post(f"{API}/users/{other}/suspend", json={"password": STRONG_PASSWORD})
    assert response.status_code == 404
    assert user_client.get("/api/v1/auth/me").json()["user"]["is_admin"] is False


def test_grant_and_revoke_from_the_command_line(user_client: TestClient) -> None:
    assert set_admin("nobody@example.com", True) == "No account uses nobody@example.com."
    _make_admin(user_client)
    assert user_client.get("/api/v1/auth/me").json()["user"]["is_admin"] is True
    assert user_client.get(API + "/overview").status_code == 200
    assert set_admin("ada@example.com", False) == "ada@example.com is no longer an admin."
    assert user_client.get(API + "/overview").status_code == 404
    with get_sessionmaker()() as db:
        actions = list(
            db.scalars(select(AuditLog.action).where(AuditLog.action.startswith("admin.")))
        )
    assert sorted(actions) == ["admin.granted", "admin.revoked"]


def test_overview_and_user_list_count_usage(user_client: TestClient, app: FastAPI) -> None:
    admin = _make_admin(user_client)
    login_as(app, "eve@example.com")
    _use("eve@example.com", ai=3, searches=2)
    _use("ada@example.com", ai=1, searches=0)

    overview = admin.get(API + "/overview").json()
    assert overview["users_total"] == 2 and overview["users_suspended"] == 0
    assert overview["signups_7d"] == 2 and overview["signed_in_7d"] == 2
    assert overview["ai_today"] == 4 and overview["ai_month"] == 4
    assert overview["searches_today"] == 2 and overview["searches_month"] == 2
    assert [u["email"] for u in overview["top_users"]] == ["eve@example.com", "ada@example.com"]
    assert overview["top_users"][0] == {
        "id": _id("eve@example.com"),
        "email": "eve@example.com",
        "display_name": "Ada Lovelace",
        "ai_month": 3,
        "searches_month": 2,
    }

    page = admin.get(API + "/users", params={"q": "eve"}).json()
    assert page["total"] == 1
    assert page["items"][0]["ai_month"] == 3 and page["items"][0]["searches_month"] == 2
    assert page["items"][0]["is_active"] and not page["items"][0]["is_admin"]
    assert admin.get(API + "/users").json()["total"] == 2


def test_suspend_signs_out_at_once_and_reactivate_lets_them_back(
    user_client: TestClient, app: FastAPI
) -> None:
    admin = _make_admin(user_client)
    eve = login_as(app, "eve@example.com")
    eve_id = _id("eve@example.com")
    confirm = {"password": STRONG_PASSWORD}

    response = admin.post(f"{API}/users/{eve_id}/suspend", json=confirm)
    assert response.status_code == 200 and response.json() == {"id": eve_id, "is_active": False}
    assert eve.get("/api/v1/auth/me").status_code == 401  # signed out everywhere
    login = TestClient(app).post(
        "/api/v1/auth/login", json={"email": "eve@example.com", "password": STRONG_PASSWORD}
    )
    assert login.status_code == 401
    assert admin.get(API + "/overview").json()["users_suspended"] == 1

    assert admin.post(f"{API}/users/{eve_id}/reactivate", json=confirm).json()["is_active"] is True
    login = TestClient(app).post(
        "/api/v1/auth/login", json={"email": "eve@example.com", "password": STRONG_PASSWORD}
    )
    assert login.status_code == 200

    audit = admin.get(API + "/audit").json()
    assert [e["action"] for e in audit["items"]][:2] == [
        "admin.user_reactivated",
        "admin.user_suspended",
    ]
    assert audit["items"][0]["admin_email"] == "ada@example.com"
    assert audit["items"][0]["target_email"] == "eve@example.com"


def test_every_change_needs_the_admin_password(user_client: TestClient, app: FastAPI) -> None:
    admin = _make_admin(user_client)
    login_as(app, "eve@example.com")
    eve_id = _id("eve@example.com")
    response = admin.post(f"{API}/users/{eve_id}/suspend", json={"password": "wrong-password-1"})
    assert response.status_code == 422 and response.json()["code"] == "WRONG_PASSWORD"
    assert admin.get(API + "/users", params={"q": "eve"}).json()["items"][0]["is_active"] is True
    failed = admin.get(API + "/audit").json()["items"][0]
    assert failed["action"] == "admin.user_suspended" and failed["outcome"] == "failure"


def test_admins_and_yourself_are_protected(user_client: TestClient, app: FastAPI) -> None:
    admin = _make_admin(user_client)
    login_as(app, "eve@example.com")
    _make_admin(admin, "eve@example.com")
    confirm = {"password": STRONG_PASSWORD}
    for target in (_id("ada@example.com"), _id("eve@example.com")):
        for action in ("suspend", "delete"):
            response = admin.post(f"{API}/users/{target}/{action}", json=confirm)
            assert response.status_code == 409, (target, action)
            assert response.json()["code"] == "ADMIN_TARGET_NOT_ALLOWED"
    missing = "00000000-0000-0000-0000-000000000000"
    assert admin.post(f"{API}/users/{missing}/suspend", json=confirm).status_code == 404


def test_delete_removes_the_account_and_is_audited(user_client: TestClient, app: FastAPI) -> None:
    admin = _make_admin(user_client)
    login_as(app, "eve@example.com")
    _use("eve@example.com", ai=1, searches=1)
    eve_id = _id("eve@example.com")

    response = admin.post(f"{API}/users/{eve_id}/delete", json={"password": STRONG_PASSWORD})
    assert response.status_code == 204
    with get_sessionmaker()() as db:
        assert db.get(User, eve_id) is None
        assert db.scalar(select(JobSearchUsage).where(JobSearchUsage.owner_id == eve_id)) is None
    entry = admin.get(API + "/audit").json()["items"][0]
    assert entry["action"] == "admin.user_deleted" and entry["admin_email"] == "ada@example.com"
    assert entry["target_id"] == eve_id and entry["target_email"] is None  # the account is gone
    assert admin.get(API + "/users").json()["total"] == 1
