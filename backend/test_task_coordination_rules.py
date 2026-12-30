"""Unit tests for pure department-coordination graph and hand-off rules."""

import unittest

from app.services.task_coordination import (
    dependency_would_create_cycle,
    handoff_loop_detected,
)


class DepartmentCoordinationRuleTests(unittest.TestCase):
    def test_dependency_cycle_is_rejected_but_parallel_tasks_are_allowed(self):
        # A waits for B; B waits for C. C waiting for A would close a cycle.
        existing = [(1, 2), (2, 3)]
        self.assertTrue(dependency_would_create_cycle(existing, 3, 1))
        self.assertFalse(dependency_would_create_cycle(existing, 4, 1))

    def test_self_dependency_is_rejected(self):
        self.assertTrue(dependency_would_create_cycle([], 7, 7))

    def test_return_to_previous_department_without_progress_is_a_loop(self):
        history = [(10, 20, 0)]
        self.assertTrue(handoff_loop_detected(history, 10, 0))

    def test_return_after_recorded_progress_is_not_a_loop(self):
        history = [(10, 20, 0)]
        self.assertFalse(handoff_loop_detected(history, 10, 1))

    def test_first_transfer_to_new_department_is_not_a_loop(self):
        history = [(10, 20, 0)]
        self.assertFalse(handoff_loop_detected(history, 30, 0))

    def test_latest_return_snapshot_controls_progress_comparison(self):
        history = [(10, 20, 0), (20, 30, 1)]
        # A meaningful progress revision happened after the first transfer.
        self.assertFalse(handoff_loop_detected(history, 10, 1))
        # A later transfer with no new progress must be treated as a loop.
        self.assertTrue(handoff_loop_detected(history, 20, 1))


if __name__ == "__main__":
    unittest.main()
