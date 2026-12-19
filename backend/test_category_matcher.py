
from app.ai.nodes.category_matcher import category_matcher

test_cases = [
    {
        "ai_category": "Roads and Infrastructure",
        "title": "Damaged road"
    },
    {
    "ai_category": "Water Supply and Sanitation",
    "title": "Water leakage from pipeline",
    "description": "There is continuous leakage from the main water supply pipeline near our residential area, causing water wastage."
},
    {
        "ai_category": "Unknown Category",
        "title": "Unknown issue"
    }
]

for test in test_cases:
    result = category_matcher(test)

    print("\n========== CATEGORY MATCH RESULT ==========")
    print("AI Category:", test["ai_category"])
    print("Matched Code:", result.get("category_code"))
    print("Match Status:", result.get("category_match_status"))
    print("Match Details:", result.get("category_match_details"))
    print("Human Review:", result.get("requires_human_review"))
    print("Errors:", result.get("errors", []))
