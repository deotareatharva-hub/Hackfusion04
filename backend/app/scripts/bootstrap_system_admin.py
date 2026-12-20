"""Create the initial system administrator from one-time Render environment values.

Run once after the Phase 1 schema migration. Remove the BOOTSTRAP_ADMIN_*
environment values from Render after successful bootstrap.
"""

import os
import sys

from sqlalchemy.orm import Session

from app.database import SessionLocal
import app.models  # noqa: F401 - register all SQLAlchemy models
from app.models.role_profiles import SystemAdmin
from app.models.user import User
from app.security.passwords import hash_password


def bootstrap_system_admin(db: Session) -> None:
    email = os.getenv("BOOTSTRAP_ADMIN_EMAIL", "").strip().lower()
    full_name = os.getenv("BOOTSTRAP_ADMIN_NAME", "").strip()
    password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")

    if not email or not full_name or not password:
        raise RuntimeError(
            "Set BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and "
            "BOOTSTRAP_ADMIN_PASSWORD before running this script."
        )

    existing = db.query(User).filter(User.email == email).first()

    if existing:
        if existing.role != "system_admin":
            raise RuntimeError(
                "The bootstrap email already belongs to a non-system-admin account. "
                "Resolve the account explicitly before bootstrapping."
            )
        if not existing.hashed_password:
            existing.hashed_password = hash_password(password)
        existing.is_active = True
        user = existing
    else:
        user = User(
            full_name=full_name,
            email=email,
            hashed_password=hash_password(password),
            role="system_admin",
            department_id=None,
            google_sub=None,
            is_active=True,
        )
        db.add(user)
        db.flush()

    profile = db.query(SystemAdmin).filter(
        SystemAdmin.user_id == user.id
    ).first()
    if not profile:
        db.add(SystemAdmin(user_id=user.id))

    db.commit()
    print("Initial system administrator is ready.")
    print("MFA enrollment is required at first staff login.")


def main() -> int:
    db = SessionLocal()
    try:
        bootstrap_system_admin(db)
        return 0
    except Exception as exc:
        db.rollback()
        print(f"System administrator bootstrap failed: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
