"""Shared provenance checks for historical records used in production views and AI retrieval."""
from sqlalchemy import func


# Unknown/legacy origins are deliberately excluded. Add a value only when its
# source has been verified as real production data.
TRUSTED_ORIGIN_VALUES = frozenset({
    "live_production",
    "verified_real_import",
    "real_production",
    "production",
})


def is_verified_real_history_origin(value):
    """Return true only for an explicitly approved real-data origin value."""
    origin = str(value or "").strip().lower()
    return origin in TRUSTED_ORIGIN_VALUES


def verified_real_history_filter(column):
    """SQLAlchemy predicate to exclude synthetic/unverified rows before ranking."""
    return func.lower(column).in_(TRUSTED_ORIGIN_VALUES)
