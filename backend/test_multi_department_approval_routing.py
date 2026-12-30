"""Tests for automatically routing validated multi-department work on review approval."""

import unittest
from datetime import datetime, timedelta, timezone

from pgvector.sqlalchemy import Vector
from sqlalchemy import create_engine, event
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.models.audit_log import AuditLog
from app.models.department import Department
from app.models.grievance import Grievance
from app.models.role_profiles import DepartmentAdmin
from app.models.task_coordination import (
    GrievanceTask,
    TaskDependency,
    TaskParentDependency,
)
from app.services.task_coordination import (
    release_ready_tasks_after_parent_approval,
    task_dependencies_complete,
)
from app.models.user import User
from app.models.workflow import Notification
from app.routes.admin_routes import (
    ConfirmedDepartmentDependency,
    _create_approved_department_tasks,
)


@compiles(Vector, "sqlite")
def _compile_vector_for_sqlite(_type, _compiler, **_kw):
    return "BLOB"


TEST_TABLES = [
    Department.__table__,
    User.__table__,
    Grievance.__table__,
    DepartmentAdmin.__table__,
    GrievanceTask.__table__,
    TaskDependency.__table__,
    TaskParentDependency.__table__,
    AuditLog.__table__,
    Notification.__table__,
]


class ApprovedDepartmentTaskRoutingTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        @event.listens_for(self.engine, "connect")
        def _enable_sqlite_foreign_keys(connection, _record):
            cursor = connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(bind=self.engine, tables=TEST_TABLES)
        self.SessionLocal = sessionmaker(
            bind=self.engine,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
        self.db = self.SessionLocal()

        self.water = Department(
            department_code="WATER",
            name="Water Supply Department",
            is_active=True,
        )
        self.roads = Department(
            department_code="ROADS",
            name="Public Works Department",
            is_active=True,
        )
        self.electricity = Department(
            department_code="ELECTRIC",
            name="Electricity Distribution Department",
            is_active=True,
        )
        self.db.add_all([self.water, self.roads, self.electricity])
        self.db.flush()

        self.citizen = User(
            full_name="Routing Test Citizen",
            email="routing-citizen@example.test",
            role="citizen",
            is_active=True,
        )
        self.system_admin = User(
            full_name="Routing Test Admin",
            email="routing-admin@example.test",
            role="system_admin",
            is_active=True,
        )
        self.roads_admin = User(
            full_name="Roads Department Admin",
            email="routing-roads-admin@example.test",
            role="department_admin",
            is_active=True,
        )
        self.electricity_admin = User(
            full_name="Electricity Department Admin",
            email="routing-electricity-admin@example.test",
            role="department_admin",
            is_active=True,
        )
        self.db.add_all([
            self.citizen,
            self.system_admin,
            self.roads_admin,
            self.electricity_admin,
        ])
        self.db.flush()

        self.db.add_all([
            DepartmentAdmin(user_id=self.roads_admin.id, department_id=self.roads.id),
            DepartmentAdmin(user_id=self.electricity_admin.id, department_id=self.electricity.id),
        ])
        self.grievance = Grievance(
            citizen_id=self.citizen.id,
            title="Burst water pipeline damaged road and electric pole",
            description="A burst water pipeline damaged the road and electric pole.",
            location="Test location",
            department_id=self.water.id,
            status="submitted",
            priority="high",
            requires_human_review=False,
            sla_due_at=datetime.now(timezone.utc) + timedelta(days=5),
            ai_review_data={
                "multi_department_detection_status": "completed",
                "multi_department_impacts": [
                    {
                        "department_code": "WATER",
                        "service": "Water Supply Pipeline",
                        "work_summary": "Repair the burst pipeline.",
                        "evidence": "burst water pipeline",
                    },
                    {
                        "department_code": "ROADS",
                        "service": "Road Surface",
                        "work_summary": "Inspect and repair road surface damage.",
                        "evidence": "damaged road",
                    },
                    {
                        "department_code": "ELECTRIC",
                        "service": "Electrical Pole",
                        "work_summary": "Inspect the damaged electric pole.",
                        "evidence": "damaged electric pole",
                    },
                ],
                "multi_department_suggested_dependencies": [
                    {
                        "task_department_code": "ELECTRIC",
                        "depends_on_department_code": "ROADS",
                        "reason": "The pole inspection should follow road access restoration.",
                        "confidence": 0.9,
                    }
                ],
            },
        )
        self.db.add(self.grievance)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(bind=self.engine, tables=TEST_TABLES)
        self.engine.dispose()

    def test_approval_creates_only_additional_department_tasks_and_confirmed_dependencies(self):
        result = _create_approved_department_tasks(
            self.db,
            self.grievance,
            self.system_admin,
            [
                ConfirmedDepartmentDependency(
                    task_department_code="ELECTRIC",
                    depends_on_department_code="ROADS",
                )
            ],
        )
        self.db.commit()

        tasks = self.db.query(GrievanceTask).filter(
            GrievanceTask.grievance_id == self.grievance.id
        ).all()
        task_by_department = {task.department_id: task for task in tasks}

        self.assertEqual(result["created_count"], 2)
        self.assertEqual({task.department_id for task in tasks}, {self.roads.id, self.electricity.id})
        self.assertNotIn(self.water.id, task_by_department)
        self.assertEqual(task_by_department[self.roads.id].status, "ready")
        self.assertEqual(task_by_department[self.electricity.id].status, "blocked")
        self.assertEqual(self.db.query(TaskDependency).count(), 1)
        self.assertEqual(
            result["confirmed_dependencies"],
            [{"task_department_code": "ELECTRIC", "depends_on_department_code": "ROADS"}],
        )

        # Approval retry/replay must not create a second task for a department.
        replay = _create_approved_department_tasks(
            self.db,
            self.grievance,
            self.system_admin,
            [
                ConfirmedDepartmentDependency(
                    task_department_code="ELECTRIC",
                    depends_on_department_code="ROADS",
                )
            ],
        )
        self.db.commit()
        self.assertEqual(replay["created_count"], 0)
        self.assertEqual(
            self.db.query(GrievanceTask).filter(
                GrievanceTask.grievance_id == self.grievance.id
            ).count(),
            2,
        )

    def test_unchecked_dependency_remains_advisory(self):
        result = _create_approved_department_tasks(
            self.db,
            self.grievance,
            self.system_admin,
            [],
        )
        self.db.commit()

        tasks = self.db.query(GrievanceTask).filter(
            GrievanceTask.grievance_id == self.grievance.id
        ).all()
        self.assertEqual(result["created_count"], 2)
        self.assertEqual(self.db.query(TaskDependency).count(), 0)
        self.assertTrue(all(task.status == "ready" for task in tasks))
        self.assertEqual(len(result["unconfirmed_dependencies"]), 1)

    def test_secondary_task_waits_for_primary_grievance_then_releases(self):
        review_data = dict(self.grievance.ai_review_data or {})
        suggestions = list(review_data.get("multi_department_suggested_dependencies") or [])
        suggestions.append({
            "task_department_code": "ROADS",
            "depends_on_department_code": "WATER",
            "reason": "Road restoration must wait for the primary water repair.",
            "confidence": 0.88,
        })
        review_data["multi_department_suggested_dependencies"] = suggestions
        self.grievance.ai_review_data = review_data

        result = _create_approved_department_tasks(
            self.db,
            self.grievance,
            self.system_admin,
            [
                ConfirmedDepartmentDependency(
                    task_department_code="ELECTRIC",
                    depends_on_department_code="ROADS",
                ),
                ConfirmedDepartmentDependency(
                    task_department_code="ROADS",
                    depends_on_department_code="WATER",
                ),
            ],
        )
        self.db.commit()

        tasks = self.db.query(GrievanceTask).filter(
            GrievanceTask.grievance_id == self.grievance.id
        ).all()
        task_by_department = {task.department_id: task for task in tasks}
        road_task = task_by_department[self.roads.id]
        electricity_task = task_by_department[self.electricity.id]

        self.assertEqual(result["created_count"], 2)
        self.assertEqual(self.db.query(TaskDependency).count(), 1)
        self.assertEqual(self.db.query(TaskParentDependency).count(), 1)
        self.assertEqual(road_task.status, "blocked")
        self.assertEqual(electricity_task.status, "blocked")
        self.assertFalse(task_dependencies_complete(self.db, road_task.id))
        dependency_types = {
            item.get("dependency_type")
            for item in result["confirmed_dependencies"]
        }
        self.assertIn("parent_grievance_workflow", dependency_types)

        # The secondary task becomes ready only after the Department Admin
        # approves the primary grievance's repair; its own prerequisite chain
        # still remains enforced.
        self.grievance.status = "awaiting_citizen"
        self.db.flush()
        released = release_ready_tasks_after_parent_approval(
            self.db,
            self.grievance,
            self.system_admin,
        )
        self.db.commit()

        self.assertEqual(released, [road_task.id])
        self.assertEqual(road_task.status, "ready")
        self.assertEqual(electricity_task.status, "blocked")
        self.assertTrue(task_dependencies_complete(self.db, road_task.id))
        self.assertTrue(self.db.query(Notification).filter(
            Notification.task_id == road_task.id,
            Notification.title == "Department task is ready",
        ).count() >= 1)


if __name__ == "__main__":
    unittest.main()
