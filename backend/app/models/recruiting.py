"""Recruiter job postings and the people who applied to them through a posting's public link.

Applicants have no account: they give their details and resume to that one recruiter when
they apply. Nothing here is visible to job seekers' own screens, and job seekers' resumes are
never shown to recruiters.
"""

from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    Unicode,
    UnicodeText,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class RecruiterJob(TimestampMixin, Base):
    __tablename__ = "recruiter_jobs"
    __table_args__ = (
        CheckConstraint("status in ('open','closed')", name="status_valid"),
        Index("ix_recruiter_jobs_owner_created", "owner_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(Unicode(200), nullable=False)
    company: Mapped[str] = mapped_column(Unicode(200), nullable=False)
    location: Mapped[str | None] = mapped_column(Unicode(200))
    description: Mapped[str] = mapped_column(UnicodeText, nullable=False)
    # The job analyzer's output (requirements, skills, facts), used to score applicants.
    analysis: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(Unicode(16), nullable=False, server_default=text("'open'"))
    # The secret part of the public apply link (/careers/<token>); unguessable, not the id.
    apply_token: Mapped[str] = mapped_column(Unicode(64), unique=True, nullable=False)


class JobApplicant(TimestampMixin, Base):
    __tablename__ = "job_applicants"
    __table_args__ = (
        CheckConstraint("status in ('new','shortlisted','rejected','hired')", name="status_valid"),
        UniqueConstraint("job_id", "email", name="uq_job_applicants_job_email"),
        Index("ix_job_applicants_job_score", "job_id", "score"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("recruiter_jobs.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Unicode(120), nullable=False)
    email: Mapped[str] = mapped_column(Unicode(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(Unicode(40))
    file_name: Mapped[str] = mapped_column(Unicode(255), nullable=False)
    file_key: Mapped[str] = mapped_column(Unicode(255), nullable=False)
    # The parsed resume (ResumeContent) and the rule-based match against the job.
    resume_content: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    match: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(Unicode(16), nullable=False, server_default=text("'new'"))
    notes: Mapped[str | None] = mapped_column(UnicodeText)
