import { useCallback, useEffect, useMemo, useState } from "react";
import { UserCheck, RefreshCw, ClipboardList } from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Card from "../../components/common/Card";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { PriorityBadge, StatusBadge } from "../../components/common/StatusBadge";
import { getCategories } from "../../services/categoryService";
import { getErrorMessage } from "../../utils/errors";
import { formatGrievanceId } from "../../utils/format";

function DepartmentIncomingGrievances() {
    const [grievances, setGrievances] = useState([]);
    const [officers, setOfficers] = useState([]);
    const [incidents, setIncidents] = useState([]);
    const [categories, setCategories] = useState([]);
    const [selected, setSelected] = useState({});
    const [loading, setLoading] = useState(true);
    const [assigningId, setAssigningId] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const reload = useCallback(async () => {
        setLoading(true); setError("");
        try {
            const [g, o, c, i] = await Promise.all([
                api.get("/api/grievances/"),
                api.get("/api/workflow/officers"),
                getCategories(),
                api.get("/api/incidents/").catch(() => ({ data: [] })),
            ]);
            setGrievances(g.data || []); setOfficers(o.data || []); setCategories(c || []);
            setIncidents(Array.isArray(i.data) ? i.data : []);
            setSelected((current) => {
                const next = { ...current };
                const first = (o.data || []).find((item) => item.eligible_for_assignment);
                for (const row of g.data || []) if (!next[row.id] && first) next[row.id] = String(first.user_id);
                return next;
            });
        } catch (err) { setError(getErrorMessage(err)); }
        finally { setLoading(false); }
    }, []);

    useEffect(() => { reload(); const timer = window.setInterval(reload, 30000); return () => window.clearInterval(timer); }, [reload]);

    const categoryMap = useMemo(() => Object.fromEntries(categories.map((c) => [c.category_code, c])), [categories]);
    const officerMap = useMemo(() => Object.fromEntries(officers.map((o) => [o.user_id, o])), [officers]);
    const available = officers.filter((o) => o.eligible_for_assignment);
    const incidentByGrievance = useMemo(
        () => Object.fromEntries(
            incidents.flatMap((incident) =>
                (incident.grievances || []).map((grievance) => [grievance.id, incident])
            )
        ),
        [incidents]
    );
    const rows = grievances.filter((g) => ["submitted", "assigned"].includes(g.status));

    const assign = async (grievance) => {
        const officerId = Number(selected[grievance.id]);
        if (!officerId) return;
        setAssigningId(grievance.id); setError(""); setSuccess("");
        try {
            await api.post(`/api/workflow/grievances/${grievance.id}/assign`, { officer_id: officerId });
            setSuccess(`${formatGrievanceId(grievance.id)} assigned to ${officerMap[officerId]?.full_name || "the selected officer"}.`);
            await reload();
        } catch (err) { setError(getErrorMessage(err)); }
        finally { setAssigningId(null); }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-sm font-medium text-sage">Department workspace</p><h1 className="mt-1 text-2xl font-bold">Incoming Grievances</h1><p className="mt-2 text-sm text-slate-500">Review new reports and assign or reassign an eligible officer.</p></div>
                <Button variant="secondary" icon={RefreshCw} onClick={reload} loading={loading}>Refresh queue</Button>
            </div>
            {error && <ErrorState message={error} onRetry={reload} />}
            {success && <Notice tone="success">{success}</Notice>}
            {!loading && <Notice tone="info">{rows.length} grievance(s) currently require assignment or reassignment. Officers awaiting activation receive their activation email when assigned.</Notice>}
            {loading ? <LoadingState message="Loading incoming grievances…" /> : rows.length === 0 ? (
                <EmptyState icon={ClipboardList} title="No grievances waiting for assignment" message="New reports routed to your department will appear here." />
            ) : (
                <div className="space-y-4">
                    {rows.map((g) => {
                        const category = categoryMap[g.category_code];
                        const assigned = officerMap[g.assigned_officer_id];
                        return <Card key={g.id} gap={3}>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0"><p className="text-xs font-semibold text-sage">{formatGrievanceId(g.id)} · {category?.category || g.category_code}</p><h2 className="mt-1 text-base font-semibold">{g.title}</h2></div>
                                <div className="flex gap-2"><PriorityBadge priority={g.priority}/><StatusBadge status={g.status}/></div>
                            </div>
                            <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">{g.description}</p>
                            <div className="grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                                <p><b>Location:</b> {g.location || "—"}</p><p><b>Submitted:</b> {g.created_at ? new Date(g.created_at).toLocaleString() : "—"}</p>
                                <p><b>Officer:</b> {assigned?.full_name || "Not assigned"}</p><p><b>Category:</b> {category?.subcategory || "—"}</p>
                            </div>
                            {g.is_sensitive && <Notice tone="warn">Sensitive grievance — follow category policy and identity-protection requirements.</Notice>}
                            {incidentByGrievance[g.id] && (
                                <Notice tone="info">
                                    This report is part of shared incident <b>{incidentByGrievance[g.id].incident_code}</b> with {incidentByGrievance[g.id].grievance_count || incidentByGrievance[g.id].grievances?.length || 1} linked report(s). Assign the officer once from Shared Incidents to keep the group together.
                                    <div className="mt-2">
                                        <Button size="sm" variant="secondary" to="/department-admin/incidents">Manage shared incident</Button>
                                    </div>
                                </Notice>
                            )}
                            {!incidentByGrievance[g.id] && (
                            <div className="flex flex-col gap-3 border-t border-beige pt-4 sm:flex-row sm:items-end">
                                <label className="flex-1 text-xs font-semibold text-slate-700">Assign to an available officer
                                    <select value={selected[g.id] || ""} onChange={(e) => setSelected((v) => ({ ...v, [g.id]: e.target.value }))} disabled={!available.length} className="mt-2 w-full rounded-xl border border-beige bg-white px-3 py-3 text-sm font-normal">
                                        <option value="">Select officer</option>
                                        {available.map((o) => <option key={o.user_id} value={o.user_id}>{o.full_name} · {o.active_task_count} active task(s)</option>)}
                                    </select>
                                </label>
                                <Button icon={UserCheck} onClick={() => assign(g)} loading={assigningId === g.id} disabled={!selected[g.id] || !available.length}>{g.status === "assigned" ? "Reassign officer" : "Assign officer"}</Button>
                            </div>
                            )}
                        </Card>;
                    })}
                </div>
            )}
        </div>
    );
}
export default DepartmentIncomingGrievances;
