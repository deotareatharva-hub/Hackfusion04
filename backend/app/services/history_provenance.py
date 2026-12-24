"""Shared provenance checks for historical records used in production views and AI retrieval."""
from sqlalchemy import and_, or_


TRUSTED_ORIGIN_MARKERS = ("real", "live", "production", "verified")
BLOCKED_ORIGIN_MARKERS = ("synthetic", "demo", "mock", "fixture", "sample", "seed")


def is_verified_real_history_origin(value):
    """Return true only when a record explicitly identifies a real source."""
    origin = str(value or "").strip().lower()
    if not origin:
        return False
    return (
        any(marker in origin for marker in TRUSTED_ORIGIN_MARKERS)
        and not any(marker in origin for marker in BLOCKED_ORIGIN_MARKERS)
    )


def verified_real_history_filter(column):
    """SQLAlchemy predicate so unverified rows are excluded before ranking/limits."""
    trusted = or_(*(column.ilike(f"%{marker}%") for marker in TRUSTED_ORIGIN_MARKERS))
    blocked = tuple(~column.ilike(f"%{marker}%") for marker in BLOCKED_ORIGIN_MARKERS)
    return and_(column.isnot(None), trusted, *blocked)
