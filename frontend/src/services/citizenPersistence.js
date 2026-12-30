const DB_NAME = "grievsathi-citizen-extension";
const DB_VERSION = 1;
const DRAFT_STORE = "drafts";
const SUBMISSION_STORE = "pending-submissions";
const SNAPSHOT_KEY = "grievsathi-citizen-drafts-v1";

function readSnapshots() {
    try {
        const value = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) || "[]");
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

function writeSnapshot(record) {
    const snapshots = readSnapshots().filter((item) => item.id !== record.id);
    snapshots.unshift({
        ...record,
        // localStorage is the immediate refresh-safe fallback. File objects stay in IndexedDB.
        data: { ...(record.data || {}), photos: [] },
    });
    try {
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshots.slice(0, 20)));
        return true;
    } catch {
        return false;
    }
}

function removeSnapshot(id) {
    try {
        const snapshots = readSnapshots().filter((item) => item.id !== id);
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshots));
    } catch {
        // IndexedDB deletion is still attempted by the caller.
    }
}

function openDatabase() {
    if (typeof indexedDB === "undefined") {
        return Promise.reject(new Error("IndexedDB is not available in this browser."));
    }
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(DRAFT_STORE)) {
                db.createObjectStore(DRAFT_STORE, { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains(SUBMISSION_STORE)) {
                db.createObjectStore(SUBMISSION_STORE, { keyPath: "id" });
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not open offline storage."));
        request.onblocked = () => reject(new Error("Offline storage is blocked by another browser tab. Close other GrievSathi tabs and retry."));
    });
}

function runTransaction(storeName, mode, operation) {
    return openDatabase().then((db) => new Promise((resolve, reject) => {
        let transaction;
        try {
            transaction = db.transaction(storeName, mode);
        } catch (error) {
            db.close();
            reject(error);
            return;
        }
        const store = transaction.objectStore(storeName);
        let request;
        try {
            request = operation(store);
        } catch (error) {
            db.close();
            reject(error);
            return;
        }
        transaction.oncomplete = () => {
            db.close();
            resolve(request?.result);
        };
        transaction.onerror = () => {
            const error = transaction.error || new Error("Offline storage transaction failed.");
            db.close();
            reject(error);
        };
        transaction.onabort = () => {
            const error = transaction.error || new Error("Offline storage transaction was aborted.");
            db.close();
            reject(error);
        };
    }));
}

function makeId(prefix) {
    const value = globalThis.crypto?.randomUUID?.()
        || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${value}`;
}

/**
 * Synchronously persist a lightweight snapshot before any debounce or network work.
 * This is intentionally exported so input handlers can save before a refresh can interrupt
 * an IndexedDB transaction. Photo File objects are stored separately in IndexedDB.
 */
export function saveDraftSnapshot(userId, data, existing = {}) {
    const record = {
        id: existing.id || makeId("draft"),
        userId: Number(userId),
        data: { ...(data || {}), photos: [] },
        serverDraftId: existing.serverDraftId || null,
        updatedAt: new Date().toISOString(),
        snapshotSaved: false,
    };
    record.snapshotSaved = writeSnapshot(record);
    return record;
}

export async function saveLocalDraft(userId, data, existing = {}) {
    const record = saveDraftSnapshot(userId, data, existing);
    try {
        await runTransaction(DRAFT_STORE, "readwrite", (store) => store.put({
            ...record,
            data: data || {},
        }));
        return { ...record, storageMode: "indexeddb" };
    } catch (error) {
        if (record.snapshotSaved) {
            return { ...record, storageMode: "localstorage", storageWarning: error.message };
        }
        throw new Error("This browser could not save the draft. Enable site storage and try again.");
    }
}

export async function listLocalDrafts(userId) {
    let indexedRows = [];
    try {
        indexedRows = await runTransaction(DRAFT_STORE, "readonly", (store) => store.getAll()) || [];
    } catch {
        // Fall back to the synchronous text snapshot if IndexedDB is unavailable.
    }
    const byId = new Map();
    [...readSnapshots(), ...indexedRows].forEach((item) => {
        if (Number(item.userId) === Number(userId)) {
            const previous = byId.get(item.id);
            // Prefer IndexedDB's complete record because it can include photo File objects.
            byId.set(item.id, previous ? { ...previous, ...item } : item);
        }
    });
    return [...byId.values()]
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function deleteLocalDraft(id) {
    removeSnapshot(id);
    try {
        await runTransaction(DRAFT_STORE, "readwrite", (store) => store.delete(id));
    } catch {
        // The visible localStorage snapshot has still been removed.
    }
}

export async function savePendingSubmission(entry) {
    const record = {
        ...entry,
        id: entry.idempotencyKey,
        updatedAt: new Date().toISOString(),
    };
    await runTransaction(SUBMISSION_STORE, "readwrite", (store) => store.put(record));
    return record;
}

export async function listPendingSubmissions(userId) {
    let rows = [];
    try {
        rows = await runTransaction(SUBMISSION_STORE, "readonly", (store) => store.getAll()) || [];
    } catch {
        // Draft recovery must still work when this browser cannot open IndexedDB.
    }
    return rows
        .filter((item) => Number(item.userId) === Number(userId))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

export async function deletePendingSubmission(idempotencyKey) {
    return runTransaction(SUBMISSION_STORE, "readwrite", (store) => store.delete(idempotencyKey));
}
