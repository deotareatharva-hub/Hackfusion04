
import csv
from pathlib import Path

from app.database import SessionLocal
from app.models.department import Department
from app.models.grievance_category import GrievanceCategory

BASE_DIR = Path(__file__).resolve().parent.parent
CSV_FILE = BASE_DIR / "data" / "grievance_category_master.csv"


def to_bool(value):
    return str(value).strip().lower() == "true"


def import_categories():
    db = SessionLocal()

    try:
        imported = 0
        updated = 0

        with open(CSV_FILE, "r", encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file)

            for row in reader:
                department = db.query(Department).filter(
                    Department.department_code ==
                    row["responsible_department_id"]
                ).first()

                if not department:
                    raise ValueError(
                        f"Department not found: "
                        f"{row['responsible_department_id']}"
                    )

                category = db.query(GrievanceCategory).filter(
                    GrievanceCategory.category_code == row["category_id"]
                ).first()

                if category is None:
                    category = GrievanceCategory(
                        category_code=row["category_id"]
                    )
                    db.add(category)
                    imported += 1
                else:
                    updated += 1

                category.category = row["category"]
                category.subcategory = row["subcategory"]
                category.responsible_department_id = department.id
                category.responsible_department = row["responsible_department"]
                category.default_assignee = row["default_assignee"]
                category.sla_days = int(row["sla_days"])
                category.sensitive = to_bool(row["sensitive"])
                category.identity_hiding = to_bool(row["identity_hiding"])
                category.default_priority = row["default_priority"]
                category.auto_resolution_allowed = to_bool(
                    row["auto_resolution_allowed"]
                )
                category.policy_note = row["policy_note"]

        db.commit()

        print("Category import completed!")
        print("New categories:", imported)
        print("Updated categories:", updated)

    except Exception as error:
        db.rollback()
        print("Category import failed:", repr(error))

    finally:
        db.close()


if __name__ == "__main__":
    import_categories()
