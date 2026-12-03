"""Make a user a platform admin, or take it away. There is no screen for this on purpose.

Run from backend/ on the server:
    python -m app.admin.grant someone@example.com
    python -m app.admin.grant someone@example.com --revoke
The user signs out and in again to see the Admin menu. The change is audited.
"""

from __future__ import annotations

import argparse
import sys

from sqlalchemy import select

from app.auth.repository import AuditRepository
from app.db.session import get_sessionmaker
from app.models import User


def set_admin(email: str, admin: bool) -> str:
    with get_sessionmaker()() as db:
        user = db.scalar(select(User).where(User.email == email.strip().lower()))
        if user is None:
            return f"No account uses {email}."
        user.is_admin = admin
        AuditRepository(db).record(
            action="admin.granted" if admin else "admin.revoked",
            outcome="success",
            actor_user_id=None,
            request_id=None,
            resource_type="user",
            resource_id=str(user.id),
        )
        db.commit()
        return f"{user.email} is {'now' if admin else 'no longer'} an admin."


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Grant or revoke platform admin.")
    parser.add_argument("email")
    parser.add_argument("--revoke", action="store_true", help="take admin away")
    args = parser.parse_args(argv)
    message = set_admin(args.email, not args.revoke)
    print(message)
    if message.startswith("No account"):
        sys.exit(1)


if __name__ == "__main__":
    main()
