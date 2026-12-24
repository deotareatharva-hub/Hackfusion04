import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Clock3, MapPin, RefreshCw } from "lucide-react";
import api from "../../services/api";
import Card from "../common/Card";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { ErrorState } from "../common/States";
import { LoadingState } from "../common/Loading";
import { useLocale } from "../../context/LocaleContext";
import DepartmentWorkloadForecast from "./DepartmentWorkloadForecast";
import PriorityEscalationPanel from "./PriorityEscalationPanel";
import OfficerPerformancePanel from "./OfficerPerformancePanel";

const LEVEL_STYLES = {
    breached: "border-red-200 bg-red-50 text-red-700",
    high: "border-orange-200 bg-orange-50 text-orange-700",
    medium: "border-amber-200 bg-amber-50 text-amber-700",
    moderate: "border-amber-200 bg-amber-50 text-amber-700",
};

function formatHours(value) {
    if (value < 0) return `${Math.abs(value).toFixed(0)}h overdue`;
    if (value < 24) return `${value.toFixed(0)}h left`;
    return `${(value / 24).toFixed(1)}d left`;
}

function PredictiveInsightsPanel({ scope = "department" }) {
    const { t } = useLocale();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const endpoint = scope === "admin" ? "/api/predictive/admin" : "/api/predictive/department";

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await api.get(endpoint);
            setData(response.data);
        } catch (err) {
            setError(err.response?.data?.detail || err.message || "Unable to load predictive insights.");
        } finally {
            setLoading(false);
        }
    }, [endpoint]);

    useEffect(() => { reload(); }, [reload]);

    return (
        <section className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-sage">{t("PROACTIVE AI05")}</p>
                    <h2 className="mt-1 text-xl font-bold text-slate-800">{t("Predictive intelligence")}</h2>
                    <p className="mt-1 text-sm text-slate-500">{t("Early SLA risk, recurring locality problems and historical bottlenecks.")}</p>
                </div>
                <Button variant="secondary" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>{t("Refresh insights")}</Button>
            </div>
            {error && <ErrorState message={error} onRetry={reload} />}
            {loading && !data ? <LoadingState message={t("Analyzing SLA and recurrence signals…")} /> : null}
            {data && (
                <>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {[
                            { label: "Active cases analyzed", value: data.summary.active_cases_analyzed, icon: Activity },
                            { label: "High-risk cases", value: data.summary.high_risk_count, icon: AlertTriangle },
                            { label: "SLA breaches", value: data.summary.breached_count, icon: Clock3 },
                            ...(data.historical_data?.available
                                ? [{ label: "Recurring patterns", value: data.summary.recurring_pattern_count, icon: MapPin }]
                                : []),
                        ].map((item) => (
                            <Card key={item.label}>
                                <div className="flex items-center gap-3">
                                    <div className="rounded-xl bg-sage-light/30 p-2.5 text-sage"><item.icon size={20} /></div>
                                    <div><p className="text-xs text-slate-500">{t(item.label)}</p><p className="text-2xl font-bold text-slate-800">{item.value ?? 0}</p></div>
                                </div>
                            </Card>
                        ))}
                    </div>
                    {data.warnings?.filter((warning) => !warning.includes("No verified real historical records")).map((warning) => (
                        <Notice key={warning} tone="warn">{t(warning)}</Notice>
                    ))}
                    {!data.historical_data?.available && (
                        <Notice tone="info">
                            {t("Historical trend, recurrence and bottleneck metrics are hidden until verified real history is available. Live grievance, SLA and officer data remain available.")}
                        </Notice>
                    )}
                    <DepartmentWorkloadForecast forecast={data.workload_forecast} />
                    <OfficerPerformancePanel performance={data.officer_performance} />
                    <PriorityEscalationPanel insights={data.priority_escalation} />
                    <div className="grid gap-4 xl:grid-cols-2">
                        <Card title={t("Cases needing early attention")} subtitle={t("Rule-based risk index, not a probability")}>
                            {data.risk_cases.length === 0 ? (
                                <p className="text-sm text-slate-500">{t("No active cases currently meet the medium-risk threshold.")}</p>
                            ) : (
                                <div className="space-y-3">
                                    {data.risk_cases.slice(0, 8).map((item) => (
                                        <div key={item.grievance_id} className="rounded-xl border border-beige p-3">
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="text-xs font-semibold text-sage">Grievance #{item.grievance_id} · {item.category}</p>
                                                    <p className="mt-1 truncate text-sm font-semibold text-slate-800">{item.title}</p>
                                                    <p className="mt-1 text-xs text-slate-500">{item.department_name} · {item.status?.replaceAll("_", " ")}</p>
                                                </div>
                                                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${LEVEL_STYLES[item.risk_level] || LEVEL_STYLES.medium}`}>{item.risk_level} · {item.risk_score}/100</span>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                                <span>{formatHours(item.remaining_hours)}</span>
                                                <span>{item.evidence_quality === "sufficient_history" ? `${item.historical_sample_size} history cases` : t("Limited historical sample")}</span>
                                            </div>
                                            <p className="mt-2 text-xs text-slate-600">{item.risk_reasons?.join(" ")}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                        {data.historical_data?.available && (
                        <Card title={t("Recurring locality problems")} subtitle={t("Verified real history across 30/90-day windows")}>
                            {data.recurring_patterns.length === 0 ? (
                                <p className="text-sm text-slate-500">{t("No locality/category recurrence threshold is currently met.")}</p>
                            ) : (
                                <div className="space-y-3">
                                    {data.recurring_patterns.slice(0, 8).map((item, index) => (
                                        <div key={`${item.category_code}-${item.department_code}-${item.locality}-${item.taluka}-${index}`} className="rounded-xl border border-beige p-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div>
                                                    <p className="text-sm font-semibold text-slate-800">{item.category}</p>
                                                    <p className="mt-1 text-xs text-slate-500">{[item.locality, item.taluka].filter(Boolean).join(", ") || t("Locality not recorded")}</p>
                                                </div>
                                                <span className={`rounded-full border px-2 py-1 text-[11px] font-semibold ${LEVEL_STYLES[item.risk_level] || LEVEL_STYLES.medium}`}>{item.risk_level}</span>
                                            </div>
                                            <p className="mt-2 text-xs text-slate-600">{item.reports_30_days} reports in 30 days · {item.reports_90_days} in 90 days</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>
                        )}
                    </div>
                    {data.historical_data?.available && <Card title={t("Department bottlenecks")} subtitle={t("Historical P75 resolution times and SLA breach evidence")}>
                        {data.bottlenecks.length === 0 ? (
                            <p className="text-sm text-slate-500">{t("No department/category cohort has enough records to display a bottleneck.")}</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[620px] text-left text-sm">
                                    <thead className="text-xs uppercase text-slate-500">
                                        <tr><th className="pb-3 pr-4">{t("Department / category")}</th><th className="pb-3 pr-4">{t("Sample")}</th><th className="pb-3 pr-4">{t("P75 days")}</th><th className="pb-3 pr-4">{t("SLA days")}</th><th className="pb-3">{t("Breach rate")}</th></tr>
                                    </thead>
                                    <tbody>
                                        {data.bottlenecks.slice(0, 8).map((item) => (
                                            <tr key={`${item.department_code}-${item.category_code}`} className="border-t border-beige">
                                                <td className="py-3 pr-4"><p className="font-semibold text-slate-800">{item.department_name}</p><p className="text-xs text-slate-500">{item.category_code}</p></td>
                                                <td className="py-3 pr-4 text-slate-600">{item.sample_size}</td>
                                                <td className="py-3 pr-4 text-slate-600">{item.p75_resolution_days}</td>
                                                <td className="py-3 pr-4 text-slate-600">{item.median_sla_days}</td>
                                                <td className="py-3">{item.breach_rate === null ? t("Limited historical sample") : `${(item.breach_rate * 100).toFixed(1)}%`}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </Card>}
                </>
            )}
        </section>
    );
}
export default PredictiveInsightsPanel;
