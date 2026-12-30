import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Clock3, RefreshCw, ShieldAlert } from "lucide-react";
import api from "../../services/api";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { getErrorMessage } from "../../utils/errors";

function formatDeadline(value) {
    if (!value) return "Deadline not recorded";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Deadline not recorded" : date.toLocaleString();
}

export default function CitizenFollowUpPanel() {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await api.get("/api/admin/grievances/silent-citizens");
            setItems(Array.isArray(response.data) ? response.data : []);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
        const timer = window.setInterval(load, 60000);
        return () => window.clearInterval(timer);
    }, [load]);

    return (
        <section className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-amber-50/70 p-4">
                <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-amber-950">
                        <ShieldAlert size={17} /> Silent citizens and follow-up
                    </h2>
                    <p className="mt-1 text-xs text-amber-900/75">
                        Unanswered information requests. Silence never closes or resolves a grievance.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-amber-900 ring-1 ring-amber-200">{items.length} awaiting reply</span>
                    <Button variant="secondary" size="sm" icon={RefreshCw} onClick={load} loading={loading}>Refresh</Button>
                </div>
            </div>
            <div className="p-4">
                {error && <Notice tone="error">{error}</Notice>}
                {!error && !loading && items.length === 0 && (
                    <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No unanswered citizen information requests currently need follow-up.</p>
                )}
                {items.length > 0 && (
                    <div className="space-y-2">
                        {items.map((item) => (
                            <article key={item.grievance_id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 p-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-bold text-slate-700">Grievance #{item.grievance_id}</span>
                                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{item.triage_band || item.priority || "Pending"}</span>
                                        {item.urgent_case && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">Urgent</span>}
                                        {item.human_attention_required && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">Human attention required</span>}
                                    </div>
                                    <p className="mt-1 text-sm font-semibold text-slate-900">{item.title}</p>
                                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">{item.request_note}</p>
                                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                                        <span className="inline-flex items-center gap-1"><Clock3 size={12} /> Reply deadline: {formatDeadline(item.response_deadline_at)}</span>
                                        <span>{item.reminder_count || 0} reminder(s) recorded</span>
                                    </div>
                                </div>
                                {item.human_attention_required && <AlertTriangle size={18} className="mt-1 shrink-0 text-orange-600" />}
                            </article>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}
