// Status helpers for the persisted grievance workflow.
export function normalizeStatus(status) {
    return (status || "")
        .toString()
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
}

function titleCase(text) {
    return String(text).replace(/_/g, " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export const STATUS_META = {
    submitted: { label: "Submitted", tone: "neutral", group: "pending" },
    pending_review: { label: "Additional Review", tone: "amber", group: "pending" },
    pending: { label: "Pending", tone: "amber", group: "pending" },
    under_review: { label: "Under Review", tone: "amber", group: "pending" },
    assigned: { label: "Assigned", tone: "sky", group: "pending" },
    in_progress: { label: "In Progress", tone: "blue", group: "in_progress" },
    awaiting_department: { label: "Awaiting Department Approval", tone: "amber", group: "awaiting_department" },
    awaiting_citizen: { label: "Awaiting Citizen", tone: "amber", group: "awaiting_citizen" },
    resolved: { label: "Resolved", tone: "green", group: "resolved" },
    closed: { label: "Closed", tone: "green", group: "resolved" },
    rejected: { label: "Rejected", tone: "red", group: "rejected" },
};

export function getStatusMeta(status) {
    const key = normalizeStatus(status);
    return STATUS_META[key] || {
        label: key ? titleCase(key) : "Unknown",
        tone: "neutral",
        group: "pending",
    };
}

export const STATUS_GROUP_LABEL = {
    pending: "Pending",
    in_progress: "In Progress",
    awaiting_department: "Awaiting Department",
    awaiting_citizen: "Awaiting Citizen",
    resolved: "Resolved",
    rejected: "Rejected",
};

export const STATUS_GROUP_COLOR = {
    pending: "#D9A441",
    in_progress: "#6B8FB5",
    awaiting_department: "#B7791F",
    awaiting_citizen: "#B7791F",
    resolved: "#778872",
    rejected: "#C46B5E",
};

export const STATUS_FLOW = [
    { key: "submitted", label: "Submitted", hint: "Complaint received" },
    { key: "assigned", label: "Assigned", hint: "Assigned to an officer" },
    { key: "in_progress", label: "In Progress", hint: "Work underway" },
    { key: "awaiting_department", label: "Department Approval", hint: "Department reviews completion evidence" },
    { key: "awaiting_citizen", label: "Awaiting Citizen", hint: "Review the completion proof" },
    { key: "resolved", label: "Resolved", hint: "Citizen confirmed the resolution" },
];

export const OFFICER_STATUS_OPTIONS = [
    "assigned",
    "in_progress",
];

export function isResolved(statusKey) {
    return getStatusMeta(statusKey).group === "resolved";
}

export function countByGroup(grievances) {
    const counts = { pending: 0, in_progress: 0, awaiting_department: 0, awaiting_citizen: 0, resolved: 0, rejected: 0 };
    grievances.forEach((grievance) => {
        counts[getStatusMeta(grievance.status).group] += 1;
    });
    return counts;
}

export function normalizePriority(priority) {
    return (priority || "medium").toString().toLowerCase();
}
