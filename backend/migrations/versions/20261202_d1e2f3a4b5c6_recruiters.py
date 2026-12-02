"""Recruiters: an account type on users, job postings, and applicants from a posting's link.

Revision ID: d1e2f3a4b5c6
Revises: c8d9e0f1a2b3
Create Date: 2026-12-02
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "d1e2f3a4b5c6"
down_revision = "c8d9e0f1a2b3"
branch_labels = None
depends_on = None

_NOW = sa.text("SYSDATETIMEOFFSET()")


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "account_type", sa.Unicode(length=16), server_default=sa.text("'candidate'"), nullable=False
        ),
    )
    op.add_column("users", sa.Column("company_name", sa.Unicode(length=200), nullable=True))
    op.create_check_constraint(
        op.f("ck_users_account_type_valid"), "users", "account_type in ('candidate','recruiter')"
    )

    op.create_table(
        "recruiter_jobs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.Unicode(length=200), nullable=False),
        sa.Column("company", sa.Unicode(length=200), nullable=False),
        sa.Column("location", sa.Unicode(length=200), nullable=True),
        sa.Column("description", sa.UnicodeText(), nullable=False),
        sa.Column("analysis", sa.JSON(), nullable=False),
        sa.Column("status", sa.Unicode(length=16), server_default=sa.text("'open'"), nullable=False),
        sa.Column("apply_token", sa.Unicode(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.CheckConstraint("status in ('open','closed')", name=op.f("ck_recruiter_jobs_status_valid")),
        sa.ForeignKeyConstraint(
            ["owner_id"], ["users.id"], name=op.f("fk_recruiter_jobs_owner_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_recruiter_jobs")),
        sa.UniqueConstraint("apply_token", name=op.f("uq_recruiter_jobs_apply_token")),
    )
    op.create_index("ix_recruiter_jobs_owner_created", "recruiter_jobs", ["owner_id", "created_at"])

    op.create_table(
        "job_applicants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Unicode(length=120), nullable=False),
        sa.Column("email", sa.Unicode(length=320), nullable=False),
        sa.Column("phone", sa.Unicode(length=40), nullable=True),
        sa.Column("file_name", sa.Unicode(length=255), nullable=False),
        sa.Column("file_key", sa.Unicode(length=255), nullable=False),
        sa.Column("resume_content", sa.JSON(), nullable=False),
        sa.Column("match", sa.JSON(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("status", sa.Unicode(length=16), server_default=sa.text("'new'"), nullable=False),
        sa.Column("notes", sa.UnicodeText(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.CheckConstraint(
            "status in ('new','shortlisted','rejected','hired')",
            name=op.f("ck_job_applicants_status_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["job_id"],
            ["recruiter_jobs.id"],
            name=op.f("fk_job_applicants_job_id_recruiter_jobs"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_job_applicants")),
        sa.UniqueConstraint("job_id", "email", name="uq_job_applicants_job_email"),
    )
    op.create_index("ix_job_applicants_job_score", "job_applicants", ["job_id", "score"])


def downgrade() -> None:
    op.drop_index("ix_job_applicants_job_score", table_name="job_applicants")
    op.drop_table("job_applicants")
    op.drop_index("ix_recruiter_jobs_owner_created", table_name="recruiter_jobs")
    op.drop_table("recruiter_jobs")
    op.drop_constraint(op.f("ck_users_account_type_valid"), "users", type_="check")
    op.drop_column("users", "company_name")
    op.drop_column("users", "account_type")
