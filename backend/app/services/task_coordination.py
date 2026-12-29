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
