import json
import os

from dotenv import load_dotenv
from google import genai

from app.ai.state import GrievanceState

load_dotenv()


def intake_agent(state: GrievanceState) -> GrievanceState:
    """
    Extract structured information from a citizen's grievance.
    """
    title = state.get("title", "")
    description = state.get("description", "")
    location = state.get("location", "")

    prompt = f"""
    You are the Intake Agent of GrievSathi, a grievance redressal platform.

    Analyze the citizen's grievance and return ONLY valid JSON.

    Grievance title: {title}
    Grievance description: {description}
    Location: {location}

    Return this JSON structure:
    {{
        "category": "best matching grievance category",
        "confidence": 0.0,
        "extracted_fields": {{
            "issue": "",
            "location": "",
            "department_hint": ""
        }},
        "missing_fields": []
    }}

    Rules:
    - Do not invent facts.
    - Use the grievance information provided.
    - If information is missing, mention it in missing_fields.
    - Confidence must be between 0 and 1.
    """

    try:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not configured.")

        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
            contents=prompt,
        )

        if not response.text:
            raise ValueError("Gemini returned an empty response.")

        result = json.loads(response.text)
        state["ai_category"] = result.get("category", "")
        state["confidence"] = float(result.get("confidence", 0))
        state["extracted_fields"] = result.get("extracted_fields", {})
        state["missing_fields"] = result.get("missing_fields", [])

    except Exception as exc:
        state.setdefault("errors", []).append(
            f"Intake Agent error: {str(exc)}"
        )

    return state
