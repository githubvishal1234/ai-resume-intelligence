from __future__ import annotations

import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Unicode,
    UnicodeText,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.session import UserSession


class User(TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (
        # A case-sensitive collation: SQL Server compares case-insensitively by default.
        CheckConstraint(
            "email = LOWER(email) COLLATE Latin1_General_CS_AS", name="email_lowercase"
        ),
        CheckConstraint("LEN(display_name) > 0", name="display_name_not_empty"),
        CheckConstraint(
            "account_type in ('candidate','recruiter','client')", name="account_type_valid"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(Unicode(320), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(UnicodeText, nullable=False)
    display_name: Mapped[str] = mapped_column(Unicode(120), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("1"))
    # Platform admin (Cortracker staff), granted only by command: python -m app.admin.grant
    is_admin: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("0"))
    # "candidate" (job seeker, main app), "recruiter" (vendor, /recruiter) or "client"
    # (a vendor's client company, /client). Set at sign-up.
    account_type: Mapped[str] = mapped_column(
        Unicode(16), nullable=False, server_default=text("'candidate'")
    )
    company_name: Mapped[str | None] = mapped_column(Unicode(200))
    # A client company's staff member: which client (NO ACTION; cleared before a client goes).
    client_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("clients.id"))
    # A recruiter working in another recruiter's agency, whose clients, requirements and
    # pool they share (NO ACTION; detached before the owner is deleted).
    team_owner_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"))
    # The agency's team invite link (the owner's account only; unique when set).
    team_invite_token: Mapped[str | None] = mapped_column(Unicode(64))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Answers the user reuses on application forms (Apply Assist): [{label, value}, ...].
    # Deferred: loaded only when read, so every request that loads a user doesn't carry it.
    apply_answers: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, deferred=True)

    sessions: Mapped[list[UserSession]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
