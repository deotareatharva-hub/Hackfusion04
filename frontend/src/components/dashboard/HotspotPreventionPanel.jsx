import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, MapPin, RefreshCw, ShieldCheck } from "lucide-react";
import api from "../../services/api";
import Card from "../common/Card";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { ErrorState } from "../common/States";
import { LoadingState } from "../common/Loading";

const RISK_STYLES = {
    high: "border-red-200 bg-red-50 text-red-700",
    moderate: "border-amber-200 bg-amber-50 text-amber-700",
};

export default function HotspotPreventionPanel() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await api.get("/api/prevention/hotspots");
            setData(response.data);
        } catch (err) {
            setError(err.response?.data?.detail || err.message || "Unable to load preventive hotspot insights.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { reload(); }, [reload]);

    return (
        <section className="mt-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-sm font-semibold text-sage">EXTENSION 06</p>
                    <h2 className="text-xl font-bold text-slate-800">Recurring hotspots & root causes</h2>
                    <p className="text-sm text-slate-500">Turn repeated complaints into preventive inspection recommendations.</p>
                </div>
                <Button variant="secondary" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>Refresh hotspots</Button>
            </div>
            {error && <ErrorState message={error} onRetry={reload} />}
            {loading && !data && <LoadingState message="Analyzing recurring locality patterns…" />}
            {data && (
                <>
                    <Notice tone="info">{data.notice}</Notice>
                    {data.hotspots.length === 0 ? (
                        <Card>
                            <div className="flex items-center gap-2 text-sm text-slate-600">
                                <ShieldCheck size={18} />
                                No verified locality/category recurrence has crossed the current threshold.
                            </div>
                        </Card>
                    ) : (
                        <div className="grid gap-4 xl:grid-cols-2">
                            {data.hotspots.map((item, index) => (
                                <Card key={`${item.category_code}-${item.department_code}-${item.locality}-${index}`}>
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-sage">{item.department_name}</p>
                                            <h3 className="mt-1 font-semibold text-slate-800">{item.category}</h3>
                                            <p className="mt-1 flex items-center gap-1 text-sm text-slate-500"><MapPin size={14} /> {[item.locality, item.taluka].filter(Boolean).join(", ")}</p>
                                        </div>
                                        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${RISK_STYLES[item.risk_level] || RISK_STYLES.moderate}`}>{item.risk_level} recurrence</span>
                                    </div>
                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                        <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Last 30 days</p><p className="text-xl font-bold text-slate-800">{item.reports_30_days}</p></div>
                                        <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Last 90 days</p><p className="text-xl font-bold text-slate-800">{item.reports_90_days}</p></div>
                                    </div>
                                    <div className="mt-4">
                                        <p className="flex items-center gap-2 text-sm font-semibold text-slate-800"><AlertTriangle size={16} /> Possible root cause</p>
                                        <p className="mt-1 text-sm text-slate-600">{item.possible_root_cause}</p>
                                        <p className="mt-1 text-xs text-slate-500">Evidence: {item.root_cause_confidence?.replaceAll("_", " ")}</p>
                                    </div>
                                    <div className="mt-4">
                                        <p className="text-sm font-semibold text-slate-800">Recommended preventive actions</p>
                                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                                            {item.preventive_actions.map((action) => <li key={action}>{action}</li>)}
                                        </ul>
                                    </div>
                                    <p className="mt-3 text-xs text-slate-500">{item.recommended_review}</p>
                                </Card>
                            ))}
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
