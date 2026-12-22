"""Safe multi-factor matching of active grievances into shared incidents.

Automatic cross-citizen clustering requires GPS coordinates and a semantic
embedding, and is limited to the same official category, a 1 km radius, and
a rolling 72-hour window. Protected cases are never processed here.
"""
from __future__ import annotations

import math
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.ai.embeddings import EMBEDDING_MODEL, embed_text
from app.models.grievance import Grievance
from app.models.incident import Incident, IncidentEvent, IncidentGrievance

ACTIVE_INCIDENT_STATUSES = ("open", "investigating", "in_progress")
TIME_WINDOW_HOURS = 72
MAX_DISTANCE_METERS = 1000.0
MIN_SEMANTIC_SIMILARITY = 0.78


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    value = math.sin(dlat / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlon / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(value)))


def _cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(a * a for a in left))
    right_norm = math.sqrt(sum(b * b for b in right))
    if not left_norm or not right_norm:
        return 0.0
    return max(-1.0, min(1.0, dot / (left_norm * right_norm)))


def _safe_coordinates(latitude: float | None, longitude: float | None) -> bool:
    return (
        latitude is not None and longitude is not None
        and math.isfinite(latitude) and math.isfinite(longitude)
        and -90 <= latitude <= 90 and -180 <= longitude <= 180
    )


def cluster_grievance(db: Session, grievance: Grievance) -> dict:
    """Create or link an incident, without changing/deleting the grievance.

    Returns a small status object. Embedding/provider failures are deliberately
    non-blocking for the citizen's grievance submission.
    """
    if (
        grievance.requires_human_review
        or grievance.is_sensitive
        or grievance.identity_hiding
        or not grievance.category_code
        or not _safe_coordinates(grievance.latitude, grievance.longitude)
    ):
        return {"status": "skipped", "reason": "protected_or_missing_location"}

    text = " ".join((grievance.title or "", grievance.description or "")).strip()
    try:
        vector = embed_text(text, task_type="RETRIEVAL_DOCUMENT")
    except Exception:
        return {"status": "skipped", "reason": "embedding_unavailable"}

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
            Incident.embedding.isnot(None),
        )
        .order_by(Incident.last_reported_at.desc())
        .limit(100)
        .all()
    )

    best: tuple[Incident, float, float, float] | None = None
    for incident in candidates:
        distance = _haversine_meters(
            grievance.latitude, grievance.longitude,
            incident.latitude, incident.longitude,
        )
        if distance > MAX_DISTANCE_METERS:
            continue
        incident_time = incident.last_reported_at
        if incident_time.tzinfo is None:
            incident_time = incident_time.replace(tzinfo=timezone.utc)
        delta = abs((now - incident_time).total_seconds())
        if delta > TIME_WINDOW_HOURS * 3600:
            continue
        semantic = _cosine_similarity(vector, list(incident.embedding))
        if semantic < MIN_SEMANTIC_SIMILARITY:
            continue
        # Normalize spatial and temporal proximity for a transparent score.
        score = 0.70 * semantic + 0.20 * (1 - distance / MAX_DISTANCE_METERS) + 0.10 * (1 - delta / (TIME_WINDOW_HOURS * 3600))
        if best is None or score > best[3]:
            best = (incident, semantic, distance, score)

    if best:
        incident, semantic, distance, score = best
        prior_time = incident.last_reported_at
        if prior_time.tzinfo is None:
            prior_time = prior_time.replace(tzinfo=timezone.utc)
        time_delta = int(abs((now - prior_time).total_seconds()))
        link = IncidentGrievance(
            incident_id=incident.id,
            grievance_id=grievance.id,
            semantic_score=semantic,
            distance_meters=distance,
            time_delta_seconds=time_delta,
            match_score=score,
            match_method="semantic_geo_time",
            link_status="confirmed",
        )
        incident.last_reported_at = now
        db.add(link)
        db.add(IncidentEvent(
            incident_id=incident.id,
            event_type="grievance_linked",
            title="New related grievance reported",
            message=f"Grievance #{grievance.id} was linked to this incident. Its individual record remains available.",
            metadata_json=f'{{"grievance_id": {grievance.id}, "match_score": {score:.4f}}}',
        ))
        grievance.incident_embedding = vector
        grievance.incident_embedding_model = EMBEDDING_MODEL
        return {"status": "linked", "incident_id": incident.id, "match_score": round(score, 4)}

    incident = Incident(
        incident_code=f"INC-{uuid.uuid4().hex[:10].upper()}",
        title=grievance.title[:200],
        summary=grievance.description[:1000],
        category_code=grievance.category_code,
        department_id=grievance.department_id,
        status="open",
        latitude=grievance.latitude,
        longitude=grievance.longitude,
        location_label=grievance.location,
        embedding=vector,
        embedding_model=EMBEDDING_MODEL,
        first_reported_at=now,
        last_reported_at=now,
    )
    db.add(incident)
    db.flush()
    db.add(IncidentGrievance(
        incident_id=incident.id,
        grievance_id=grievance.id,
        semantic_score=1.0,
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
    grievance.incident_embedding = vector
    grievance.incident_embedding_model = EMBEDDING_MODEL
    return {"status": "created", "incident_id": incident.id}
