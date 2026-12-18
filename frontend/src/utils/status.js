// Status helpers. The backend stores free-text statuses ("submitted" by default),
// so everything here is tolerant of unknown values.

export function normalizeStatus(status) {
    return (status || "")
        .toString()
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
}

function titleCase(text) {
    return String(text)
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
}

export const STATUS_META = {
    submitted: { label: "Submitted", tone: "neutral", group: "pending" },
    pending: { label: "Pending", tone: "amber", group: "pending" },
    under_review: { label: "Under Review", tone: "amber", group: "pending" },
    assigned: { label: "Assigned", tone: "sky", group: "pending" },
    in_progress: { label: "In Progress", tone: "blue", group: "in_progress" },
    resolved: { label: "Resolved", tone: "green", group: "resolved" },
    closed: { label: "Closed", tone: "green", group: "resolved" },
    rejected: { label: "Rejected", tone: "red", group: "rejected" },
};

export function getStatusMeta(status) {
    const key = normalizeStatus(status);
    return (
        STATUS_META[key] || {
            label: key ? titleCase(key) : "Unknown",
            tone: "neutral",
            group: "pending",
        }
    );
}

export const STATUS_GROUP_LABEL = {
    pending: "Pending",
    in_progress: "In Progress",
    resolved: "Resolved",
    rejected: "Rejected",
};

export const STATUS_GROUP_COLOR = {
    pending: "#D9A441",
    in_progress: "#6B8FB5",
    resolved: "#778872",
    rejected: "#C46B5E",
};

// Steps shown on the progress timeline.
export const STATUS_FLOW = [
    { key: "submitted", label: "Submitted", hint: "Complaint received" },
    { key: "under_review", label: "Under Review", hint: "Being verified" },
    { key: "assigned", label: "Assigned", hint: "Assigned to an officer" },
    { key: "in_progress", label: "In Progress", hint: "Work underway" },
    { key: "resolved", label: "Resolved", hint: "Resolution recorded" },
];

export const OFFICER_STATUS_OPTIONS = [
    "under_review",
    "assigned",
    "in_progress",
    "resolved",
    "rejected",
];

export function isResolved(statusKey) {
    return getStatusMeta(statusKey).group === "resolved";
}

export function countByGroup(grievances) {
    const counts = { pending: 0, in_progress: 0, resolved: 0, rejected: 0 };
    grievances.forEach((g) => {
        counts[getStatusMeta(g.status).group] += 1;
    });
    return counts;
}

export function normalizePriority(priority) {
    return (priority || "medium").toString().toLowerCase();
}
