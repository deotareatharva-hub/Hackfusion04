import { AlertTriangle, Activity, Clock3, Users, TrendingUp } from "lucide-react";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { useLocale } from "../../context/LocaleContext";

const QUALITY_LABELS = {
    synthetic_demo: "Synthetic demo data",
    stale_history: "Stale history",
    limited_sample: "Limited sample",
    insufficient_history: "Insufficient history",
    historical_baseline: "Historical baseline",
};

function formatForecast(value) {
    return value == null ? "—" : Number(value).toFixed(1);
}

function DepartmentWorkloadForecast({ forecast }) {
    const { t } = useLocale();
    if (!forecast) return null;

    const summary = forecast.summary || {};
    const rows = forecast.departments || [];

    const summaryCards = [
        {
            label: "Active cases now",
            value: summary.current_active_cases ?? 0,
            detail: "Live departmental workload",
            icon: Activity,
        },
        {
            label: "Expected new · 7 days",
            value: formatForecast(summary.expected_incoming_7d),
            detail: `Historical baseline · ${summary.departments_with_forecast_baseline ?? 0}/${summary.departments_analyzed ?? rows.length} departments`,
            icon: TrendingUp,
        },
        {
            label: "Expected new · 30 days",
            value: formatForecast(summary.expected_incoming_30d),
            detail: `Historical baseline · ${summary.departments_with_forecast_baseline ?? 0}/${summary.departments_analyzed ?? rows.length} departments`,
            icon: Clock3,
        },
        {
            label: "Projected active · 30 days",
            value: formatForecast(summary.projected_active_cases_30d),
            detail: "Shown only when all departments have a usable baseline and active staff",
            icon: TrendingUp,
        },
        {
            label: "Active officers",
            value: summary.active_officers ?? 0,
            detail: "Available or busy, activated officers",
            icon: Users,
        },
    ];

    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm font-medium text-sage">{t("RESOURCE PLANNING")}</p>
                <h3 className="mt-1 text-lg font-bold text-slate-800">{t("Department workload forecast")}</h3>
                <p className="mt-1 text-sm text-slate-500">
                    {t("Compare live open cases and registered officers with expected demand over the next 7 and 30 days.")}
                </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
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

            {forecast.warnings?.map((warning) => (
                <Notice key={warning} tone="warn">{t(warning)}</Notice>
            ))}

            <Card
                title={t("Department-by-department outlook")}
                subtitle={t(forecast.method || "Forecast method unavailable.")}
            >
                {rows.length === 0 ? (
                    <p className="text-sm text-slate-500">{t("No department workload data is available.")}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[920px] text-left text-sm">
                            <thead className="text-xs uppercase text-slate-500">
                                <tr>
                                    <th className="pb-3 pr-4">{t("Department")}</th>
                                    <th className="pb-3 pr-4">{t("Active now")}</th>
                                    <th className="pb-3 pr-4">{t("New · 7d")}</th>
                                    <th className="pb-3 pr-4">{t("New · 30d")}</th>
                                    <th className="pb-3 pr-4">{t("Completed · 30d")}</th>
                                    <th className="pb-3 pr-4">{t("Projected active · 30d")}</th>
                                    <th className="pb-3 pr-4">{t("Officers")}</th>
                                    <th className="pb-3">{t("Data quality")}</th>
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
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.expected_incoming_7d)}</td>
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.expected_incoming_30d)}</td>
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">{formatForecast(item.expected_completions_30d)}</td>
                                        <td className="py-3 pr-4 tabular-nums text-slate-600">
                                            {item.projected_active_cases_30d == null
                                                ? <span title={item.staffing_gap ? "No active officers; net workload projection withheld." : "Insufficient history for a net projection."}>—</span>
                                                : formatForecast(item.projected_active_cases_30d)}
                                        </td>
                                        <td className="py-3 pr-4 text-slate-600">
                                            <span className="font-semibold tabular-nums">{item.active_officers}</span>
                                            <span className="text-slate-400"> / {item.registered_officers}</span>
                                            {item.active_cases_per_officer != null && (
                                                <p className="mt-1 text-[11px] text-slate-500">
                                                    {formatForecast(item.active_cases_per_officer)} {t("active cases per officer")}
                                                </p>
                                            )}
                                        </td>
                                        <td className="py-3">
                                            <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-medium ${
                                                item.data_quality === "synthetic_demo"
                                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                                    : item.data_quality === "historical_baseline"
                                                        ? "border-green-200 bg-green-50 text-green-800"
                                                        : "border-slate-200 bg-slate-50 text-slate-600"
                                            }`}>
                                                {t(QUALITY_LABELS[item.data_quality] || item.data_quality)}
                                            </span>
                                            <p className="mt-1 text-[11px] text-slate-400">
                                                {item.historical_submission_sample_size} {t("records")}
                                                {item.history_coverage_days ? ` · ${item.history_coverage_days}d span` : ""}
                                                {item.history_age_days != null ? ` · ${item.history_age_days}d old` : ""}
                                            </p>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <p className="mt-3 text-xs text-slate-500">
                    {t("Projected active workload is shown only where both historical completion evidence and at least one active officer are available. Forecast values are averages, not guaranteed case counts.")}
                </p>
            </Card>
        </section>
    );
}

export default DepartmentWorkloadForecast;
