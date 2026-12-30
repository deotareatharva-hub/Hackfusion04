const DB_NAME = "grievsathi-citizen-extension";
const DB_VERSION = 1;
const DRAFT_STORE = "drafts";
const SUBMISSION_STORE = "pending-submissions";

function openDatabase() {
    if (typeof indexedDB === "undefined") {
        return Promise.reject(new Error("Offline storage is not available in this browser."));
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
    });
}

function runTransaction(storeName, mode, operation) {
    return openDatabase().then((db) => new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        let result;
        try {
            result = operation(store);
        } catch (error) {
            db.close();
            reject(error);
            return;
        }
        transaction.oncomplete = () => {
            db.close();
            resolve(result?.result);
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

export async function saveLocalDraft(userId, data, existing = {}) {
    const id = existing.id || makeId("draft");
    const record = {
        id,
        userId: Number(userId),
        data,
        serverDraftId: existing.serverDraftId || null,
        updatedAt: new Date().toISOString(),
    };
    await runTransaction(DRAFT_STORE, "readwrite", (store) => store.put(record));
    return record;
}

export async function listLocalDrafts(userId) {
    const rows = await runTransaction(DRAFT_STORE, "readonly", (store) => store.getAll());
    return (rows || [])
        .filter((item) => Number(item.userId) === Number(userId))
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function deleteLocalDraft(id) {
    return runTransaction(DRAFT_STORE, "readwrite", (store) => store.delete(id));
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
    const rows = await runTransaction(SUBMISSION_STORE, "readonly", (store) => store.getAll());
    return (rows || [])
        .filter((item) => Number(item.userId) === Number(userId))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

export async function deletePendingSubmission(idempotencyKey) {
    return runTransaction(SUBMISSION_STORE, "readwrite", (store) => store.delete(idempotencyKey));
}
