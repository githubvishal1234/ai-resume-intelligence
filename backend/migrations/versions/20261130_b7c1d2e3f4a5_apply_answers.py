"""Apply Assist: answers a user reuses on application forms, kept on the user.

Revision ID: b7c1d2e3f4a5
Revises: a1b2c3d4e5f6
Create Date: 2026-11-30
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "b7c1d2e3f4a5"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("apply_answers", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "apply_answers")
