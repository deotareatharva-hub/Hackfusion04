import os

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.security.tokens import decode_token


security = HTTPBearer(auto_error=False)

STAFF_ROLES = {"department_admin", "officer", "system_admin"}


def _get_user_for_token_purpose(
    credentials: HTTPAuthorizationCredentials | None,
    db: Session,
    expected_purpose: str,
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication credentials are required.",
        )

    try:
        payload = decode_token(credentials.credentials, expected_purpose)
        user_id = int(payload.get("sub", ""))
    except (jwt.PyJWTError, ValueError, RuntimeError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired authentication token.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=401,
            detail="User not found or account disabled.",
        )

    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """Accept only full-access JWTs, never MFA-pending or setup tokens."""
    user = _get_user_for_token_purpose(credentials, db, "access")
    if user.role not in {"citizen", *STAFF_ROLES}:
        raise HTTPException(
            status_code=403,
            detail="This account role is not supported.",
        )
    return user


def get_mfa_setup_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """Resolve a staff account holding a short-lived MFA setup token."""
    user = _get_user_for_token_purpose(credentials, db, "mfa_setup")
    if user.role not in STAFF_ROLES:
        raise HTTPException(
            status_code=403,
            detail="MFA setup is available only for staff accounts.",
        )
    return user


def get_mfa_pending_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    """Resolve a staff account holding a short-lived MFA challenge token."""
    user = _get_user_for_token_purpose(credentials, db, "mfa_pending")
    if user.role not in STAFF_ROLES:
        raise HTTPException(
            status_code=403,
            detail="MFA verification is available only for staff accounts.",
        )
    return user
