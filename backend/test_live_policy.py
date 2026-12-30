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
from app.models.grievance_escalation import GrievanceEscalation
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


    def csv_snapshot(self, version=2):
        return {
            "kind": "csv_policy_snapshot",
            "version": version,
            "departments": [{
                "department_id": "D001", "department_name": "Public Works",
                "service_scope": "Road maintenance", "jurisdiction_type": "taluka",
                "jurisdiction_mapping": "Nanded", "contact_email_demo": "",
                "contact_channel": "email", "mock_webhook_id": "mock-d001",
                "is_real_contact": "False", "notes": "Synthetic demo",
            }],
            "fields": [{
                "field_id": "nearest_landmark", "prompt": "Nearest landmark",
                "type": "text", "constraint": "",
            }],
            "categories": [{
                "category_id": "C001", "category": "Roads", "subcategory": "Potholes",
                "responsible_department_id": "D001", "responsible_department": "Public Works",
                "default_assignee": "Demo Officer", "sla_days": "5",
                "sensitive": "False", "identity_hiding": "False",
                "default_priority": "medium", "auto_resolution_allowed": "True",
                "policy_note": "Synthetic policy", "required_fields": "nearest_landmark",
                "evidence_mode": "before_after", "escalation_hours": "24|12",
            }],
            "local_rules": [{
                "category_id": "C001", "taluka": "Nanded", "department_id": "D001",
                "sla_days": "3", "require_review": "True",
            }],
        }

    def test_csv_snapshot_activation_recalculates_sla_and_preserves_case(self):
        self.case.location = "Maharashtra, Nanded, Nanded, Nanded, Shivaji Nagar"
        original_id = self.case.id
        result = live_policy.apply_csv_snapshot(self.db, self.csv_snapshot(), None)
        self.db.refresh(self.case)
        self.assertEqual(result["status"], "applied")
        self.assertEqual(self.case.id, original_id)
        self.assertEqual(self.case.status, "submitted")
        self.assertEqual(self.case.sla_days_snapshot, 3)
        self.assertEqual(self.due(), (self.submitted + timedelta(days=3)).replace(tzinfo=None))
        self.assertTrue(self.case.requires_human_review)
        self.assertEqual(self.db.query(GrievanceWorkOrder).count(), 1)
        self.assertEqual(live_policy.active_version(self.db), 2)

    def test_csv_activation_preserves_full_existing_review_history(self):
        self.case.review_history = [{"action": "legacy", "index": i} for i in range(125)]
        self.db.commit()
        live_policy.apply_csv_snapshot(self.db, self.csv_snapshot(), None)
        self.db.refresh(self.case)
        self.assertEqual(len(self.case.review_history), 126)
        self.assertEqual(self.case.review_history[0]["index"], 0)
        self.assertEqual(self.case.review_history[-1]["action"], "policy_updated")

    def test_csv_local_override_applies_to_new_case_policy_resolution(self):
        snapshot = self.csv_snapshot()
        snapshot["departments"].append({
            "department_id": "D002", "department_name": "Taluka Road Cell",
            "service_scope": "Local road work", "jurisdiction_type": "taluka",
            "jurisdiction_mapping": "Nanded", "contact_email_demo": "",
            "contact_channel": "email", "mock_webhook_id": "mock-d002",
            "is_real_contact": "False", "notes": "Synthetic",
        })
        snapshot["local_rules"][0]["department_id"] = "D002"
        live_policy.apply_csv_snapshot(self.db, snapshot, None)
        policy = live_policy.effective_policy(
            self.db, self.db.query(GrievanceCategory).filter_by(category_code="C001").one(),
            "Maharashtra, Nanded, Nanded, Nanded, Shivaji Nagar",
        )
        self.assertEqual(policy["department_name"], "Taluka Road Cell")
        self.assertEqual(policy["sla_days"], 3)
        self.assertTrue(policy["require_review"])

    def test_csv_snapshot_repeat_is_idempotent(self):
        snapshot = self.csv_snapshot()
        live_policy.apply_csv_snapshot(self.db, snapshot, None)
        again = live_policy.apply_csv_snapshot(self.db, snapshot, None)
        self.assertEqual(again["status"], "already_applied")
        self.assertEqual(self.db.query(PolicyUpdate).filter_by(status="applied").count(), 1)
        self.assertEqual(self.db.query(GrievanceWorkOrder).count(), 1)
        self.assertEqual(len(self.case.review_history), 1)

    def test_csv_escalation_hours_apply_to_supervisor_and_senior_levels(self):
        self.case.status = "in_progress"
        self.db.commit()
        live_policy.apply_csv_snapshot(self.db, self.csv_snapshot(), None)
        # Replace the snapshot timer with the V4-style two-stage policy.
        snapshot = self.csv_snapshot()
        snapshot["version"] = 3
        snapshot["categories"][0]["escalation_hours"] = "6|9"
        live_policy.apply_csv_snapshot(self.db, snapshot, None)
        from app.services.grievance_escalation import escalate_grievance
        now = datetime(2026, 12, 30, 10, 0, tzinfo=timezone.utc)
        first = escalate_grievance(self.db, self.case, "sla_missed", "First deadline missed", now)
        self.db.flush()
        self.assertEqual(first.to_level, "supervisor")
        self.assertEqual(first.next_deadline, now + timedelta(hours=6))
        duplicate = escalate_grievance(
            self.db, self.case, "sla_missed", "Duplicate scheduler delivery", now
        )
        self.db.flush()
        self.assertEqual(duplicate.id, first.id)
        self.assertEqual(self.db.query(GrievanceEscalation).count(), 1)
        supervisor_deadline = now + timedelta(hours=6)
        second = escalate_grievance(self.db, self.case, "sla_missed", "Supervisor deadline missed",
                                    supervisor_deadline)
        self.db.flush()
        self.assertEqual(second.to_level, "senior_officer")
        self.assertEqual(second.next_deadline, supervisor_deadline + timedelta(hours=9))

    def test_policy_activation_preserves_active_escalation_deadline(self):
        active_deadline = datetime(2027, 1, 2, 10, 0, tzinfo=timezone.utc)
        self.case.status = "in_progress"
        self.case.sla_due_at = active_deadline
        self.db.add(GrievanceEscalation(
            grievance_id=self.case.id, trigger_key="g1:sla_missed:duty_officer:initial",
            trigger_type="sla_missed", from_level="duty_officer", to_level="supervisor",
            reason="Original SLA missed", previous_deadline=self.submitted + timedelta(days=5),
            next_deadline=active_deadline,
        ))
        self.db.commit()
        result = live_policy.apply_csv_snapshot(self.db, self.csv_snapshot(), None)
        self.db.refresh(self.case)
        order = self.db.query(GrievanceWorkOrder).filter_by(grievance_id=self.case.id).one()
        self.assertEqual(result["status"], "applied")
        self.assertEqual(self.case.sla_due_at.replace(tzinfo=timezone.utc), active_deadline)
        self.assertEqual(order.due_at.replace(tzinfo=timezone.utc), active_deadline)
        # No location supplied: category default SLA applies while the active escalation deadline is preserved.
        self.assertEqual(self.case.sla_days_snapshot, 5)

    def test_policy_activation_preserves_terminal_human_intervention_state(self):
        self.case.status = "pending_review"
        self.case.sla_due_at = None
        self.db.add(GrievanceEscalation(
            grievance_id=self.case.id, trigger_key="g1:sla_missed:senior_officer:terminal",
            trigger_type="sla_missed", from_level="senior_officer", to_level="human_intervention",
            reason="Senior deadline missed", previous_deadline=self.submitted + timedelta(days=5),
            next_deadline=None,
        ))
        self.db.commit()
        live_policy.apply_csv_snapshot(self.db, self.csv_snapshot(), None)
        self.db.refresh(self.case)
        self.assertIsNone(self.case.sla_due_at)
        self.assertTrue(self.case.requires_human_review)
        self.assertEqual(self.case.status, "pending_review")

    def test_csv_dynamic_answer_types_and_constraints_are_enforced(self):
        snapshot = self.csv_snapshot()
        snapshot["fields"] = [
            {"field_id": "age", "prompt": "Age", "type": "integer", "constraint": "1..120"},
            {"field_id": "consent", "prompt": "Consent", "type": "boolean", "constraint": ""},
            {"field_id": "site_type", "prompt": "Site type", "type": "enum", "constraint": "Road|Footpath"},
        ]
        snapshot["categories"][0]["required_fields"] = "age|consent|site_type"
        live_policy.apply_csv_snapshot(self.db, snapshot, None)
        self.assertEqual(
            live_policy.validate_policy_answers(
                self.db, self.case, {"age": "21", "consent": "True", "site_type": "Road"}
            ),
            {"age": "21", "consent": "true", "site_type": "Road"},
        )
        for invalid in (
            {"age": "21.5"},
            {"age": "121"},
            {"consent": "yes"},
            {"site_type": "Highway"},
        ):
            with self.assertRaises(live_policy.UpdateRejected):
                live_policy.validate_policy_answers(self.db, self.case, invalid)

    def test_csv_snapshot_out_of_order_does_not_mutate_database(self):
        with self.assertRaises(live_policy.UpdateRejected):
            live_policy.apply_csv_snapshot(self.db, self.csv_snapshot(version=3), None)
        self.db.refresh(self.case)
        self.assertEqual(live_policy.active_version(self.db), 1)
        self.assertEqual(self.case.sla_days_snapshot, 5)
        self.assertEqual(self.db.query(GrievanceWorkOrder).count(), 0)
        self.assertEqual(self.db.query(PolicyUpdate).count(), 0)

    def test_started_work_is_not_reassigned(self):
        self.case.status = "in_progress"
        self.db.commit()
        result = live_policy.apply_update(self.db, sample("v2"), None)
        self.assertFalse(result["cases"][0]["reassigned"])
        self.assertEqual(self.case.department_name, "Public Works Department")
        self.assertEqual(self.case.sla_days_snapshot, 4)


if __name__ == "__main__":
    unittest.main()
