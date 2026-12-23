"""Semantic, geographic and temporal incident clustering.

A grievance is always persisted as its own record. This service only links that
record to a shared incident; it never merges or deletes citizen grievances.
Provider failures are returned to the caller so the grievance workflow can
persist the complaint and expose the skipped clustering result.
"""
from __future__ import annotations

import json
import logging
import math
import uuid
from datetime import datetime, timedelta, timezone

from app.ai.embeddings import EMBEDDING_MODEL, embed_text, embed_texts
from app.models.grievance import Grievance
from app.models.incident import Incident, IncidentEvent, IncidentGrievance
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

ACTIVE_INCIDENT_STATUSES = ("open", "investigating", "in_progress")
TIME_WINDOW_HOURS = 72
MAX_DISTANCE_METERS = 1_000.0
MIN_SEMANTIC_SIMILARITY = 0.78
MAX_CANDIDATES = 50
VECTOR_DIMENSIONS = 768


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


def _cosine_similarity(left: list[float], right: list[float]) -> float:
    if not left or len(left) != len(right):
        return 0.0
    dot = sum(a * b for a, b in zip(left, right))
    left_norm = math.sqrt(sum(value * value for value in left))
    right_norm = math.sqrt(sum(value * value for value in right))
    if left_norm == 0 or right_norm == 0:
        return 0.0
    return max(-1.0, min(1.0, dot / (left_norm * right_norm)))


def _grievance_text(title: str | None, description: str | None) -> str:
    return "\n".join(part.strip() for part in (title or "", description or "") if part and part.strip())


def _aware_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _valid_vector(value) -> list[float] | None:
    if value is None:
        return None
    try:
        vector = [float(item) for item in value]
    except (TypeError, ValueError):
        return None
    if len(vector) != VECTOR_DIMENSIONS or not all(math.isfinite(item) for item in vector):
        return None
    return vector


def _skip(reason: str, *, retryable: bool = False) -> dict:
    return {"status": "skipped", "reason": reason, "retryable": retryable}


def cluster_grievance(db: Session, grievance: Grievance) -> dict:
    """Create a root incident or link this individual grievance to one.

    Requires the same official category, a valid GPS position, an active
    incident within 1 km and 72 hours, and semantic cosine similarity >= 0.78.
    Existing legacy incidents are lazily embedded before they are compared.
    The caller owns the transaction and should isolate this function with a
    savepoint so a clustering error never rolls back grievance submission.
    """
    if (
        grievance.requires_human_review or grievance.is_sensitive
        or grievance.identity_hiding or not grievance.category_code
    ):
        return _skip("protected_or_missing_category")

    if not _safe_coordinates(grievance.latitude, grievance.longitude):
        return _skip("missing_or_invalid_coordinates")

    text = _grievance_text(grievance.title, grievance.description)
    if len(text) < 10:
        return _skip("missing_grievance_text")

    # Embedding availability is deliberately not a prerequisite for accepting
    # a grievance. It is a prerequisite only for semantic grouping.
    try:
        grievance_vector = embed_text(text, task_type="RETRIEVAL_DOCUMENT")
        if len(grievance_vector) != VECTOR_DIMENSIONS:
            raise ValueError("Unexpected incident embedding dimensions.")
    except Exception:
        logger.exception("Incident embedding unavailable for grievance_id=%s", grievance.id)
        return _skip("embedding_unavailable", retryable=True)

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

    nearby = []
    for incident in candidates:
        if not _safe_coordinates(incident.latitude, incident.longitude):
            continue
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
        nearby.append((incident, distance, delta_seconds))

    # Keep the most recently active nearby candidates to cap embedding API
    # usage and latency. A failed legacy backfill is visible, never a false
    # "no duplicate found" result.
    nearby = nearby[:MAX_CANDIDATES]
    missing_embeddings = [
        incident for incident, _, _ in nearby
        if _valid_vector(incident.embedding) is None
        or incident.embedding_model != EMBEDDING_MODEL
    ]
    if missing_embeddings:
        try:
            vectors = embed_texts(
                [_grievance_text(item.title, item.summary) for item in missing_embeddings],
                task_type="RETRIEVAL_DOCUMENT",
            )
            if len(vectors) != len(missing_embeddings):
                raise ValueError("Unexpected legacy incident embedding count.")
            for incident, vector in zip(missing_embeddings, vectors):
                if len(vector) != VECTOR_DIMENSIONS:
                    raise ValueError("Unexpected legacy incident embedding dimensions.")
                incident.embedding = vector
                incident.embedding_model = EMBEDDING_MODEL
        except Exception:
            logger.exception(
                "Legacy incident embedding backfill failed for grievance_id=%s",
                grievance.id,
            )
            return _skip("candidate_embedding_unavailable", retryable=True)

    best = None
    for incident, distance, delta_seconds in nearby:
        incident_vector = _valid_vector(incident.embedding)
        if incident_vector is None:
            # Do not compare vectors from an invalid or unknown representation.
            return _skip("candidate_embedding_invalid", retryable=True)
        semantic_score = _cosine_similarity(grievance_vector, incident_vector)
        if semantic_score < MIN_SEMANTIC_SIMILARITY:
            continue

        geo_score = max(0.0, 1.0 - distance / MAX_DISTANCE_METERS)
        time_score = max(0.0, 1.0 - delta_seconds / (TIME_WINDOW_HOURS * 3600))
        combined_score = 0.80 * semantic_score + 0.12 * geo_score + 0.08 * time_score
        if best is None or combined_score > best["score"]:
            best = {
                "incident": incident,
                "semantic_score": semantic_score,
                "distance": distance,
                "delta_seconds": delta_seconds,
                "score": combined_score,
            }

    grievance.incident_embedding = grievance_vector
    grievance.incident_embedding_model = EMBEDDING_MODEL

    if best:
        incident = best["incident"]
        db.add(IncidentGrievance(
            incident_id=incident.id,
            grievance_id=grievance.id,
            semantic_score=round(best["semantic_score"], 6),
            distance_meters=round(best["distance"], 2),
            time_delta_seconds=best["delta_seconds"],
            match_score=round(best["score"], 6),
            match_method="semantic_geo_time",
            link_status="confirmed",
        ))
        incident.last_reported_at = now
        db.add(IncidentEvent(
            incident_id=incident.id,
            event_type="grievance_linked",
            title="New related grievance reported",
            message=(
                f"Grievance #{grievance.id} was linked to this incident. "
                "Its individual reference and status remain independent."
            ),
            metadata_json=json.dumps({
                "grievance_id": grievance.id,
                "semantic_score": round(best["semantic_score"], 6),
                "distance_meters": round(best["distance"], 2),
                "time_delta_seconds": best["delta_seconds"],
                "match_score": round(best["score"], 6),
            }),
        ))
        return {
            "status": "linked",
            "incident_id": incident.id,
            "incident_code": incident.incident_code,
            "semantic_score": round(best["semantic_score"], 6),
            "distance_meters": round(best["distance"], 2),
            "time_delta_seconds": best["delta_seconds"],
            "match_score": round(best["score"], 6),
            "match_method": "semantic_geo_time",
        }

    incident = Incident(
        incident_code=f"INC-{uuid.uuid4().hex[:10].upper()}",
        title=(grievance.title or "").strip()[:200],
        summary=(grievance.description or "").strip()[:1000],
        category_code=grievance.category_code,
        department_id=grievance.department_id,
        status="open",
        latitude=grievance.latitude,
        longitude=grievance.longitude,
        location_label=grievance.location,
        embedding=grievance_vector,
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
        message=f"Incident {incident.incident_code} was created from grievance #{grievance.id}.",
        metadata_json=json.dumps({"grievance_id": grievance.id}),
    ))
    return {
        "status": "created",
        "incident_id": incident.id,
        "incident_code": incident.incident_code,
        "semantic_score": 1.0,
        "match_score": 1.0,
        "match_method": "new_incident",
    }
