
import os

import jwt
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPBearer
from google.auth.transport import requests
from google.oauth2 import id_token
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.dependencies import get_current_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])
security = HTTPBearer(auto_error=False)
@router.get("/me")
def get_my_profile(current_user: User = Depends(get_current_user)):
     return {
        "id": current_user.id,
        "full_name": current_user.full_name,
        "email": current_user.email,
        "role": current_user.role,
        "department_id": current_user.department_id
    }

class GoogleAuthRequest(BaseModel):
    credential: str


@router.post("/google")
def google_login(payload: GoogleAuthRequest, db: Session = Depends(get_db)):
    client_id = os.getenv("GOOGLE_CLIENT_ID")
    jwt_secret = os.getenv("JWT_SECRET_KEY")

    if not client_id or not jwt_secret:
        raise HTTPException(
            status_code=500,
            detail="Authentication configuration is missing."
        )

    try:
        google_user = id_token.verify_oauth2_token(
            payload.credential,
            requests.Request(),
            client_id
        )
    except ValueError:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Google token."
        )

    if not google_user.get("email_verified"):
        raise HTTPException(
            status_code=401,
            detail="Google email is not verified."
        )

    google_sub = google_user.get("sub")
    email = google_user.get("email", "").lower().strip()
    full_name = google_user.get("name") or email

    if not google_sub or not email:
        raise HTTPException(status_code=401, detail="Invalid Google account.")

    user = db.query(User).filter(User.email == email).first()

    if user:
        if user.google_sub and user.google_sub != google_sub:
            raise HTTPException(
                status_code=403,
                detail="This email is linked to another Google account."
            )
        user.google_sub = google_sub
    else:
        user = User(
            full_name=full_name,
            email=email,
            google_sub=google_sub,
            role="citizen",
            is_active=True
        )
        db.add(user)

    db.commit()
    db.refresh(user)

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled.")

    token = jwt.encode(
        {
            "sub": str(user.id),
            "email": user.email,
            "role": user.role,
            "exp": datetime.now(timezone.utc) + timedelta(hours=24)
        },
        jwt_secret,
        algorithm="HS256"
    )

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role,
            "department_id": user.department_id
        }
    }
   
