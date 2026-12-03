"""What the admin screens read and do. Every change asks for the admin's password and is audited."""

from __future__ import annotations

import contextlib
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import delete, func, or_, select, true
from sqlalchemy.orm import Session

from app.account.service import AccountService, WrongPassword
from app.auth.repository import AuditRepository
from app.core.config import Settings
from app.core.errors import AppError, NotFound
from app.core.security import verify_password
from app.models import AiUsage, Application, AuditLog, JobSearchUsage, Resume, User, UserSession
from app.storage.base import get_storage


class NotOnAdmins(AppError):
    status_code = 409
    code = "ADMIN_TARGET_NOT_ALLOWED"
    message = "Admins can't be suspended or deleted here, and you can't act on your own account."


@dataclass(frozen=True)
class Usage:
    ai: int
    searches: int


def _starts(now: datetime) -> tuple[datetime, datetime]:
    """Start of today and of this month, in UTC (the AI allowance resets at midnight UTC)."""
    day = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    return day, day.replace(day=1)


class AdminService:
    def __init__(
        self,
        db: Session,
        settings: Settings,
        admin: User,
        session: UserSession,
        request_id: str | None = None,
    ) -> None:
        self.db = db
        self.settings = settings
        self.admin = admin
        self.session = session
        self.request_id = request_id
        self.audit = AuditRepository(db)

    # ---- reading -------------------------------------------------------------------------
    def _count(self, model: Any, *where: Any) -> int:
        return int(self.db.scalar(select(func.count()).select_from(model).where(*where)) or 0)

    def _usage_by_user(
        self, since: datetime, ids: list[uuid.UUID] | None = None
    ) -> dict[uuid.UUID, Usage]:
        def grouped(model: Any) -> dict[uuid.UUID, int]:
            query = select(model.owner_id, func.count()).where(model.created_at >= since)
            if ids is not None:
                query = query.where(model.owner_id.in_(ids))
            return {owner: int(n) for owner, n in self.db.execute(query.group_by(model.owner_id))}

        ai, searches = grouped(AiUsage), grouped(JobSearchUsage)
        return {u: Usage(ai.get(u, 0), searches.get(u, 0)) for u in set(ai) | set(searches)}

    def overview(self, now: datetime | None = None) -> dict[str, Any]:
        now = now or datetime.now(UTC)
        day, month = _starts(now)
        total = self._count(User)
        active = self._count(User, User.is_active == true())  # SQL Server has no "IS 1"
        usage = self._usage_by_user(month)
        top = sorted(usage.items(), key=lambda kv: kv[1].ai + kv[1].searches, reverse=True)[:5]
        people = {
            u.id: u for u in self.db.scalars(select(User).where(User.id.in_([k for k, _ in top])))
        }
        return {
            "users_total": total,
            "users_active": active,
            "users_suspended": total - active,
            "signups_7d": self._count(User, User.created_at >= now - timedelta(days=7)),
            "signed_in_7d": self._count(User, User.last_login_at >= now - timedelta(days=7)),
            "resumes": self._count(Resume),
            "applications": self._count(Application),
            "ai_today": self._count(AiUsage, AiUsage.created_at >= day),
            "ai_month": self._count(AiUsage, AiUsage.created_at >= month),
            "searches_today": self._count(JobSearchUsage, JobSearchUsage.created_at >= day),
            "searches_month": self._count(JobSearchUsage, JobSearchUsage.created_at >= month),
            "ai_daily_limit": self.settings.ai_daily_limit_per_user,
            "top_users": [
                {
                    "id": uid,
                    "email": people[uid].email,
                    "display_name": people[uid].display_name,
                    "ai_month": use.ai,
                    "searches_month": use.searches,
                }
                for uid, use in top
                if uid in people
            ],
        }

    def users(self, q: str, offset: int, limit: int, now: datetime | None = None) -> dict[str, Any]:
        _, month = _starts(now or datetime.now(UTC))
        where = []
        if q.strip():
            term = q.strip()
            where.append(or_(User.email.contains(term), User.display_name.contains(term)))
        total = self._count(User, *where)
        rows = list(
            self.db.scalars(
                select(User)
                .where(*where)
                .order_by(User.created_at.desc())
                .offset(offset)
                .limit(limit)
            )
        )
        ids = [u.id for u in rows]
        usage = self._usage_by_user(month, ids)
        resumes = (
            dict(
                self.db.execute(
                    select(Resume.owner_id, func.count())
                    .where(Resume.owner_id.in_(ids))
                    .group_by(Resume.owner_id)
                ).all()
            )
            if ids
            else {}
        )
        return {
            "total": total,
            "items": [
                {
                    "id": u.id,
                    "email": u.email,
                    "display_name": u.display_name,
                    "is_active": u.is_active,
                    "is_admin": u.is_admin,
                    "created_at": u.created_at,
                    "last_login_at": u.last_login_at,
                    "resumes": int(resumes.get(u.id, 0)),
                    "ai_month": usage.get(u.id, Usage(0, 0)).ai,
                    "searches_month": usage.get(u.id, Usage(0, 0)).searches,
                }
                for u in rows
            ],
        }

    def audit_log(self, offset: int, limit: int) -> dict[str, Any]:
        where = AuditLog.action.startswith("admin.")
        total = self._count(AuditLog, where)
        entries = list(
            self.db.scalars(
                select(AuditLog)
                .where(where)
                .order_by(AuditLog.created_at.desc())
                .offset(offset)
                .limit(limit)
            )
        )
        ids = {e.actor_user_id for e in entries if e.actor_user_id}
        for e in entries:
            if e.resource_type == "user" and e.resource_id:
                with contextlib.suppress(ValueError):
                    ids.add(uuid.UUID(e.resource_id))
        emails = (
            {u.id: u.email for u in self.db.scalars(select(User).where(User.id.in_(ids)))}
            if ids
            else {}
        )

        def email_of(raw: str | None) -> str | None:
            try:
                return emails.get(uuid.UUID(raw)) if raw else None
            except ValueError:
                return None

        return {
            "total": total,
            "items": [
                {
                    "id": e.id,
                    "created_at": e.created_at,
                    "action": e.action,
                    "outcome": e.outcome,
                    "admin_email": emails.get(e.actor_user_id) if e.actor_user_id else None,
                    "target_id": e.resource_id,
                    "target_email": email_of(e.resource_id),
                }
                for e in entries
            ],
        }

    # ---- changing ------------------------------------------------------------------------
    def _target(self, user_id: uuid.UUID, password: str, action: str) -> User:
        if not verify_password(self.admin.password_hash, password):
            self._record(action, "failure", user_id, {"reason": "wrong_password"})
            self.db.commit()
            raise WrongPassword(details=[{"field": "password", "message": WrongPassword.message}])
        user = self.db.get(User, user_id)
        if user is None:
            raise NotFound()
        if user.id == self.admin.id or user.is_admin:
            raise NotOnAdmins()
        return user

    def suspend(self, user_id: uuid.UUID, password: str) -> User:
        user = self._target(user_id, password, "admin.user_suspended")
        user.is_active = False
        # Signs them out everywhere at once; sign-in is refused while suspended.
        self.db.execute(delete(UserSession).where(UserSession.user_id == user.id))
        self._record("admin.user_suspended", "success", user.id)
        self.db.commit()
        return user

    def reactivate(self, user_id: uuid.UUID, password: str) -> User:
        user = self._target(user_id, password, "admin.user_reactivated")
        user.is_active = True
        self._record("admin.user_reactivated", "success", user.id)
        self.db.commit()
        return user

    def delete(self, user_id: uuid.UUID, password: str) -> None:
        user = self._target(user_id, password, "admin.user_deleted")
        storage = get_storage(self.settings)
        AccountService(self.db, self.settings, storage, user, self.session, self.request_id).erase(
            admin_id=self.admin.id
        )

    def _record(
        self, action: str, outcome: str, user_id: uuid.UUID, details: dict[str, str] | None = None
    ) -> None:
        self.audit.record(
            action=action,
            outcome=outcome,
            actor_user_id=self.admin.id,
            request_id=self.request_id,
            resource_type="user",
            resource_id=str(user_id),
            details=details,
        )
