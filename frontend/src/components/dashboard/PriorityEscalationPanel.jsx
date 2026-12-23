import { AlertTriangle, ArrowUpCircle, Clock3, ShieldAlert, Users } from "lucide-react";
import Card from "../common/Card";
import { useLocale } from "../../context/LocaleContext";

const PRIORITY_STYLES = {
    low: "border-slate-200 bg-slate-50 text-slate-600",
    medium: "border-sky-200 bg-sky-50 text-sky-700",
    high: "border-amber-200 bg-amber-50 text-amber-800",
    critical: "border-red-200 bg-red-50 text-red-700",
};

const ESCALATION_STYLES = {
    system_admin_review: "border-violet-200 bg-violet-50 text-violet-700",
    immediate: "border-red-200 bg-red-50 text-red-700",
    same_day: "border-orange-200 bg-orange-50 text-orange-700",
    watch: "border-amber-200 bg-amber-50 text-amber-700",
    routine: "border-slate-200 bg-slate-50 text-slate-600",
};

const ESCALATION_LABELS = {
    system_admin_review: "System admin review",
    immediate: "Immediate",
    same_day: "Same-day review",
    watch: "Monitor",
    routine: "Routine",
};

function formatHours(value) {
    if (value == null) return "SLA unavailable";
    if (value < 0) return `${Math.abs(value).toFixed(0)}h overdue`;
    if (value < 24) return `${value.toFixed(0)}h left`;
    return `${(value / 24).toFixed(1)}d left`;
}

function PriorityEscalationPanel({ insights }) {
    const { t } = useLocale();
    if (!insights) return null;

    const summary = insights.summary || {};
    const cases = insights.cases || [];
    const cards = [
        { label: "Cases evaluated", value: summary.cases_analyzed ?? 0, detail: "Active, privacy-eligible cases", icon: Users },
        { label: "Priority increases", value: summary.priority_increases_recommended ?? 0, detail: "Suggested changes; not auto-applied", icon: ArrowUpCircle },
        { label: "Immediate escalations", value: summary.immediate_escalations ?? 0, detail: "SLA deadline already passed", icon: AlertTriangle },
        { label: "System admin reviews", value: summary.system_admin_reviews ?? 0, detail: "Cases awaiting human review", icon: ShieldAlert },
        { label: "Same-day reviews", value: summary.same_day_reviews ?? 0, detail: "High pressure or safety signal", icon: Clock3 },
    ];

    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm font-medium text-sage">{t("CASE TRIAGE")}</p>
                <h3 className="mt-1 text-lg font-bold text-slate-800">{t("Priority and escalation predictions")}</h3>
                <p className="mt-1 text-sm text-slate-500">
                    {t("Compare the recorded intake priority with a recommended priority and the next escalation step.")}
                </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {cards.map((item) => (
                    <Card key={item.label}>
                        <div className="flex items-start gap-3">
                            <div className="rounded-xl bg-sage-light/30 p-2.5 text-sage"><item.icon size={19} /></div>
                            <div className="min-w-0">
                                <p className="text-xs text-slate-500">{t(item.label)}</p>
                                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{item.value}</p>
                                <p className="mt-1 text-[11px] text-slate-400">{t(item.detail)}</p>
                            </div>
                        </div>
                    </Card>
                ))}
            </div>

            <Card
                title={t("Cases requiring priority or escalation attention")}
                subtitle={t(insights.method || "Explainable rules-based recommendation.")}
            >
                {cases.length === 0 ? (
                    <p className="text-sm text-slate-500">{t("No active privacy-eligible cases are available for priority and escalation recommendations.")}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1080px] text-left text-sm">
                            <thead className="text-xs uppercase text-slate-500">
                                <tr>
                                    <th className="pb-3 pr-4">{t("Grievance")}</th>
                                    <th className="pb-3 pr-4">{t("Recorded priority")}</th>
                                    <th className="pb-3 pr-4">{t("Recommended priority")}</th>
                                    <th className="pb-3 pr-4">{t("SLA pressure")}</th>
                                    <th className="pb-3 pr-4">{t("Escalation")}</th>
                                    <th className="pb-3">{t("Recommended next action")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {cases.map((item) => (
                                    <tr key={item.grievance_id} className="border-t border-beige align-top">
                                        <td className="py-3 pr-4">
                                            <p className="font-semibold text-slate-800">#{item.grievance_id} · {item.category}</p>
                                            <p className="mt-1 max-w-[240px] truncate text-xs text-slate-600">{item.title}</p>
                                            <p className="mt-1 text-xs text-slate-400">{item.department_name} · {item.status?.replaceAll("_", " ")}</p>
                                        </td>
                                        <td className="py-3 pr-4">
                                            <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold ${PRIORITY_STYLES[item.current_priority] || PRIORITY_STYLES.medium}`}>
                                                {t(item.current_priority || "medium")}
                                            </span>
                                        </td>
                                        <td className="py-3 pr-4">
                                            <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold ${PRIORITY_STYLES[item.predicted_priority] || PRIORITY_STYLES.medium}`}>
                                                {t(item.predicted_priority || "medium")}
                                            </span>
                                            {item.priority_change_recommended && (
                                                <p className="mt-1 text-[11px] font-medium text-amber-700">{t("Increase suggested")}</p>
                                            )}
                                            <p className="mt-1 max-w-[210px] text-[11px] text-slate-500">{item.priority_reasons?.join(" ")}</p>
                                        </td>
                                        <td className="py-3 pr-4">
                                            <span className="font-semibold text-slate-800">{item.risk_score}/100</span>
                                            <p className="mt-1 text-xs text-slate-500">{formatHours(item.remaining_hours)}</p>
                                            <p className="mt-1 text-[11px] text-slate-400">
                                                {item.historical_sample_size} {t("history cases")}
                                            </p>
                                        </td>
                                        <td className="py-3 pr-4">
                                            <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold ${ESCALATION_STYLES[item.escalation_level] || ESCALATION_STYLES.routine}`}>
                                                {t(ESCALATION_LABELS[item.escalation_level] || "Routine")}
                                            </span>
                                            <p className="mt-1 text-xs font-medium text-slate-700">{t(item.escalation_target || "Department queue")}</p>
                                        </td>
                                        <td className="py-3 text-xs text-slate-600">
                                            <p>{t(item.escalation_action || "Continue normal monitoring.")}</p>
                                            {item.escalation_reasons?.length > 0 && (
                                                <p className="mt-1 text-[11px] text-slate-400">{item.escalation_reasons.join(" ")}</p>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <p className="mt-3 text-xs text-slate-500">
                    {t("Decision support only: recommendations are rules-based, not calibrated probabilities. Saved grievance priorities are not changed and escalations are not automatically sent by this panel; authorized staff make the final decision.")}
                </p>
            </Card>
        </section>
    );
}

export default PriorityEscalationPanel;
