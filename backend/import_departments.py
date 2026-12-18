
import csv
from pathlib import Path

from app.database import SessionLocal
from app.models.department import Department

BASE_DIR = Path(__file__).resolve().parent.parent
CSV_FILE = BASE_DIR / "data" / "department_directory.csv"


def to_bool(value):
    return str(value).strip().lower() == "true"


def import_departments():
    db = SessionLocal()

    try:
        with open(CSV_FILE, "r", encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file)

            imported = 0
            updated = 0

            for row in reader:
                department = db.query(Department).filter(
                    Department.department_code == row["department_id"]
                ).first()

                if department is None:
                    department = Department(
                        department_code=row["department_id"]
                    )
                    db.add(department)
                    imported += 1
                else:
                    updated += 1

                department.name = row["department_name"]
                department.description = row["service_scope"]
                department.jurisdiction_type = row["jurisdiction_type"]
                department.jurisdiction_mapping = row["jurisdiction_mapping"]
                department.contact_email_demo = row["contact_email_demo"]
                department.contact_channel = row["contact_channel"]
                department.mock_webhook_id = row["mock_webhook_id"]
                department.is_real_contact = to_bool(row["is_real_contact"])
                department.notes = row["notes"]
                department.is_active = True

            db.commit()

            print("Department import completed!")
            print("New departments:", imported)
            print("Updated departments:", updated)

    except Exception as error:
        db.rollback()
        print("Department import failed:", repr(error))

    finally:
        db.close()


if __name__ == "__main__":
    import_departments()
