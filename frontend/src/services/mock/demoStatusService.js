// MOCK status updates. The backend has no endpoint to update a grievance, so
// officer actions are stored in this browser only (localStorage) and layered on
// top of the real grievance data. Nothing here reaches the database.
import { readJson, writeJson } from "./storage";

const KEY = "grievsathi_demo_status_overrides_v1";
const EVENT = "grievsathi:overrides";

const read = () => readJson(KEY, {});

function write(value) {
    writeJson(KEY, value);
    window.dispatchEvent(new Event(EVENT));
}

function merge(grievance, override) {
    if (!override) return grievance;
    return {
        ...grievance,
        status: override.status,
        resolution: override.resolution || null,
        demoOverride: true,
        overrideHistory: override.history || [],
    };
}

export function applyOverridesToList(grievances) {
    const all = read();
    return grievances.map((g) => merge(g, all[g.id]));
}

export function applyOverride(grievance) {
    return merge(grievance, read()[grievance.id]);
}

export function saveStatusUpdate(id, { status, remarks, resolution, actor }) {
    const all = read();
    const previous = all[id] || { history: [] };
    all[id] = {
        status,
        resolution: resolution ?? previous.resolution ?? "",
        history: [
            ...previous.history,
            { at: new Date().toISOString(), status, remarks: remarks || "", actor },
        ],
    };
    write(all);
}

export function saveResolution(id, { resolution, actor }) {
    saveStatusUpdate(id, {
        status: "resolved",
        resolution,
        remarks: "Resolution recorded",
        actor,
    });
}

// Flat, newest-first list of every locally recorded action.
export function getRecentActivity(limit = 8) {
    const all = read();
    return Object.entries(all)
        .flatMap(([id, o]) => o.history.map((h) => ({ grievanceId: Number(id), ...h })))
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .slice(0, limit);
}

export function subscribeOverrides(callback) {
    window.addEventListener(EVENT, callback);
    window.addEventListener("storage", callback);
    return () => {
        window.removeEventListener(EVENT, callback);
        window.removeEventListener("storage", callback);
    };
}
