"""Deterministic, provider-independent incident clustering.

The grievance workflow must never depend on an external embedding API to create
an incident. Matching uses the official category, GPS proximity, report age,
and normalized lexical similarity. Sensitive and human-review cases are excluded.
"""
from __future__ import annotations

import math
import re
import uuid
from datetime import datetime, timedelta, timezone

from rapidfuzz import fuzz
from sqlalchemy.orm import Session

from app.models.grievance import Grievance
from app.models.incident import Incident, IncidentEvent, IncidentGrievance

ACTIVE_INCIDENT_STATUSES = ("open", "investigating", "in_progress")
TIME_WINDOW_HOURS = 72
MAX_DISTANCE_METERS = 1_000.0
MIN_TEXT_SIMILARITY = 62.0


def _safe_coordinates(latitude: float | None, longitude: float | None) -> bool:
    return (
        latitude is not None and longitude is not None
        and math.isfinite(latitude) and math.isfinite(longitude)
        and -90 <= latitude <= 90 and -180 <= longitude <= 180
    )


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dlat, dlon = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    value = math.sin(dlat / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlon / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(value)))


def _normalize_text(value: str | None) -> str:
    value = (value or "").lower()
    value = re.sub(r"[^\\w\\s]", " ", value, flags=re.UNICODE)
    return " ".join(value.split())


def _text_similarity(title: str, description: str, incident: Incident) -> float:
    incoming = _normalize_text(f"{title} {description}")
    existing = _normalize_text(f"{incident.title or ''} {incident.summary or ''}")
    if not incoming or not existing:
        return 0.0
    # Token-set catches reordered/repeated words; partial ratio handles short
    # titles embedded in longer descriptions. Both are deterministic/offline.
    return max(
        float(fuzz.token_set_ratio(incoming, existing)),
        float(fuzz.partial_token_set_ratio(incoming, existing)) * 0.92,
    )


def _aware_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def cluster_grievance(db: Session, grievance: Grievance) -> dict:
    """Create a new incident or link a grievance to a high-confidence incident.

    Returns created/linked/skipped. This function does not commit; the caller
    owns the surrounding transaction and can isolate it with a savepoint.
    """
    if (
        grievance.requires_human_review or grievance.is_sensitive
        or grievance.identity_hiding or not grievance.category_code
    ):
        return {"status": "skipped", "reason": "protected_or_missing_category"}

    if not _safe_coordinates(grievance.latitude, grievance.longitude):
        return {"status": "skipped", "reason": "missing_or_invalid_coordinates"}

    title = (grievance.title or "").strip()
    description = (grievance.description or "").strip()
    if not title or not description:
        return {"status": "skipped", "reason": "missing_grievance_text"}

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(hours=TIME_WINDOW_HOURS)
    candidates = (
        db.query(Incident)
        .filter(
            Incident.category_code == grievance.category_code,
            Incident.status.in_(ACTIVE_INCIDENT_STATUSES),
            Incident.last_reported_at >= cutoff,
            Incident.latitude.isnot(None),
            Incident.longitude.isnot(None),
        )
        .order_by(Incident.last_reported_at.desc())
        .limit(200)
        .all()
    )

    best = None
    for incident in candidates:
        distance = _haversine_meters(
            grievance.latitude, grievance.longitude,
            incident.latitude, incident.longitude,
        )
        if distance > MAX_DISTANCE_METERS:
            continue
        last_reported = _aware_utc(incident.last_reported_at)
        delta_seconds = max(0, int((now - last_reported).total_seconds()))
        if delta_seconds > TIME_WINDOW_HOURS * 3600:
            continue
        similarity = _text_similarity(title, description, incident)
        if similarity < MIN_TEXT_SIMILARITY:
            continue
        # A small proximity/time tie-breaker makes the best local candidate win.
        score = 0.80 * similarity + 0.12 * (1 - distance / MAX_DISTANCE_METERS) * 100 + 0.08 * (1 - delta_seconds / (TIME_WINDOW_HOURS * 3600)) * 100
        if best is None or score > best["score"]:
            best = {
                "incident": incident, "similarity": similarity,
                "distance": distance, "delta_seconds": delta_seconds,
                "score": score,
            }

    if best:
        incident = best["incident"]
        db.add(IncidentGrievance(
            incident_id=incident.id,
            grievance_id=grievance.id,
            semantic_score=None,
            distance_meters=round(best["distance"], 2),
            time_delta_seconds=best["delta_seconds"],
            match_score=round(best["score"] / 100, 4),
            match_method="lexical_geo_time",
            link_status="confirmed",
        ))
        incident.last_reported_at = now
        db.add(IncidentEvent(
            incident_id=incident.id,
            event_type="grievance_linked",
            title="New related grievance reported",
            message=f"Grievance #{grievance.id} was linked to this incident. Its individual record remains available.",
            metadata_json=(
                f'{{"grievance_id": {grievance.id}, '
                f'"text_similarity": {best["similarity"]:.2f}, '
                f'"distance_meters": {best["distance"]:.2f}}}'
            ),
        ))
        return {
            "status": "linked", "incident_id": incident.id,
            "match_score": round(best["score"] / 100, 4),
            "match_method": "lexical_geo_time",
        }

    incident = Incident(
        incident_code=f"INC-{uuid.uuid4().hex[:10].upper()}",
        title=title[:200],
        summary=description[:1000],
        category_code=grievance.category_code,
        department_id=grievance.department_id,
        status="open",
        latitude=grievance.latitude,
        longitude=grievance.longitude,
        location_label=grievance.location,
        embedding=None,
        embedding_model=None,
        first_reported_at=now,
        last_reported_at=now,
    )
    db.add(incident)
    db.flush()
    db.add(IncidentGrievance(
        incident_id=incident.id,
        grievance_id=grievance.id,
        semantic_score=None,
        distance_meters=0.0,
        time_delta_seconds=0,
        match_score=1.0,
        match_method="new_incident",
        link_status="confirmed",
    ))
    db.add(IncidentEvent(
        incident_id=incident.id,
        event_type="incident_created",
        title="Incident created",
        message=f"Incident created from grievance #{grievance.id}.",
        metadata_json=f'{{"grievance_id": {grievance.id}}}',
    ))
    return {"status": "created", "incident_id": incident.id, "match_method": "new_incident"}
