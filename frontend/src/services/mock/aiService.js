// AI capabilities — FRONTEND PLACEHOLDER.
//
// None of these AI features exist on the backend yet (LangGraph workflow is
// planned). `AI_BACKEND_READY` is false, so the UI shows every capability as
// "Planned" and only offers an illustrative sample output that is clearly
// labelled as a demo.
//
// To integrate later: set AI_BACKEND_READY to true and implement `runCapability`
// with a real axios call (the `plannedEndpoint` values are proposals, not
// existing routes).

export const AI_BACKEND_READY = false;

export const AI_CAPABILITIES = [
    {
        id: "classification",
        icon: "Tags",
        title: "AI Grievance Classification",
        description: "Suggests a category and sub-category from the complaint text.",
        plannedEndpoint: "POST /api/ai/classify",
        sample: [
            ["Suggested category", "Roads and Infrastructure"],
            ["Suggested sub-category", "Potholes / damaged roads"],
            ["Confidence", "—  (illustrative only)"],
        ],
    },
    {
        id: "similar",
        icon: "Layers",
        title: "Similar Grievance Detection",
        description: "Finds past grievances in the same area with a similar issue.",
        plannedEndpoint: "POST /api/ai/similar",
        sample: [
            ["Matches found", "3 historical grievances (illustrative)"],
            ["Typical resolution time", "Shown from historical data once connected"],
        ],
    },
    {
        id: "duplicate",
        icon: "Copy",
        title: "Duplicate Complaint Detection",
        description: "Flags a complaint that repeats an open grievance before it is filed.",
        plannedEndpoint: "POST /api/ai/duplicates",
        sample: [
            ["Duplicate check", "No open duplicate found (illustrative)"],
            ["Action", "Offer to link with existing grievance if found"],
        ],
    },
    {
        id: "sensitive",
        icon: "ShieldAlert",
        title: "Sensitive Case Detection",
        description: "Detects sensitive content in free text beyond the category's policy flag.",
        plannedEndpoint: "POST /api/ai/sensitivity",
        sample: [
            ["Sensitivity", "Not sensitive (illustrative)"],
            ["Identity protection", "Would be enforced per category policy"],
        ],
    },
    {
        id: "sla",
        icon: "Timer",
        title: "SLA Breach Prediction",
        description: "Predicts the likelihood of an SLA breach so officers can act early.",
        plannedEndpoint: "GET /api/ai/grievances/{id}/sla-risk",
        sample: [
            ["Breach risk", "Low / Medium / High (illustrative)"],
            ["Driver", "Workload, department history, priority"],
        ],
    },
    {
        id: "routing",
        icon: "Route",
        title: "AI-Assisted Department Routing",
        description: "Recommends the department and officer best placed to resolve the case.",
        plannedEndpoint: "POST /api/ai/route",
        sample: [
            ["Recommended department", "Chosen from category policy + context"],
            ["Recommended assignee", "Based on workload (illustrative)"],
        ],
    },
];

export const CITIZEN_AI_IDS = ["classification", "similar", "duplicate", "sensitive"];
export const OFFICER_AI_IDS = ["sla", "routing", "similar", "duplicate"];

// Placeholder for the future integration point.
export async function runCapability(id) {
    if (!AI_BACKEND_READY) {
        return { status: "not_implemented", capability: id };
    }
    throw new Error("AI backend integration not implemented yet.");
}
