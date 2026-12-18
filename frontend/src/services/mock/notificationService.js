// MOCK notifications. No notifications endpoint exists on the backend yet.
// Sample items are generic (no grievance IDs) so they never point at records
// that may not exist. Read state is kept in localStorage.
import { readJson, writeJson } from "./storage";

const MINUTE = 60 * 1000;

const SAMPLES = {
    citizen: [
        { id: "c1", type: "status", title: "Status updated", message: "A grievance you submitted moved to Under Review.", minutesAgo: 25 },
        { id: "c2", type: "assignment", title: "Officer assigned", message: "An officer from the responsible department has been assigned to your complaint.", minutesAgo: 180 },
        { id: "c3", type: "resolution", title: "Resolution recorded", message: "A resolution note was added to one of your grievances. Please review it.", minutesAgo: 60 * 30 },
        { id: "c4", type: "sla", title: "SLA reminder", message: "One of your grievances is approaching its resolution deadline.", minutesAgo: 60 * 50 },
    ],
    officer: [
        { id: "o1", type: "assignment", title: "New grievance routed", message: "A new grievance matching your department policy is waiting for review.", minutesAgo: 12 },
        { id: "o2", type: "sla", title: "SLA breach warning", message: "A grievance in your queue is close to breaching its SLA.", minutesAgo: 95 },
        { id: "o3", type: "status", title: "Citizen follow-up", message: "A citizen has asked for an update on an open grievance.", minutesAgo: 60 * 8 },
        { id: "o4", type: "resolution", title: "Resolution feedback", message: "A citizen has responded to a resolution you recorded.", minutesAgo: 60 * 26 },
    ],
    admin: [
        { id: "a1", type: "sla", title: "SLA alert", message: "Several grievances across departments are at risk of SLA breach.", minutesAgo: 40 },
        { id: "a2", type: "status", title: "Daily summary", message: "New grievances were submitted today. Review the analytics dashboard.", minutesAgo: 60 * 5 },
        { id: "a3", type: "assignment", title: "Unassigned grievances", message: "Some grievances have no assigned officer yet.", minutesAgo: 60 * 20 },
        { id: "a4", type: "resolution", title: "Resolutions this week", message: "Resolution activity is available in the Reports section.", minutesAgo: 60 * 48 },
    ],
};

const readKey = (role) => `grievsathi_demo_notifications_read_${role}`;

export function getNotifications(role) {
    const read = new Set(readJson(readKey(role), []));
    const now = Date.now();
    return (SAMPLES[role] || []).map((n) => ({
        ...n,
        createdAt: new Date(now - n.minutesAgo * MINUTE).toISOString(),
        read: read.has(n.id),
    }));
}

export function markRead(role, id) {
    const read = new Set(readJson(readKey(role), []));
    read.add(id);
    writeJson(readKey(role), [...read]);
}

export function markAllRead(role) {
    writeJson(
        readKey(role),
        (SAMPLES[role] || []).map((n) => n.id)
    );
}
