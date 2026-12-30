import { AlertTriangle, CheckCircle2, Clock3, Eye, MapPin, ShieldAlert } from "lucide-react";

function FieldVerificationPanel({ assessment, compact = false }) {
    if (!assessment) return null;

    const reviewRequired = Boolean(assessment.requires_human_review);
    const visual = assessment.visual_assessment || {};
    const warnings = Array.isArray(assessment.warnings) ? assessment.warnings : [];
    const matches = Array.isArray(assessment.matches) ? assessment.matches : [];
    const uncertainties = Array.isArray(assessment.uncertainties) ? assessment.uncertainties : [];
    const photoChecks = assessment.photo_checks || {};
    const locations = Array.isArray(assessment.location_comparison) ? assessment.location_comparison : [];

    return (
        <section className={"rounded-2xl border p-4 sm:p-5 " + (reviewRequired ? "border-amber-200 bg-amber-50/50" : "border-emerald-200 bg-emerald-50/40")}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                    {reviewRequired
                        ? <ShieldAlert size={19} className="mt-0.5 shrink-0 text-amber-700" />
                        : <CheckCircle2 size={19} className="mt-0.5 shrink-0 text-emerald-700" />}
                    <div>
                        <h3 className="text-sm font-bold text-slate-900">Field verification & photo comparison</h3>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                            {reviewRequired
                                ? "Some evidence is missing, unclear or inconsistent. A human review is required before approval."
                                : "The available evidence looks plausible. This is still an advisory check, not proof that the repair happened."}
                        </p>
                    </div>
                </div>
                <span className={"rounded-full px-3 py-1 text-[11px] font-bold " + (reviewRequired ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900")}>
                    {reviewRequired ? "Human review required" : "Plausible change · advisory"}
                </span>
            </div>

            {visual.what_changed && (
                <div className="mt-4 rounded-xl border border-white/80 bg-white/90 p-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                        <Eye size={14} /> What appears to have changed
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{visual.what_changed}</p>
                    <p className="mt-2 text-[11px] text-slate-500">
                        Visual comparison: {visual.status === "completed" ? "completed" : "unavailable"}
                        {" · "}Change: {visual.visual_change || "uncertain"}
                        {" · "}Consistency: {visual.consistency_with_report || "uncertain"}
                        {" · "}Clarity: {visual.photo_clarity || "uncertain"}
                    </p>
                </div>
            )}

            {!compact && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {["before", "after"].map((type) => {
                        const check = photoChecks[type] || {};
                        const dimensions = check.dimensions;
                        return (
                            <div key={type} className="rounded-xl border border-white/80 bg-white/90 p-3">
                                <p className="text-xs font-bold capitalize text-slate-800">{type}-work image checks</p>
                                <p className="mt-1 text-xs text-slate-600">
                                    {dimensions ? dimensions.width + " × " + dimensions.height + " px" : "Image dimensions unavailable"}
                                </p>
                                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                                    <Clock3 size={12} />
                                    Device-reported capture: {check.capture_timestamp
                                        ? new Date(check.capture_timestamp).toLocaleString()
                                        : "not present in image metadata"}
                                </p>
                                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                                    <Clock3 size={12} />
                                    Server upload: {check.uploaded_at
                                        ? new Date(check.uploaded_at).toLocaleString()
                                        : "not available"}
                                </p>
                                <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                                    <MapPin size={12} />
                                    {check.location_source
                                        ? "Location source: " + check.location_source.replaceAll("_", " ")
                                        : "No photo location metadata"}
                                </p>
                            </div>
                        );
                    })}
                </div>
            )}

            {locations.length > 0 && (
                <div className="mt-4 rounded-xl border border-white/80 bg-white/90 p-3">
                    <p className="flex items-center gap-2 text-xs font-bold text-slate-800"><MapPin size={14} /> Location comparison</p>
                    <div className="mt-2 space-y-2">
                        {locations.map((item) => (
                            <div key={item.photo_type} className="flex flex-wrap items-start justify-between gap-2 text-xs">
                                <span className="font-semibold capitalize text-slate-700">{item.photo_type} photo</span>
                                <span className={item.status === "matched" ? "text-emerald-700" : "text-amber-800"}>
                                    {item.status === "matched" ? "Within comparison range" : "Could not verify / mismatch"}
                                </span>
                                <p className="w-full text-slate-500">{item.detail}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {matches.length > 0 && (
                <div className="mt-4">
                    <p className="text-xs font-bold text-emerald-900">What matched</p>
                    <ul className="mt-2 space-y-2">
                        {matches.map((item, index) => (
                            <li key={item.title + index} className="rounded-lg border border-emerald-100 bg-white/90 p-3">
                                <p className="text-xs font-semibold text-slate-800">{item.title}</p>
                                <p className="mt-1 text-xs leading-5 text-slate-600">{item.detail}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {warnings.length > 0 && (
                <div className="mt-4">
                    <p className="flex items-center gap-2 text-xs font-bold text-amber-900"><AlertTriangle size={14} /> What looks suspicious or needs checking</p>
                    <ul className="mt-2 space-y-2">
                        {warnings.map((item) => (
                            <li key={item.code} className="rounded-lg border border-amber-200 bg-white/90 p-3">
                                <p className="text-xs font-semibold text-slate-800">{item.title}</p>
                                <p className="mt-1 text-xs leading-5 text-slate-600">{item.detail}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {uncertainties.length > 0 && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-white/90 p-3">
                    <p className="text-xs font-bold text-slate-800">What remains uncertain</p>
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-slate-600">
                        {uncertainties.map((item, index) => <li key={index}>{item}</li>)}
                    </ul>
                </div>
            )}

            <p className="mt-4 border-t border-black/5 pt-3 text-[11px] leading-5 text-slate-600">
                This assessment is a screening aid only. EXIF and browser location can be missing, inaccurate or altered; image matching can miss some crops or flag similar scenes. An AI assessment cannot prove that a repair happened or that anyone cheated. The Department Admin remains the decision-maker.
            </p>
        </section>
    );
}

export default FieldVerificationPanel;
