"""Authenticated, citizen-owned draft persistence endpoints."""
import json

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.citizen_extension import GrievanceDraft
from app.models.user import User


router = APIRouter(prefix="/api/grievance-drafts", tags=["Citizen drafts"])


class GrievanceDraftPayload(BaseModel):
    data: dict = Field(default_factory=dict)


def _require_citizen(user: User) -> None:
    if user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can manage saved drafts.")


def _validate_data(data: dict) -> None:
    try:
        encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Draft data must be JSON-compatible.") from exc
    if len(encoded) > 200_000:
        raise HTTPException(status_code=413, detail="Draft is too large. Remove large attachments and save again.")


def _serialize(draft: GrievanceDraft) -> dict:
    return {
        "id": draft.id,
        "data": draft.data or {},
        "created_at": draft.created_at,
        "updated_at": draft.updated_at,
    }


@router.get("/")
def list_my_drafts(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_citizen(current_user)
    rows = db.query(GrievanceDraft).filter(
        GrievanceDraft.citizen_id == current_user.id,
    ).order_by(GrievanceDraft.updated_at.desc()).limit(50).all()
    return [_serialize(row) for row in rows]


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_my_draft(payload: GrievanceDraftPayload, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_citizen(current_user)
    _validate_data(payload.data)
    draft = GrievanceDraft(citizen_id=current_user.id, data=payload.data)
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return _serialize(draft)


@router.put("/{draft_id}")
def update_my_draft(draft_id: int, payload: GrievanceDraftPayload, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_citizen(current_user)
    _validate_data(payload.data)
    draft = db.query(GrievanceDraft).filter(
        GrievanceDraft.id == draft_id,
        GrievanceDraft.citizen_id == current_user.id,
    ).with_for_update().first()
    if not draft:
        raise HTTPException(status_code=404, detail="Saved draft not found.")
    draft.data = payload.data
    db.commit()
    db.refresh(draft)
    return _serialize(draft)


@router.delete("/{draft_id}")
def delete_my_draft(draft_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    _require_citizen(current_user)
    draft = db.query(GrievanceDraft).filter(
        GrievanceDraft.id == draft_id,
        GrievanceDraft.citizen_id == current_user.id,
    ).first()
    if not draft:
        raise HTTPException(status_code=404, detail="Saved draft not found.")
    db.delete(draft)
    db.commit()
    return {"success": True}
