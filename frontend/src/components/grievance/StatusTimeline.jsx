import { Check, Circle, XCircle } from "lucide-react";
import { STATUS_FLOW, getStatusMeta, normalizeStatus } from "../../utils/status";
import { formatDateTime } from "../../utils/format";

// Progress timeline derived from the grievance's current status.
// Only steps with a real recorded timestamp (local demo updates) show a time —
// the backend does not store per-status timestamps yet.
function StatusTimeline({ status, history = [] }) {
    const key = normalizeStatus(status);
    const rejected = getStatusMeta(key).group === "rejected";
    const currentIndex = Math.max(
        STATUS_FLOW.findIndex((s) => s.key === (key === "closed" ? "resolved" : key)),
        key === "pending" ? 0 : -1
    );
    const activeIndex = currentIndex === -1 && !rejected ? 0 : currentIndex;

    const steps = rejected
        ? [...STATUS_FLOW.slice(0, 2), { key: "rejected", label: "Rejected", hint: "Complaint was not accepted" }]
        : STATUS_FLOW;
    const reachedIndex = rejected ? steps.length - 1 : activeIndex;

    const timeFor = (stepKey) => history.filter((h) => normalizeStatus(h.status) === stepKey).at(-1)?.at;

    return (
        <ol className="relative space-y-6">
            {steps.map((step, index) => {
                const done = index < reachedIndex;
                const current = index === reachedIndex;
                const failed = rejected && current;
                const at = timeFor(step.key);

                return (
                    <li key={step.key} className="relative flex gap-4">
                        {index < steps.length - 1 && (
                            <span
                                className={`absolute left-[15px] top-8 h-[calc(100%-4px)] w-0.5 ${done ? "bg-sage" : "bg-beige"}`}
                            />
                        )}
                        <span
                            className={`z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${failed
                                ? "border-red-500 bg-red-500 text-white"
                                : done
                                    ? "border-sage bg-sage text-white"
                                    : current
                                        ? "border-sage bg-white text-sage ring-4 ring-sage-light/40"
                                        : "border-beige bg-white text-slate-300"
                                }`}
                        >
                            {failed ? <XCircle size={16} /> : done ? <Check size={16} /> : <Circle size={10} fill="currentColor" />}
                        </span>
                        <div className="pb-1">
                            <p className={`text-sm font-semibold ${done || current ? "text-slate-800" : "text-slate-400"}`}>
                                {step.label}
                                {current && !failed && (
                                    <span className="ml-2 rounded-full bg-sage-light/40 px-2 py-0.5 text-[10px] font-bold uppercase text-sage">
                                        Current
                                    </span>
                                )}
                            </p>
                            <p className="text-xs text-slate-500">
                                {at ? formatDateTime(at) : step.hint}
                            </p>
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

export default StatusTimeline;
