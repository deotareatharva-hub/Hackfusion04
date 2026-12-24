import { useEffect, useState } from "react";
import { Activity, Award, Clock3, ShieldCheck, TrendingUp, Users } from "lucide-react";
import api from "../../services/api";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { ErrorState } from "../common/States";
import { LoadingState } from "../common/Loading";
import { useLocale } from "../../context/LocaleContext";

const BAND_STYLES = {
    strong: "border-emerald-200 bg-emerald-50 text-emerald-700",
    on_track: "border-sky-200 bg-sky-50 text-sky-700",
    coaching_recommended: "border-amber-200 bg-amber-50 text-amber-800",
    support_recommended: "border-orange-200 bg-orange-50 text-orange-700",
    insufficient_data: "border-slate-200 bg-slate-50 text-slate-600",
};

const BAND_LABELS = {
    strong: "Strong",
    on_track: "On track",
    coaching_recommended: "Coaching support",
    support_recommended: "Additional support",
    insufficient_data: "Building evidence",
};

function percent(value) {
    return value == null ? "—" : Number(value).toFixed(1) + "%";
}

function days(value) {
    return value == null ? "—" : Number(value).toFixed(2) + " d";
}

function OfficerPerformancePanel({ performance, personal = false }) {
    const { t } = useLocale();
    const [personalData, setPersonalData] = useState(null);
    const [loading, setLoading] = useState(personal);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!personal) return undefined;
        let cancelled = false;
        setLoading(true);
        api.get("/api/predictive/officer")
            .then((response) => {
                if (!cancelled) setPersonalData(response.data);
            })
            .catch((err) => {
                if (!cancelled) setError(err.response?.data?.detail || err.message || "Unable to load your performance summary.");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, [personal]);

    const data = personal ? personalData : performance;
    const officers = data?.officers || [];
    const self = officers[0] || null;

    if (personal && loading && !data) return <LoadingState message={t("Calculating your performance summary…")} />;
    if (personal && error && !data) return <ErrorState message={error} />;
    if (!personal && !data) return null;

    const summary = data?.summary || {};
    const metricCards = personal && self ? [
        { label: t("Completed cases"), value: self.completed_cases, detail: t("Privacy-eligible completed work"), icon: Activity },
        { label: t("SLA adherence"), value: percent(self.sla_adherence_pct), detail: `${self.sla_eligible_cases} ${t("comparable cases")}`, icon: Clock3 },
        { label: t("Average resolution time"), value: days(self.avg_resolution_days), detail: t("From assignment to completion"), icon: TrendingUp },
        { label: t("Rework cases"), value: self.rework_cases, detail: t("Citizen-requested additional work"), icon: ShieldCheck },
    ] : [
        { label: t("Officers reviewed"), value: summary.officers_analyzed ?? 0, detail: t("Registered department officers"), icon: Users },
        { label: t("Scores ready"), value: summary.officers_with_reliable_score ?? 0, detail: t("Minimum evidence requirements met"), icon: Award },
        { label: t("Completed cases"), value: summary.completed_cases ?? 0, detail: t("Privacy-eligible resolution records"), icon: Activity },
        { label: t("SLA adherence"), value: percent(summary.sla_adherence_pct), detail: `${summary.sla_eligible_cases} ${t("comparable cases")}`, icon: Clock3 },
    ];

    return (
        <section className="space-y-4">
            <div>
                <p className="text-sm font-medium text-sage">{t("OFFICER DEVELOPMENT")}</p>
                <h3 className="mt-1 text-lg font-bold text-slate-800">
                    {t(personal ? "Your officer performance" : "Officer performance overview")}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                    {t("Transparent scoring based on SLA adherence, assignment-to-completion time, and citizen-requested rework.")}
                </p>
            </div>

            {error && personal && <Notice tone="warn">{error}</Notice>}

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {metricCards.map((item) => (
                    <Card key={item.label}>
                        <div className="flex items-start gap-3">
                            <div className="rounded-xl bg-sage-light/30 p-2.5 text-sage"><item.icon size={19} /></div>
                            <div className="min-w-0">
                                <p className="text-xs text-slate-500">{item.label}</p>
                                <p className="mt-1 text-2xl font-bold tabular-nums text-slate-800">{item.value ?? "—"}</p>
                                <p className="mt-1 text-[11px] text-slate-400">{item.detail}</p>
                            </div>
                        </div>
                    </Card>
                ))}
            </div>

            {personal ? (
                self ? (
                    <Card title={t("Your score and improvement signals")} subtitle={t(self.status_reason)}>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <p className="text-xs uppercase tracking-wide text-slate-500">{t("Overall performance score")}</p>
                                <p className="mt-1 text-4xl font-bold tabular-nums text-slate-800">
                                    {self.overall_score == null ? "—" : self.overall_score + "/100"}
                                </p>
                            </div>
                            <span className={"inline-flex rounded-full border px-3 py-1.5 text-xs font-semibold " + (BAND_STYLES[self.score_band] || BAND_STYLES.insufficient_data)}>
                                {t(BAND_LABELS[self.score_band] || "Building evidence")}
                            </span>
                        </div>
                        <div className="mt-4 grid gap-3 sm:grid-cols-3">
                            {[
                                { label: "SLA adherence · 40%", value: self.sla_adherence_pct },
                                { label: "Resolution efficiency · 35%", value: self.resolution_efficiency_score },
                                { label: "Resolution quality · 25%", value: self.resolution_quality_score },
                            ].map((item) => (
                                <div key={item.label} className="rounded-xl border border-beige p-3">
                                    <p className="text-xs text-slate-500">{t(item.label)}</p>
                                    <p className="mt-1 text-lg font-semibold text-slate-800">{item.value == null ? "—" : Number(item.value).toFixed(1) + "/100"}</p>
                                </div>
                            ))}
                        </div>
                        {self.score_status !== "scored" && <Notice tone="info" className="mt-4">{t(self.status_reason)}</Notice>}
                        <div className="mt-4">
                            <p className="text-sm font-semibold text-slate-800">{t("Suggested performance support")}</p>
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                                {self.support_actions?.map((action, index) => <li key={index}>{t(action)}</li>)}
                            </ul>
                        </div>
                        <p className="mt-4 text-xs text-slate-500">
                            {t("Citizen ratings are shown separately and do not affect this score. Your average rating: ")}
                            {self.citizen_rating_average == null ? "—" : self.citizen_rating_average + "/5"}
                            {" · " + self.citizen_rating_count + " rating(s)"}
                        </p>
                    </Card>
                ) : (
                    <Card><p className="text-sm text-slate-500">{t("No officer profile is available for this account.")}</p></Card>
                )
            ) : (
                <Card title={t("Officer scorecards")} subtitle={t(data.method || "Scoring method unavailable.")}>
                    {officers.length === 0 ? (
                        <p className="text-sm text-slate-500">{t("No registered officers are available in this scope.")}</p>
                    ) : (
                        <div className="space-y-3">
                            {officers.map((item) => (
                                <div key={item.user_id} className="rounded-xl border border-beige p-4">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="font-semibold text-slate-800">{item.full_name}</p>
                                            <p className="mt-1 text-xs text-slate-500">
                                                {item.designation || t("Grievance Officer")} · {t(item.availability_status || "availability unknown")}
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-2xl font-bold tabular-nums text-slate-800">
                                                {item.overall_score == null ? "—" : item.overall_score + "/100"}
                                            </p>
                                            <span className={"inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold " + (BAND_STYLES[item.score_band] || BAND_STYLES.insufficient_data)}>
                                                {t(BAND_LABELS[item.score_band] || "Building evidence")}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-4">
                                        <p>{t("Completed:")} <strong>{item.completed_cases}</strong></p>
                                        <p>{t("SLA adherence:")} <strong>{percent(item.sla_adherence_pct)}</strong> ({item.sla_eligible_cases})</p>
                                        <p>{t("Avg. resolution:")} <strong>{days(item.avg_resolution_days)}</strong></p>
                                        <p>{t("Rework cases:")} <strong>{item.rework_cases}</strong> ({percent(item.rework_rate_pct)})</p>
                                    </div>
                                    <p className="mt-2 text-xs text-slate-500">{t(item.status_reason)}</p>
                                    {item.score_status === "scored" && (
                                        <p className="mt-2 text-xs text-slate-600">{t("Support focus:")} {item.support_actions?.join(" ")}</p>
                                    )}
                                    {item.citizen_rating_count > 0 && (
                                        <p className="mt-2 text-xs text-slate-500">
                                            {t("Citizen feedback (separate):")} {item.citizen_rating_average}/5 · {item.citizen_rating_count} {t("rating(s)")}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            )}

            <div className="space-y-2">
                {data?.warnings?.map((warning) => <Notice key={warning} tone="info">{t(warning)}</Notice>)}
                <p className="text-xs text-slate-500">
                    {t("A score is shown only after")} {data?.minimum_completed_cases ?? 5} {t("completed cases and")} {data?.minimum_sla_cases ?? 3} {t("SLA-comparable cases.")} {t("It is intended for operational coaching, not disciplinary decisions.")}
                </p>
            </div>
        </section>
    );
}

export default OfficerPerformancePanel;
