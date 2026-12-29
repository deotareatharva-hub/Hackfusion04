import unittest

from app.services.task_coordination import (
    dependency_would_create_cycle,
    handoff_loop_detected,
)


class TaskCoordinationRuleTests(unittest.TestCase):
    def test_direct_dependency_cycle_is_rejected(self):
        self.assertTrue(dependency_would_create_cycle([], 10, 10))

    def test_transitive_dependency_cycle_is_rejected(self):
        # 10 waits for 20, and 20 waits for 30. Making 30 wait for 10 closes a cycle.
        edges = [(10, 20), (20, 30)]
        self.assertTrue(dependency_would_create_cycle(edges, 30, 10))

    def test_independent_dependencies_can_run_in_parallel(self):
        edges = [(10, 20), (11, 21)]
        self.assertFalse(dependency_would_create_cycle(edges, 12, 20))

    def test_return_to_previous_department_without_progress_is_a_loop(self):
        history = [(4, 7, 0)]
        self.assertTrue(handoff_loop_detected(
            history,
            target_department_id=4,
            current_progress_revision=0,
        ))

    def test_meaningful_progress_breaks_the_handoff_loop(self):
        history = [(4, 7, 0)]
        self.assertFalse(handoff_loop_detected(
            history,
            target_department_id=4,
            current_progress_revision=1,
        ))

    def test_progress_after_latest_departure_prevents_a_false_loop(self):
        history = [(4, 7, 0), (7, 9, 1), (4, 9, 2)]
        self.assertFalse(handoff_loop_detected(
            history,
            target_department_id=4,
            current_progress_revision=3,
        ))


if __name__ == "__main__":
    unittest.main()
