"""Argon2id password hashing helpers."""

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError


_password_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=2,
)


def hash_password(password: str) -> str:
    """Hash a password using Argon2id."""
    if not isinstance(password, str) or len(password) < 12:
        raise ValueError("Password must contain at least 12 characters.")
    if len(password) > 1024:
        raise ValueError("Password is too long.")
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """Verify a password without leaking whether an account exists."""
    if not password_hash or not isinstance(password, str):
        return False

    try:
        return _password_hasher.verify(password_hash, password)
    except VerificationError:
        return False


def password_hash_needs_upgrade(password_hash: str) -> bool:
    """Check whether an existing Argon2 hash should be rehashed."""
    try:
        return _password_hasher.check_needs_rehash(password_hash)
    except VerificationError:
        return False
