
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.grievance import Grievance
from app.models.user import User
from app.models.grievance_category import GrievanceCategory
from app.schemas.grievance import (
    GrievanceCreate,
    GrievanceResponse
)

router = APIRouter(
    prefix="/api/grievances",
    tags=["Grievances"]
)


@router.post("/", response_model=GrievanceResponse, status_code=201)
def create_grievance(
    grievance_data: GrievanceCreate,
    db: Session = Depends(get_db)
):
    # 1. Check citizen
    citizen = db.query(User).filter(
        User.id == grievance_data.citizen_id
    ).first()

    if not citizen:
        raise HTTPException(
            status_code=404,
            detail="Citizen not found"
        )

    if citizen.role != "citizen":
        raise HTTPException(
            status_code=400,
            detail="Only citizens can submit grievances"
        )

    # 2. Validate category
    category = db.query(GrievanceCategory).filter(
        GrievanceCategory.category_code == grievance_data.category_code
    ).first()

    if not category:
        raise HTTPException(
            status_code=400,
            detail="Invalid grievance category"
        )

    # 3. Apply category master policies
    new_grievance = Grievance(
        citizen_id=grievance_data.citizen_id,
        title=grievance_data.title,
        description=grievance_data.description,
        category_code=category.category_code,
        location=grievance_data.location,
        priority=category.default_priority,
        department_id=category.responsible_department_id,
        is_sensitive=category.sensitive,
        status="submitted"
    )

    # 4. Save grievance
    try:
        db.add(new_grievance)
        db.commit()
        db.refresh(new_grievance)
        return new_grievance

    except Exception as e:
        db.rollback()
        print("GRIEVANCE DATABASE ERROR:", repr(e))
        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


@router.get("/", response_model=list[GrievanceResponse])
def get_grievances(db: Session = Depends(get_db)):
    return db.query(Grievance).order_by(
        Grievance.created_at.desc()
    ).all()


@router.get("/{grievance_id}", response_model=GrievanceResponse)
def get_grievance(
    grievance_id: int,
    db: Session = Depends(get_db)
):
    grievance = db.query(Grievance).filter(
        Grievance.id == grievance_id
    ).first()

    if not grievance:
        raise HTTPException(
            status_code=404,
            detail="Grievance not found"
        )

    return grievance
