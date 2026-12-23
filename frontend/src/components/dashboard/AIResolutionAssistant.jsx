import { useCallback, useEffect, useState } from "react";
import { BrainCircuit, CheckCircle2, Clock3, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import api from "../../services/api";
import Card from "../common/Card";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { ErrorState } from "../common/States";
import { LoadingState } from "../common/Loading";
import { useLocale } from "../../context/LocaleContext";

const RISK_STYLES = {
    critical: "border-red-200 bg-red-50 text-red-700",
    high: "border-orange-200 bg-orange-50 text-orange-700",
    moderate: "border-amber-200 bg-amber-50 text-amber-700",
    low: "border-emerald-200 bg-emerald-50 text-emerald-700",
    unknown: "border-slate-200 bg-slate-50 text-slate-600",
};
const SCORE_LABELS = {
    strong: "Strong recent performance",
    on_track: "On track",
    coaching_recommended: "Additional structure recommended",
    support_recommended: "Extra operational support recommended",
    insufficient_data: "Not enough performance history",
};

function AIResolutionAssistant({ grievanceId }) {
    const { t } = useLocale();
    const [plan, setPlan] = useState(null);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [savingStep, setSavingStep] = useState("");
    const [error, setError] = useState("");

    const loadPlan = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const saved = await api.get("/api/workflow/grievances/" + grievanceId + "/resolution-recommendations");
            if (saved.data.recommendation) {
                setPlan(saved.data.recommendation);
            } else {
                setGenerating(true);
                const generated = await api.post("/api/workflow/grievances/" + grievanceId + "/resolution-recommendations/generate");
                setPlan(generated.data.recommendation);
            }
        } catch (err) {
            setError(err.response?.data?.detail || err.message || "Unable to prepare the AI resolution plan.");
        } finally {
            setLoading(false);
            setGenerating(false);
        }
    }, [grievanceId]);

    useEffect(() => { loadPlan(); }, [loadPlan]);

    const regenerate = async () => {
        setGenerating(true);
        setError("");
        try {
            const response = await api.post("/api/workflow/grievances/" + grievanceId + "/resolution-recommendations/generate");
            setPlan(response.data.recommendation);
        } catch (err) {
            setError(err.response?.data?.detail || err.message || "Unable to regenerate the plan.");
        } finally {
            setGenerating(false);
        }
    };

    const toggleStep = async (stepId) => {
        if (!plan || savingStep) return;
        const previous = plan.completed_step_ids || [];
        const changed = new Set(previous);
        if (changed.has(stepId)) changed.delete(stepId);
        else changed.add(stepId);
        const completed_step_ids = [...changed];
        setPlan(current => ({ ...current, completed_step_ids }));
        setSavingStep(stepId);
        setError("");
        try {
            const response = await api.patch(
                "/api/workflow/grievances/" + grievanceId + "/resolution-recommendations/progress",
                { completed_step_ids }
            );
            setPlan(response.data.recommendation);
        } catch (err) {
            setPlan(current => ({ ...current, completed_step_ids: previous }));
            setError(err.response?.data?.detail || err.message || "Unable to save checklist progress.");
        } finally {
            setSavingStep("");
        }
    };

    if (loading) {
        return (
            <Card title={t("AI Resolution Assistant")}>
                <LoadingState message={t(generating ? "Preparing personalized action plan…" : "Loading saved action plan…")} />
            </Card>
        );
    }

    if (!plan) {
        return (
            <Card title={t("AI Resolution Assistant")} subtitle={t("Get practical resolution steps tailored to the grievance and your measured work history.")}>
                {error && <ErrorState message={error} onRetry={loadPlan} />}
                {!error && <Notice tone="info">{t("No recommendation plan is available yet.")}</Notice>}
                <div className="mt-3">
                    <Button icon={Sparkles} onClick={loadPlan} loading={generating}>{t("Generate action plan")}</Button>
                </div>
            </Card>
        );
    }

    const completed = new Set(plan.completed_step_ids || []);
    const total = (plan.steps || []).length;
    const done = (plan.steps || []).filter(step => completed.has(step.step_id)).length;
    const performance = plan.officer_performance || {};

    return (
        <section className="space-y-4">
            <Card
                title={<span className="flex items-center gap-2"><BrainCircuit size={19}/>{t("AI Resolution Assistant")}</span>}
                subtitle={t("Recommendations use the complaint, similar resolved cases, SLA context, and your eligible performance history.")}
                action={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={regenerate} loading={generating}>{t("Regenerate")}</Button>}
            >
                <div className="flex flex-wrap items-center gap-2">
                    <span className={"rounded-full border px-2.5 py-1 text-xs font-semibold " + (RISK_STYLES[plan.risk_level] || RISK_STYLES.unknown)}>
                        {t("Plan risk")}: {t(plan.risk_level || "unknown")}
                    </span>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                        {plan.provider === "rules_fallback" ? t("Standard fallback plan") : t("AI generated")}
                    </span>
                    <span className="text-xs text-slate-500">{done}/{total} {t("steps completed")}</span>
                </div>

                <p className="mt-3 text-sm leading-6 text-slate-700">{t(plan.summary)}</p>
                <div className="mt-3 rounded-xl bg-cream p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Issue assessment")}</p>
                    <p className="mt-1 text-sm leading-6 text-slate-700">{t(plan.issue_assessment)}</p>
                </div>

                <div className="mt-4">
                    <div className="mb-2 flex items-center justify-between">
                        <p className="text-sm font-semibold text-slate-800">{t("Recommended action checklist")}</p>
                        <p className="text-xs text-slate-500">{total ? Math.round(done * 100 / total) : 0}%</p>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: (total ? done * 100 / total : 0) + "%" }} />
                    </div>
                    <div className="mt-3 space-y-3">
                        {(plan.steps || []).map((step, index) => (
                            <label key={step.step_id} className="flex cursor-pointer gap-3 rounded-xl border border-beige p-4 transition hover:bg-cream/60">
                                <input
                                    type="checkbox"
                                    checked={completed.has(step.step_id)}
                                    disabled={Boolean(savingStep)}
                                    onChange={() => toggleStep(step.step_id)}
                                    className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-semibold text-slate-400">{index + 1}.</span>
                                        <span className={"text-sm font-semibold " + (completed.has(step.step_id) ? "text-slate-400 line-through" : "text-slate-800")}>{t(step.title)}</span>
                                        {step.is_performance_support && <span className="rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-violet-700">{t("Extra support")}</span>}
                                    </div>
                                    <p className="mt-1 text-sm leading-6 text-slate-600">{t(step.action)}</p>
                                    <p className="mt-2 text-xs text-slate-500">{t("Why")}: {t(step.reason)}</p>
                                    <p className="mt-1 text-xs text-slate-500">{t("Evidence")}: {t(step.expected_evidence)}</p>
                                    {step.checkpoint_hours > 0 && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-indigo-700"><Clock3 size={13}/>{t("Checkpoint within")} {step.checkpoint_hours}h</p>}
                                </div>
                                {completed.has(step.step_id) && <CheckCircle2 size={18} className="shrink-0 text-emerald-600"/>}
                            </label>
                        ))}
                    </div>
                </div>

                {plan.performance_support_steps > 0 && <Notice tone="info" className="mt-4">{t("Extra checkpoints were added from measured work patterns. They are coaching aids, not disciplinary labels.")}</Notice>}

                {performance.score_status && (
                    <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50/50 p-4">
                        <div className="flex items-center gap-2 text-sm font-semibold text-violet-900"><ShieldCheck size={16}/>{t("Performance-aware guidance")}</div>
                        <p className="mt-1 text-sm text-slate-700">
                            {performance.overall_score == null
                                ? t("There is not enough completed history for a formal score. The standard plan is used unless a sufficiently sampled support signal exists.")
                                : t("Performance score") + ": " + performance.overall_score + "/100 · " + t(SCORE_LABELS[performance.score_band] || performance.score_band)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                            {(performance.completed_cases || 0) + " " + t("completed cases") + " · " + (performance.sla_eligible_cases || 0) + " " + t("SLA-comparable cases")}
                            {performance.sla_adherence_pct == null ? "" : " · " + performance.sla_adherence_pct + "% " + t("SLA adherence")}
                        </p>
                    </div>
                )}

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-beige p-4">
                        <p className="text-sm font-semibold text-slate-800">{t("Verification checklist")}</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                            {(plan.verification_checklist || []).map((item, index) => <li key={index}>{t(item)}</li>)}
                        </ul>
                    </div>
                    <div className="rounded-xl border border-beige p-4">
                        <p className="text-sm font-semibold text-slate-800">{t("Resources to confirm")}</p>
                        {(plan.required_resources || []).length ? (
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                                {plan.required_resources.map((item, index) => <li key={index}>{t(item)}</li>)}
                            </ul>
                        ) : <p className="mt-2 text-sm text-slate-500">{t("Confirm resources during inspection.")}</p>}
                    </div>
                </div>

                {(plan.historical_precedents || []).length > 0 && (
                    <div className="mt-4 rounded-xl border border-beige p-4">
                        <p className="text-sm font-semibold text-slate-800">{t("Similar resolved cases")}</p>
                        <p className="mt-1 text-xs text-slate-500">{t("Historical cases are supporting examples, not guaranteed solutions.")}</p>
                        <div className="mt-3 space-y-3">
                            {plan.historical_precedents.map((item, index) => (
                                <div key={item.reference + "-" + index} className="border-t border-beige pt-3 first:border-0 first:pt-0">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-sm font-medium text-slate-800">{t(item.category)} · {item.reference}</p>
                                        {item.similarity_percent != null && <span className="text-xs text-slate-500">{item.similarity_percent}% {t("similarity")}</span>}
                                    </div>
                                    <p className="mt-1 text-sm leading-6 text-slate-600">{t(item.resolution_summary)}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {plan.safety_notes?.length > 0 && (
                    <Notice tone="warn" className="mt-4">
                        <strong>{t("Safety and approvals")}</strong>
                        <ul className="mt-1 list-disc pl-5">{plan.safety_notes.map((item, index) => <li key={index}>{t(item)}</li>)}</ul>
                    </Notice>
                )}
                {error && <Notice tone="error" className="mt-4">{error}</Notice>}
                <p className="mt-4 flex items-start gap-2 text-xs text-slate-500"><ShieldCheck size={15} className="shrink-0"/>{t(plan.advisory_notice)}</p>
                <div className="mt-3 text-[11px] text-slate-400">
                    {t("Generated")}: {plan.generated_at ? new Date(plan.generated_at).toLocaleString() : "—"} · {t("History retrieval")}: {t(plan.historical_retrieval_status || "unavailable")}
                </div>
            </Card>
        </section>
    );
}

export default AIResolutionAssistant;
