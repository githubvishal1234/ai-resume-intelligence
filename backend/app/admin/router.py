"""/admin: platform admin API. Answers 404 to anyone who is not an admin, so it stays hidden."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.admin.service import AdminService
from app.auth.deps import CurrentAuth
from app.core.config import Settings, get_settings
from app.core.errors import NotFound
from app.db.session import get_db

router = APIRouter(prefix="/admin", tags=["admin"])


def get_admin_service(
    request: Request,
    auth: CurrentAuth,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AdminService:
    if not auth.user.is_admin:
        raise NotFound()
    return AdminService(
        db, settings, auth.user, auth.session, request.scope.get("state", {}).get("request_id")
    )


Admin = Annotated[AdminService, Depends(get_admin_service)]


class TopUserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    ai_month: int
    searches_month: int


class OverviewOut(BaseModel):
    users_total: int
    users_active: int
    users_suspended: int
    signups_7d: int
    signed_in_7d: int
    resumes: int
    applications: int
    ai_today: int
    ai_month: int
    searches_today: int
    searches_month: int
    ai_daily_limit: int
    top_users: list[TopUserOut]


class AdminUserOut(BaseModel):
    id: uuid.UUID
    email: str
    display_name: str
    is_active: bool
    is_admin: bool
    created_at: datetime
    last_login_at: datetime | None
    resumes: int
    ai_month: int
    searches_month: int


class UserPageOut(BaseModel):
    total: int
    items: list[AdminUserOut]


class AuditEntryOut(BaseModel):
    id: uuid.UUID
    created_at: datetime
    action: str
    outcome: str
    admin_email: str | None
    target_id: str | None
    target_email: str | None


class AuditPageOut(BaseModel):
    total: int
    items: list[AuditEntryOut]


class ConfirmIn(BaseModel):
    """The admin's own password: every change is confirmed."""

    password: str = Field(min_length=1, max_length=128)


class UserStateOut(BaseModel):
    id: uuid.UUID
    is_active: bool


@router.get("/overview", response_model=OverviewOut)
def overview(admin: Admin) -> OverviewOut:
    return OverviewOut.model_validate(admin.overview())


@router.get("/users", response_model=UserPageOut)
def users(
    admin: Admin,
    q: Annotated[str, Query(max_length=120)] = "",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
) -> UserPageOut:
    return UserPageOut.model_validate(admin.users(q, offset, limit))


@router.get("/audit", response_model=AuditPageOut)
def audit(
    admin: Admin,
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> AuditPageOut:
    return AuditPageOut.model_validate(admin.audit_log(offset, limit))


@router.post("/users/{user_id}/suspend", response_model=UserStateOut)
def suspend(user_id: uuid.UUID, body: ConfirmIn, admin: Admin) -> UserStateOut:
    user = admin.suspend(user_id, body.password)
    return UserStateOut(id=user.id, is_active=user.is_active)


@router.post("/users/{user_id}/reactivate", response_model=UserStateOut)
def reactivate(user_id: uuid.UUID, body: ConfirmIn, admin: Admin) -> UserStateOut:
    user = admin.reactivate(user_id, body.password)
    return UserStateOut(id=user.id, is_active=user.is_active)


@router.post("/users/{user_id}/delete", status_code=204)
def delete_user(user_id: uuid.UUID, body: ConfirmIn, admin: Admin) -> None:
    admin.delete(user_id, body.password)
