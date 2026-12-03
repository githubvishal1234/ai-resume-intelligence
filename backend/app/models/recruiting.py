"""Staffing vendors (recruiter accounts), their client companies, talent pool and pipeline.

A vendor posts requirements for its clients. Candidates come from the vendor's talent pool
(resumes the vendor uploaded, or anyone who applied through a requirement's public link). The
vendor records each candidate's consent before forwarding them; the client company's own
users see only what was forwarded to them, without contact details. Job seekers' own resumes
in the main app are never part of this.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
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

PIPELINE_STATUSES = ("new", "contacted", "interested", "not_interested", "forwarded", "rejected")
CLIENT_STATUSES = ("pending", "interview", "selected", "rejected")
PRIORITIES = ("low", "normal", "high", "urgent")
ACTIVITY_KINDS = ("call", "email", "message", "meeting", "note", "event")


class Client(TimestampMixin, Base):
    """A vendor's client company. Its staff join through the invite link (users.client_id)."""

    __tablename__ = "clients"
    __table_args__ = (Index("ix_clients_vendor_created", "vendor_id", "created_at"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Unicode(200), nullable=False)
    invite_token: Mapped[str] = mapped_column(Unicode(64), unique=True, nullable=False)


class RecruiterJob(TimestampMixin, Base):
    """A requirement: the client's job description, posted by the vendor."""

    __tablename__ = "recruiter_jobs"
    __table_args__ = (
        CheckConstraint("status in ('open','closed')", name="status_valid"),
        CheckConstraint("priority in ('low','normal','high','urgent')", name="priority_valid"),
        CheckConstraint("openings is null or openings > 0", name="openings_positive"),
        Index("ix_recruiter_jobs_owner_created", "owner_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # NO ACTION (see the migration): cleared in code before a client is deleted.
    client_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("clients.id"))
    title: Mapped[str] = mapped_column(Unicode(200), nullable=False)
    company: Mapped[str] = mapped_column(Unicode(200), nullable=False)
    location: Mapped[str | None] = mapped_column(Unicode(200))
    description: Mapped[str] = mapped_column(UnicodeText, nullable=False)
    # The job analyzer's output (requirements, skills, facts), used to score candidates.
    analysis: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    status: Mapped[str] = mapped_column(Unicode(16), nullable=False, server_default=text("'open'"))
    # The secret part of the public apply link (/careers/<token>); unguessable, not the id.
    apply_token: Mapped[str] = mapped_column(Unicode(64), unique=True, nullable=False)
    # The client company added it from its own portal (the vendor did not paste it in).
    added_by_client: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("0"))
    openings: Mapped[int | None] = mapped_column(Integer)
    deadline: Mapped[date | None] = mapped_column(Date)
    priority: Mapped[str] = mapped_column(
        Unicode(16), nullable=False, server_default=text("'normal'")
    )


class PoolCandidate(TimestampMixin, Base):
    """A resume the vendor holds: uploaded by the vendor, or from someone who applied."""

    __tablename__ = "pool_candidates"
    __table_args__ = (
        CheckConstraint("source in ('upload','applied')", name="source_valid"),
        Index("ix_pool_candidates_vendor_created", "vendor_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(Unicode(120), nullable=False)
    email: Mapped[str | None] = mapped_column(Unicode(320))
    phone: Mapped[str | None] = mapped_column(Unicode(40))
    file_name: Mapped[str] = mapped_column(Unicode(255), nullable=False)
    file_key: Mapped[str] = mapped_column(Unicode(255), nullable=False)
    resume_content: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    source: Mapped[str] = mapped_column(
        Unicode(16), nullable=False, server_default=text("'upload'")
    )


class JobApplicant(TimestampMixin, Base):
    """One person in a requirement's pipeline, with a snapshot of their resume and match."""

    __tablename__ = "job_applicants"
    __table_args__ = (
        CheckConstraint(
            "status in ('new','contacted','interested','not_interested','forwarded','rejected')",
            name="status_valid",
        ),
        CheckConstraint("source in ('applied','pool')", name="source_valid"),
        CheckConstraint(
            "client_status is null"
            " or client_status in ('pending','interview','selected','rejected')",
            name="client_status_valid",
        ),
        UniqueConstraint("job_id", "email", name="uq_job_applicants_job_email"),
        Index("ix_job_applicants_job_score", "job_id", "score"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("recruiter_jobs.id", ondelete="CASCADE"), nullable=False
    )
    # NO ACTION (see the migration): cleared in code before a pool candidate is deleted.
    pool_candidate_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("pool_candidates.id")
    )
    source: Mapped[str] = mapped_column(
        Unicode(16), nullable=False, server_default=text("'applied'")
    )
    name: Mapped[str] = mapped_column(Unicode(120), nullable=False)
    email: Mapped[str] = mapped_column(Unicode(320), nullable=False)
    phone: Mapped[str | None] = mapped_column(Unicode(40))
    file_name: Mapped[str] = mapped_column(Unicode(255), nullable=False)
    file_key: Mapped[str] = mapped_column(Unicode(255), nullable=False)
    # The parsed resume (ResumeContent) and the rule-based match against the requirement.
    resume_content: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    match: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(Unicode(16), nullable=False, server_default=text("'new'"))
    notes: Mapped[str | None] = mapped_column(UnicodeText)
    # The candidate agreed to be put forward to this client (recorded by the vendor).
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consent_note: Mapped[str | None] = mapped_column(Unicode(500))
    forwarded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    client_status: Mapped[str | None] = mapped_column(Unicode(16))
    client_feedback: Mapped[str | None] = mapped_column(UnicodeText)
    # What agencies send with a profile; free text such as "18 LPA" or "30 days".
    current_ctc: Mapped[str | None] = mapped_column(Unicode(60))
    expected_ctc: Mapped[str | None] = mapped_column(Unicode(60))
    notice_period: Mapped[str | None] = mapped_column(Unicode(60))
    # The next interview, set by the vendor or the client.
    interview_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    interview_round: Mapped[str | None] = mapped_column(Unicode(60))
    interview_note: Mapped[str | None] = mapped_column(Unicode(300))


class ApplicantActivity(TimestampMixin, Base):
    """The contact history on a candidate: what the team logged, and events the app recorded.

    The author is kept as a name, not a user link: history outlives a removed colleague.
    """

    __tablename__ = "applicant_activities"
    __table_args__ = (
        CheckConstraint(
            "kind in ('call','email','message','meeting','note','event')", name="kind_valid"
        ),
        Index("ix_applicant_activities_applicant_created", "applicant_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    applicant_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("job_applicants.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(Unicode(16), nullable=False)
    text: Mapped[str] = mapped_column(Unicode(1000), nullable=False)
    author: Mapped[str] = mapped_column(Unicode(120), nullable=False)
