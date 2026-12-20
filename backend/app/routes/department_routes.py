from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.department import Department


router = APIRouter(prefix="/api/departments", tags=["Departments"])


@router.get("/")
def get_departments(db: Session = Depends(get_db)):
    """Return the active department directory for selectors and routing."""
    departments = db.query(Department).filter(
        Department.is_active.is_(True)
    ).order_by(Department.id).all()

    return [
        {
            "id": department.id,
            "department_code": department.department_code,
            "name": department.name,
            "description": department.description,
            "jurisdiction_type": department.jurisdiction_type,
            "jurisdiction_mapping": department.jurisdiction_mapping,
        }
        for department in departments
    ]
