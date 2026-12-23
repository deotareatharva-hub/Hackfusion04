import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified
from sqlalchemy import or_
from rapidfuzz import fuzz

from app.ai.pipeline import grievance_pipeline
from app.ai.nodes.intake import intake_agent
from app.ai.nodes.policy import policy_agent
from app.ai.nodes.historical_retriever import historical_retriever
from app.database import get_db
from app.dependencies import get_current_user
from app.models.grievance import Grievance
from app.models.user import User
from app.models.role_profiles import DepartmentAdmin, Officer, SystemAdmin
from app.models.grievance_category import GrievanceCategory
from app.models.workflow import GrievanceSupporter, Notification
from app.services.incident_clustering import cluster_grievance
from app.schemas.grievance import GrievanceCreate, GrievanceResponse


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/grievances", tags=["Grievances"])


def get_visible_grievances(db: Session, user: User):
    """Apply server-side grievance visibility for the four canonical roles."""
    query = db.query(Grievance)
    if user.role == "system_admin":
        return query
    if user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(DepartmentAdmin.user_id == user.id).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Department admin profile is missing.")
        return query.filter(Grievance.department_id == profile.department_id, Grievance.status != "pending_review")
    if user.role == "officer":
        profile = db.query(Officer).filter(Officer.user_id == user.id).first()
        if not profile:
            raise HTTPException(status_code=403, detail="Officer profile is missing.")
        return query.filter(Grievance.assigned_officer_id == user.id, Grievance.status != "pending_review")
    if user.role == "citizen":
        supported_ids = db.query(GrievanceSupporter.grievance_id).filter(GrievanceSupporter.citizen_id == user.id)
        return query.filter(or_(Grievance.citizen_id == user.id, Grievance.id.in_(supported_ids)))
    raise HTTPException(status_code=403, detail="You are not authorized to access grievances.")


def _similarity_score(title: str, description: str, location: str, grievance: Grievance) -> int:
    incoming_text = f"{title} {description}".strip().lower()
    existing_text = f"{grievance.title} {grievance.description}".strip().lower()
    text_score = fuzz.token_set_ratio(incoming_text, existing_text)
    location_score = fuzz.token_set_ratio(location.lower(), (grievance.location or "").lower())
    return round(text_score * 0.75 + location_score * 0.25)


@router.post("/similar")
def find_similar_grievances(data: GrievanceCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can search for similar grievances.")
    candidates = db.query(Grievance).filter(
        Grievance.status.notin_(["pending_review", "resolved"]),
        Grievance.is_sensitive.is_(False), Grievance.identity_hiding.is_(False),
    ).order_by(Grievance.created_at.desc()).limit(250).all()
    matches = []
    for item in candidates:
        if item.citizen_id == current_user.id:
            continue
        score = _similarity_score(data.title, data.description, data.location, item)
        if score >= 58:
            count = db.query(GrievanceSupporter.id).filter(GrievanceSupporter.grievance_id == item.id).count()
            matches.append({"id": item.id, "title": item.title, "description": item.description[:500], "location": item.location, "status": item.status, "created_at": item.created_at, "similarity_score": score, "supporter_count": count + 1})
    matches.sort(key=lambda row: row["similarity_score"], reverse=True)
    return {"matches": matches[:5]}


@router.post("/{grievance_id}/support")
def support_existing_grievance(grievance_id: int, data: GrievanceCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can support a grievance.")
    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id,
        Grievance.status.notin_(["pending_review", "resolved"]),
        Grievance.is_sensitive.is_(False), Grievance.identity_hiding.is_(False),
    ).first()
    if not grievance:
        raise HTTPException(status_code=404, detail="This grievance is not available for community support.")
    if grievance.citizen_id == current_user.id:
        raise HTTPException(status_code=409, detail="You are already the original complainant.")
    if _similarity_score(data.title, data.description, data.location, grievance) < 58:
        raise HTTPException(status_code=409, detail="This complaint does not match closely enough to support that grievance.")
    existing = db.query(GrievanceSupporter).filter(GrievanceSupporter.grievance_id == grievance.id, GrievanceSupporter.citizen_id == current_user.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="You have already supported this grievance.")
    db.add(GrievanceSupporter(grievance_id=grievance.id, citizen_id=current_user.id))
    db.add(Notification(user_id=grievance.citizen_id, grievance_id=grievance.id, type="status", title="More citizens support your grievance", message=f"Another citizen has supported grievance #{grievance.id}."))
    db.commit()
    count = db.query(GrievanceSupporter.id).filter(GrievanceSupporter.grievance_id == grievance.id).count()
    return {"success": True, "grievance_id": grievance.id, "supporter_count": count + 1, "message": "Your support has been added to this community grievance."}


@router.post("/", response_model=GrievanceResponse, status_code=201)
def create_grievance(
    grievance_data: GrievanceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run AI intake; uncertain cases go to the System Admin review queue."""
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can submit grievances.")

    state = {
        "citizen_id": current_user.id,
        "title": grievance_data.title.strip(),
        "description": grievance_data.description.strip(),
        "location": grievance_data.location.strip(),
        "errors": [],
        "audit_actions": [],
    }

    # A citizen may choose a category from the official master. Validate the
    # code server-side and still run policy checks before department routing.
    if grievance_data.category_code:
        selected_category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == grievance_data.category_code.strip().upper()
        ).first()
        if not selected_category:
            raise HTTPException(status_code=422, detail="Please select a valid grievance category.")
        state["category_code"] = selected_category.category_code
        state["ai_category"] = f"{selected_category.category} / {selected_category.subcategory}"
        state["confidence"] = 1.0
        state["category_match_status"] = "matched"
        state["category_match_details"] = {
            "category_code": selected_category.category_code,
            "category": selected_category.category,
            "subcategory": selected_category.subcategory,
            "match_method": "citizen_selected_official_category",
        }
        state["audit_actions"].append({
            "agent": "Citizen Intake",
            "action": "Citizen selected an official grievance category",
            "category_code": selected_category.category_code,
        })
    else:
        try:
            state = grievance_pipeline(state)
        except Exception as exc:
            state.setdefault("errors", []).append(f"AI pipeline error: {exc}")
            state["requires_human_review"] = True
            state["category_match_status"] = "error"

    # Manual category selection bypasses the AI pipeline. Retrieve historical
    # precedents for that path as well, before policy evaluation. Retrieval is
    # supporting evidence only and never changes policy or routing decisions.
    if grievance_data.category_code or state.get("historical_retrieval_status") is None:
        state = historical_retriever(state, db=db)

    # Policy remains authoritative; historical precedents are context only.
    if grievance_data.category_code or state.get("errors"):
        state = policy_agent(state)

    category = None
    category_code = state.get("category_code")
    if category_code:
        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == category_code
        ).first()

    requires_review = bool(
        state.get("requires_human_review")
        or state.get("errors")
        or not category
        or state.get("category_match_status") != "matched"
        or state.get("is_sensitive")
        or state.get("identity_hiding")
        or not state.get("auto_resolution_allowed")
    )
    if not category:
        category_code = None

    review_data = {
        "confidence": state.get("confidence"),
        "ai_provider": state.get("ai_provider", ""),
        "ai_fallback_reason": state.get("ai_fallback_reason", ""),
        "extracted_fields": state.get("extracted_fields", {}),
        "missing_fields": state.get("missing_fields", []),
        "category_match_status": state.get("category_match_status", "error"),
        "category_match_details": state.get("category_match_details", {}),
        "policy_flags": state.get("policy_flags", []),
        "human_review_reason": state.get("human_review_reason", ""),
        "auto_resolution_allowed": bool(state.get("auto_resolution_allowed", False)),
        "policy_decision": state.get("policy_decision", "HUMAN_REVIEW"),
        "policy_version": state.get("policy_version", "category-master-v1"),
        "confidence_threshold": 0.55,
        "similar_grievances": state.get("similar_grievances", [])[:5],
        "historical_evidence_summary": state.get("historical_evidence_summary", ""),
        "historical_retrieval_status": state.get("historical_retrieval_status", "unavailable"),
        "historical_embedding_model": state.get("historical_embedding_model", ""),
        "errors": state.get("errors", []),
        "audit_actions": state.get("audit_actions", []),
    }
    submitted_at = datetime.now(timezone.utc)
    sla_days_snapshot = int(category.sla_days) if category else None
    new_grievance = Grievance(
        citizen_id=current_user.id,
        title=grievance_data.title.strip(),
        description=grievance_data.description.strip(),
        category_code=category_code,
        location=grievance_data.location.strip(),
        latitude=grievance_data.latitude,
        longitude=grievance_data.longitude,
        priority=grievance_data.urgency or (category.default_priority if category else "medium"),
        created_at=submitted_at,
        sla_days_snapshot=sla_days_snapshot,
        sla_due_at=(submitted_at + timedelta(days=sla_days_snapshot)) if sla_days_snapshot else None,
        department_id=category.responsible_department_id if category and not requires_review else None,
        is_sensitive=bool(state.get("is_sensitive", False)),
        requires_human_review=requires_review,
        identity_hiding=bool(state.get("identity_hiding", False)),
        ai_review_data=review_data,
        status="pending_review" if requires_review else "submitted",
    )

    try:
        db.add(new_grievance)
        db.flush()
        incident_result = {"status": "skipped", "reason": "human_review_required"}
        if not requires_review:
            logger.info(
                "Incident clustering started for grievance_id=%s category_code=%s gps_present=%s",
                new_grievance.id,
                new_grievance.category_code,
                new_grievance.latitude is not None and new_grievance.longitude is not None,
            )
            try:
                # Isolate clustering writes so a clustering-only database failure
                # cannot roll back an otherwise valid citizen grievance.
                with db.begin_nested():
                    incident_result = cluster_grievance(db, new_grievance)
            except Exception:
                logger.exception(
                    "Incident clustering failed for grievance_id=%s; grievance submission will continue.",
                    new_grievance.id,
                )
                incident_result = {"status": "error", "reason": "clustering_internal_error"}
            if incident_result.get("status") == "skipped":
                logger.warning(
                    "Incident clustering skipped for grievance_id=%s reason=%s",
                    new_grievance.id,
                    incident_result.get("reason", "unspecified"),
                )
            else:
                logger.info(
                    "Incident clustering finished for grievance_id=%s status=%s incident_id=%s",
                    new_grievance.id,
                    incident_result.get("status"),
                    incident_result.get("incident_id"),
                )
        # Assign a fresh JSON object after flush so SQLAlchemy detects and persists
        # the clustering audit field instead of missing an in-place dict mutation.
        review_data["incident_clustering"] = incident_result
        new_grievance.ai_review_data = {**review_data}
        flag_modified(new_grievance, "ai_review_data")
        if requires_review:
            admins = db.query(SystemAdmin.user_id).all()
            for (admin_user_id,) in admins:
                db.add(Notification(
                    user_id=admin_user_id, grievance_id=new_grievance.id,
                    type="review", title="Grievance requires human review",
                    message=f"Grievance #{new_grievance.id} is waiting in the Human Review Centre.",
                ))
        else:
            admins = db.query(DepartmentAdmin.user_id).filter(
                DepartmentAdmin.department_id == category.responsible_department_id
            ).all()
            for (admin_user_id,) in admins:
                db.add(Notification(
                    user_id=admin_user_id, grievance_id=new_grievance.id,
                    type="assignment", title="New grievance received",
                    message=f"A new grievance #{new_grievance.id} was automatically categorized and sent to your department queue.",
                ))
        db.commit()
        db.refresh(new_grievance)
        return new_grievance
    except Exception as exc:
        db.rollback()
        print("GRIEVANCE DATABASE ERROR:", repr(exc))
        raise HTTPException(status_code=500, detail="Failed to submit grievance.") from exc


@router.get("/", response_model=list[GrievanceResponse])
def get_grievances(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return get_visible_grievances(db, current_user).order_by(Grievance.created_at.desc()).all()


@router.get("/{grievance_id}", response_model=GrievanceResponse)
def get_grievance(grievance_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    grievance = get_visible_grievances(db, current_user).filter(Grievance.id == grievance_id).first()
    if not grievance:
        raise HTTPException(status_code=404, detail="Grievance not found.")
    return grievance



class NaturalIntakeRequest(BaseModel):
    complaint: str = Field(min_length=10, max_length=10000)


@router.post("/intake/draft")
def create_natural_intake_draft(
    data: NaturalIntakeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Convert a citizen's free-form multilingual complaint into an editable draft.

    This endpoint never creates a grievance. The citizen must review the
    returned fields and explicitly submit through the existing POST / endpoint.
    """
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can create an intake draft.")

    complaint = data.complaint.strip()
    state = {
        "citizen_id": current_user.id,
        "title": "",
        "description": complaint,
        "location": "",
        "errors": [],
        "audit_actions": [],
    }

    # Retrieve precedents before intake so the agent can consider them as
    # context, while the prompt explicitly forbids treating them as decisions.
    state = historical_retriever(state, db=db)
    state = intake_agent(state)
    category = None
    category_code = state.get("category_code")
    if category_code:
        category = db.query(GrievanceCategory).filter(
            GrievanceCategory.category_code == category_code
        ).first()

    text = complaint.lower()
    critical_terms = (
        "life threatening", "life-threatening", "fire", "gas leak", "live wire",
        "electric shock", "major accident", "आग लागली", "गॅस गळती",
        "वीज प्रवाह", "करंट लागला", "जीवाला धोका", "जीवघेणा",
        "आग", "करंट", "आपत्कालीन",
    )
    urgent_terms = (
        "urgent", "emergency", "immediately", "danger", "unsafe",
        "तातडी", "तात्काळ", "धोका", "अपघात", "विषारी", "धमकी",
        "खूप गंभीर", "जल्दी", "तुरंत", "खतरा", "गंभीर",
    )
    fallback_urgency = (
        "critical" if any(term in text for term in critical_terms)
        else "high" if any(term in text for term in urgent_terms)
        else "medium"
    )
    urgency = state.get("urgency") or fallback_urgency

    extracted = state.get("extracted_fields") or {}
    title = (extracted.get("issue") or "").strip()
    location = (extracted.get("location") or "").strip()
    missing_details = list(state.get("missing_fields") or [])
    if not location and "location" not in [item.lower() for item in missing_details]:
        missing_details.append("Exact location (area, street or landmark)")
    if not title:
        title = complaint[:120].strip()
        if "Clear issue summary" not in missing_details:
            missing_details.append("Clear issue summary")

    return {
        "title": title[:200],
        "description": (extracted.get("description") or complaint).strip()[:10000],
        "original_complaint": complaint,
        "location": location[:255],
        "category_code": category.category_code if category else None,
        "category": (
            f"{category.category} — {category.subcategory}" if category else None
        ),
        "urgency": urgency,
        "confidence": state.get("confidence", 0.0),
        "missing_details": missing_details,
        "provider": state.get("ai_provider"),
        "category_match_status": state.get("category_match_status", "unmatched"),
        "requires_human_review": bool(
            state.get("requires_human_review")
            or state.get("errors")
            or not category
        ),
    }
