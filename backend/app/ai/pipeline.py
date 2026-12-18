
from app.ai.nodes.intake import intake_agent
from app.ai.nodes.category_matcher import category_matcher
from app.ai.nodes.policy import policy_agent


def grievance_pipeline(state: dict) -> dict:
    """
    Execute the initial GrievSathi AI pipeline.

    Flow:
    Intake -> Category Matcher -> Policy Agent
    """

    print("\n========== INTAKE AGENT ==========")
    state = intake_agent(state)

    print("\n========== CATEGORY MATCHER ==========")
    state = category_matcher(state)

    # Do not apply a category-specific policy if matching failed.
    if state.get("category_match_status") != "matched":
        state["requires_human_review"] = True
        state["human_review_reason"] = (
            "Official category could not be verified. "
            "Human review is required."
        )
        return state

    print("\n========== POLICY AGENT ==========")
    state = policy_agent(state)

    return state
