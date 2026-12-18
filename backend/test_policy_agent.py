
from app.ai.nodes.policy import policy_agent


def run_test(name, grievance):
    print(f"\n========== {name} ==========")

    result = policy_agent(grievance)

    print("Category:", result.get("policy_category"))
    print("Sensitive:", result.get("is_sensitive"))
    print("Identity Hiding:", result.get("identity_hiding"))
    print("Auto Resolution:", result.get("auto_resolution_allowed"))
    print("Human Review:", result.get("requires_human_review"))
    print("Policy Flags:", result.get("policy_flags"))
    print("Review Reason:", result.get("human_review_reason"))
    print("Department ID:", result.get("recommended_department_id"))
    print("SLA Days:", result.get("sla_days"))
    print("Errors:", result.get("errors", []))


# Test 1: Normal road grievance
normal_grievance = {
    "title": "Damaged road",
    "description": "Several potholes are present near the market.",
    "category_code": "C001"
}

# Test 2: Sensitive grievance
sensitive_grievance = {
    "title": "Women's safety concern",
    "description": "A woman has reported a harassment concern.",
    "category_code": "C017"
}

run_test("NORMAL GRIEVANCE", normal_grievance)
run_test("SENSITIVE GRIEVANCE", sensitive_grievance)
