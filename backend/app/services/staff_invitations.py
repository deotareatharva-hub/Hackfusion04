"""Shared helpers for secure staff activation links."""

import os
from urllib.parse import urlencode, urlsplit, urlunsplit


def build_staff_invitation_url(raw_token: str) -> str:
    """Build an HTTPS invitation URL with the bearer token in its fragment."""
    base_url = os.getenv("STAFF_INVITATION_BASE_URL", "").strip()
    if not base_url:
        raise RuntimeError("STAFF_INVITATION_BASE_URL is not configured.")

    parsed = urlsplit(base_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise RuntimeError("STAFF_INVITATION_BASE_URL must be an absolute HTTPS frontend URL.")

    clean_base = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, parsed.query, ""))
    return f"{clean_base}#{urlencode({'token': raw_token})}"
