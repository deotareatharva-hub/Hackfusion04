import hashlib
import re

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from google.auth.transport import requests
from google.oauth2 import id_token
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from typing import Literal
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import (
    get_current_user,
)
from app.models.role_profiles import Citizen, DepartmentAdmin, Officer, Supervisor
from app.models.user import User
from app.models.user_security import StaffInvitation
from app.security.passwords import hash_password, verify_password
from app.security.tokens import create_token


router = APIRouter(prefix="/api/auth", tags=["Authentication"])

STAFF_ROLES = {"department_admin", "officer", "system_admin"}
ACCESS_TOKEN_HOURS = 8


class GoogleAuthRequest(BaseModel):
    credential: str = Field(min_length=20)


class StaffActivationRequest(BaseModel):
    invitation_token: str = Field(min_length=20, max_length=512)
    password: str = Field(min_length=12, max_length=1024)
    confirm_password: str = Field(min_length=12, max_length=1024)


class StaffLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=1024)
    expected_role: Literal["system_admin", "department_admin", "officer", "supervisor"]


def _user_response(user: User, db: Session) -> dict:
    department_id = user.department_id

    if user.role == "department_admin":
        profile = db.query(DepartmentAdmin).filter(DepartmentAdmin.user_id == user.id).first()
        department_id = profile.department_id if profile else department_id
    elif user.role == "officer":
        profile = db.query(Officer).filter(Officer.user_id == user.id).first()
        department_id = profile.department_id if profile else department_id
    elif user.role == "supervisor":
        profile = db.query(Supervisor).filter(Supervisor.user_id == user.id).first()
        department_id = profile.department_id if profile else department_id

    result = {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "department_id": department_id,
    }
    if user.role == "citizen":
        profile = db.query(Citizen).filter(Citizen.user_id == user.id).first()
        result.update({
            "preferred_language": profile.preferred_language if profile else "en",
            "voice_guidance_enabled": profile.voice_guidance_enabled if profile else True,
        })
    return result


def _issue_access_token(user: User) -> str:
    return create_token(
        user_id=user.id,
        email=user.email,
        role=user.role,
        purpose="access",
        expires_in=timedelta(hours=ACCESS_TOKEN_HOURS),
    )


def _activation_token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _access_response(user: User, db: Session) -> dict:
    result = {
        "access_token": _issue_access_token(user),
        "token_type": "bearer",
        "user": _user_response(user, db),
    }
    return result


@router.get("/me")
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _user_response(current_user, db)


class CitizenProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=100)
    phone: str | None = Field(default=None, max_length=15)
    preferred_language: Literal["en", "hi", "mr"] = "en"
    voice_guidance_enabled: bool = True


@router.patch("/me")
def update_my_profile(
    payload: CitizenProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role != "citizen":
        raise HTTPException(status_code=403, detail="Only citizen accounts can update these profile settings.")

    full_name = payload.full_name.strip()
    if len(full_name) < 2:
        raise HTTPException(status_code=422, detail="Please enter a name with at least 2 characters.")

    phone = (payload.phone or "").strip().replace(" ", "").replace("-", "")
    if phone and not re.fullmatch(r"\+?\d{10,14}", phone):
        raise HTTPException(status_code=422, detail="Enter a valid phone number with 10 to 14 digits, optionally starting with +.")

    profile = db.query(Citizen).filter(Citizen.user_id == current_user.id).first()
    if profile is None:
        profile = Citizen(user_id=current_user.id)
        db.add(profile)

    current_user.full_name = full_name
    current_user.phone = phone or None
    profile.preferred_language = payload.preferred_language
    profile.voice_guidance_enabled = payload.voice_guidance_enabled

    try:
        db.commit()
        db.refresh(current_user)
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Unable to save your profile settings.")

    return _user_response(current_user, db)


@router.post("/google")
def google_login(payload: GoogleAuthRequest, db: Session = Depends(get_db)):
    """Google sign-in is exclusively for citizen accounts."""
    import os

    client_id = os.getenv("GOOGLE_CLIENT_ID")
    if not client_id:
        raise HTTPException(
            status_code=500,
            detail="Google authentication is not configured.",
        )

    try:
        google_user = id_token.verify_oauth2_token(
            payload.credential,
            requests.Request(),
            client_id,
        )
    except ValueError:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Google credential.",
        )

    if not google_user.get("email_verified"):
        raise HTTPException(
            status_code=401,
            detail="Google email is not verified.",
        )

    google_sub = google_user.get("sub")
    email = str(google_user.get("email", "")).lower().strip()
    full_name = google_user.get("name") or email

    if not google_sub or not email:
        raise HTTPException(status_code=401, detail="Invalid Google account.")

    user = db.query(User).filter(User.email == email).first()

    if user and user.role != "citizen":
        raise HTTPException(
            status_code=403,
            detail="Staff accounts must use the official staff login.",
        )

    if user:
        if user.google_sub and user.google_sub != google_sub:
            raise HTTPException(
                status_code=403,
                detail="This email is linked to another Google account.",
            )
        if not user.is_active:
            raise HTTPException(status_code=403, detail="Account is disabled.")
        user.google_sub = google_sub
    else:
        pending_staff_invitation = db.query(StaffInvitation).filter(
            StaffInvitation.email == email,
            StaffInvitation.accepted_at.is_(None),
            StaffInvitation.revoked_at.is_(None),
            StaffInvitation.expires_at > datetime.now(timezone.utc),
        ).first()
        if pending_staff_invitation:
            raise HTTPException(
                status_code=409,
                detail="This email has a pending staff invitation. Use the invitation link to activate the staff account.",
            )

        user = User(
            full_name=full_name,
            email=email,
            google_sub=google_sub,
            role="citizen",
            is_active=True,
        )
        db.add(user)
        db.flush()

    citizen_profile = db.query(Citizen).filter(
        Citizen.user_id == user.id
    ).first()
    if not citizen_profile:
        db.add(Citizen(user_id=user.id))

    try:
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to create the citizen account.",
        )

    return _access_response(user, db)


@router.post("/staff/activate")
def activate_staff_account(
    payload: StaffActivationRequest,
    db: Session = Depends(get_db),
):
    """Create (or complete a legacy pending) staff account after password setup."""
    if payload.password != payload.confirm_password:
        raise HTTPException(status_code=400, detail="Passwords do not match.")

    invitation = db.query(StaffInvitation).filter(
        StaffInvitation.token_hash == _activation_token_hash(payload.invitation_token)
    ).with_for_update().first()

    now = datetime.now(timezone.utc)
    if (
        not invitation
        or invitation.accepted_at is not None
        or invitation.revoked_at is not None
        or invitation.expires_at <= now
    ):
        raise HTTPException(
            status_code=400,
            detail="Invitation is invalid, expired or already used.",
        )

    if (
        not invitation.email
        or not invitation.full_name
        or invitation.role not in {"department_admin", "officer", "supervisor"}
        or not invitation.department_id
    ):
        raise HTTPException(
            status_code=400,
            detail="The invitation is incomplete. Ask the System Admin to generate a new link.",
        )

    try:
        # Older invitations may already reference an inactive users row. New
        # invitations have user_id=NULL and are provisioned only at this point.
        user = None
        if invitation.user_id is not None:
            user = db.query(User).filter(
                User.id == invitation.user_id
            ).with_for_update().first()
            if not user:
                raise HTTPException(
                    status_code=400,
                    detail="The invited staff account is unavailable. Ask the System Admin for a new link.",
                )
        else:
            user = db.query(User).filter(
                User.email == invitation.email
            ).with_for_update().first()
            if user and (user.is_active or user.role != invitation.role):
                raise HTTPException(
                    status_code=409,
                    detail="This email already belongs to another account. Contact the System Admin.",
                )

        if user is None:
            user = User(
                full_name=invitation.full_name,
                email=invitation.email,
                role=invitation.role,
                department_id=invitation.department_id,
                hashed_password=hash_password(payload.password),
                google_sub=None,
                is_active=True,
            )
            db.add(user)
            db.flush()
        else:
            if user.role != invitation.role:
                raise HTTPException(
                    status_code=409,
                    detail="The invitation role does not match the existing account.",
                )
            user.full_name = invitation.full_name
            user.email = invitation.email
            user.role = invitation.role
            user.department_id = invitation.department_id
            user.hashed_password = hash_password(payload.password)
            user.is_active = True

        # Role profiles are provisioned only after the password has been set.
        if invitation.role == "department_admin":
            profile = db.query(DepartmentAdmin).filter(
                DepartmentAdmin.user_id == user.id
            ).first()
            if profile:
                profile.department_id = invitation.department_id
            else:
                db.add(DepartmentAdmin(
                    user_id=user.id,
                    department_id=invitation.department_id,
                    created_by_user_id=invitation.created_by_user_id,
                ))
        elif invitation.role == "officer":
            profile = db.query(Officer).filter(
                Officer.user_id == user.id
            ).first()
            if profile:
                profile.department_id = invitation.department_id
                profile.activation_pending = False
                profile.availability_status = "available"
            else:
                db.add(Officer(
                    user_id=user.id,
                    department_id=invitation.department_id,
                    activation_pending=False,
                    created_by_user_id=invitation.created_by_user_id,
                ))
        else:
            profile = db.query(Supervisor).filter(Supervisor.user_id == user.id).first()
            if profile:
                profile.department_id = invitation.department_id
            else:
                db.add(Supervisor(user_id=user.id, department_id=invitation.department_id, created_by_user_id=invitation.created_by_user_id))

        invitation.user_id = user.id
        invitation.accepted_at = now
        db.flush()

        # Build and validate the exact session contract before committing so
        # a malformed response cannot leave an accepted but unusable invitation.
        session = _access_response(user, db)
        session_user = session.get("user") or {}
        if (
            not session.get("access_token")
            or session_user.get("id") != user.id
            or session_user.get("role") != invitation.role
            or session_user.get("email") != invitation.email
        ):
            raise RuntimeError("Staff activation did not produce a complete authentication session.")

        db.commit()
        return session

    except HTTPException:
        db.rollback()
        raise
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Staff account was not activated because a complete login session could not be created.",
        )
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail="Unable to activate staff account.")

@router.post("/staff/login")
def staff_login(payload: StaffLoginRequest, db: Session = Depends(get_db)):
    """Authenticate staff accounts using email and password."""
    email = str(payload.email).lower().strip()
    user = db.query(User).filter(User.email == email).first()

    if (
        not user
        or user.role != payload.expected_role
        or not user.is_active
        or not verify_password(payload.password, user.hashed_password)
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password.",
        )

    return _access_response(user, db)
