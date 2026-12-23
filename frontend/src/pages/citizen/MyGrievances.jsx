import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowRight, ArrowUpRight, Building2, CalendarDays, CheckCircle2,
    ClipboardList, Clock3, FilePlus2, FileText, MapPin, RefreshCw,
    Search, ShieldCheck, SlidersHorizontal, Timer, X,
} from "lucide-react";
import Button from "../../components/common/Button";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { PriorityBadge, StatusBadge } from "../../components/common/StatusBadge";
import useGrievanceData from "../../hooks/useGrievanceData";
import { formatDate, formatGrievanceId } from "../../utils/format";
import { getStatusMeta, normalizeStatus } from "../../utils/status";
import { useLocale } from "../../context/LocaleContext";

const FILTERS = [
    { key: "all", label: "All grievances" },
    { key: "waiting", label: "Waiting" },
    { key: "in_progress", label: "In progress" },
    { key: "awaiting", label: "Awaiting action" },
    { key: "resolved", label: "Resolved" },
    { key: "rejected", label: "Not accepted" },
];

function getGroup(grievance) {
    return getStatusMeta(grievance.statusKey || grievance.status).group;
}

function matchesFilter(grievance, filter) {
    const group = getGroup(grievance);
    if (filter === "all") return true;
    if (filter === "waiting") return group === "pending";
    if (filter === "in_progress") return group === "in_progress";
    if (filter === "awaiting") return group === "awaiting_department" || group === "awaiting_citizen";
    if (filter === "resolved") return group === "resolved";
    if (filter === "rejected") return group === "rejected";
    return true;
}

function getProgressStage(status) {
    const key = normalizeStatus(status);
    if (key === "rejected") return -1;
    if (["resolved", "closed"].includes(key)) return 4;
    if (["awaiting_department", "awaiting_department_approval", "awaiting_citizen"].includes(key)) return 3;
    if (key === "in_progress") return 2;
    if (key === "assigned") return 1;
    return 0;
}

function SummaryCard({ icon: Icon, label, value, detail, tone = "sage" }) {
    const tones = {
        sage: "bg-sage-light/20 text-sage",
        amber: "bg-amber-50 text-amber-700",
        blue: "bg-blue-50 text-blue-700",
        violet: "bg-violet-50 text-violet-700",
    };
    return (
        <div className="group rounded-2xl border border-beige/80 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-sage/30 hover:shadow-lg hover:shadow-sage/5 sm:p-5">
            <div className="flex items-center justify-between gap-3">
                <span className={"flex h-10 w-10 items-center justify-center rounded-xl transition duration-200 group-hover:scale-110 " + tones[tone]}>
                    <Icon size={19} />
                </span>
                <span className="text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">{value}</span>
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">{label}</p>
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
    );
}

function ProgressPreview({ status }) {
    const { t } = useLocale();
    const stage = getProgressStage(status);
    const rejected = stage === -1;
    const labels = ["Received", "Assigned", "Work", "Review", "Resolved"].map(t);
    return (
        <div className="mt-4">
            <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t("Progress overview")}</p>
                <span className={"text-[11px] font-semibold " + (rejected ? "text-rose-600" : "text-sage")}>
                    {rejected ? t("Not accepted") : labels[Math.max(0, stage)]}
                </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5" aria-label={rejected ? t("Grievance not accepted") : (t("Current stage: ") + labels[Math.max(0, stage)])}>
                {labels.map((label, index) => (
                    <span
                        key={label}
                        title={label}
                        className={"h-1.5 rounded-full transition-colors " + (!rejected && index <= stage ? "bg-sage" : rejected ? "bg-rose-100" : "bg-slate-100")}
                    />
                ))}
            </div>
        </div>
    );
}

function GrievanceCard({ grievance }) {
    const { t } = useLocale();
    const category = grievance.subcategory
        ? grievance.categoryName + " · " + grievance.subcategory
        : grievance.categoryName === "Uncategorized"
            ? t("Category under review")
            : grievance.categoryName;
    const department = grievance.departmentName && grievance.departmentName !== "Unassigned"
        ? grievance.departmentName
        : t("Department assignment pending");

    return (
        <article className="group overflow-hidden rounded-2xl border border-beige/80 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-sage/40 hover:shadow-xl hover:shadow-sage/5">
            <div className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sage-light/15 text-sage transition duration-200 group-hover:scale-105 group-hover:bg-sage-light/25">
                            <FileText size={21} />
                        </span>
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-sage">{formatGrievanceId(grievance.id)}</p>
                            <h3 className="mt-1 line-clamp-2 text-base font-bold leading-6 text-slate-900 sm:text-lg">{grievance.title || t("Untitled grievance")}</h3>
                        </div>
                    </div>
                    <StatusBadge status={grievance.status} />
                </div>

                <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-500">
                    {grievance.description || t("No additional description is available.")}
                </p>

                <div className="mt-4 grid gap-3 rounded-xl bg-slate-50/80 p-3 sm:grid-cols-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                        <ClipboardList size={16} className="mt-0.5 shrink-0 text-sage" />
                        <div className="min-w-0">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t("Service")}</p>
                            <p className="mt-0.5 truncate text-xs font-semibold text-slate-700" title={category}>{category}</p>
                        </div>
                    </div>
                    <div className="flex min-w-0 items-start gap-2.5">
                        <MapPin size={16} className="mt-0.5 shrink-0 text-sage" />
                        <div className="min-w-0">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t("Location")}</p>
                            <p className="mt-0.5 truncate text-xs font-semibold text-slate-700" title={grievance.location || t("Not provided")}>{grievance.location || t("Not provided")}</p>
                        </div>
                    </div>
                    <div className="flex min-w-0 items-start gap-2.5">
                        <Building2 size={16} className="mt-0.5 shrink-0 text-sage" />
                        <div className="min-w-0">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t("Responsible department")}</p>
                            <p className="mt-0.5 truncate text-xs font-semibold text-slate-700" title={department}>{department}</p>
                        </div>
                    </div>
                    <div className="flex min-w-0 items-start gap-2.5">
                        <CalendarDays size={16} className="mt-0.5 shrink-0 text-sage" />
                        <div className="min-w-0">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t("Submitted on")}</p>
                            <p className="mt-0.5 text-xs font-semibold text-slate-700">{formatDate(grievance.created_at, t("Date not available"))}</p>
                        </div>
                    </div>
                </div>

                <ProgressPreview status={grievance.status} />

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <PriorityBadge priority={grievance.priority} />
                        {grievance.is_sensitive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[10px] font-semibold text-violet-700">
                                <ShieldCheck size={12} /> {t("Sensitive")}
                            </span>
                        )}
                    </div>
                    <Link
                        to={"/citizen/grievances/" + grievance.id}
                        aria-label={"View details and progress for grievance " + grievance.id}
                        className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-sage transition hover:bg-sage-light/15 hover:gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-95"
                    >
                        {t("View details & progress")} <ArrowUpRight size={15} />
                    </Link>
                </div>
            </div>
        </article>
    );
}

function MyGrievances() {
    const { t } = useLocale();
    const { grievances, loading, error, reload } = useGrievanceData();
    // The backend list is already scoped to grievances submitted or supported by this citizen.
    const mine = grievances;
    const [search, setSearch] = useState("");
    const [activeFilter, setActiveFilter] = useState("all");
    const [categoryFilter, setCategoryFilter] = useState("");
    const [visible, setVisible] = useState(6);

    const counts = useMemo(() => {
        const count = (filter) => mine.filter((item) => matchesFilter(item, filter)).length;
        return {
            total: mine.length,
            waiting: count("waiting"),
            inProgress: count("in_progress"),
            awaiting: count("awaiting"),
            resolved: count("resolved"),
        };
    }, [mine]);

    const categoryOptions = useMemo(
        () => [...new Set(mine.map((item) => item.categoryName).filter((name) => name && name !== "Uncategorized"))].sort(),
        [mine]
    );

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase().replace(/^#/, "");
        return mine.filter((item) => {
            if (!matchesFilter(item, activeFilter)) return false;
            if (categoryFilter && item.categoryName !== categoryFilter) return false;
            if (!query) return true;
            const searchable = [
                String(item.id),
                item.title,
                item.description,
                item.location,
                item.categoryName,
                item.subcategory,
                item.departmentName,
            ].join(" ").toLowerCase();
            return searchable.includes(query);
        });
    }, [mine, search, activeFilter, categoryFilter]);

    const hasFilters = Boolean(search || categoryFilter || activeFilter !== "all");
    const clearFilters = () => {
        setSearch("");
        setCategoryFilter("");
        setActiveFilter("all");
        setVisible(6);
    };

    return (
        <div className="space-y-6">
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#637c68] via-[#718b75] to-[#849d83] px-6 py-7 text-white shadow-lg shadow-sage/15 sm:px-8 sm:py-8">
                <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10 bg-white/5" />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
                    <div className="max-w-2xl">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white/90">
                            <ClipboardList size={14} /> {t("Citizen grievance centre")}
                        </span>
                        <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">{t("My submitted grievances")}</h1>
                        <p className="mt-2 max-w-xl text-sm leading-6 text-white/85">
                            {t("All the issues you have reported or supported, together in one place. Open any grievance to see its details and current progress.")}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button to="/citizen/submit" icon={FilePlus2} variant="secondary" className="border-white/25 shadow-sm hover:bg-cream">
                            {t("Register new grievance")}
                        </Button>
                        <button
                            type="button"
                            onClick={reload}
                            disabled={loading}
                            aria-label={t("Refresh grievances")}
                            title={t("Refresh grievances")}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95 disabled:opacity-60"
                        >
                            <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
                        </button>
                    </div>
                </div>
            </section>

            <section aria-label={t("Grievance summary")} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryCard icon={FileText} label={t("Total grievances")} value={counts.total} detail={t("Submitted or supported by you")} tone="sage" />
                <SummaryCard icon={Clock3} label={t("Waiting")} value={counts.waiting} detail={t("Submitted, under review or assigned")} tone="amber" />
                <SummaryCard icon={Timer} label={t("In progress")} value={counts.inProgress + counts.awaiting} detail={t("Work or approval is underway")} tone="blue" />
                <SummaryCard icon={CheckCircle2} label={t("Resolved")} value={counts.resolved} detail={t("Completed grievances")} tone="violet" />
            </section>

            <section className="overflow-hidden rounded-2xl border border-beige/80 bg-white shadow-sm">
                <div className="border-b border-beige/70 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">{t("Your grievance activity")}</h2>
                            <p className="mt-1 text-xs text-slate-500">{t("Search by grievance ID, issue, category or location.")}</p>
                        </div>
                        <span className="rounded-full bg-sage-light/15 px-3 py-1.5 text-xs font-semibold text-sage">
                            {filtered.length} {t(filtered.length === 1 ? "result" : "results")}
                        </span>
                    </div>

                    <div className="mt-4 flex flex-col gap-3 lg:flex-row">
                        <div className="relative min-w-0 flex-1">
                            <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => { setSearch(event.target.value); setVisible(6); }}
                                placeholder={t("Try #24, water supply, Khamgaon…")}
                                aria-label={t("Search by grievance ID, issue or location")}
                                className="w-full rounded-xl border border-beige bg-white py-3 pl-11 pr-11 text-sm outline-none transition placeholder:text-slate-400 hover:border-sage/50 focus:border-sage focus:ring-4 focus:ring-sage/10"
                            />
                            {search && (
                                <button type="button" onClick={() => { setSearch(""); setVisible(6); }} aria-label={t("Clear search")} className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage">
                                    <X size={15} />
                                </button>
                            )}
                        </div>
                        <label className="relative flex items-center gap-2 rounded-xl border border-beige bg-white px-3 text-slate-500 transition hover:border-sage/50 focus-within:border-sage focus-within:ring-4 focus-within:ring-sage/10 lg:w-64">
                            <SlidersHorizontal size={16} className="shrink-0 text-sage" />
                            <span className="sr-only">{t("Filter by category")}</span>
                            <select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setVisible(6); }} className="min-w-0 flex-1 appearance-none bg-transparent py-3 text-xs font-semibold text-slate-700 outline-none">
                                <option value="">{t("All service categories")}</option>
                                {categoryOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                            </select>
                        </label>
                    </div>

                    <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t("Filter grievances by status")}>
                        {FILTERS.map((filter) => {
                            const active = activeFilter === filter.key;
                            const count = filter.key === "all"
                                ? counts.total
                                : filter.key === "waiting"
                                    ? counts.waiting
                                    : filter.key === "in_progress"
                                        ? counts.inProgress
                                        : filter.key === "awaiting"
                                            ? counts.awaiting
                                            : filter.key === "resolved"
                                                ? counts.resolved
                                                : mine.filter((item) => matchesFilter(item, "rejected")).length;
                            return (
                                <button
                                    key={filter.key}
                                    type="button"
                                    onClick={() => { setActiveFilter(filter.key); setVisible(6); }}
                                    aria-pressed={active}
                                    className={"inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 active:scale-95 " + (active ? "border-sage bg-sage text-white shadow-sm" : "border-beige bg-white text-slate-600 hover:border-sage/50 hover:bg-sage-light/10 hover:text-sage")}
                                >
                                    {t(filter.label)}
                                    <span className={"rounded-full px-1.5 py-0.5 text-[10px] tabular-nums " + (active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500")}>{count}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="p-4 sm:p-5">
                    {loading ? (
                        <LoadingState message={t("Loading your grievances…")} />
                    ) : error ? (
                        <ErrorState message={error} onRetry={reload} />
                    ) : mine.length === 0 ? (
                        <EmptyState
                            icon={FilePlus2}
                            title={t("Your grievance list is empty")}
                            message={t("When you submit a public-service issue or support an existing grievance, it will appear here. You can start with a guided registration.")}
                            action={<Button to="/citizen/submit" icon={FilePlus2}>{t("Register your first grievance")}</Button>}
                        />
                    ) : filtered.length === 0 ? (
                        <EmptyState
                            icon={Search}
                            title={t("No matching grievances")}
                            message={t("Try a different ID, category or location, or clear the selected filters.")}
                            action={hasFilters ? <Button variant="secondary" size="sm" onClick={clearFilters}>{t("Clear all filters")}</Button> : null}
                        />
                    ) : (
                        <>
                            <div className="grid gap-4 xl:grid-cols-2">
                                {filtered.slice(0, visible).map((grievance) => (
                                    <GrievanceCard key={grievance.id} grievance={grievance} />
                                ))}
                            </div>
                            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                                <p className="text-xs text-slate-500">
                                    {t("Showing ")}<span className="font-semibold text-slate-700">{Math.min(visible, filtered.length)}</span>{t(" of ")}<span className="font-semibold text-slate-700">{filtered.length}</span>{t(" grievances")}
                                </p>
                                {filtered.length > visible && (
                                    <Button variant="secondary" size="sm" icon={ArrowRight} onClick={() => setVisible((current) => current + 6)}>
                                        {t("Show more")}
                                    </Button>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </section>

            <div className="flex items-start gap-3 rounded-2xl border border-sage/15 bg-sage-light/10 p-4">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-sage" />
                <p className="text-xs leading-5 text-slate-600">
                    {t("Your list includes grievances connected to your account. Open a card to see its official status, department information and available progress details.")}
                </p>
            </div>
        </div>
    );
}

export default MyGrievances;
