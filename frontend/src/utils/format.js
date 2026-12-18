export const formatGrievanceId = (id) => `#${id}`;

// Accepts "12" or "#12". Returns null for anything else.
export function parseGrievanceId(input) {
    const match = String(input ?? "")
        .trim()
        .match(/^#?\s*(\d+)$/);
    return match ? parseInt(match[1], 10) : null;
}

export function formatDate(value, fallback = "Not available") {
    if (!value) return fallback;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return fallback;
    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    });
}

export function formatDateTime(value, fallback = "Not available") {
    if (!value) return fallback;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return fallback;
    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}

export function timeAgo(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hr ago`;
    const days = Math.floor(hours / 24);
    return `${days} day${days > 1 ? "s" : ""} ago`;
}

export function truncate(text, max = 80) {
    if (!text) return "";
    return text.length > max ? `${text.slice(0, max).trim()}…` : text;
}
