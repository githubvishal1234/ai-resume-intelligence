"""Platform admin: an admin flag on users, and a log of paid job-search calls.

Revision ID: c8d9e0f1a2b3
Revises: b7c1d2e3f4a5
Create Date: 2026-12-01
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "c8d9e0f1a2b3"
down_revision = "b7c1d2e3f4a5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("is_admin", sa.Boolean(), nullable=False, server_default=sa.text("0")),
    )
    op.create_table(
        "job_search_usage",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("sysdatetimeoffset()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["users.id"],
            name=op.f("fk_job_search_usage_owner_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_job_search_usage")),
    )
    op.create_index(
        "ix_job_search_usage_owner_created", "job_search_usage", ["owner_id", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_job_search_usage_owner_created", table_name="job_search_usage")
    op.drop_table("job_search_usage")
    op.drop_column("users", "is_admin")
