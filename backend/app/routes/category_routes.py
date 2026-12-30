
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.grievance_category import GrievanceCategory
from app.services import live_policy

router = APIRouter(
    prefix="/api/categories",
    tags=["Categories"]
)


def _with_live_policy(db: Session, category: GrievanceCategory) -> dict:
    """Category master row with any applied live update layered on top."""
    row = {column.name: getattr(category, column.name) for column in category.__table__.columns}
    policy = live_policy.effective_policy(db, category)
    row["responsible_department_id"] = policy["department_id"]
    row["responsible_department"] = policy["department_name"]
    row["sla_days"] = policy["sla_days"]
    return row


@router.get("/")
def get_categories(db: Session = Depends(get_db)):
    categories = db.query(GrievanceCategory).order_by(
        GrievanceCategory.category_code
    ).all()
    return [_with_live_policy(db, category) for category in categories]


@router.get("/{category_code}")
def get_category(
    category_code: str,
    db: Session = Depends(get_db)
):
    category = db.query(GrievanceCategory).filter(
        GrievanceCategory.category_code == category_code
    ).first()

    if not category:
        raise HTTPException(
            status_code=404,
            detail="Category not found"
        )

    live = _with_live_policy(db, category)

    return {
        "category_code": category.category_code,
        "category": category.category,
        "subcategory": category.subcategory,
        "department_id": live["responsible_department_id"],
        "department_name": live["responsible_department"],
        "default_assignee": category.default_assignee,
        "sla_days": live["sla_days"],
        "sensitive": category.sensitive,
        "identity_hiding": category.identity_hiding,
        "default_priority": category.default_priority,
        "auto_resolution_allowed": category.auto_resolution_allowed,
        "policy_note": category.policy_note
    }
