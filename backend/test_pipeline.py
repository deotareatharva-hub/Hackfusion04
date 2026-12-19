
from app.ai.pipeline import grievance_pipeline

sample_grievance = {
    "title": "Water pipeline leakage near residential area",
    "description": (
        "A water pipeline is continuously leaking near our houses. "
        "A large amount of drinking water is being wasted."
    ),
    "location": "Nanded, Maharashtra"
}

result = grievance_pipeline(sample_grievance)

print("\n========== FINAL GRIEVANCE RESULT ==========")
print("AI Category:", result.get("ai_category"))
print("Confidence:", result.get("confidence"))
print("Official Category Code:", result.get("category_code"))
print("Category Match:", result.get("category_match_status"))
print("Sensitive:", result.get("is_sensitive"))
print("Identity Hiding:", result.get("identity_hiding"))
print("Auto Resolution:", result.get("auto_resolution_allowed"))
print("Human Review:", result.get("requires_human_review"))
print("Review Reason:", result.get("human_review_reason"))
print("Policy Flags:", result.get("policy_flags"))
print("Errors:", result.get("errors", []))

print("\nCategory Match Details:")
print(result.get("category_match_details"))