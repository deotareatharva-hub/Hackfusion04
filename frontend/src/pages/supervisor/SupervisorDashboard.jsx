import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw, Clock3 } from "lucide-react";
import api from "../../services/api";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";

function SupervisorDashboard() {
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await api.get("/api/supervisor/queue");
            setRows(response.data || []);
        } catch (err) {
            setError(err.response?.data?.detail || "Unable to load the supervisor queue.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { reload(); }, [reload]);

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-violet-700">Department oversight</p>
                    <h1 className="mt-1 text-2xl font-bold text-slate-800">Supervisor Dashboard</h1>
                    <p className="mt-1 text-sm text-slate-500">Review grievances escalated from duty officers and track the next deadline.</p>
                </div>
                <Button variant="secondary" onClick={reload} loading={loading}><RefreshCw size={16} /> Refresh</Button>
            </div>
            <Notice tone="info">A grievance remains the same case when escalated. Earlier evidence and deadline history are retained.</Notice>
            {error ? <ErrorState message={error} onRetry={reload} /> : loading ? <LoadingState message="Loading escalated grievances…" /> : rows.length === 0 ? (
                <Card><EmptyState title="No escalated grievances" message="Cases escalated to your supervisor account will appear here." /></Card>
            ) : (
                <Card title="Escalated grievances" subtitle={`${rows.length} case(s) currently assigned to your supervisor queue.`}>
                    <div className="divide-y divide-slate-100">
                        {rows.map((item) => (
                            <Link key={item.id} to={`/supervisor/grievances/${item.id}`} className="block rounded-lg px-2 py-4 hover:bg-slate-50">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-slate-800">#{item.id} · {item.title}</p>
                                        <p className="mt-1 text-sm text-slate-500">{item.escalation_reason}</p>
                                    </div>
                                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">Supervisor review</span>
                                </div>
                                <p className="mt-2 flex items-center gap-1 text-xs text-slate-500"><Clock3 size={13} /> Next deadline: {item.sla_due_at ? new Date(item.sla_due_at).toLocaleString() : "Not set"}</p>
                            </Link>
                        ))}
                    </div>
                </Card>
            )}
        </div>
    );
}
export default SupervisorDashboard;
