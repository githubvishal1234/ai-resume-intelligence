"""Client-added requirements, and the submission details agencies send with a profile.

- recruiter_jobs.added_by_client: the client company added this requirement from its portal.
- job_applicants.current_ctc / expected_ctc / notice_period: free text the vendor records
  (for example "18 LPA", "30 days") and the client sees with the forwarded profile.

Revision ID: f3a4b5c6d7e8
Revises: e2f3a4b5c6d7
Create Date: 2026-12-03
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "f3a4b5c6d7e8"
down_revision = "e2f3a4b5c6d7"
branch_labels = None
depends_on = None

_DETAILS = ("current_ctc", "expected_ctc", "notice_period")


def upgrade() -> None:
    op.add_column(
        "recruiter_jobs",
        sa.Column("added_by_client", sa.Boolean(), nullable=False, server_default=sa.text("0")),
    )
    for column in _DETAILS:
        op.add_column("job_applicants", sa.Column(column, sa.Unicode(length=60), nullable=True))


def downgrade() -> None:
    for column in _DETAILS:
        op.drop_column("job_applicants", column)
    # The server default is a named default constraint in SQL Server.
    op.execute(
        "DECLARE @n sysname = (SELECT dc.name FROM sys.default_constraints dc JOIN sys.columns c "
        "ON c.default_object_id = dc.object_id WHERE dc.parent_object_id = OBJECT_ID('recruiter_jobs') "
        "AND c.name = 'added_by_client'); IF @n IS NOT NULL EXEC('ALTER TABLE recruiter_jobs DROP CONSTRAINT ' + @n)"
    )
    op.drop_column("recruiter_jobs", "added_by_client")
