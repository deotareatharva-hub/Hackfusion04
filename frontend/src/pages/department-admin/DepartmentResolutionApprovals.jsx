import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, RefreshCw, AlertCircle } from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { PriorityBadge, StatusBadge } from "../../components/common/StatusBadge";
import ResolutionReviewPanel from "../../components/grievance/ResolutionReviewPanel";
import { getErrorMessage } from "../../utils/errors";
import { formatGrievanceId } from "../../utils/format";

function DepartmentResolutionApprovals() {
    const [grievances, setGrievances] = useState([]);
    const [resolvedIssues, setResolvedIssues] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [approvalResponse, resolvedResponse] = await Promise.all([
                api.get("/api/workflow/resolution-approvals"),
                api.get("/api/workflow/resolved-issues"),
            ]);
            setGrievances(approvalResponse.data);
            setResolvedIssues(resolvedResponse.data);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        reload();
        const interval = window.setInterval(reload, 20000);
        return () => window.clearInterval(interval);
    }, [reload]);

    const awaitingApproval = grievances.filter((item) => item.status === "awaiting_department");

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-sage">Department workspace</p>
                    <h1 className="mt-1 text-2xl font-bold text-slate-800">Resolution Approvals</h1>
                    <p className="mt-2 max-w-2xl text-sm text-slate-500">
                        Review the officer's completion message and any uploaded evidence. Approval sends the resolution to citizens for their confirmation.
                    </p>
                </div>
                <Button variant="secondary" icon={RefreshCw} onClick={reload} loading={loading}>
                    Refresh approvals
                </Button>
            </div>

            {error && <ErrorState message={error} onRetry={reload} />}
            <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                                <ClipboardCheck size={18} />
                            </span>
                            <h2 className="text-lg font-bold text-slate-800">Resolved Issues</h2>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{resolvedIssues.length}</span>
                        </div>
                        <p className="mt-1 text-sm text-slate-500">Citizen-confirmed grievances, retained here as the department's resolution history.</p>
                    </div>
                </div>
                {resolvedIssues.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-beige bg-white p-6">
                        <EmptyState
                            icon={ClipboardCheck}
                            title="No resolved issues yet"
                            message="Issues will appear here after the department approves the officer's work and a citizen confirms that the problem is resolved."
                        />
                    </div>
                ) : (
                    <div className="space-y-3">
                        {resolvedIssues.map((issue) => (
                            <article key={issue.id} className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-sage">{formatGrievanceId(issue.id)} · {issue.category_code || "Department grievance"}</p>
                                        <h3 className="mt-1 text-base font-semibold text-slate-800">{issue.title}</h3>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <PriorityBadge priority={issue.priority} />
                                        <StatusBadge status="resolved" />
                                    </div>
                                </div>
                                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{issue.description}</p>
                                <div className="mt-4 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                                    <p><span className="font-semibold text-slate-700">Location:</span> {issue.location || "—"}</p>
                                    <p><span className="font-semibold text-slate-700">Officer:</span> {issue.assigned_officer_id ? `Officer #${issue.assigned_officer_id}` : "Not available"}</p>
                                    <p><span className="font-semibold text-slate-700">Work completed:</span> {issue.completed_at ? new Date(issue.completed_at).toLocaleString() : "—"}</p>
                                    <p><span className="font-semibold text-slate-700">Citizen confirmed:</span> {issue.citizen_confirmed_at ? new Date(issue.citizen_confirmed_at).toLocaleString() : "—"}</p>
                                </div>
                                {issue.resolution_message && (
                                    <div className="mt-4 rounded-xl bg-emerald-50/70 p-4">
                                        <p className="text-xs font-semibold text-emerald-800">Officer's resolution summary</p>
                                        <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{issue.resolution_message}</p>
                                    </div>
                                )}
                                {(issue.citizen_rating || issue.citizen_feedback) && (
                                    <div className="mt-3 rounded-xl border border-beige p-4">
                                        {issue.citizen_rating && <p className="text-sm font-semibold text-amber-700">Citizen rating: {issue.citizen_rating}/5</p>}
                                        {issue.citizen_feedback && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{issue.citizen_feedback}</p>}
                                    </div>
                                )}
                            </article>
                        ))}
                    </div>
                )}
            </section>

            {loading ? (
                <LoadingState message="Loading resolutions awaiting department approval…" />
            ) : awaitingApproval.length === 0 ? (
                <EmptyState
                    icon={ClipboardCheck}
                    title="No resolutions waiting for approval"
                    message="When an officer submits completion details, the grievance will appear here for your review."
                />
            ) : (
                <>
                    <Notice tone="info">
                        {awaitingApproval.length} resolution{awaitingApproval.length === 1 ? "" : "s"} waiting for department approval. Citizens cannot confirm a resolution until you approve it.
                    </Notice>
                    <div className="space-y-5">
                        {awaitingApproval.map((grievance) => (
                            <article key={grievance.id} className="rounded-2xl border border-beige bg-white p-5 shadow-sm">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-sage">
                                            {formatGrievanceId(grievance.id)} · {grievance.category_code || "Department grievance"}
                                        </p>
                                        <h2 className="mt-1 text-lg font-semibold text-slate-800">{grievance.title}</h2>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <PriorityBadge priority={grievance.priority} />
                                        <StatusBadge status={grievance.status} />
                                    </div>
                                </div>

                                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                                    {grievance.description}
                                </p>

                                <div className="mt-4 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                                    <p><span className="font-semibold text-slate-700">Location:</span> {grievance.location || "—"}</p>
                                    <p><span className="font-semibold text-slate-700">Officer:</span> {grievance.assigned_officer_id ? `Officer #${grievance.assigned_officer_id}` : "Not available"}</p>
                                    <p><span className="font-semibold text-slate-700">Submitted:</span> {grievance.created_at ? new Date(grievance.created_at).toLocaleString() : "—"}</p>
                                </div>

                                <div className="mt-5 border-t border-beige pt-5">
                                    <ResolutionReviewPanel
                                        grievanceId={grievance.id}
                                        role="department_admin"
                                        onApproved={reload}
                                    />
                                </div>
                            </article>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

export default DepartmentResolutionApprovals;
