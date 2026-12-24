import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertTriangle,
    CheckCircle2,
    ClipboardCheck,
    Clock3,
    MapPinned,
    RefreshCw,
    ShieldAlert,
    TrendingUp,
    Users,
} from "lucide-react";
import api from "../../services/api";
import Button from "../common/Button";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { EmptyState, ErrorState } from "../common/States";
import { LoadingState } from "../common/Loading";
import { formatGrievanceId } from "../../utils/format";
import { getErrorMessage } from "../../utils/errors";
import { useLocale } from "../../context/LocaleContext";

const PRIORITY_STYLES = {
    critical: "border-red-200 bg-red-50 text-red-700",
    high: "border-orange-200 bg-orange-50 text-orange-700",
    medium: "border-amber-200 bg-amber-50 text-amber-700",
    low: "border-slate-200 bg-slate-50 text-slate-700",
    resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

const COMPONENT_LABELS = {
    affected_citizens: "Affected people",
    report_growth: "Report growth",
    geographic_spread: "Geographic spread",
    service_criticality: "Service criticality",
    sla_and_duration: "SLA and duration",
    evidence_availability: "Evidence availability",
};

function IncidentOverview({
    scope = "department",
    linkBasePath = "/department-admin/grievances",
    onIncidentsLoaded,
    officers = [],
    onAssignmentComplete,
}) {
    const { t } = useLocale();
    const [incidents, setIncidents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedOfficer, setSelectedOfficer] = useState({});
    const [assigningId, setAssigningId] = useState(null);
    const [approvingId, setApprovingId] = useState(null);
    const [assignmentMessage, setAssignmentMessage] = useState("");
    const [assignmentError, setAssignmentError] = useState("");

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await api.get("/api/incidents/");
            const rows = Array.isArray(response.data) ? response.data : [];
            setIncidents(rows);
            onIncidentsLoaded?.(rows);
        } catch (err) {
            setError(getErrorMessage(err));
            onIncidentsLoaded?.([]);
        } finally {
            setLoading(false);
        }
    }, [onIncidentsLoaded]);

    useEffect(() => {
        reload();
        const interval = window.setInterval(reload, 30000);
        return () => window.clearInterval(interval);
    }, [reload]);

    const formatTimestamp = (value) => (
        value ? new Date(value).toLocaleString() : "—"
    );

    const assignIncident = async (incident) => {
        const officerId = Number(selectedOfficer[incident.id] || officers[0]?.user_id);
        if (!officerId) {
            setAssignmentError(t("Select an available officer first."));
            return;
        }

        setAssigningId(incident.id);
        setAssignmentError("");
        setAssignmentMessage("");
        try {
            const response = await api.post(`/api/incidents/${incident.id}/assign`, {
                officer_id: officerId,
            });
            const result = response.data;
            setAssignmentMessage(
                result.already_assigned
                    ? `${incident.incident_code} ${t("is already assigned to")} ${result.officer_name}.`
                    : `${incident.incident_code} ${t("assigned to")} ${result.officer_name} ${t("across")} ${result.assigned_grievance_count} ${t("individual report(s).")} ${result.activation_required ? t("An officer activation email has been queued.") : t("The assignment email has been queued.")}`
            );
            await reload();
            onAssignmentComplete?.();
        } catch (err) {
            setAssignmentError(getErrorMessage(err));
        } finally {
            setAssigningId(null);
        }
    };

    const approveSharedIncident = async (incident) => {
        setApprovingId(incident.id);
        setAssignmentError("");
        setAssignmentMessage("");
        try {
            const response = await api.post(`/api/incidents/${incident.id}/approve-resolution`, {
                review_note: null,
            });
            setAssignmentMessage(`${incident.incident_code}: department approval recorded for ${response.data.grievance_count} linked grievance(s). Each citizen can now provide individual feedback.`);
            await reload();
        } catch (err) {
            setAssignmentError(getErrorMessage(err));
        } finally {
            setApprovingId(null);
        }
    };

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-sage">{t("NO SILENT DROPS")}</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-800">{t("Shared incident overview")}</h2>
                    <p className="mt-1 max-w-3xl text-sm text-slate-500">
                        {t("Related grievances are grouped into a shared incident so departments can resolve the underlying public issue once, while each citizen retains an individual grievance record.")}
                    </p>
                </div>
                <Button variant="secondary" icon={RefreshCw} onClick={reload} loading={loading}>
                    {t("Refresh")}
                </Button>
            </div>

            {error && (
                <Notice tone="warn">
                    {t("Incident overview could not be loaded:")} {error}
                </Notice>
            )}
            {assignmentMessage && <Notice tone="success">{assignmentMessage}</Notice>}
            {assignmentError && <Notice tone="warn">{assignmentError}</Notice>}

            {loading && incidents.length === 0 ? (
                <LoadingState message={t("Loading shared incidents…")} />
            ) : error && incidents.length === 0 ? (
                <Card><ErrorState message={error} onRetry={reload} /></Card>
            ) : incidents.length === 0 ? (
                <Card>
                    <EmptyState
                        icon={CheckCircle2}
                        title={t("No grouped incidents yet")}
                        message={t("When similar citizen reports are linked by the incident matcher, they will appear here as a single shared issue.")}
                    />
                </Card>
            ) : (
                <div className="space-y-3">
                    {incidents.map((incident) => {
                        const priority = incident.priority || "low";
                        const assignedNames = (incident.assigned_officers || [])
                            .map((officer) => officer.full_name)
                            .filter(Boolean);
                        const isOfficerView = scope === "officer";
                        const reportCount = Number(incident.grievance_count || 0);
                        const ownReportCount = Number(incident.visible_grievance_count || incident.grievances?.length || 0);

                        return (
                            <article key={incident.id} className="rounded-2xl border border-beige bg-white p-5 shadow-sm">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="text-xs font-semibold tracking-wide text-sage">{incident.incident_code}</span>
                                            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase ${PRIORITY_STYLES[priority] || PRIORITY_STYLES.low}`}>
                                                {t(priority)} {t("priority")}
                                            </span>
                                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold capitalize text-slate-600">
                                                {t((incident.status || "open").replaceAll("_", " "))}
                                            </span>
                                        </div>
                                        <h3 className="mt-2 text-base font-semibold text-slate-800">{incident.title}</h3>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {incident.category_name || incident.category_code || t("Uncategorised")}
                                            {incident.department_name ? ` · ${incident.department_name}` : ""}
                                        </p>
                                    </div>
                                    <div className="min-w-[112px] rounded-xl bg-slate-50 px-3 py-2 text-right">
                                        <p className="text-[11px] font-medium text-slate-500">{t("Impact score")}</p>
                                        <p className="text-2xl font-bold tabular-nums text-slate-800">{incident.impact_score ?? 0}<span className="text-xs font-semibold text-slate-400">/100</span></p>
                                    </div>
                                </div>

                                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                        className="h-full rounded-full bg-slate-700 transition-all"
                                        style={{ width: `${Math.max(0, Math.min(100, Number(incident.impact_score || 0)))}%` }}
                                    />
                                </div>

                                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                                    <div className="flex items-center gap-2 rounded-xl bg-cream/60 p-3">
                                        <Users size={17} className="shrink-0 text-sage" />
                                        <div>
                                            <p className="text-lg font-bold tabular-nums text-slate-800">{incident.affected_citizen_count ?? 0}</p>
                                            <p className="text-[11px] text-slate-500">{t("Distinct affected citizens")}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 rounded-xl bg-cream/60 p-3">
                                        <AlertTriangle size={17} className="shrink-0 text-sage" />
                                        <div>
                                            <p className="text-lg font-bold tabular-nums text-slate-800">{reportCount}</p>
                                            <p className="text-[11px] text-slate-500">{t("Individual grievance reports")}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 rounded-xl bg-cream/60 p-3">
                                        <TrendingUp size={17} className="shrink-0 text-sage" />
                                        <div>
                                            <p className="text-lg font-bold tabular-nums text-slate-800">{incident.reports_last_6h ?? 0}</p>
                                            <p className="text-[11px] text-slate-500">{t("New reports in 6 hours")}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 rounded-xl bg-cream/60 p-3">
                                        <MapPinned size={17} className="shrink-0 text-sage" />
                                        <div>
                                            <p className="text-lg font-bold tabular-nums text-slate-800">
                                                {incident.geographic_spread_meters ? `${incident.geographic_spread_meters} m` : (incident.distinct_location_count || 0)}
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                                {incident.geographic_spread_meters ? t("Approx. GPS spread") : t("Distinct reported locations")}
                                            </p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                                    <span className="inline-flex items-center gap-1.5"><Clock3 size={14} /> {t("First report:")} {formatTimestamp(incident.first_reported_at)}</span>
                                    <span>{incident.overdue_grievance_count || 0} {t("SLA overdue")}</span>
                                    {incident.due_soon_grievance_count > 0 && <span>{incident.due_soon_grievance_count} {t("due within 24h")}</span>}
                                    <span>
                                        {incident.assignment_status === "unassigned"
                                            ? t("No linked report assigned yet")
                                            : incident.assignment_status === "partially_assigned"
                                                ? `${t("Partially assigned:")} ${incident.assigned_grievance_count || 0}/${reportCount} ${t("reports ·")} ${assignedNames.join(", ")}`
                                                : incident.assignment_status === "multiple_officers"
                                                    ? t("Linked reports are assigned to multiple officers")
                                                    : `${t("All linked reports assigned to:")} ${assignedNames[0] || t("one officer")}`}
                                    </span>
                                </div>

                                {incident.safety_signal && (
                                    <Notice tone="warn" className="mt-4">
                                        <span className="inline-flex items-center gap-2"><ShieldAlert size={15} /> {t("Safety signal:")} {incident.safety_signal}. {t("Review this case promptly.")}</span>
                                    </Notice>
                                )}

                                {incident.impact_reason && (
                                    <p className="mt-3 text-xs leading-5 text-slate-600">
                                        {incident.impact_reason} {incident.priority_reasons?.slice(1).join(" ")}
                                    </p>
                                )}

                                <details className="mt-4 border-t border-beige pt-3">
                                    <summary className="cursor-pointer text-sm font-semibold text-sage">
                                        {isOfficerView && ownReportCount !== reportCount
                                            ? `${t("View")} ${ownReportCount} ${t("of")} ${reportCount} ${t("references assigned to you")}`
                                            : `${t("View")} ${reportCount} ${t("citizen reference(s)")}`}
                                    </summary>
                                    <div className="mt-3 space-y-2">
                                        {(incident.grievances || []).map((grievance) => (
                                            <Link
                                                key={grievance.id}
                                                to={`${linkBasePath}/${grievance.id}`}
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-beige/70 px-3 py-2.5 transition hover:bg-cream/70"
                                            >
                                                <span className="min-w-0">
                                                    <span className="block text-xs font-semibold text-sage">{formatGrievanceId(grievance.id)}</span>
                                                    <span className="mt-0.5 block truncate text-sm font-medium text-slate-700">
                                                        {grievance.is_sensitive ? t("Sensitive grievance (details protected)") : grievance.title}
                                                    </span>
                                                </span>
                                                <span className="text-xs text-slate-500">{t((grievance.status || "submitted").replaceAll("_", " "))}</span>
                                            </Link>
                                        ))}
                                    </div>
                                </details>

                                <div className="mt-4 flex flex-wrap gap-2">
                                    {scope === "officer" && incident.assignment_status === "single_officer" && (
                                        <Button to={`/officer/incidents/${incident.id}`} icon={ClipboardCheck}>
                                            {t("Open shared resolution task")}
                                        </Button>
                                    )}
                                    {scope === "department" && incident.resolution_stage === "awaiting_department" && (
                                        <Button
                                            icon={CheckCircle2}
                                            onClick={() => approveSharedIncident(incident)}
                                            loading={approvingId === incident.id}
                                            disabled={approvingId === incident.id}
                                        >
                                            {t("Approve shared completion")}
                                        </Button>
                                    )}
                                </div>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    {Object.entries(incident.impact_components || {}).map(([key, value]) => (
                                        <span key={key} title={t(COMPONENT_LABELS[key] || key)} className="rounded-full bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600">
                                            {t(COMPONENT_LABELS[key] || key)}: <strong className="tabular-nums">{value}</strong>
                                        </span>
                                    ))}
                                </div>
                                {scope === "department" && incident.can_assign && (
                                    <div className="mt-4 flex flex-col gap-3 border-t border-beige pt-4 sm:flex-row sm:items-end">
                                        <div className="min-w-0 flex-1">
                                            <label className="mb-2 block text-xs font-semibold text-slate-700">
                                                {t("Assign this shared incident to one officer")}
                                            </label>
                                            <select
                                                value={selectedOfficer[incident.id] || (officers[0]?.user_id ? String(officers[0].user_id) : "")}
                                                onChange={(event) => setSelectedOfficer((current) => ({
                                                    ...current,
                                                    [incident.id]: event.target.value,
                                                }))}
                                                disabled={!officers.length || assigningId === incident.id}
                                                className="w-full rounded-xl border border-beige bg-white px-3 py-3 text-sm outline-none focus:border-sage disabled:bg-slate-50"
                                            >
                                                <option value="">{t("Select an available officer")}</option>
                                                {officers.map((officer) => (
                                                    <option key={officer.user_id} value={officer.user_id}>
                                                        {officer.full_name} · {officer.account_status === "pending_activation"
                                                            ? t("Pending activation — email on assignment")
                                                            : `${officer.active_task_count || 0} ${t("active report(s)")}`}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <Button
                                            icon={Users}
                                            onClick={() => assignIncident(incident)}
                                            loading={assigningId === incident.id}
                                            disabled={!officers.length || assigningId === incident.id}
                                        >
                                            {incident.assignment_status === "unassigned" ? t("Assign incident") : t("Reassign incident")}
                                        </Button>
                                    </div>
                                )}
                                {scope === "department" && incident.can_assign && !officers.length && (
                                    <p className="mt-3 text-xs text-amber-700">
                                        {t("No eligible officers are currently available in this department.")}
                                    </p>
                                )}
                                <p className="mt-3 text-[11px] leading-5 text-slate-400">
                                    {t("Priority is recalculated from linked reports, distinct citizens, report growth, location spread, service criticality, SLA pressure and evidence. It is a staff triage aid.")}
                                </p>
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}

export default IncidentOverview;
