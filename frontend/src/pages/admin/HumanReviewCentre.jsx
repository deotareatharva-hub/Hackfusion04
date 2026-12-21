import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import api from "../../services/api";
import { getCategories } from "../../services/categoryService";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { getErrorMessage } from "../../utils/errors";


function HumanReviewCentre() {
    const [items, setItems] = useState([]);
    const [categories, setCategories] = useState([]);
    const [selections, setSelections] = useState({});
    const [priorities, setPriorities] = useState({});
    const [notes, setNotes] = useState({});
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [queueResponse, categoryList] = await Promise.all([
                api.get("/api/admin/grievances/review-queue"),
                getCategories(),
            ]);
            setItems(Array.isArray(queueResponse.data) ? queueResponse.data : []);
            setCategories(Array.isArray(categoryList) ? categoryList : []);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const update = (setter, id, value) => setter((current) => ({ ...current, [id]: value }));

    const review = async (item, action) => {
        const categoryCode = selections[item.id] || item.category_code || "";
        const note = (notes[item.id] || "").trim();
        if (action === "approve" && !categoryCode) {
            setError("Select the correct official category before approving this grievance.");
            return;
        }
        if (action === "reject" && !note) {
            setError("Enter a reason before rejecting this grievance.");
            return;
        }
        setBusyId(item.id);
        setError("");
        setMessage("");
        try {
            const response = await api.post(`/api/admin/grievances/${item.id}/review`, {
                action,
                category_code: action === "approve" ? categoryCode : null,
                priority: priorities[item.id] || "medium",
                note: note || null,
            });
            setMessage(response.data.message);
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Human Review Centre</h1>
                    <p className="mt-1 text-sm text-slate-500">Review uncertain, sensitive or policy-flagged grievances before department routing.</p>
                </div>
                <Button variant="secondary" icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>
            </div>

            <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
                <ShieldCheck size={22} />
                <p className="text-sm">Only System Admins can access this queue. Grievances here are not visible in department work queues until approved.</p>
            </div>

            {error && <Notice tone="error">{error}</Notice>}
            {message && <Notice tone="success">{message}</Notice>}

            {loading ? (
                <div className="rounded-xl border border-beige bg-white p-8 text-center text-sm text-slate-500">Loading review queue…</div>
            ) : items.length === 0 ? (
                <div className="rounded-xl border border-beige bg-white p-10 text-center">
                    <CheckCircle2 className="mx-auto text-green-600" size={32} />
                    <h2 className="mt-3 font-semibold text-slate-800">No grievances waiting for review</h2>
                    <p className="mt-1 text-sm text-slate-500">New uncertain or sensitive cases will appear here.</p>
                </div>
            ) : (
                <div className="space-y-5">
                    {items.map((item) => {
                        const evidence = item.ai_review_data || {};
                        return (
                            <section key={item.id} className="rounded-2xl border border-beige bg-white p-5 shadow-sm">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Grievance #{item.id}</p>
                                        <h2 className="mt-1 text-lg font-semibold text-slate-800">{item.title}</h2>
                                        <p className="mt-1 text-sm text-slate-500">{item.location}</p>
                                    </div>
                                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">Pending review</span>
                                </div>
                                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{item.description}</p>

                                <div className="mt-4 grid gap-3 rounded-xl bg-cream p-4 sm:grid-cols-2">
                                    <div>
                                        <p className="text-xs text-slate-500">AI confidence</p>
                                        <p className="text-sm font-semibold">{typeof evidence.confidence === "number" ? `${Math.round(evidence.confidence * 100)}%` : "Not available"}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-slate-500">Category match status</p>
                                        <p className="text-sm font-semibold">{evidence.category_match_status || "Not available"}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-slate-500">Policy flags</p>
                                        <p className="text-sm font-semibold">{(evidence.policy_flags || []).join(", ") || "None"}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-slate-500">Sensitive / identity protection</p>
                                        <p className="text-sm font-semibold">{item.is_sensitive ? "Sensitive" : "Not flagged"} / {item.identity_hiding ? "Protected" : "Standard"}</p>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <p className="text-xs text-slate-500">AI review reason</p>
                                        <p className="text-sm">{evidence.human_review_reason || (evidence.errors || []).join(" ") || evidence.category_match_details?.reason || "Additional human verification is required."}</p>
                                    </div>
                                    {evidence.missing_fields?.length > 0 && (
                                        <div className="sm:col-span-2">
                                            <p className="text-xs text-slate-500">Information that may be missing</p>
                                            <p className="text-sm">{evidence.missing_fields.join(", ")}</p>
                                        </div>
                                    )}
                                </div>

                                <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <h3 className="text-sm font-semibold text-slate-800">Historical case evidence</h3>
                                            <p className="mt-1 text-xs text-slate-600">Semantic matches from Mock Grievance History. Supporting precedents only—not an automated decision.</p>
                                        </div>
                                        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-slate-700">
                                            {(evidence.similar_grievances || []).length} similar cases
                                        </span>
                                    </div>
                                    {evidence.historical_evidence_summary && (
                                        <p className="mt-3 text-sm leading-5 text-slate-700">{evidence.historical_evidence_summary}</p>
                                    )}
                                    {(evidence.similar_grievances || []).length > 0 ? (
                                        <div className="mt-3 space-y-3">
                                            {evidence.similar_grievances.map((caseItem) => (
                                                <article key={caseItem.grievance_code} className="rounded-lg border border-indigo-100 bg-white p-3">
                                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                                        <div>
                                                            <p className="text-xs font-semibold text-slate-500">{caseItem.grievance_code || "Historical case"}</p>
                                                            <p className="mt-1 text-sm font-semibold text-slate-800">
                                                                {caseItem.category || "Unclassified"}{caseItem.subcategory ? ` — ${caseItem.subcategory}` : ""}
                                                            </p>
                                                        </div>
                                                        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                                                            {typeof caseItem.similarity_percent === "number" ? `${caseItem.similarity_percent.toFixed(1)}% match` : "Semantic match"}
                                                        </span>
                                                    </div>
                                                    {caseItem.complaint_excerpt && <p className="mt-2 text-sm text-slate-700">{caseItem.complaint_excerpt}</p>}
                                                    {caseItem.resolution_text && (
                                                        <div className="mt-2">
                                                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recorded resolution</p>
                                                            <p className="mt-1 text-sm text-slate-700">{caseItem.resolution_text}</p>
                                                        </div>
                                                    )}
                                                    <p className="mt-2 text-xs leading-5 text-slate-500">{caseItem.evidence_rationale}</p>
                                                </article>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="mt-3 text-sm text-slate-600">
                                            {evidence.historical_retrieval_status === "completed"
                                                ? "No historical case met the semantic similarity threshold."
                                                : "Historical evidence is unavailable for this grievance. Continue with the standard review process."}
                                        </p>
                                    )}
                                </div>

                                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                                    <label className="text-sm font-medium text-slate-700">
                                        Official category
                                        <select
                                            className="mt-1 w-full rounded-lg border border-beige bg-white px-3 py-2 text-sm"
                                            value={selections[item.id] ?? item.category_code ?? ""}
                                            onChange={(event) => update(setSelections, item.id, event.target.value)}
                                        >
                                            <option value="">Select category</option>
                                            {categories.map((category) => (
                                                <option key={category.category_code} value={category.category_code}>
                                                    {category.category} — {category.subcategory}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="text-sm font-medium text-slate-700">
                                        Priority
                                        <select
                                            className="mt-1 w-full rounded-lg border border-beige bg-white px-3 py-2 text-sm"
                                            value={priorities[item.id] || item.priority || "medium"}
                                            onChange={(event) => update(setPriorities, item.id, event.target.value)}
                                        >
                                            <option value="low">Low</option>
                                            <option value="medium">Medium</option>
                                            <option value="high">High</option>
                                            <option value="urgent">Urgent</option>
                                        </select>
                                    </label>
                                </div>
                                <label className="mt-3 block text-sm font-medium text-slate-700">
                                    Review note / rejection reason
                                    <textarea
                                        className="mt-1 min-h-20 w-full rounded-lg border border-beige bg-white px-3 py-2 text-sm"
                                        value={notes[item.id] || ""}
                                        onChange={(event) => update(setNotes, item.id, event.target.value)}
                                        placeholder="Optional note for approval; required if rejecting."
                                    />
                                </label>
                                <div className="mt-4 flex flex-wrap justify-end gap-3">
                                    <Button
                                        variant="danger"
                                        icon={XCircle}
                                        loading={busyId === item.id}
                                        disabled={busyId !== null}
                                        onClick={() => review(item, "reject")}
                                    >Reject</Button>
                                    <Button
                                        icon={CheckCircle2}
                                        loading={busyId === item.id}
                                        disabled={busyId !== null}
                                        onClick={() => review(item, "approve")}
                                    >Approve and route</Button>
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default HumanReviewCentre;
