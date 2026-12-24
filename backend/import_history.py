
import csv
from pathlib import Path
from datetime import datetime

from app.database import SessionLocal
from app.models.grievance_history import GrievanceHistory
from app.services.history_provenance import is_verified_real_history_origin

BASE_DIR = Path(__file__).resolve().parent.parent
CSV_FILE = BASE_DIR / "data" / "mock_grievance_history.csv"


def to_bool(value):
    return str(value).strip().lower() == "true"


def parse_date(value):
    value = str(value).strip()
    if not value:
        return None
    return datetime.strptime(value, "%Y-%m-%d").date()


def import_history():
    db = SessionLocal()

    try:
        imported = 0
        updated = 0

        with open(CSV_FILE, "r", encoding="utf-8-sig", newline="") as file:
            rows = list(csv.DictReader(file))

        unverified_rows = [
            row.get("grievance_id", "unknown")
            for row in rows
            if not is_verified_real_history_origin(row.get("data_origin"))
        ]
        if unverified_rows:
            raise ValueError(
                "Refusing to import historical records without an approved real-data origin. "
                f"{len(unverified_rows)} row(s) are synthetic, demo, or unverified. "
                "Only LIVE_PRODUCTION, VERIFIED_REAL_IMPORT, REAL_PRODUCTION, or PRODUCTION are accepted."
            )

        for row in rows:
                grievance = db.query(GrievanceHistory).filter(
                    GrievanceHistory.grievance_code == row["grievance_id"]
                ).first()

                if grievance is None:
                    grievance = GrievanceHistory(
                        grievance_code=row["grievance_id"]
                    )
                    db.add(grievance)
                    imported += 1
                else:
                    updated += 1

                grievance.complaint_text = row["complaint_text"]
                grievance.category_code = row["category_id"]
                grievance.category = row["category"]
                grievance.subcategory = row["subcategory"]
                grievance.department_code = row["department_id"]

                grievance.broad_location_taluka = row["broad_location_taluka"]
                grievance.broad_location_locality = row["broad_location_locality"]

                grievance.submission_date = parse_date(row["submission_date"])
                grievance.resolution_date = parse_date(row["resolution_date"])

                grievance.status = row["status"]
                grievance.resolution_text = row["resolution_text"]
                grievance.citizen_feedback = row["citizen_feedback"]

                grievance.priority = row["priority"]
                grievance.sla_days = int(row["sla_days"]) if row["sla_days"] else None

                grievance.sensitive = to_bool(row["sensitive"])
                grievance.identity_hiding = to_bool(row["identity_hiding"])

                grievance.resolution_actor = row["resolution_actor"]
                grievance.ai_auto_closed = to_bool(row["ai_auto_closed"])
                grievance.data_origin = row["data_origin"]

                # CSV imports may change complaint text or privacy flags. Clear
                # stale vectors so the explicit backfill job regenerates only
                # privacy-eligible records from the latest source data.
                grievance.embedding = None
                grievance.embedding_model = None

        db.commit()

        print("Historical grievance import completed!")
        print("New records:", imported)
        print("Updated records:", updated)

    except Exception as error:
        db.rollback()
        print("Historical import failed:", repr(error))

    finally:
        db.close()


if __name__ == "__main__":
    import_history()
