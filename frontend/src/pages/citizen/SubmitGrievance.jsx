import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft, ArrowRight, BadgeCheck, ClipboardList, FilePlus2,
    MapPin, ShieldCheck, Sparkles, CheckCircle2, Clock3, UsersRound, AudioLines, MapPinned
} from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { getErrorMessage } from "../../utils/errors";
import { getCategories } from "../../services/categoryService";
import GuidedGrievanceWizard from "../../components/citizen/GuidedGrievanceWizard";
import { useAuth } from "../../context/AuthContext";
import { useLocale } from "../../context/LocaleContext";
import {
    deleteLocalDraft, deletePendingSubmission, listLocalDrafts,
    listPendingSubmissions, saveDraftSnapshot, saveLocalDraft, savePendingSubmission,
} from "../../services/citizenPersistence";

function SubmitGrievance() {
    const { user } = useAuth();
    const { t } = useLocale();
    const [view, setView] = useState("home");
    const [categories, setCategories] = useState([]);
    const [categoriesLoading, setCategoriesLoading] = useState(true);
    const [categoryError, setCategoryError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState("");
    const [submitted, setSubmitted] = useState(null);
    const [supported, setSupported] = useState(null);
    const [activeDraft, setActiveDraft] = useState(null);
    const [savedDrafts, setSavedDrafts] = useState([]);
    const [pendingSubmissions, setPendingSubmissions] = useState([]);
    const [draftMessage, setDraftMessage] = useState("");
    const [syncMessage, setSyncMessage] = useState("");
    const [syncing, setSyncing] = useState(false);
    const draftTimerRef = useRef(null);
    const syncInProgressRef = useRef(false);
    const submissionKeyRef = useRef(null);
    const activeDraftRef = useRef(null);

    useEffect(() => {
        activeDraftRef.current = activeDraft;
    }, [activeDraft]);

    const refreshLocalState = useCallback(async () => {
        if (!user?.id) return;
        let drafts = await listLocalDrafts(user.id);
        // A synchronous text-only backup protects the latest answers if the tab is
        // refreshed before an IndexedDB write finishes. Photos remain in IndexedDB.
        try {
            const backupKey = "grievsathi-draft-backup-v1:" + user.id;
            const backup = JSON.parse(localStorage.getItem(backupKey) || "null");
            if (backup?.data && backup?.id && !drafts.some((item) => item.id === backup.id)) {
                const recovered = await saveLocalDraft(user.id, backup.data, { id: backup.id });
                drafts = [recovered, ...drafts];
            }
        } catch (error) {
            console.warn("Could not recover the latest local draft backup:", error);
        }
        const pending = await listPendingSubmissions(user.id);
        setSavedDrafts(drafts);
        setPendingSubmissions(pending);
        return { drafts, pending };
    }, [user?.id]);

    useEffect(() => {
        let cancelled = false;
        getCategories()
            .then((items) => {
                if (!cancelled) setCategories(Array.isArray(items) ? items : []);
            })
            .catch((error) => {
                if (!cancelled) setCategoryError(getErrorMessage(error));
            })
            .finally(() => {
                if (!cancelled) setCategoriesLoading(false);
            });
        return () => { cancelled = true; };
    }, []);

    useEffect(() => {
        if (!user?.id) return undefined;
        let cancelled = false;
        refreshLocalState().catch((error) => {
            console.warn("Could not read citizen offline storage:", error);
        });
        if (navigator.onLine) {
            api.get("/api/grievance-drafts/")
                .then(async ({ data }) => {
                    if (cancelled || !Array.isArray(data)) return;
                    const local = await listLocalDrafts(user.id);
                    const knownServerIds = new Set(local.map((item) => Number(item.serverDraftId)).filter(Boolean));
                    for (const item of data) {
                        if (knownServerIds.has(Number(item.id))) continue;
                        await saveLocalDraft(user.id, item.data || {}, {
                            id: "server-draft-" + item.id,
                            serverDraftId: item.id,
                        });
                    }
                    if (!cancelled) await refreshLocalState();
                })
                .catch(() => {
                    // Local drafts remain available if server synchronisation is offline.
                });
        }
        return () => { cancelled = true; };
    }, [user?.id, refreshLocalState]);

    const retryableSubmissionError = (error) => {
        const status = error?.response?.status;
        if (!status || status >= 500) return true;
        if (status !== 409) return false;

        // Only an explicit in-progress idempotency response is safe to retry.
        // Other 409 responses (duplicate grievance, reused key with changed
        // details, etc.) are real conflicts and must be shown to the citizen.
        const detail = String(error?.response?.data?.detail || "").toLowerCase();
        return detail.includes("still being processed")
            || detail.includes("already being processed");
    };

    const sendQueuedSubmission = useCallback(async (entry) => {
        const response = await api.post("/api/grievances/", entry.payload, {
            headers: { "Idempotency-Key": entry.idempotencyKey },
        });
        const grievance = response.data;
        let uploadedCount = 0;
        let uploadWarning = "";
        const photos = Array.isArray(entry.photos) ? entry.photos : [];
        for (const photo of photos) {
            const body = new FormData();
            body.append("file", photo);
            const photoLocation = entry.photoLocation || entry.payload;
            if (photoLocation.latitude != null && photoLocation.longitude != null) {
                body.append("latitude", String(photoLocation.latitude));
                body.append("longitude", String(photoLocation.longitude));
                if (photoLocation.accuracy != null) {
                    body.append("location_accuracy_m", String(photoLocation.accuracy));
                }
            }
            try {
                await api.post("/api/workflow/grievances/" + grievance.id + "/attachments", body);
                uploadedCount += 1;
            } catch (uploadError) {
                uploadWarning = "Grievance #" + grievance.id + " was created, but only " + uploadedCount + " of " + photos.length + " photos uploaded. You can retry adding evidence from the grievance page. " + getErrorMessage(uploadError);
                break;
            }
        }

        await deletePendingSubmission(entry.idempotencyKey);
        if (entry.draftId) {
            const local = await listLocalDrafts(user?.id);
            const draft = local.find((item) => item.id === entry.draftId);
            if (draft) {
                await deleteLocalDraft(draft.id);
                if (draft.serverDraftId && navigator.onLine) {
                    api.delete("/api/grievance-drafts/" + draft.serverDraftId).catch(() => {});
                }
            }
            try {
                const backupKey = "grievsathi-draft-backup-v1:" + user?.id;
                const backup = JSON.parse(localStorage.getItem(backupKey) || "null");
                if (backup?.id === entry.draftId) localStorage.removeItem(backupKey);
            } catch { /* The submitted grievance is already safely recorded. */ }
        }
        await refreshLocalState();
        return {
            ...grievance,
            attachment_count: uploadedCount,
            attachment_warning: uploadWarning,
        };
    }, [user?.id, refreshLocalState]);

    const syncPendingSubmissions = useCallback(async () => {
        if (!user?.id || syncInProgressRef.current || !navigator.onLine) return;
        syncInProgressRef.current = true;
        setSyncing(true);
        try {
            const queue = await listPendingSubmissions(user.id);
            for (const entry of queue) {
                try {
                    const grievance = await sendQueuedSubmission(entry);
                    if (view === "wizard") {
                        setSubmitted(grievance);
                        activeDraftRef.current = null;
                        setActiveDraft(null);
                        submissionKeyRef.current = null;
                        setView("success");
                    } else {
                        setSyncMessage("A pending submission was synchronised successfully. Grievance reference: #" + grievance.id + ".");
                    }
                } catch (error) {
                    if (retryableSubmissionError(error)) {
                        setSyncMessage("A submission is still waiting for a reliable connection. GrievSathi will retry it using the same reference key.");
                        break;
                    }
                    await deletePendingSubmission(entry.idempotencyKey);
                    setSyncMessage("A pending submission needs your attention: " + getErrorMessage(error));
                }
            }
        } finally {
            await refreshLocalState().catch(() => {});
            syncInProgressRef.current = false;
            setSyncing(false);
        }
    }, [user?.id, sendQueuedSubmission, refreshLocalState, view]);

    useEffect(() => {
        const handleOnline = () => { syncPendingSubmissions(); };
        if (navigator.onLine) syncPendingSubmissions();
        window.addEventListener("online", handleOnline);
        return () => window.removeEventListener("online", handleOnline);
    }, [syncPendingSubmissions]);

    useEffect(() => {
        if (pendingSubmissions.length === 0) return undefined;
        const timer = window.setInterval(() => {
            if (navigator.onLine) syncPendingSubmissions();
        }, 60000);
        return () => window.clearInterval(timer);
    }, [pendingSubmissions.length, syncPendingSubmissions]);

    const draftSaveSequenceRef = useRef(0);

    const handleDraftChange = useCallback((data) => {
        if (!user?.id) return;

        // Create/reuse one draft ID and synchronously persist the current answers
        // before starting the asynchronous IndexedDB write.
        const backup = saveDraftSnapshot(user.id, data, activeDraftRef.current || {});
        activeDraftRef.current = backup;
        setActiveDraft(backup);
        const sequence = ++draftSaveSequenceRef.current;

        try {
            localStorage.setItem("grievsathi-draft-backup-v1:" + user.id, JSON.stringify({
                id: backup.id,
                data: { ...data, photos: [] },
                updatedAt: backup.updatedAt,
            }));
        } catch {
            // saveDraftSnapshot has its own guarded localStorage write; IndexedDB
            // remains available as the full-data store when possible.
        }

        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = window.setTimeout(async () => {
            try {
                const local = await saveLocalDraft(user.id, data, backup);
                if (sequence !== draftSaveSequenceRef.current) return;
                activeDraftRef.current = local;
                setActiveDraft(local);
                setDraftMessage(local.storageMode === "indexeddb"
                    ? "Draft automatically saved on this device."
                    : "Draft text saved on this device. Photo files need IndexedDB permission to persist.");
                await refreshLocalState();
            } catch (error) {
                setDraftMessage("Automatic saving failed: " + getErrorMessage(error) + ". Please use Save draft before leaving this page.");
            }
        }, 150);
    }, [user?.id, refreshLocalState]);

    const handleSaveDraft = useCallback(async (data) => {
        if (!user?.id) return;
        try {
            const local = await saveLocalDraft(user.id, data, activeDraftRef.current || {});
            activeDraftRef.current = local;
            setActiveDraft(local);
            let saved = local;
            if (navigator.onLine) {
                try {
                    const serverPayload = { ...data, photos: [] };
                    const response = local.serverDraftId
                        ? await api.put("/api/grievance-drafts/" + local.serverDraftId, { data: serverPayload })
                        : await api.post("/api/grievance-drafts/", { data: serverPayload });
                    saved = await saveLocalDraft(user.id, data, {
                        ...local,
                        serverDraftId: response.data.id,
                    });
                    setDraftMessage("Draft saved securely and synchronised to your account.");
                } catch {
                    setDraftMessage("Draft saved on this device. Account synchronisation will retry when you are online.");
                }
            } else {
                setDraftMessage("Draft saved on this device. It will synchronise when you reconnect.");
            }
            activeDraftRef.current = saved;
            setActiveDraft(saved);
            await refreshLocalState();
        } catch (error) {
            setDraftMessage("Could not save this draft: " + getErrorMessage(error));
        }
    }, [user?.id, refreshLocalState]);

    const startNewDraft = () => {
        window.clearTimeout(draftTimerRef.current);
        activeDraftRef.current = null;
        setActiveDraft(null);
        submissionKeyRef.current = null;
        setDraftMessage("");
        setSubmitError("");
        setView("wizard");
    };

    const resumeDraft = (draft) => {
        window.clearTimeout(draftTimerRef.current);
        activeDraftRef.current = draft;
        setActiveDraft(draft);
        submissionKeyRef.current = null;
        setDraftMessage("");
        setSubmitError("");
        setView("wizard");
    };

    const removeDraft = async (draft) => {
        await deleteLocalDraft(draft.id);
        try {
            const backupKey = "grievsathi-draft-backup-v1:" + user?.id;
            const backup = JSON.parse(localStorage.getItem(backupKey) || "null");
            if (backup?.id === draft.id) localStorage.removeItem(backupKey);
        } catch { /* Continue with the IndexedDB deletion. */ }
        if (draft.serverDraftId && navigator.onLine) {
            try { await api.delete("/api/grievance-drafts/" + draft.serverDraftId); } catch { /* local deletion still succeeds */ }
        }
        await refreshLocalState();
        if (activeDraftRef.current?.id === draft.id) {
            activeDraftRef.current = null;
            setActiveDraft(null);
        }
    };

    const handleSubmit = async (payload) => {
        setSubmitting(true);
        setSubmitError("");
        const normalizedPayload = {
            title: payload.title.trim(),
            description: payload.description.trim(),
            location: payload.location.trim(),
            latitude: payload.gpsLocation?.latitude ?? null,
            longitude: payload.gpsLocation?.longitude ?? null,
            category_code: payload.category_code || null,
            urgency: payload.urgency || "medium",
            extra_answers: payload.extra_answers || {},
        };
        try {
            const existingQueue = await listPendingSubmissions(user.id);
            const existingEntry = existingQueue.find((item) => (
                (activeDraftRef.current?.id && item.draftId === activeDraftRef.current.id)
                || (
                    item.payload?.title === normalizedPayload.title
                    && item.payload?.description === normalizedPayload.description
                    && item.payload?.location === normalizedPayload.location
                )
            ));
            const idempotencyKey = existingEntry?.idempotencyKey
                || submissionKeyRef.current
                || globalThis.crypto?.randomUUID?.()
                || ("grievsathi-" + Date.now() + "-" + Math.random().toString(16).slice(2));
            submissionKeyRef.current = idempotencyKey;
            const entry = existingEntry || {
                idempotencyKey,
                userId: Number(user?.id),
                draftId: activeDraftRef.current?.id || null,
                createdAt: new Date().toISOString(),
                payload: normalizedPayload,
                photos: payload.photos || [],
                photoLocation: payload.gpsLocation || null,
            };

            // Persist the exact payload and key before the first network attempt.
            if (!existingEntry) {
                try {
                    await savePendingSubmission(entry);
                } catch (storageError) {
                    setSubmitError("This browser could not safely store the submission for offline retry. Please enable site storage and try again while connected. " + getErrorMessage(storageError));
                    return;
                }
            }
            await refreshLocalState();
            const grievance = await sendQueuedSubmission(entry);
            setSubmitted(grievance);
            activeDraftRef.current = null;
            setActiveDraft(null);
            submissionKeyRef.current = null;
            setView("success");
        } catch (error) {
            await refreshLocalState().catch(() => {});
            if (retryableSubmissionError(error)) {
                setSubmitError("Your submission is safely saved on this device and is waiting for a connection. GrievSathi will retry automatically. Do not create a new submission for the same report.");
            } else {
                setSubmitError(getErrorMessage(error));
            }
        } finally {
            setSubmitting(false);
        }
    };

    const handleSupported = (result) => {
        setSupported(result);
        setView("supported");
    };

    if (view === "wizard") {
        return (
            <div className="mx-auto max-w-5xl space-y-4">
                <button type="button" onClick={() => { setSubmitError(""); setView("home"); }} className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-slate-600 transition hover:-translate-x-1 hover:text-sage focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage">
                    <ArrowLeft size={17} /> {t("Back to Citizen Portal")}
                </button>
                <GuidedGrievanceWizard
                    categories={categories}
                    categoriesLoading={categoriesLoading}
                    categoryError={categoryError}
                    submitting={submitting}
                    submitError={submitError}
                    initialDraft={activeDraft?.data || null}
                    onDraftChange={handleDraftChange}
                    onSaveDraft={handleSaveDraft}
                    onSubmit={handleSubmit}
                    onCancel={() => setView("home")}
                    onSupported={handleSupported}
                    onClearError={() => setSubmitError("")}
                    voiceGuidanceEnabled={user?.voiceGuidanceEnabled ?? true}
                />
            </div>
        );
    }

    if (view === "success" && submitted) {
        const needsReview = submitted.status === "pending_review";
        const clustering = submitted.incident_clustering || null;
        const hasIncidentGroup = clustering?.status === "created" || clustering?.status === "linked";
        const clusteringNotice = clustering?.status === "error"
            ? t("Your grievance was saved, but automatic incident matching could not complete. Your individual grievance reference remains active.")
            : clustering?.reason === "missing_or_invalid_coordinates"
                ? t("Your grievance was saved. Automatic grouping needs valid GPS coordinates, so this report remains independently trackable.")
                : ["embedding_unavailable", "candidate_embedding_unavailable", "candidate_embedding_invalid"].includes(clustering?.reason)
                    ? t("Your grievance was saved. Semantic matching is temporarily unavailable, so this report remains independently trackable.")
                    : t("Your grievance was saved and remains independently trackable. Automatic incident grouping was not applied.");
        return (
            <div className="mx-auto max-w-2xl py-6">
                <div className="overflow-hidden rounded-[1.75rem] border border-sage/20 bg-white text-center shadow-xl shadow-sage/10">
                    <div className="bg-gradient-to-br from-sage-light/20 to-white px-7 pb-7 pt-10">
                        <div className="citizen-portal-success mx-auto flex h-20 w-20 items-center justify-center rounded-[1.75rem] bg-sage text-white shadow-lg shadow-sage/20">
                            <CheckCircle2 size={38} />
                        </div>
                        <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-sage">GrievSathi · {t("Thank you")}</p>
                        <h1 className="mt-2 text-3xl font-bold text-slate-900">{t("Grievance submitted!")}</h1>
                        <p className="mt-2 text-sm text-slate-600">{t("Your voice has been recorded. Keep this ID to track your complaint.")}</p>
                    </div>
                    <div className="mx-6 rounded-2xl border border-sage/20 bg-sage-light/10 p-5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{t("Your grievance ID")}</p>
                        <p className="mt-1 text-4xl font-extrabold tracking-tight text-sage">#{submitted.id}</p>
                        <p className="mt-2 text-xs text-slate-500">{submitted.title}</p>
                    </div>
                    <div className="space-y-3 px-6 py-6 text-left">
                        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-sage"><MapPinIcon /></span>
                            <div><p className="text-[11px] text-slate-500">{t("Reported location")}</p><p className="text-sm font-semibold text-slate-800">{submitted.location}</p></div>
                        </div>
                        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-sage"><Clock3 size={18} /></span>
                            <div><p className="text-[11px] text-slate-500">{t("Current status")}</p><p className="text-sm font-semibold text-slate-800">{needsReview ? t("Waiting for System Admin review") : t("Forwarded to the responsible department")}</p></div>
                        </div>
                        {submitted.attachment_count > 0 && <p className="text-xs text-slate-500">{submitted.attachment_count} {t("photo(s) uploaded successfully.")}</p>}
                        {submitted.attachment_warning && <Notice tone="warn">{submitted.attachment_warning}</Notice>}
                        {needsReview ? (
                            <Notice tone="info">{t("Your grievance needs additional verification. A System Admin will review it before department routing. Incident grouping can be assessed after review.")}</Notice>
                        ) : (
                            <Notice tone="success">{t("Your grievance has been forwarded to the responsible department.")}</Notice>
                        )}
                        {!needsReview && hasIncidentGroup && (
                            <Notice tone="success">
                                {clustering.status === "linked"
                                    ? t("This report is also grouped under incident") + " " + (clustering.incident_code || ("#" + clustering.incident_id)) + ". " + t("Your grievance keeps its own reference and status.")
                                    : t("A new incident group") + " " + (clustering.incident_code || ("#" + clustering.incident_id)) + " " + t("was created for grievance") + " #" + submitted.id + ". " + t("You can track both independently.")}
                            </Notice>
                        )}
                        {!needsReview && clustering && !hasIncidentGroup && (
                            <Notice tone="warn">{clusteringNotice}</Notice>
                        )}
                    </div>
                    <div className="flex flex-wrap justify-center gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-5">
                        <Button to={"/citizen/grievances/" + submitted.id} icon={ArrowRight}>{t("Track this grievance")}</Button>
                        <Button to="/citizen/grievances" variant="secondary" icon={ClipboardList}>{t("My grievances")}</Button>
                        <Button variant="ghost" onClick={() => { setSubmitted(null); setSubmitError(""); setView("home"); }}>{t("Submit another")}</Button>
                    </div>
                </div>
            </div>
        );
    }

    if (view === "supported" && supported) {
        const id = supported.grievance_id || supported.id;
        return (
            <div className="mx-auto max-w-2xl rounded-[1.75rem] border border-sage/20 bg-white p-8 text-center shadow-lg shadow-sage/10">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sage-light/20 text-sage"><BadgeCheck size={32} /></div>
                <h1 className="mt-5 text-2xl font-bold text-slate-900">{t("You supported an existing grievance")}</h1>
                <p className="mt-2 text-sm text-slate-600">{t("Your support has been added to grievance")} <strong>#{id}</strong>.</p>
                <p className="mt-2 text-xs text-slate-500">{t("Total citizens reporting this issue:")} {supported.supporter_count}</p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <Button to={"/citizen/grievances/" + id}>{t("View grievance")}</Button>
                    <Button to="/citizen/grievances" variant="secondary">{t("My grievances")}</Button>
                    <Button variant="ghost" onClick={() => { setSupported(null); setView("home"); }}>{t("Back to portal")}</Button>
                </div>
            </div>
        );
    }

    return (
        <div className="citizen-portal-enter mx-auto max-w-5xl space-y-7">
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#637c68] via-[#718b75] to-[#849d83] px-6 py-8 text-white shadow-xl shadow-sage/15 sm:px-9 sm:py-10">
                <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-white/10 bg-white/5" />
                <div className="pointer-events-none absolute -bottom-32 right-28 h-64 w-64 rounded-full bg-white/5" />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
                    <div className="max-w-2xl">
                        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white/90 backdrop-blur">
                            <Sparkles size={14} /> {t("Citizen support centre")}
                        </div>
                        <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{t("Your voice matters.")}<br />{t("We are here to help.")}</h1>
                        <p className="mt-3 max-w-xl text-sm leading-6 text-white/85">{t("Report a public-service issue, follow your submissions and stay informed as your grievance moves towards resolution.")}</p>
                        <div className="mt-5 flex flex-wrap items-center gap-4 text-xs text-white/80">
                            <span className="inline-flex items-center gap-1.5"><ShieldCheck size={15} /> {t("Secure submissions")}</span>
                            <span className="inline-flex items-center gap-1.5"><UsersRound size={15} /> {t("Community support")}</span>
                            <span className="inline-flex items-center gap-1.5"><AudioLines size={15} /> Marathi · Hindi · English</span>
                        </div>
                    </div>
                    <div className="relative hidden h-36 w-36 items-center justify-center rounded-[2rem] border border-white/20 bg-white/10 shadow-inner backdrop-blur sm:flex">
                        <div className="absolute inset-3 rounded-[1.5rem] border border-dashed border-white/30" />
                        <ShieldCheck size={64} strokeWidth={1.35} className="citizen-hero-mark text-white drop-shadow-md" />
                        <span className="absolute -right-2 -top-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-sage shadow-lg"><BadgeCheck size={20} /></span>
                    </div>
                </div>
            </section>

            <div>
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-bold text-slate-900">{t("How can we help you today?")}</h2>
                        <p className="mt-1 text-sm text-slate-500">{t("Choose what you would like to do.")}</p>
                    </div>
                    <span className="rounded-full bg-sage-light/15 px-3 py-1.5 text-xs font-semibold text-sage">{t("Citizen services")}</span>
                </div>
                <div className="grid gap-5 md:grid-cols-2">
                    <button
                        type="button"
                        onClick={startNewDraft}
                        className="citizen-portal-card group relative overflow-hidden rounded-[1.5rem] border border-sage/25 bg-white p-6 text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:border-sage/55 hover:shadow-xl hover:shadow-sage/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage/20 active:scale-[0.99] sm:p-7"
                    >
                        <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-sage-light/10 transition duration-500 group-hover:scale-150 group-hover:bg-sage-light/20" />
                        <div className="relative z-10 flex items-start justify-between gap-4">
                            <span className="citizen-portal-icon flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sage to-[#94ad8c] text-white shadow-lg shadow-sage/20">
                                <FilePlus2 size={31} />
                            </span>
                            <span className="rounded-full bg-sage-light/15 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-sage">{t("Start here")}</span>
                        </div>
                        <div className="relative z-10 mt-6">
                            <h3 className="text-xl font-bold text-slate-900">{t("Register a new grievance")}</h3>
                            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">{t("Answer a few simple questions, speak in Marathi, Hindi or English, and add photos if you have them.")}</p>
                            <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-sage transition group-hover:gap-3">{t("Start registration")} <ArrowRight size={17} /></span>
                        </div>
                    </button>

                    <Link
                        to="/citizen/grievances"
                        className="citizen-portal-card group relative overflow-hidden rounded-[1.5rem] border border-violet-200 bg-gradient-to-br from-white to-violet-50/60 p-6 text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:border-violet-300 hover:shadow-xl hover:shadow-violet-900/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 active:scale-[0.99] sm:p-7"
                    >
                        <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-violet-100/50 transition duration-500 group-hover:scale-150 group-hover:bg-violet-100" />
                        <div className="relative z-10 flex items-start justify-between gap-4">
                            <span className="citizen-portal-icon flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white shadow-lg shadow-violet-500/20">
                                <ClipboardList size={30} />
                            </span>
                            <span className="rounded-full bg-violet-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-700">{t("Track progress")}</span>
                        </div>
                        <div className="relative z-10 mt-6">
                            <h3 className="text-xl font-bold text-slate-900">{t("My submitted grievances")}</h3>
                            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">{t("View grievance IDs, check department updates, follow resolution progress and support similar public issues.")}</p>
                            <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-violet-700 transition group-hover:gap-3">{t("View my grievances")} <ArrowRight size={17} /></span>
                        </div>
                    </Link>
                </div>
            </div>

            {(draftMessage || syncMessage || pendingSubmissions.length > 0 || savedDrafts.length > 0) && (
                <section className="space-y-3">
                    {draftMessage && <Notice tone="info">{draftMessage}</Notice>}
                    {syncMessage && <Notice tone="info">{syncMessage}</Notice>}
                    {pendingSubmissions.length > 0 && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h3 className="font-bold text-amber-950">Pending submissions ({pendingSubmissions.length})</h3>
                                    <p className="mt-1 text-sm text-amber-900/80">Your reports are stored on this device. A retry uses the same submission key to prevent duplicate grievance numbers.</p>
                                </div>
                                <Button variant="secondary" onClick={syncPendingSubmissions} disabled={syncing || !navigator.onLine}>
                                    {syncing ? "Synchronising…" : "Retry now"}
                                </Button>
                            </div>
                        </div>
                    )}
                    {savedDrafts.length > 0 && (
                        <div className="rounded-2xl border border-slate-200 bg-white p-5">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <h3 className="font-bold text-slate-900">Saved drafts ({savedDrafts.length})</h3>
                                    <p className="mt-1 text-sm text-slate-500">Continue an unfinished grievance without starting again.</p>
                                </div>
                                <span className="rounded-full bg-sage-light/20 px-3 py-1 text-xs font-semibold text-sage">Private to your account</span>
                            </div>
                            <div className="mt-4 space-y-2">
                                {savedDrafts.map((draft) => (
                                    <div key={draft.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-slate-800">{draft.data?.answers?.issue || "Unfinished grievance"}</p>
                                            <p className="mt-1 text-xs text-slate-500">Last saved {new Date(draft.updatedAt || Date.now()).toLocaleString()}</p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button type="button" onClick={() => resumeDraft(draft)} className="rounded-lg bg-sage px-3 py-2 text-xs font-semibold text-white hover:bg-sage/90">Resume</button>
                                            <button type="button" onClick={() => removeDraft(draft)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white">Delete</button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
                {[
                    { icon: AudioLines, title: "Speak your language", text: "Guided questions in Marathi, Hindi and English." },
                    { icon: MapPinned, title: "Share the location", text: "Tell us where it happened or optionally use GPS." },
                    { icon: BadgeCheck, title: "Track every update", text: "Keep your grievance ID and follow progress." }
                ].map((item) => {
                    const Icon = item.icon;
                    return (
                        <div key={item.title} className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white/75 p-4 transition hover:-translate-y-0.5 hover:border-sage/30 hover:shadow-md">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-light/15 text-sage"><Icon size={19} /></span>
                            <div><p className="text-xs font-bold text-slate-800">{t(item.title)}</p><p className="mt-1 text-[11px] leading-4 text-slate-500">{t(item.text)}</p></div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function MapPinIcon() {
    return <MapPin size={18} />;
}

export default SubmitGrievance;
