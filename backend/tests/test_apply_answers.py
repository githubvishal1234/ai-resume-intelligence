"""Apply Assist answers: saved per user, blanks dropped, limits enforced, private."""

from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import login_as

API = "/api/v1/account/apply-answers"


def test_answers_round_trip_and_drop_blanks(user_client: TestClient) -> None:
    assert user_client.get(API).json() == {"items": []}
    saved = user_client.put(
        API,
        json={
            "items": [
                {"label": "Notice period", "value": "30 days"},
                {"label": "Expected CTC", "value": "  "},
            ]
        },
    )
    assert saved.status_code == 200
    assert saved.json() == {"items": [{"label": "Notice period", "value": "30 days"}]}
    assert user_client.get(API).json() == saved.json()


def test_limits(user_client: TestClient) -> None:
    too_many = {"items": [{"label": f"Q{i}", "value": "a"} for i in range(31)]}
    assert user_client.put(API, json=too_many).status_code == 422
    assert user_client.put(API, json={"items": [{"label": "", "value": "a"}]}).status_code == 422


def test_answers_are_private(user_client: TestClient) -> None:
    user_client.put(API, json={"items": [{"label": "Notice period", "value": "30 days"}]})
    other = login_as(user_client.app, "eve@example.com")
    assert other.get(API).json() == {"items": []}
