"""Agency teams, contact history, interviews and requirement details.

- users.team_owner_id: a recruiter who works in another recruiter's agency (that account
  holds the clients, requirements and pool). NO ACTION: SQL Server refuses cascades on a
  self-reference, so the app detaches members before deleting the owner.
- users.team_invite_token: the agency's team invite link (unique when set).
- recruiter_jobs: openings, deadline and priority.
- job_applicants: the next interview (when, which round, how or where).
- applicant_activities: calls, emails, messages, meetings and notes on a candidate, plus
  events the app records (status, consent, forwarding, the client's decision).

Revision ID: a4b5c6d7e8f9
Revises: f3a4b5c6d7e8
Create Date: 2026-12-03
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "a4b5c6d7e8f9"
down_revision = "f3a4b5c6d7e8"
branch_labels = None
depends_on = None

_NOW = sa.text("SYSDATETIMEOFFSET()")
_INTERVIEW = ("interview_at", "interview_round", "interview_note")


def _drop_default(table: str, column: str) -> None:
    op.execute(
        "DECLARE @n sysname = (SELECT dc.name FROM sys.default_constraints dc JOIN sys.columns c "
        f"ON c.default_object_id = dc.object_id WHERE dc.parent_object_id = OBJECT_ID('{table}') "
        f"AND c.name = '{column}'); IF @n IS NOT NULL EXEC('ALTER TABLE {table} DROP CONSTRAINT ' + @n)"
    )


def upgrade() -> None:
    op.add_column("users", sa.Column("team_owner_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(op.f("fk_users_team_owner_id_users"), "users", "users", ["team_owner_id"], ["id"])
    op.add_column("users", sa.Column("team_invite_token", sa.Unicode(length=64), nullable=True))
    op.create_index(
        "uq_users_team_invite_token",
        "users",
        ["team_invite_token"],
        unique=True,
        mssql_where=sa.text("team_invite_token IS NOT NULL"),
    )

    op.add_column("recruiter_jobs", sa.Column("openings", sa.Integer(), nullable=True))
    op.add_column("recruiter_jobs", sa.Column("deadline", sa.Date(), nullable=True))
    op.add_column(
        "recruiter_jobs",
        sa.Column("priority", sa.Unicode(length=16), server_default=sa.text("'normal'"), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_recruiter_jobs_priority_valid"),
        "recruiter_jobs",
        "priority in ('low','normal','high','urgent')",
    )
    op.create_check_constraint(
        op.f("ck_recruiter_jobs_openings_positive"), "recruiter_jobs", "openings is null or openings > 0"
    )

    op.add_column("job_applicants", sa.Column("interview_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("job_applicants", sa.Column("interview_round", sa.Unicode(length=60), nullable=True))
    op.add_column("job_applicants", sa.Column("interview_note", sa.Unicode(length=300), nullable=True))

    op.create_table(
        "applicant_activities",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("applicant_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Unicode(length=16), nullable=False),
        sa.Column("text", sa.Unicode(length=1000), nullable=False),
        sa.Column("author", sa.Unicode(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.CheckConstraint(
            "kind in ('call','email','message','meeting','note','event')",
            name=op.f("ck_applicant_activities_kind_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["applicant_id"],
            ["job_applicants.id"],
            name=op.f("fk_applicant_activities_applicant_id_job_applicants"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_applicant_activities")),
    )
    op.create_index(
        "ix_applicant_activities_applicant_created",
        "applicant_activities",
        ["applicant_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_applicant_activities_applicant_created", table_name="applicant_activities")
    op.drop_table("applicant_activities")
    for column in _INTERVIEW:
        op.drop_column("job_applicants", column)
    op.drop_constraint(op.f("ck_recruiter_jobs_openings_positive"), "recruiter_jobs", type_="check")
    op.drop_constraint(op.f("ck_recruiter_jobs_priority_valid"), "recruiter_jobs", type_="check")
    _drop_default("recruiter_jobs", "priority")
    for column in ("priority", "deadline", "openings"):
        op.drop_column("recruiter_jobs", column)
    op.drop_index("uq_users_team_invite_token", table_name="users")
    op.drop_column("users", "team_invite_token")
    op.drop_constraint(op.f("fk_users_team_owner_id_users"), "users", type_="foreignkey")
    op.drop_column("users", "team_owner_id")
