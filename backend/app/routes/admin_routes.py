import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.department import Department
from app.models.role_profiles import (
    Citizen,
    DepartmentAdmin,
    Officer,
    SystemAdmin,
)
from app.models.user import User
from app.models.user_security import MFARecoveryCode, StaffInvitation, UserMFA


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


def _build_invitation_url(raw_token: str) -> str:
    """Build an HTTPS frontend URL with the bearer token in its URL fragment.

    URL fragments are not sent in HTTP requests or Referer headers. The frontend
    reads the fragment and removes it from browser history before submitting it.
    """
    base_url = os.getenv("STAFF_INVITATION_BASE_URL", "").strip()
    if not base_url:
        raise RuntimeError("STAFF_INVITATION_BASE_URL is not configured.")

    parsed = urlsplit(base_url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise RuntimeError(
            "STAFF_INVITATION_BASE_URL must be an absolute HTTPS frontend URL."
        )

    # Ensure any existing fragment is discarded before adding the one-time token.
    clean_base = urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, parsed.query, "")
    )
    return f"{clean_base}#{urlencode({'token': raw_token})}"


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
    """Create/re-invite a staff account and return its one-time link to the admin."""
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
            if user.role == "citizen":
                # Preserve users.id so any existing grievance/audit references remain valid.
                db.query(Citizen).filter(
                    Citizen.user_id == user.id
                ).delete(synchronize_session=False)
                user.role = payload.role
                user.google_sub = None
                user.department_id = department.id
                user.hashed_password = None
                user.is_active = False
                user.full_name = full_name
            elif user.role == payload.role and not user.is_active:
                # Re-issue an invitation for a pending/deactivated account of the same role.
                user.department_id = department.id
                user.full_name = full_name
                user.hashed_password = None

                # A deactivated staff account must enroll MFA again after a fresh invitation.
                mfa_record = db.query(UserMFA).filter(
                    UserMFA.user_id == user.id
                ).first()
                if mfa_record:
                    mfa_record.secret_ciphertext = None
                    mfa_record.is_enabled = False
                    mfa_record.confirmed_at = None
                    mfa_record.last_verified_at = None

                db.query(MFARecoveryCode).filter(
                    MFARecoveryCode.user_id == user.id
                ).delete(synchronize_session=False)
            else:
                raise HTTPException(
                    status_code=409,
                    detail="This email already belongs to an active account or a different staff role.",
                )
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
            profile = db.query(DepartmentAdmin).filter(
                DepartmentAdmin.user_id == user.id
            ).first()
            if not profile:
                db.add(
                    DepartmentAdmin(
                        user_id=user.id,
                        department_id=department.id,
                        created_by_user_id=system_admin.id,
                    )
                )
            else:
                profile.department_id = department.id
        else:
            profile = db.query(Officer).filter(
                Officer.user_id == user.id
            ).first()
            if not profile:
                db.add(
                    Officer(
                        user_id=user.id,
                        department_id=department.id,
                        created_by_user_id=system_admin.id,
                    )
                )
            else:
                profile.department_id = department.id

        # Revoke previous unused invitation links before issuing a new one.
        now = datetime.now(timezone.utc)
        db.query(StaffInvitation).filter(
            StaffInvitation.user_id == user.id,
            StaffInvitation.accepted_at.is_(None),
            StaffInvitation.revoked_at.is_(None),
        ).update(
            {"revoked_at": now},
            synchronize_session=False,
        )

        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        db.add(
            StaffInvitation(
                user_id=user.id,
                token_hash=token_hash,
                expires_at=now + timedelta(hours=24),
                created_by_user_id=system_admin.id,
            )
        )

        invitation_url = _build_invitation_url(raw_token)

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
            detail="Unable to create the staff invitation.",
        )

    return {
        "message": "Staff invitation generated. Copy the link now; it is shown only once.",
        "invitation_url": invitation_url,
        "expires_at": now + timedelta(hours=24),
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "department_id": department.id,
            "is_active": user.is_active,
        },
    }
