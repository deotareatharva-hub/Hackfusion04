import os
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.department import Department
from app.models.role_profiles import Citizen, DepartmentAdmin, Officer, SystemAdmin
from app.models.user import User
from app.models.user_security import StaffInvitation, UserMFA
from app.services.email_service import send_staff_invitation_email
import hashlib
import secrets
from datetime import datetime, timedelta, timezone


router = APIRouter(prefix="/api/admin", tags=["System Administration"])


class CreateStaffRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    role: str
    department_id: int = Field(gt=0)


def require_system_admin(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if current_user.role != "system_admin":
        raise HTTPException(
            status_code=403,
            detail="Only system administrators can manage staff accounts.",
        )

    profile = db.query(SystemAdmin).filter(
        SystemAdmin.user_id == current_user.id
    ).first()
    if not profile:
        raise HTTPException(
            status_code=403,
            detail="System administrator profile is missing.",
        )

    return current_user



@router.get("/users")
def list_users(
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Return account directory data without passwords, MFA secrets or invite tokens."""
    users = db.query(User).order_by(User.created_at.desc()).all()
    result = []

    for user in users:
        department_id = user.department_id

        if user.role == "department_admin":
            profile = db.query(DepartmentAdmin).filter(
                DepartmentAdmin.user_id == user.id
            ).first()
            department_id = profile.department_id if profile else department_id
        elif user.role == "officer":
            profile = db.query(Officer).filter(
                Officer.user_id == user.id
            ).first()
            department_id = profile.department_id if profile else department_id

        department = None
        if department_id:
            department = db.query(Department).filter(
                Department.id == department_id
            ).first()

        mfa = db.query(UserMFA).filter(
            UserMFA.user_id == user.id
        ).first()

        result.append({
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "department_id": department_id,
            "department_name": department.name if department else None,
            "is_active": user.is_active,
            "mfa_enabled": bool(mfa and mfa.is_enabled),
            "created_at": user.created_at,
        })

    return result

@router.post("/users", status_code=201)
def invite_staff_user(
    payload: CreateStaffRequest,
    db: Session = Depends(get_db),
    system_admin: User = Depends(require_system_admin),
):
    """Provision a department admin or officer and email a one-time invitation."""
    if payload.role not in {"department_admin", "officer"}:
        raise HTTPException(
            status_code=400,
            detail="Only department_admin and officer accounts can be invited here.",
        )

    department = db.query(Department).filter(
        Department.id == payload.department_id,
        Department.is_active.is_(True),
    ).first()
    if not department:
        raise HTTPException(status_code=404, detail="Active department not found.")

    email = str(payload.email).lower().strip()
    full_name = payload.full_name.strip()
    user = db.query(User).filter(User.email == email).first()

    try:
        if user:
            if user.role != "citizen":
                raise HTTPException(
                    status_code=409,
                    detail="This email already belongs to a staff account.",
                )

            # Explicit admin provisioning may convert an existing citizen account.
            # Existing grievance rows remain attached to the same users.id.
            db.query(Citizen).filter(
                Citizen.user_id == user.id
            ).delete(synchronize_session=False)
            user.full_name = full_name
            user.role = payload.role
            user.department_id = department.id
            user.google_sub = None
            user.hashed_password = None
            user.is_active = False
        else:
            user = User(
                full_name=full_name,
                email=email,
                role=payload.role,
                department_id=department.id,
                hashed_password=None,
                google_sub=None,
                is_active=False,
            )
            db.add(user)
            db.flush()

        if payload.role == "department_admin":
            db.add(
                DepartmentAdmin(
                    user_id=user.id,
                    department_id=department.id,
                    created_by_user_id=system_admin.id,
                )
            )
        else:
            db.add(
                Officer(
                    user_id=user.id,
                    department_id=department.id,
                    created_by_user_id=system_admin.id,
                )
            )

        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        invitation = StaffInvitation(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
            created_by_user_id=system_admin.id,
        )
        db.add(invitation)

        base_url = os.getenv("STAFF_INVITATION_BASE_URL")
        if not base_url:
            raise RuntimeError("STAFF_INVITATION_BASE_URL is not configured.")

        separator = "&" if "?" in base_url else "?"
        invitation_url = f"{base_url}{separator}{urlencode({'token': raw_token})}"

        # Email delivery happens before commit so a delivery failure rolls back
        # the pending account and invitation rather than creating an unusable account.
        send_staff_invitation_email(
            recipient=email,
            full_name=full_name,
            invitation_url=invitation_url,
        )

        db.commit()
        db.refresh(user)

    except HTTPException:
        db.rollback()
        raise
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to provision or send the staff invitation.",
        )

    return {
        "message": "Staff account created and invitation email sent.",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "department_id": department.id,
            "is_active": user.is_active,
        },
    }
