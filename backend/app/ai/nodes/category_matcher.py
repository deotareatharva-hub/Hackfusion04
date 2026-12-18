
from rapidfuzz import fuzz

from app.ai.state import GrievanceState
from app.database import SessionLocal
from app.models.grievance_category import GrievanceCategory


def category_matcher(state: GrievanceState) -> GrievanceState:

    db = SessionLocal()

    try:
        ai_category = state.get("ai_category", "").strip()

        title = state.get("title", "")
        description = state.get("description", "")

        grievance_context = f"{title} {description}".strip()

        # Cannot match without AI category and grievance details.
        if not ai_category or not grievance_context:
            state.pop("category_code", None)
            state["category_match_status"] = "unmatched"
            state["requires_human_review"] = True

            state.setdefault("policy_flags", []).append(
                "CATEGORY_MATCH_REQUIRES_REVIEW"
            )
            return state

        categories = db.query(GrievanceCategory).all()

        if not categories:
            state.pop("category_code", None)
            state["category_match_status"] = "unmatched"
            state["requires_human_review"] = True
            return state

        candidates = []

        for category in categories:

            official_category = category.category or ""
            official_subcategory = category.subcategory or ""

            # Similarity between AI category and official category.
            category_score = fuzz.token_set_ratio(
                ai_category.lower(),
                official_category.lower()
            )

            # Similarity between AI category and subcategory.
            subcategory_score = fuzz.token_set_ratio(
                ai_category.lower(),
                official_subcategory.lower()
            )

            # How closely the actual grievance matches the subcategory.
            context_score = fuzz.token_set_ratio(
                grievance_context.lower(),
                official_subcategory.lower()
            )

            # Weighted score: actual grievance details matter most.
            final_score = (
                category_score * 0.25
                + subcategory_score * 0.15
                + context_score * 0.60
            )

            candidates.append({
                "category_code": category.category_code,
                "category": official_category,
                "subcategory": official_subcategory,
                "match_score": round(final_score, 2)
            })

        # Rank candidates by their final scores.
        candidates.sort(
            key=lambda item: item["match_score"],
            reverse=True
        )

        best_match = candidates[0]

        second_score = (
            candidates[1]["match_score"]
            if len(candidates) > 1
            else 0
        )

        score_difference = best_match["match_score"] - second_score

        # Require a sufficiently strong and unambiguous match.
        if (
            best_match["match_score"] >= 65
            and score_difference >= 8
        ):

            state["category_code"] = best_match["category_code"]
            state["category_match_status"] = "matched"

            state["category_match_details"] = {
                **best_match,
                "score_difference": round(score_difference, 2)
            }

        else:
            # Do not automatically select an uncertain category.
            state.pop("category_code", None)

            state["category_match_status"] = (
                "ambiguous"
                if best_match["match_score"] >= 65
                else "unmatched"
            )

            state["requires_human_review"] = True

            state["category_match_details"] = {
                "top_candidates": candidates[:3],
                "reason": "Category match is weak or ambiguous."
            }

            flags = state.setdefault("policy_flags", [])

            if "CATEGORY_MATCH_REQUIRES_REVIEW" not in flags:
                flags.append("CATEGORY_MATCH_REQUIRES_REVIEW")

    except Exception as e:

        state.pop("category_code", None)
        state["category_match_status"] = "error"
        state["requires_human_review"] = True

        state.setdefault("errors", []).append(
            f"Category Matcher error: {str(e)}"
        )

    finally:
        db.close()

    return state
