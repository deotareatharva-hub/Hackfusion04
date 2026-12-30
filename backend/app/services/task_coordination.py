"""Pure coordination rules shared by the task API and its tests."""

from collections import defaultdict
from collections.abc import Iterable


def dependency_would_create_cycle(
    existing_edges: Iterable[tuple[int, int]],
    task_id: int,
    depends_on_task_id: int,
) -> bool:
    """Return True when adding task_id -> depends_on_task_id creates a cycle.

    Each edge means the first task waits for the second task. The graph may
    contain independent parallel branches; only a path back to task_id is a
    cycle.
    """
    if task_id == depends_on_task_id:
        return True

    prerequisites: dict[int, set[int]] = defaultdict(set)
    for dependent_id, prerequisite_id in existing_edges:
        prerequisites[dependent_id].add(prerequisite_id)

    pending = [depends_on_task_id]
    visited: set[int] = set()
    while pending:
        current_id = pending.pop()
        if current_id == task_id:
            return True
        if current_id in visited:
            continue
        visited.add(current_id)
        pending.extend(prerequisites.get(current_id, ()))
    return False


def handoff_loop_detected(
    transfer_snapshots: Iterable[tuple[int, int, int]],
    target_department_id: int,
    current_progress_revision: int,
) -> bool:
    """Detect a return to a prior sending department without recorded work.

    Snapshots are ordered oldest-to-newest and contain
    (from_department_id, to_department_id, progress_revision_at_transfer).
    Meaningful progress increments the task's progress_revision.
    """
    snapshots = list(transfer_snapshots)
    for from_department_id, _to_department_id, revision_at_transfer in reversed(snapshots):
        if from_department_id == target_department_id:
            return current_progress_revision <= revision_at_transfer
    return False


def task_dependencies_complete(db, task_id: int) -> bool:
    """Check both secondary-task and parent-grievance prerequisites."""
    from app.models.grievance import Grievance
    from app.models.task_coordination import (
        GrievanceTask,
        TaskDependency,
        TaskParentDependency,
    )

    task_statuses = (
        db.query(GrievanceTask.status)
        .join(TaskDependency, TaskDependency.depends_on_task_id == GrievanceTask.id)
        .filter(TaskDependency.task_id == task_id)
        .all()
    )
    if not all(status == "completed" for (status,) in task_statuses):
        return False

    parent_statuses = (
        db.query(Grievance.status)
        .join(
            TaskParentDependency,
            TaskParentDependency.depends_on_grievance_id == Grievance.id,
        )
        .filter(TaskParentDependency.task_id == task_id)
        .all()
    )
    return all(status in {"awaiting_citizen", "resolved"} for (status,) in parent_statuses)


def release_ready_tasks_after_parent_approval(db, grievance, actor) -> list[int]:
    """Release secondary tasks when their primary parent workflow is approved."""
    from app.models.audit_log import AuditLog
    from app.models.department import Department
    from app.models.role_profiles import DepartmentAdmin
    from app.models.task_coordination import GrievanceTask, TaskParentDependency
    from app.models.user import User
    from app.models.workflow import Notification

    dependencies = db.query(TaskParentDependency).filter(
        TaskParentDependency.depends_on_grievance_id == grievance.id
    ).order_by(TaskParentDependency.id).all()
    released_ids: list[int] = []

    for dependency in dependencies:
        task = db.query(GrievanceTask).filter(
            GrievanceTask.id == dependency.task_id
        ).with_for_update().first()
        if task is None or task.status != "blocked":
            continue
        if not task_dependencies_complete(db, task.id):
            continue

        task.status = "ready"
        released_ids.append(task.id)
        db.add(AuditLog(
            task_id=task.id,
            grievance_id=task.grievance_id,
            actor_user_id=actor.id if actor else None,
            action="task_parent_dependency_released",
            details={
                "depends_on_grievance_id": grievance.id,
                "parent_grievance_status": grievance.status,
                "dependency_type": "primary_grievance_workflow",
            },
        ))
        message = (
            f"Task #{task.id} is ready because the primary department's "
            f"workflow for grievance #{grievance.id} was approved."
        )
        recipient_ids = set()
        if task.assigned_officer_id:
            recipient_ids.add(task.assigned_officer_id)
        admin_ids = db.query(DepartmentAdmin.user_id).filter(
            DepartmentAdmin.department_id == task.department_id
        ).all()
        recipient_ids.update(user_id for (user_id,) in admin_ids)

        for user_id in recipient_ids:
            db.add(Notification(
                user_id=user_id,
                grievance_id=grievance.id,
                task_id=task.id,
                type="task",
                title="Department task is ready",
                message=message[:1000],
            ))

    return released_ids


def count_pending_required_tasks(db, grievance_id: int) -> int:
    """Count required secondary tasks that still prevent citizen confirmation."""
    from app.models.task_coordination import GrievanceTask

    return db.query(GrievanceTask.id).filter(
        GrievanceTask.grievance_id == grievance_id,
        GrievanceTask.required_for_closure.is_(True),
        GrievanceTask.status != "completed",
    ).count()
