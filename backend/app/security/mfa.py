"""TOTP MFA helpers with encrypted-at-rest secrets."""

import os

import pyotp
from cryptography.fernet import Fernet, InvalidToken


ISSUER_NAME = "GrievSathi"


def _fernet() -> Fernet:
    key = os.getenv("MFA_ENCRYPTION_KEY")
    if not key:
        raise RuntimeError("MFA_ENCRYPTION_KEY is not configured.")
    try:
        return Fernet(key.encode("utf-8"))
    except (TypeError, ValueError) as exc:
        raise RuntimeError("MFA_ENCRYPTION_KEY is invalid.") from exc


def generate_totp_secret() -> str:
    """Create a new per-user TOTP secret."""
    return pyotp.random_base32()


def encrypt_totp_secret(secret: str) -> str:
    """Encrypt a TOTP secret before it is stored in the database."""
    return _fernet().encrypt(secret.encode("utf-8")).decode("utf-8")


def decrypt_totp_secret(ciphertext: str) -> str:
    """Decrypt a stored TOTP secret for verification."""
    try:
        return _fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise RuntimeError("Stored MFA secret could not be decrypted.") from exc


def build_provisioning_uri(secret: str, email: str) -> str:
    """Build the URI used by an authenticator app QR code."""
    return pyotp.TOTP(secret).provisioning_uri(
        name=email,
        issuer_name=ISSUER_NAME,
    )


def verify_totp_code(secret: str, code: str) -> bool:
    """Verify a six-digit TOTP code with a small clock-skew allowance."""
    if not isinstance(code, str) or not (code.isdigit() and len(code) == 6):
        return False
    return pyotp.TOTP(secret).verify(code, valid_window=1)
