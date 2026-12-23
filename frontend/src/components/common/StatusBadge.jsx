import { getStatusMeta, normalizePriority } from "../../utils/status";
import { useLocale } from "../../context/LocaleContext";

const TONES = {
    neutral: "bg-slate-100 text-slate-600",
    amber: "bg-amber-50 text-amber-700",
    sky: "bg-sky-50 text-sky-700",
    blue: "bg-blue-50 text-blue-700",
    green: "bg-green-50 text-green-700",
    red: "bg-red-50 text-red-700",
};

const PRIORITY_TONES = {
    low: "bg-slate-100 text-slate-600",
    medium: "bg-amber-50 text-amber-700",
    high: "bg-red-50 text-red-700",
    critical: "bg-red-100 text-red-800",
};

export function StatusBadge({ status }) {
    const { t } = useLocale();
    const meta = getStatusMeta(status);
    return (
        <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TONES[meta.tone]}`}>
            {t(meta.label)}
        </span>
    );
}

export function PriorityBadge({ priority }) {
    const { t } = useLocale();
    const key = normalizePriority(priority);
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${PRIORITY_TONES[key] || PRIORITY_TONES.medium}`}>
            {t(key)}
        </span>
    );
}

export function SensitiveBadge() {
    const { t } = useLocale();
    return (
        <span className="inline-flex items-center rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">
            {t("Sensitive")}
        </span>
    );
}
