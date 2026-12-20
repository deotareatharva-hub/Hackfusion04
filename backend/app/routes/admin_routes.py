
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.models.department import Department


router = APIRouter(prefix="/api/admin", tags=["Admin"])


class CreateUserRequest(BaseModel):
    full_name: str
    email: EmailStr
    role: Literal["admin", "department_officer", "grievance_officer"]
    department_id: Optional[int] = None


def require_admin(
    current_user: User = Depends(get_current_user)
):
    if current_user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Only administrators can manage user accounts."
        )
    return current_user


@router.post("/users")
def create_user(
    payload: CreateUserRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    email = str(payload.email).lower().strip()
    full_name = payload.full_name.strip()

    if not full_name:
        raise HTTPException(
            status_code=400,
            detail="Full name cannot be empty."
        )

    # Department assignment is mandatory for department officers.
    if payload.role == "department_officer":
        if payload.department_id is None:
            raise HTTPException(
                status_code=400,
                detail="Department assignment is required."
            )

        department = db.query(Department).filter(
            Department.id == payload.department_id,
            Department.is_active == True
        ).first()

        if not department:
            raise HTTPException(
                status_code=404,
                detail="Active department not found."
            )

    elif payload.department_id is not None:
        raise HTTPException(
            status_code=400,
            detail="Department assignment is only allowed for department officers."
        )

    existing_user = db.query(User).filter(
        User.email == email
    ).first()

    if existing_user:
        if not existing_user.is_active:
            raise HTTPException(
                status_code=403,
                detail="This account is disabled."
            )

        if existing_user.role != "citizen":
            raise HTTPException(
                status_code=409,
                detail="This email already belongs to a privileged account."
            )

        # Promote an existing Google citizen account.
        existing_user.role = payload.role
        existing_user.department_id = payload.department_id
        user = existing_user

    else:
        # Pre-create an account for future Google OAuth login.
        user = User(
            full_name=full_name,
            email=email,
            role=payload.role,
            department_id=payload.department_id,
            is_active=True
        )
        db.add(user)

    try:
        db.commit()
        db.refresh(user)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to create the account."
        )

    return {
        "message": "Account provisioned successfully.",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "department_id": user.department_id,
            "is_active": user.is_active
        }
    }
