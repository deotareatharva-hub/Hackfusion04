import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, CheckCheck, RotateCcw, Star } from "lucide-react";
import api from "../../services/api";
import Card from "../common/Card";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { Textarea } from "../common/FormFields";
import { getErrorMessage } from "../../utils/errors";
import FieldVerificationPanel from "./FieldVerificationPanel";

function ProofPhoto({ photo }) {
    const [src, setSrc] = useState("");
    const [error, setError] = useState("");
    useEffect(() => {
        let active = true;
        let objectUrl = "";
        api.get("/api/workflow/photos/" + photo.id, { responseType: "blob" })
            .then((response) => {
                objectUrl = URL.createObjectURL(response.data);
                if (active) setSrc(objectUrl);
            })
            .catch(() => { if (active) setError("Unable to load proof photo."); });
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [photo.id]);
    return (
        <figure className="group overflow-hidden rounded-2xl border border-beige bg-white">
            {src ? <img src={src} alt={photo.photo_type + " work evidence"} className="h-52 w-full object-cover transition duration-300 group-hover:scale-[1.03]" /> :
                <div className="flex h-52 items-center justify-center bg-cream text-xs text-slate-500">{error || "Loading photo…"}</div>}
            <figcaption className="flex items-center gap-2 px-3 py-2.5 text-xs font-semibold capitalize text-slate-700">
                <span className="h-2 w-2 rounded-full bg-sage" />{photo.photo_type}-work photo
            </figcaption>
        </figure>
    );
}

function SourceProofPhoto({ photo }) {
    const [src, setSrc] = useState("");
    const [error, setError] = useState("");
    useEffect(() => {
        let active = true;
        let objectUrl = "";
        api.get("/api/workflow/attachments/" + photo.id, { responseType: "blob" })
            .then((response) => {
                objectUrl = URL.createObjectURL(response.data);
                if (active) setSrc(objectUrl);
            })
            .catch(() => { if (active) setError("Unable to load original complaint photo."); });
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [photo.id]);
    return (
        <figure className="overflow-hidden rounded-2xl border border-blue-100 bg-white">
            {src ? <img src={src} alt="Original citizen complaint evidence" className="h-52 w-full object-cover" /> :
                <div className="flex h-52 items-center justify-center bg-cream text-xs text-slate-500">{error || "Loading original photo…"}</div>}
            <figcaption className="px-3 py-2.5 text-xs font-semibold text-slate-700">
                Original complaint photo · {photo.file_name}
            </figcaption>
        </figure>
    );
}

function StarRating({ value, onChange, disabled = false }) {
    return (
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Rate the completed work">
            {[1, 2, 3, 4, 5].map((rating) => (
                <button key={rating} type="button" role="radio" aria-checked={value === rating}
                    aria-label={rating + " out of 5 stars"} disabled={disabled} onClick={() => onChange(rating)}
                    className={"rounded-xl p-2 transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 active:scale-90 disabled:cursor-not-allowed " + (value >= rating ? "text-amber-500" : "text-slate-300 hover:text-amber-400")}>
                    <Star size={27} fill={value >= rating ? "currentColor" : "none"} strokeWidth={1.8} />
                </button>
            ))}
        </div>
    );
}

function ResolutionReviewPanel({ grievanceId, role = "citizen", onConfirmed, onApproved, onReworkRequested }) {
    const [resolution, setResolution] = useState(null);
    const [sourceAttachments, setSourceAttachments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [feedback, setFeedback] = useState("");
    const [rating, setRating] = useState(0);
    const [decision, setDecision] = useState("");
    const [reworkNote, setReworkNote] = useState("");
    const [confirming, setConfirming] = useState(false);
    const [reviewNote, setReviewNote] = useState("");
    const [success, setSuccess] = useState("");

    const reload = async (showLoading = true) => {
        if (showLoading) setLoading(true);
        setError("");
        try {
            const reviewAttachmentsRequest = role === "department_admin" || role === "officer"
                ? api.get("/api/workflow/grievances/" + grievanceId + "/attachments").catch(() => ({ data: [] }))
                : Promise.resolve({ data: [] });
            const [response, attachmentsResponse] = await Promise.all([
                api.get("/api/workflow/grievances/" + grievanceId + "/resolution"),
                reviewAttachmentsRequest,
            ]);
            setResolution(response.data.resolution);
            setSourceAttachments(Array.isArray(attachmentsResponse.data) ? attachmentsResponse.data : []);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            if (showLoading) setLoading(false);
        }
    };

    useEffect(() => {
        reload();
        const interval = window.setInterval(() => reload(false), 20000);
        return () => window.clearInterval(interval);
    }, [grievanceId]);

    const confirm = async () => {
        if (!rating) {
            setError("Please select a star rating before confirming the resolution.");
            return;
        }
        setConfirming(true);
        setError("");
        setSuccess("");
        try {
            const response = await api.post("/api/workflow/grievances/" + grievanceId + "/confirm", {
                rating,
                feedback: feedback.trim() || null,
            });
            setResolution(response.data);
            setSuccess("Thank you. Your rating and feedback have been saved, and the grievance has been confirmed as resolved.");
            setDecision("");
            onConfirmed?.();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setConfirming(false);
        }
    };

    const requestRework = async () => {
        if (reworkNote.trim().length < 5) {
            setError("Please explain what is still incomplete in at least 5 characters.");
            return;
        }
        setConfirming(true);
        setError("");
        setSuccess("");
        try {
            const response = await api.post("/api/workflow/grievances/" + grievanceId + "/request-rework", {
                reason: reworkNote.trim(),
            });
            setResolution(response.data);
            setSuccess("Your request for additional work has been sent. The assigned officer and department admin have been notified.");
            setDecision("");
            onReworkRequested?.();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setConfirming(false);
        }
    };

    const requestMoreEvidence = async () => {
        const note = reviewNote.trim();
        if (note.length < 10) {
            setError("Explain what additional evidence is needed in at least 10 characters.");
            return;
        }
        setConfirming(true);
        setError("");
        setSuccess("");
        try {
            const response = await api.post(
                "/api/workflow/grievances/" + grievanceId + "/request-field-evidence",
                { note },
            );
            setResolution(response.data.resolution);
            setSuccess(response.data.message || "Additional evidence requested from the assigned officer.");
            onApproved?.();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setConfirming(false);
        }
    };

    const approve = async () => {
        if (resolution?.field_verification?.requires_human_review && reviewNote.trim().length < 10) {
            setError("Field verification needs human review. Add at least 10 characters describing what you inspected or what evidence you checked.");
            return;
        }
        setConfirming(true);
        setError("");
        setSuccess("");
        try {
            const response = await api.post("/api/workflow/grievances/" + grievanceId + "/approve-resolution", {
                review_note: reviewNote.trim() || null,
            });
            setResolution(response.data);
            setSuccess("Department approval recorded. The citizen has been notified to review the evidence.");
            onApproved?.();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setConfirming(false);
        }
    };

    if (loading || !resolution) return error ? <Notice tone="error">{error}</Notice> : null;

    const reworkInProgress = role === "citizen"
        && Boolean(resolution.citizen_rework_requested_at)
        && ["assigned", "in_progress"].includes(resolution.status);
    if (!["awaiting_department", "awaiting_citizen", "resolved"].includes(resolution.status) && !reworkInProgress) return null;

    return (
        <Card
            title={role === "department_admin" ? "Department evidence review" : "Citizen feedback & resolution review"}
            subtitle={role === "department_admin"
                ? "Review the officer's completion message and proof photos before approving."
                : "Review the officer's completion message and photos. You decide whether the issue is resolved."}
        >
            {success && <Notice tone="success">{success}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}

            {reworkInProgress && (
                <div className="space-y-3">
                    <Notice tone="info" title="Additional work has been requested">
                        Your request was sent on {new Date(resolution.citizen_rework_requested_at).toLocaleString()}. The same officer task has been returned to the department queue for follow-up.
                    </Notice>
                    {resolution.citizen_rework_note && (
                        <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-4">
                            <p className="text-xs font-semibold text-amber-800">Your reason</p>
                            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{resolution.citizen_rework_note}</p>
                        </div>
                    )}
                    <p className="text-xs text-slate-500">Additional work requests submitted: {resolution.citizen_rework_count || 1}. You can review updated evidence once the officer and department complete the next cycle.</p>
                </div>
            )}

            {resolution.status === "awaiting_department" && role === "citizen" && (
                <Notice tone="info">The officer submitted completion evidence. The department must review it before you can rate or confirm the resolution.</Notice>
            )}
            {resolution.status === "resolved" && (
                <div className="space-y-3">
                    <Notice tone="success" title="Grievance confirmed as resolved">Thank you for reviewing the work. Your confirmation has been saved.</Notice>
                    {resolution.citizen_rating && <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700"><Star size={14} fill="currentColor" /> {resolution.citizen_rating}/5 citizen rating</p>}
                    {resolution.citizen_feedback && (
                        <div className="rounded-xl border border-beige bg-slate-50 p-4">
                            <p className="text-xs font-semibold text-slate-500">Your feedback</p>
                            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{resolution.citizen_feedback}</p>
                        </div>
                    )}
                </div>
            )}
            {resolution.department_approved_at && resolution.status !== "resolved" && (
                <Notice tone="success">Department approval recorded on {new Date(resolution.department_approved_at).toLocaleString()}.</Notice>
            )}

            {!reworkInProgress && ["awaiting_department", "awaiting_citizen", "resolved"].includes(resolution.status) && (
                <>
                    <div className="rounded-xl bg-cream p-4">
                        <p className="text-xs font-semibold text-slate-500">Officer's completion message</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{resolution.resolution_message || "No completion message was provided."}</p>
                        <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                            <p>Work started: {resolution.start_at ? new Date(resolution.start_at).toLocaleString() : "—"}</p>
                            <p>Work completed: {resolution.completed_at ? new Date(resolution.completed_at).toLocaleString() : "—"}</p>
                            <p className="sm:col-span-2">Completed by: {resolution.completed_by || "Assigned officer"}</p>
                        </div>
                    </div>
                    {role !== "citizen" && sourceAttachments.length > 0 && (
                        <div className="mt-5 space-y-3">
                            <div>
                                <p className="text-xs font-bold text-slate-800">Original complaint photos</p>
                                <p className="mt-1 text-xs text-slate-500">Compare the original report evidence with the officer's before/after photos.</p>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                                {sourceAttachments.map((photo) => <SourceProofPhoto key={photo.id} photo={photo} />)}
                            </div>
                        </div>
                    )}
                    {role !== "citizen" && resolution.field_verification && (
                        <div className="mt-5">
                            <FieldVerificationPanel assessment={resolution.field_verification} />
                        </div>
                    )}
                    {resolution.photos?.length > 0 ? (
                        <div className="mt-5 grid gap-4 md:grid-cols-2">{resolution.photos.map((photo) => <ProofPhoto key={photo.id} photo={photo} />)}</div>
                    ) : (
                        <Notice tone="info">The officer did not upload proof photos. Photos are optional; please review the completion description carefully.</Notice>
                    )}
                </>
            )}

            {resolution.status === "awaiting_department" && role === "department_admin" && (
                <div className="mt-5 space-y-4 border-t border-beige pt-5">
                    {resolution.field_verification_request?.status === "resubmitted" && (
                        <Notice tone="info" title="Additional evidence resubmitted">
                            The officer has responded to the department's evidence request. Review the latest photos and the updated assessment.
                        </Notice>
                    )}
                    <Textarea
                        label={resolution.field_verification?.requires_human_review ? "Human review note / evidence request (required)" : "Department review note (optional)"}
                        rows={3}
                        value={reviewNote}
                        onChange={(event) => setReviewNote(event.target.value)}
                        placeholder={resolution.field_verification?.requires_human_review
                            ? "Describe what you inspected. To request more evidence, specify which photo, timestamp, location detail or site check is needed."
                            : "Add a note for the audit record."}
                    />
                    {resolution.field_verification?.requires_human_review && (
                        <Notice tone="warn">
                            The assessment has unresolved signals. You can request clearer evidence from the officer, or approve only after your own review. A written note is required for either decision.
                        </Notice>
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                        {resolution.field_verification?.requires_human_review && (
                            <Button
                                variant="secondary"
                                icon={RotateCcw}
                                onClick={requestMoreEvidence}
                                loading={confirming}
                                disabled={confirming || reviewNote.trim().length < 10}
                            >Request more evidence</Button>
                        )}
                        <Button
                            icon={CheckCircle2}
                            onClick={approve}
                            loading={confirming}
                            disabled={confirming || Boolean(resolution.field_verification?.requires_human_review && reviewNote.trim().length < 10)}
                        >Approve completion evidence</Button>
                    </div>
                </div>
            )}

            {resolution.status === "awaiting_citizen" && role === "citizen" && resolution.required_department_tasks_remaining > 0 && (
                <Notice tone="info" title="Other departments are still working">
                    The primary department has approved its repair, but {resolution.required_department_tasks_remaining} required linked department task(s) are not complete yet. You will be able to confirm the overall grievance after all departments finish and their work is approved.
                </Notice>
            )}

            {resolution.status === "awaiting_citizen" && role === "citizen" && !(resolution.required_department_tasks_remaining > 0) && (
                <div className="mt-6 space-y-5 border-t border-beige pt-5">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">Is your problem resolved?</h3>
                        <p className="mt-1 text-xs leading-5 text-slate-500">Choose honestly. If the problem remains, you can send the task back for additional work.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <button type="button" onClick={() => { setDecision("resolved"); setError(""); }} aria-pressed={decision === "resolved"} className={"group flex items-start gap-3 rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-[.99] " + (decision === "resolved" ? "border-sage bg-sage-light/15 ring-2 ring-sage/15" : "border-slate-200 hover:border-sage/40")}>
                            <span className={"flex h-10 w-10 shrink-0 items-center justify-center rounded-xl " + (decision === "resolved" ? "bg-sage text-white" : "bg-sage-light/20 text-sage")}><CheckCircle2 size={20} /></span>
                            <span><span className="block text-sm font-bold text-slate-800">Yes, it is resolved</span><span className="mt-1 block text-xs leading-5 text-slate-500">The work has fixed the reported problem.</span></span>
                        </button>
                        <button type="button" onClick={() => { setDecision("rework"); setError(""); }} aria-pressed={decision === "rework"} className={"group flex items-start gap-3 rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-[.99] " + (decision === "rework" ? "border-amber-400 bg-amber-50/70 ring-2 ring-amber-200" : "border-slate-200 hover:border-amber-300")}>
                            <span className={"flex h-10 w-10 shrink-0 items-center justify-center rounded-xl " + (decision === "rework" ? "bg-amber-500 text-white" : "bg-amber-50 text-amber-700")}><RotateCcw size={20} /></span>
                            <span><span className="block text-sm font-bold text-slate-800">No, more work is needed</span><span className="mt-1 block text-xs leading-5 text-slate-500">The issue is still present or only partly fixed.</span></span>
                        </button>
                    </div>

                    {decision === "resolved" && (
                        <div className="rounded-2xl border border-sage/20 bg-sage-light/10 p-4 sm:p-5">
                            <p className="text-sm font-bold text-slate-800">How would you rate the completed work?</p>
                            <p className="mt-1 text-xs text-slate-500">1 star means poor; 5 stars means excellent.</p>
                            <div className="mt-2 flex flex-wrap items-center gap-3">
                                <StarRating value={rating} onChange={setRating} disabled={confirming} />
                                <span className="text-xs font-semibold text-slate-600">{rating ? rating + " / 5" : "Select a rating"}</span>
                            </div>
                            <div className="mt-4"><Textarea label="Additional feedback (optional)" rows={3} value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Example: The water supply has returned and the team completed the repair properly." /></div>
                            <div className="mt-4 flex justify-end"><Button icon={CheckCheck} onClick={confirm} loading={confirming} disabled={!rating || confirming}>Submit rating & confirm resolution</Button></div>
                        </div>
                    )}

                    {decision === "rework" && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 sm:p-5">
                            <div className="flex items-center gap-2"><AlertCircle size={18} className="text-amber-700" /><p className="text-sm font-bold text-slate-800">What is still not fixed?</p></div>
                            <Textarea label="Explain what remains incomplete" rows={4} value={reworkNote} onChange={(event) => { setReworkNote(event.target.value); setError(""); }} placeholder="Example: Water is still leaking from the same pipe near the school. The road is also wet and unsafe." />
                            <p className="mt-1 text-xs text-slate-500">Your note will be sent to the assigned officer and department admin.</p>
                            <div className="mt-4 flex justify-end"><Button variant="secondary" icon={RotateCcw} onClick={requestRework} loading={confirming} disabled={reworkNote.trim().length < 5 || confirming}>Request additional work</Button></div>
                        </div>
                    )}
                </div>
            )}
        </Card>
    );
}

export default ResolutionReviewPanel;
