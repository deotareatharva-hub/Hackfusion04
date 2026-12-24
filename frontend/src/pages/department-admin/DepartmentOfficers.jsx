import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Card from "../../components/common/Card";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { getErrorMessage } from "../../utils/errors";

function DepartmentOfficers() {
    const [officers, setOfficers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const reload = useCallback(async () => {
        setLoading(true); setError("");
        try { const response = await api.get("/api/workflow/officers"); setOfficers(response.data || []); }
        catch (err) { setError(getErrorMessage(err)); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { reload(); const timer = window.setInterval(reload, 30000); return () => window.clearInterval(timer); }, [reload]);
    return <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-medium text-sage">Department workspace</p><h1 className="mt-1 text-2xl font-bold">Officer Workload</h1><p className="mt-2 text-sm text-slate-500">Review availability, activation status and active assignments for your department.</p></div><Button variant="secondary" icon={RefreshCw} onClick={reload} loading={loading}>Refresh officers</Button></div>
        {error && <ErrorState message={error} onRetry={reload}/>}
        {loading ? <LoadingState message="Loading officers…"/> : officers.length === 0 ? <EmptyState icon={Users} title="No officers registered" message="Ask the System Admin to register officers for your department."/> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {officers.map((o) => <Card key={o.user_id}>
                <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold text-slate-800">{o.full_name}</h2><p className="mt-1 text-xs text-slate-500">{o.designation || "Grievance Officer"}</p></div><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${o.eligible_for_assignment ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>{o.account_status === "pending_activation" ? "Pending activation" : (o.availability_status || "Unknown").replaceAll("_", " ")}</span></div>
                <div className="mt-5 grid grid-cols-2 gap-3"><div className="rounded-xl bg-cream/70 p-3"><p className="text-xs text-slate-500">Active tasks</p><p className="mt-1 text-2xl font-bold">{o.active_task_count ?? 0}</p></div><div className="rounded-xl bg-cream/70 p-3"><p className="text-xs text-slate-500">Assignment</p><p className="mt-1 text-sm font-semibold">{o.eligible_for_assignment ? "Eligible" : "Unavailable"}</p></div></div>
            </Card>)}
        </div>}
    </div>;
}
export default DepartmentOfficers;
