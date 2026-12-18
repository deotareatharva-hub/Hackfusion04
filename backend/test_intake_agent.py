
from app.ai.nodes.intake import intake_agent
sample_grievance = {
    "title": "Damaged road in residential area",
    "description": "There are several large potholes on the road near the main market. It has become difficult for vehicles to travel safely.",
    "location": "Nanded, Maharashtra"
}

result = intake_agent(sample_grievance)

print("\n========== INTAKE AGENT RESULT ==========")
print("AI Category:", result.get("ai_category"))
print("Confidence:", result.get("confidence"))
print("Extracted Fields:", result.get("extracted_fields"))
print("Missing Fields:", result.get("missing_fields"))
print("Errors:", result.get("errors", []))
