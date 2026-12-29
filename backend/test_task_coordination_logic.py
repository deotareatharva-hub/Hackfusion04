from app.services.task_coordination import (
    dependency_would_create_cycle,
    handoff_loop_detected,
)


def test_direct_dependency_cycle_is_rejected():
    assert dependency_would_create_cycle([], 10, 10)


def test_transitive_dependency_cycle_is_rejected():
    # 10 waits for 20, and 20 waits for 30. Making 30 wait for 10 closes a cycle.
    edges = [(10, 20), (20, 30)]
    assert dependency_would_create_cycle(edges, 30, 10)


def test_independent_dependencies_can_run_in_parallel():
    edges = [(10, 20), (11, 21)]
    assert not dependency_would_create_cycle(edges, 12, 20)


def test_return_to_previous_department_without_progress_is_a_loop():
    history = [(4, 7, 0)]
    assert handoff_loop_detected(history, target_department_id=4, current_progress_revision=0)


def test_meaningful_progress_breaks_the_handoff_loop():
    history = [(4, 7, 0)]
    assert not handoff_loop_detected(
        history,
        target_department_id=4,
        current_progress_revision=1,
    )


def test_only_the_latest_transfer_from_target_department_is_considered():
    history = [(4, 7, 0), (7, 9, 1), (4, 9, 2)]
    assert not handoff_loop_detected(
        history,
        target_department_id=4,
        current_progress_revision=2,
    )
