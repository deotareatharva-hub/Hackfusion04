"""Citizen-facing local feed of department-approved civic work."""
import math
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.grievance import Grievance
from app.models.user import User
from app.models.workflow import CommunityFeedback, CommunityPost, Notification, Resolution, ResolutionPhoto

router = APIRouter(prefix="/api/community", tags=["Community"])


def _distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2-lat1), math.radians(lon2-lon1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return radius * 2 * math.atan2(math.sqrt(a), math.sqrt(max(0, 1-a)))


def _post_photo(db: Session, post: CommunityPost):
    return db.query(ResolutionPhoto).filter(
        ResolutionPhoto.resolution_id == post.resolution_id,
        ResolutionPhoto.photo_type == "after",
    ).first()


@router.get("/feed")
def community_feed(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    radius_km: int = Query(5, ge=1, le=25),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="The community feed is available to citizens.")
    rows = db.query(CommunityPost, Grievance, Resolution).join(
        Grievance, Grievance.id == CommunityPost.grievance_id
    ).join(
        Resolution, Resolution.id == CommunityPost.resolution_id
    ).filter(
        CommunityPost.is_hidden.is_(False),
        Resolution.status.in_(["awaiting_citizen", "resolved"]),
        Resolution.department_approved_at.isnot(None),
        Grievance.is_sensitive.is_(False),
        Grievance.identity_hiding.is_(False),
        Grievance.latitude.isnot(None),
        Grievance.longitude.isnot(None),
    ).order_by(CommunityPost.published_at.desc()).limit(500).all()

    items = []
    for post, grievance, resolution in rows:
        distance = _distance_m(latitude, longitude, float(grievance.latitude), float(grievance.longitude))
        if distance > radius_km * 1000:
            continue
        photo = _post_photo(db, post)
        helpful, not_satisfactory = db.query(
            func.sum(case((CommunityFeedback.vote == "helpful", 1), else_=0)),
            func.sum(case((CommunityFeedback.vote == "not_satisfactory", 1), else_=0)),
        ).filter(CommunityFeedback.post_id == post.id).one()
        my_vote = db.query(CommunityFeedback.vote).filter(
            CommunityFeedback.post_id == post.id,
            CommunityFeedback.citizen_id == current_user.id,
        ).scalar()
        items.append({
            "id": post.id,
            "reference": f"GRV-{grievance.id:06d}",
            "title": grievance.title,
            "message": post.message,
            "department_id": grievance.department_id,
            "location": grievance.location,
            "distance_km": round(distance / 1000, 1),
            "photo_url": f"/api/community/posts/{post.id}/photo" if photo else None,
            "published_at": post.published_at,
            "helpful_count": int(helpful or 0),
            "not_satisfactory_count": int(not_satisfactory or 0),
            "my_vote": my_vote,
        })
    return {"posts": items, "radius_km": radius_km}


class CommunityVoteRequest(BaseModel):
    vote: str = Field(pattern="^(helpful|not_satisfactory)$")
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    radius_km: int = Field(default=5, ge=1, le=25)


@router.post("/posts/{post_id}/feedback")
def vote_on_community_post(
    post_id: int,
    data: CommunityVoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can leave community feedback.")
    post = db.query(CommunityPost).filter(
        CommunityPost.id == post_id,
        CommunityPost.is_hidden.is_(False),
    ).first()
    if not post:
        raise HTTPException(status_code=404, detail="Community post not found.")
    grievance = db.query(Grievance).filter(Grievance.id == post.grievance_id).first()
    resolution = db.query(Resolution).filter(Resolution.id == post.resolution_id).first()
    if not grievance or not resolution or resolution.department_approved_at is None or resolution.status not in {"awaiting_citizen", "resolved"}:
        raise HTTPException(status_code=404, detail="This community post is not available.")
    if grievance.latitude is None or grievance.longitude is None:
        raise HTTPException(status_code=409, detail="This post has no public location.")
    distance = _distance_m(data.latitude, data.longitude, float(grievance.latitude), float(grievance.longitude))
    if distance > data.radius_km * 1000:
        raise HTTPException(status_code=403, detail="You must be within the selected community radius to leave feedback.")
    row = db.query(CommunityFeedback).filter(
        CommunityFeedback.post_id == post.id,
        CommunityFeedback.citizen_id == current_user.id,
    ).first()
    if row:
        row.vote = data.vote
        row.updated_at = datetime.now(timezone.utc)
    else:
        row = CommunityFeedback(post_id=post.id, citizen_id=current_user.id, vote=data.vote)
        db.add(row)
    db.add(Notification(
        user_id=resolution.assigned_officer_id,
        grievance_id=grievance.id,
        type="community",
        title="New community feedback",
        message=f"A nearby citizen marked your approved work as {'helpful' if data.vote == 'helpful' else 'not satisfactory'} (GRV-{grievance.id:06d}).",
    ))
    db.commit()
    return {"success": True, "vote": row.vote}


@router.get("/posts/{post_id}/photo")
def community_post_photo(
    post_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizens can view community photos.")
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_hidden.is_(False)).first()
    if not post:
        raise HTTPException(status_code=404, detail="Photo not found.")
    resolution = db.query(Resolution).filter(Resolution.id == post.resolution_id).first()
    grievance = db.query(Grievance).filter(Grievance.id == post.grievance_id).first()
    if not resolution or not grievance or resolution.department_approved_at is None or resolution.status not in {"awaiting_citizen", "resolved"} or grievance.is_sensitive or grievance.identity_hiding:
        raise HTTPException(status_code=404, detail="Photo not found.")
    photo = _post_photo(db, post)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found.")
    return Response(content=photo.file_data, media_type=photo.content_type, headers={"Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff"})
