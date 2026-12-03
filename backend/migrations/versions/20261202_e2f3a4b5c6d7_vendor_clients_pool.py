"""Staffing vendors: client companies with their own logins, a talent pool, and a pipeline.

- clients: a vendor's client companies; client staff sign in as users with account_type
  'client' and users.client_id set (joined through the client's invite link).
- recruiter_jobs.client_id: the client a requirement is for.
- pool_candidates: resumes the vendor holds (uploaded, or from anyone who applied).
- job_applicants become the pipeline: where each person came from, the candidate's recorded
  consent, when they were forwarded, and the client's decision and feedback.

SQL Server rejects a second cascade path to the same table, so users.client_id,
recruiter_jobs.client_id and job_applicants.pool_candidate_id are NO ACTION; the app
clears them before deleting (app/recruiting/service.py, AccountService.erase).

Revision ID: e2f3a4b5c6d7
Revises: d1e2f3a4b5c6
Create Date: 2026-12-02
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "e2f3a4b5c6d7"
down_revision = "d1e2f3a4b5c6"
branch_labels = None
depends_on = None

_NOW = sa.text("SYSDATETIMEOFFSET()")
_PIPELINE = "status in ('new','contacted','interested','not_interested','forwarded','rejected')"


def upgrade() -> None:
    op.create_table(
        "clients",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Unicode(length=200), nullable=False),
        sa.Column("invite_token", sa.Unicode(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.ForeignKeyConstraint(
            ["vendor_id"], ["users.id"], name=op.f("fk_clients_vendor_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_clients")),
        sa.UniqueConstraint("invite_token", name=op.f("uq_clients_invite_token")),
    )
    op.create_index("ix_clients_vendor_created", "clients", ["vendor_id", "created_at"])

    op.drop_constraint(op.f("ck_users_account_type_valid"), "users", type_="check")
    op.create_check_constraint(
        op.f("ck_users_account_type_valid"),
        "users",
        "account_type in ('candidate','recruiter','client')",
    )
    op.add_column("users", sa.Column("client_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_users_client_id_clients"), "users", "clients", ["client_id"], ["id"]
    )

    op.add_column("recruiter_jobs", sa.Column("client_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_recruiter_jobs_client_id_clients"), "recruiter_jobs", "clients", ["client_id"], ["id"]
    )

    op.create_table(
        "pool_candidates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Unicode(length=120), nullable=False),
        sa.Column("email", sa.Unicode(length=320), nullable=True),
        sa.Column("phone", sa.Unicode(length=40), nullable=True),
        sa.Column("file_name", sa.Unicode(length=255), nullable=False),
        sa.Column("file_key", sa.Unicode(length=255), nullable=False),
        sa.Column("resume_content", sa.JSON(), nullable=False),
        sa.Column("source", sa.Unicode(length=16), server_default=sa.text("'upload'"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=_NOW, nullable=False),
        sa.CheckConstraint("source in ('upload','applied')", name=op.f("ck_pool_candidates_source_valid")),
        sa.ForeignKeyConstraint(
            ["vendor_id"], ["users.id"], name=op.f("fk_pool_candidates_vendor_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pool_candidates")),
    )
    op.create_index("ix_pool_candidates_vendor_created", "pool_candidates", ["vendor_id", "created_at"])

    # The applicant list becomes the requirement's pipeline.
    op.execute("UPDATE job_applicants SET status = 'contacted' WHERE status = 'shortlisted'")
    op.execute("UPDATE job_applicants SET status = 'interested' WHERE status = 'hired'")
    op.drop_constraint(op.f("ck_job_applicants_status_valid"), "job_applicants", type_="check")
    op.create_check_constraint(op.f("ck_job_applicants_status_valid"), "job_applicants", _PIPELINE)
    op.add_column(
        "job_applicants",
        sa.Column("source", sa.Unicode(length=16), server_default=sa.text("'applied'"), nullable=False),
    )
    op.add_column("job_applicants", sa.Column("pool_candidate_id", sa.Uuid(), nullable=True))
    op.add_column("job_applicants", sa.Column("consent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("job_applicants", sa.Column("consent_note", sa.Unicode(length=500), nullable=True))
    op.add_column("job_applicants", sa.Column("forwarded_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("job_applicants", sa.Column("client_status", sa.Unicode(length=16), nullable=True))
    op.add_column("job_applicants", sa.Column("client_feedback", sa.UnicodeText(), nullable=True))
    op.create_check_constraint(
        op.f("ck_job_applicants_source_valid"), "job_applicants", "source in ('applied','pool')"
    )
    op.create_check_constraint(
        op.f("ck_job_applicants_client_status_valid"),
        "job_applicants",
        "client_status is null or client_status in ('pending','interview','selected','rejected')",
    )
    op.create_foreign_key(
        op.f("fk_job_applicants_pool_candidate_id_pool_candidates"),
        "job_applicants",
        "pool_candidates",
        ["pool_candidate_id"],
        ["id"],
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("fk_job_applicants_pool_candidate_id_pool_candidates"), "job_applicants", type_="foreignkey"
    )
    op.drop_constraint(op.f("ck_job_applicants_client_status_valid"), "job_applicants", type_="check")
    op.drop_constraint(op.f("ck_job_applicants_source_valid"), "job_applicants", type_="check")
    for column in ("client_feedback", "client_status", "forwarded_at", "consent_note", "consent_at", "pool_candidate_id"):
        op.drop_column("job_applicants", column)
    # The server default on `source` is a named default constraint in SQL Server.
    op.execute(
        "DECLARE @n sysname = (SELECT dc.name FROM sys.default_constraints dc JOIN sys.columns c "
        "ON c.default_object_id = dc.object_id WHERE dc.parent_object_id = OBJECT_ID('job_applicants') "
        "AND c.name = 'source'); IF @n IS NOT NULL EXEC('ALTER TABLE job_applicants DROP CONSTRAINT ' + @n)"
    )
    op.drop_column("job_applicants", "source")
    op.drop_constraint(op.f("ck_job_applicants_status_valid"), "job_applicants", type_="check")
    op.execute("UPDATE job_applicants SET status = 'new' WHERE status NOT IN ('new','rejected')")
    op.create_check_constraint(
        op.f("ck_job_applicants_status_valid"),
        "job_applicants",
        "status in ('new','shortlisted','rejected','hired')",
    )
    op.drop_index("ix_pool_candidates_vendor_created", table_name="pool_candidates")
    op.drop_table("pool_candidates")
    op.drop_constraint(op.f("fk_recruiter_jobs_client_id_clients"), "recruiter_jobs", type_="foreignkey")
    op.drop_column("recruiter_jobs", "client_id")
    op.drop_constraint(op.f("fk_users_client_id_clients"), "users", type_="foreignkey")
    op.drop_column("users", "client_id")
    op.drop_constraint(op.f("ck_users_account_type_valid"), "users", type_="check")
    op.create_check_constraint(
        op.f("ck_users_account_type_valid"), "users", "account_type in ('candidate','recruiter')"
    )
    op.drop_index("ix_clients_vendor_created", table_name="clients")
    op.drop_table("clients")
