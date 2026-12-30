import os
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json

os.environ.setdefault("DATABASE_URL", "sqlite:///./test.db")

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.database import Base
from app.models.department import Department
from app.models.grievance import Grievance
from app.models.grievance_category import GrievanceCategory
from app.models.policy import GrievanceWorkOrder, PolicyUpdate
from app.models.user import User
from app.routes.policy_routes import AnswersRequest, add_case_answers
from app.services import live_policy

SAMPLES = Path(__file__).parent / "policy_updates"


def sample(name):
    return json.loads((SAMPLES / f"{name}.json").read_text(encoding="utf-8"))


class LivePolicyTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", poolclass=StaticPool)
        Base.metadata.create_all(engine)
        self.db = sessionmaker(bind=engine, autoflush=False)()
        self.citizen = User(full_name="Citizen", email="c@example.com", role="citizen", is_active=True)
        works = Department(department_code="D001", name="Public Works Department")
        self.db.add_all([self.citizen, works])
        self.db.flush()
        self.db.add(GrievanceCategory(
            category_code="C001", category="Roads", subcategory="Potholes",
            responsible_department_id=works.id, responsible_department=works.name,
            sla_days=5, default_priority="HIGH",
        ))
        self.submitted = datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc)
        self.case = Grievance(
            citizen_id=self.citizen.id, title="Pothole in Nanded", description="Deep pothole on the road",
            category_code="C001", department_id=works.id, status="submitted",
            created_at=self.submitted, sla_days_snapshot=5,
            sla_due_at=self.submitted + timedelta(days=5),
        )
        self.db.add(self.case)
        self.db.commit()

    def due(self):
        return self.case.sla_due_at.replace(tzinfo=None)

    def test_v2_keeps_case_and_counts_from_submission(self):
        case_id = self.case.id
        result = live_policy.apply_update(self.db, sample("v2"), None)
        self.assertEqual(result["status"], "applied")
        self.assertEqual(self.case.id, case_id)
        self.assertEqual(self.case.department_name, "Road Inspection Department")
        self.assertEqual(self.due(), (self.submitted + timedelta(days=4)).replace(tzinfo=None))
        self.assertEqual(result["cases"][0]["missing_questions"], ["Nearest landmark"])
        self.assertEqual(self.case.review_history[-1]["action"], "policy_updated")

    def test_same_update_twice_creates_one_work_order(self):
        live_policy.apply_update(self.db, sample("v2"), None)
        again = live_policy.apply_update(self.db, sample("v2"), None)
        self.assertEqual(again["status"], "already_applied")
        self.assertEqual(self.db.query(GrievanceWorkOrder).count(), 1)
        self.assertEqual(len(self.case.review_history), 1)

    def test_bad_update_keeps_previous_rules_then_v4_applies(self):
        live_policy.apply_update(self.db, sample("v2"), None)
        with self.assertRaises(live_policy.UpdateRejected):
            live_policy.apply_update(self.db, sample("v3"), None)
        self.assertEqual(live_policy.active_version(self.db), 2)
        self.assertEqual(self.case.sla_days_snapshot, 4)
        self.assertEqual(self.db.query(PolicyUpdate).filter_by(status="rejected").count(), 1)
        live_policy.apply_update(self.db, sample("v4"), None)
        self.assertEqual(live_policy.active_version(self.db), 4)
        self.assertEqual(self.db.query(GrievanceWorkOrder).count(), 1)

    def test_versions_must_be_applied_in_order(self):
        with self.assertRaises(live_policy.UpdateRejected):
            live_policy.apply_update(self.db, sample("v4"), None)
        self.assertEqual(live_policy.active_version(self.db), 1)

    def test_only_missing_answers_are_saved(self):
        live_policy.apply_update(self.db, sample("v2"), None)
        first = add_case_answers(self.case.id, AnswersRequest(answers={"nearest_landmark": "Bus stand"}), self.db, self.citizen)
        self.assertEqual(first["missing_fields"], [])
        second = add_case_answers(self.case.id, AnswersRequest(answers={"nearest_landmark": "Changed"}), self.db, self.citizen)
        self.assertEqual(second["answers"][0]["value"], "Bus stand")

    def test_started_work_is_not_reassigned(self):
        self.case.status = "in_progress"
        self.db.commit()
        result = live_policy.apply_update(self.db, sample("v2"), None)
        self.assertFalse(result["cases"][0]["reassigned"])
        self.assertEqual(self.case.department_name, "Public Works Department")
        self.assertEqual(self.case.sla_days_snapshot, 4)


if __name__ == "__main__":
    unittest.main()
