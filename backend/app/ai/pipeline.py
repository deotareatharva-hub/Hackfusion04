from app.ai.nodes.intake import intake_agent
from app.ai.nodes.category_matcher import category_matcher
from app.ai.nodes.historical_retriever import historical_retriever
from app.ai.nodes.policy import policy_agent


def grievance_pipeline(state: dict) -> dict:
    """
    Execute the GrievSathi AI pipeline.

    Historical precedents are retrieved first and supplied as context to
    downstream agents. They are explicitly non-authoritative evidence.
    Flow: Historical Retrieval -> Intake -> Category Matcher -> Policy Guard.
    """

    print("\n========== HISTORICAL CASE RETRIEVER ==========")
    state = historical_retriever(state)

    print("\n========== INTAKE AGENT ==========")
    state = intake_agent(state)

    print("\n========== CATEGORY MATCHER ==========")
    state = category_matcher(state)

    print("\n========== POLICY AGENT ==========")
    state = policy_agent(state)

    return state
