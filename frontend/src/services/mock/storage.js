// Small localStorage helpers shared by the MOCK services.
// Everything under services/mock/ is demo-only and is NOT connected to the backend.

export function readJson(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

export function writeJson(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // storage unavailable — demo state just won't persist
    }
}
