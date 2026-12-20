from rapidfuzz import fuzz

from app.ai.state import GrievanceState
from app.database import SessionLocal
from app.models.grievance_category import GrievanceCategory


def _mark_unmatched(state: GrievanceState, reason: str) -> GrievanceState:
    state.pop("category_code", None)
    if state.get("category_match_status") not in {"ambiguous", "error"}:
        state["category_match_status"] = "unmatched"
    state["requires_human_review"] = True
    state["category_match_details"] = state.get("category_match_details") or {
        "reason": reason
    }
    flags = state.setdefault("policy_flags", [])
    if "CATEGORY_MATCH_REQUIRES_REVIEW" not in flags:
        flags.append("CATEGORY_MATCH_REQUIRES_REVIEW")
    return state


def category_matcher(state: GrievanceState) -> GrievanceState:
    """
    Validate the AI's selected code against the official category master.

    New intake requests return an exact official category_code. A fuzzy
    fallback remains for older callers that still provide only ai_category.
    """
    db = SessionLocal()

    try:
        categories = db.query(GrievanceCategory).all()
        if not categories:
            return _mark_unmatched(
                state,
                "The official category master contains no categories."
            )

        category_by_code = {
            category.category_code: category for category in categories
        }
        selected_code = str(state.get("category_code") or "").strip().upper()

        # Respect an explicit low-confidence or NO_MATCH decision from intake.
        # Do not let the fallback matcher override a deliberate review decision.
        if state.get("category_match_status") in {"ambiguous", "unmatched", "error"}:
            return _mark_unmatched(
                state,
                "The AI did not select one official category with sufficient confidence."
            )

        # Primary path: Gemini selected an ID from the official master.
        if selected_code:
            selected = category_by_code.get(selected_code)
            if not selected:
                return _mark_unmatched(
                    state,
                    "The AI returned a category code that is not in the official master."
                )

            state["category_code"] = selected.category_code
            state["category_match_status"] = "matched"
            state["category_match_details"] = {
                "category_code": selected.category_code,
                "category": selected.category,
                "subcategory": selected.subcategory,
                "department": selected.responsible_department,
                "match_score": 100.0,
                "confidence": state.get("confidence"),
                "match_method": "official_category_id",
            }
            state.pop("requires_human_review", None)
            return state

        # Backward-compatible fallback for any caller that supplies a label.
        ai_category = str(state.get("ai_category") or "").strip()
        title = str(state.get("title") or "").strip()
        description = str(state.get("description") or "").strip()
        grievance_context = f"{title} {description}".strip()

        if not ai_category or not grievance_context:
            return _mark_unmatched(
                state,
                "The AI category or complaint description was empty."
            )

        candidates = []
        for category in categories:
            official_category = category.category or ""
            official_subcategory = category.subcategory or ""
            combined_label = f"{official_category} {official_subcategory}"

            label_score = max(
                fuzz.token_set_ratio(ai_category.lower(), official_category.lower()),
                fuzz.token_set_ratio(ai_category.lower(), official_subcategory.lower()),
                fuzz.token_set_ratio(ai_category.lower(), combined_label.lower()),
            )
            context_score = max(
                fuzz.partial_token_set_ratio(
                    grievance_context.lower(),
                    official_subcategory.lower()
                ),
                fuzz.partial_token_set_ratio(
                    title.lower(),
                    official_subcategory.lower()
                ),
                fuzz.partial_token_set_ratio(
                    description.lower(),
                    official_subcategory.lower()
                ),
                fuzz.partial_token_set_ratio(
                    grievance_context.lower(),
                    combined_label.lower()
                ),
            )

            final_score = label_score * 0.45 + context_score * 0.55
            candidates.append({
                "category_code": category.category_code,
                "category": official_category,
                "subcategory": official_subcategory,
                "department": category.responsible_department,
                "match_score": round(final_score, 2),
                "label_score": round(label_score, 2),
                "context_score": round(context_score, 2),
            })

        candidates.sort(key=lambda item: item["match_score"], reverse=True)
        best_match = candidates[0]
        second_score = candidates[1]["match_score"] if len(candidates) > 1 else 0.0
        score_difference = best_match["match_score"] - second_score

        # Accept only a strong, clearly leading match. Uncertain cases remain
        # in the manual review path; this fallback is not used by new AI calls.
        if best_match["match_score"] >= 68 and score_difference >= 6:
            state["category_code"] = best_match["category_code"]
            state["category_match_status"] = "matched"
            state["category_match_details"] = {
                **best_match,
                "score_difference": round(score_difference, 2),
                "match_method": "fuzzy_fallback",
            }
        else:
            state.pop("category_code", None)
            state["category_match_status"] = (
                "ambiguous" if best_match["match_score"] >= 60 else "unmatched"
            )
            state["category_match_details"] = {
                "top_candidates": candidates[:3],
                "reason": "The complaint did not produce one sufficiently clear official category match.",
                "score_difference": round(score_difference, 2),
            }
            state["requires_human_review"] = True
            flags = state.setdefault("policy_flags", [])
            if "CATEGORY_MATCH_REQUIRES_REVIEW" not in flags:
                flags.append("CATEGORY_MATCH_REQUIRES_REVIEW")

    except Exception as exc:
        state.pop("category_code", None)
        state["category_match_status"] = "error"
        state["requires_human_review"] = True
        state.setdefault("errors", []).append(
            f"Category Matcher error: {str(exc)}"
        )

    finally:
        db.close()

    return state
