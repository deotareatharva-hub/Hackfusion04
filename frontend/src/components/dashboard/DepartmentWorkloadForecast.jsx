import { AlertTriangle, Activity, Clock3, Users, TrendingUp } from "lucide-react";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { useLocale } from "../../context/LocaleContext";

const QUALITY_LABELS = {
    stale_history: "Stale history",
    limited_sample: "Limited sample",
    insufficient_history: "Insufficient history",
    historical_baseline: "Verified historical baseline",
    verified_historical: "Verified historical data",
};

function formatForecast(value) {
    return value == null ? "—" : Number(value).toFixed(1);
}

function DepartmentWorkloadForecast({ forecast }) {
    const { t } = useLocale();
    if (!forecast) return null;

    const summary = forecast.summary || {};
    const rows = forecast.departments || [];
    const hasVerifiedHistory = rows.some((item) => Number(item.historical_submission_sample_size || 0) > 0);
    const hasDemandForecast = rows.some((item) => item.expected_incoming_7d != null || item.expected_incoming_30d != null);
    const hasCompletionForecast = rows.some((item) => item.expected_completions_30d != null);
    const hasProjection = rows.some((item) => item.projected_active_cases_30d != null);

    const summaryCards = [
        {
            label: "Active cases now",
            value: summary.current_active_cases ?? 0,
            detail: "Live departmental workload",
            icon: Activity,
        },
        {
            label: "Active officers",
            value: summary.active_officers ?? 0,
            detail: "Available or busy, activated officers",
            icon: Users,
        },
    ];

    if (hasDemandForecast) {
        summaryCards.push(
            {
                label: "Expected new · 7 days",
                value: formatForecast(summary.expected_incoming_7d),
                detail: "Based on verified real history",
                icon: TrendingUp,
            },
            {
                label: "Expected new · 30 days",
                value: formatForecast(summary.expected_incoming_30d),
                detail: "Based on verified real history",
                icon: Clock3,
            }
        );
    }
    if (hasCompletionForecast) {
        summaryCards.push({
            label: "Expected completions · 30 days",
            value: formatForecast(summary.expected_completions_30d),
            detail: "Based on verified completed cases",
            icon: Clock3,
        });
    }
    if (hasProjection) {
        summaryCards.push({
            label: "Projected active · 30 days",
            value: formatForecast(summary.projected_active_cases_30d),
            detail: "Only departments with a reliable baseline and active staff",
            icon: TrendingUp,
        });
    }

    const columns = [
        { key: "department", label: "Department" },
        { key: "active", label: "Active cases" },
        { key: "active_officers", label: "Active officers" },
        { key: "registered_officers", label: "Registered officers" },
        { key: "cases_per_officer", label: "Cases per active officer" },
    ];
    if (hasDemandForecast) {
        columns.push(
            { key: "incoming_7d", label: "New · 7d" },
            { key: "incoming_30d", label: "New · 30d" }
        );
    }
    if (hasCompletionForecast) columns.push({ key: "completions", label: "Completed · 30d" });
    if (hasProjection) columns.push({ key: "projected", label: "Projected active · 30d" });
    if (hasVerifiedHistory) columns.push({ key: "quality", label: "History quality" });

    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm font-medium text-sage">{t("RESOURCE PLANNING")}</p>
                <h3 className="mt-1 text-lg font-bold text-slate-800">{t("Department workload")}</h3>
                <p className="mt-1 text-sm text-slate-500">
                    {t("Live open cases and activated officers by department.")}
                </p>
            </div>

            {!hasVerifiedHistory && (
                <Notice tone="info">
                    {t("No verified real historical records are available yet. Forecasts are hidden; the figures below come only from live grievances and officer accounts.")}
                </Notice>
            )}

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {summaryCards.map((item) => (
                    <Card key={item.label}>
                        <div className="flex items-start gap-3">
                            <div className="rounded-xl bg-sage-light/30 p-2.5 text-sage">
                                <item.icon size={19} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-xs text-slate-500">{t(item.label)}</p>
                                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{item.value}</p>
                                <p className="mt-1 text-[11px] text-slate-400">{t(item.detail)}</p>
                            </div>
                        </div>
                    </Card>
                ))}
            </div>

            {hasVerifiedHistory && forecast.warnings?.filter((warning) => !warning.includes("No verified real historical records")).map((warning) => (
                <Notice key={warning} tone="warn">{t(warning)}</Notice>
            ))}

            <Card
                title={t("Department workload by team")}
                subtitle={hasVerifiedHistory
                    ? t("Live workload with forecasts shown only where verified history is sufficient.")
                    : t("Live operational counts only; historical projections are not available yet.")}
            >
                {rows.length === 0 ? (
                    <p className="text-sm text-slate-500">{t("No department workload data is available.")}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[680px] text-left text-sm">
                            <thead className="text-xs uppercase text-slate-500">
                                <tr>
                                    {columns.map((column) => (
                                        <th key={column.key} className="pb-3 pr-4">{t(column.label)}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((item) => (
                                    <tr key={item.department_id} className="border-t border-beige align-top">
                                        <td className="py-3 pr-4">
                                            <p className="font-semibold text-slate-800">{item.department_name}</p>
                                            <p className="text-xs text-slate-500">{item.department_code}</p>
                                            {item.staffing_gap && (
                                                <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                                                    <AlertTriangle size={12} />
                                                    {t("No active officers registered")}
                                                </p>
                                            )}
                                        </td>
                                        <td className="py-3 pr-4 font-semibold tabular-nums text-slate-800">{item.current_active_cases}</td>
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">{item.active_officers}</td>
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">{item.registered_officers}</td>
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.active_cases_per_officer)}</td>
                                        {hasDemandForecast && (
                                            <>
                                                <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.expected_incoming_7d)}</td>
                                                <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.expected_incoming_30d)}</td>
                                            </>
                                        )}
                                        {hasCompletionForecast && (
                                            <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.expected_completions_30d)}</td>
                                        )}
                                        {hasProjection && (
                                            <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.projected_active_cases_30d)}</td>
                                        )}
                                        {hasVerifiedHistory && (
                                            <td className="py-3">
                                                <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">
                                                    {t(QUALITY_LABELS[item.data_quality] || "Insufficient history")}
                                                </span>
                                                <p className="mt-1 text-[11px] text-slate-400">
                                                    {item.historical_submission_sample_size} {t("verified records")}
                                                </p>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </section>
    );
}

export default DepartmentWorkloadForecast;
