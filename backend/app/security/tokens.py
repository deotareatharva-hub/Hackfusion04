"""Purpose-scoped JWT helpers used by login and MFA flows."""

import os
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt


ALGORITHM = "HS256"


def _jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET_KEY")
    if not secret or len(secret.encode("utf-8")) < 32:
        raise RuntimeError("JWT_SECRET_KEY must be configured with at least 32 bytes.")
    return secret


def create_token(
    *,
    user_id: int,
    email: str,
    role: str,
    purpose: str,
    expires_in: timedelta,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "role": role,
        "purpose": purpose,
        "iat": now,
        "exp": now + expires_in,
    }
    return jwt.encode(payload, _jwt_secret(), algorithm=ALGORITHM)


def decode_token(token: str, expected_purpose: str) -> dict[str, Any]:
    payload = jwt.decode(
        token,
        _jwt_secret(),
        algorithms=[ALGORITHM],
        options={"require": ["exp", "iat", "sub", "purpose"]},
    )
    if payload.get("purpose") != expected_purpose:
        raise jwt.InvalidTokenError("Token purpose is not valid for this action.")
    return payload
