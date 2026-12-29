import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowUpRight, Bell, BellRing, Check, CheckCheck, Clock3,
    ClipboardCheck, Inbox, RefreshCw, Search, ShieldCheck,
    Timer, UserCheck, X,
} from "lucide-react";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { EmptyState } from "../../components/common/States";
import { useNotifications } from "../../context/NotificationContext";
import { useAuth } from "../../context/AuthContext";
import { useLocale } from "../../context/LocaleContext";
import { formatDateTime, timeAgo } from "../../utils/format";
import CitizenNotificationsCentre from "../../components/citizen/CitizenNotificationsCentre";

const TYPES = {
    status: { label: "Status updates", icon: RefreshCw, styles: "bg-blue-50 text-blue-700 ring-blue-100" },
    assignment: { label: "Assignments", icon: UserCheck, styles: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
    resolution: { label: "Resolutions", icon: ClipboardCheck, styles: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
    review: { label: "Review updates", icon: ShieldCheck, styles: "bg-amber-50 text-amber-700 ring-amber-100" },
    sla: { label: "SLA alerts", icon: Timer, styles: "bg-red-50 text-red-700 ring-red-200" },
};

const FILTERS = [
    { key: "all", label: "All notifications" },
    { key: "unread", label: "Unread" },
    ...Object.entries(TYPES).map(([key, value]) => ({ key, label: value.label })),
];

const ROLE_COPY = {
    officer: {
        label: "Officer workspace",
        description: "Updates about assignments, case progress and deadlines appear here.",
        scope: "From your queue",
        action: "Open assigned grievance",
    },
    department_admin: {
        label: "Department administration",
        description: "Updates about department activity, assignments and approvals appear here.",
        scope: "For your department",
        action: "Review case",
    },
    system_admin: {
        label: "System administration",
        description: "Platform alerts, review activity and operational updates appear here.",
        scope: "Across the platform",
        action: "Open grievance",
    },
};

function SummaryTile({ icon: Icon, value, label, detail, tone }) {
    const tones = {
        sage: "bg-sage-light/20 text-sage",
        rose: "bg-rose-50 text-rose-600",
        green: "bg-green-50 text-green-700",
        amber: "bg-amber-50 text-amber-700",
    };

    return (
        <div className="rounded-2xl border border-beige/80 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between gap-3">
                <span className={"flex h-10 w-10 items-center justify-center rounded-xl " + tones[tone]}>
                    <Icon size={19} />
                </span>
                <span className="text-2xl font-bold tabular-nums text-slate-900">{value}</span>
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">{label}</p>
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
    );
}

function Notifications() {
    const {
        notifications,
        unreadCount,
        markRead,
        markAllRead,
        refreshNotifications,
        error,
    } = useNotifications();
    const { user } = useAuth();
    const { t } = useLocale();
    const [filter, setFilter] = useState("all");
    const [search, setSearch] = useState("");

    const roleCopy = ROLE_COPY[user.role] || ROLE_COPY.officer;
    const counts = useMemo(() => {
        const result = {
            all: notifications.length,
            unread: notifications.filter((item) => !item.read).length,
            read: notifications.filter((item) => item.read).length,
        };
        Object.keys(TYPES).forEach((type) => {
            result[type] = notifications.filter((item) => item.type === type).length;
        });
        return result;
    }, [notifications]);

    const shown = useMemo(() => {
        const query = search.trim().toLowerCase().replace(/^#/, "");
        return notifications.filter((item) => {
            if (filter === "unread" && item.read) return false;
            if (filter !== "all" && filter !== "unread" && item.type !== filter) return false;
            if (!query) return true;
            return [item.title, item.message, item.grievanceId || "", item.type]
                .join(" ")
                .toLowerCase()
                .includes(query);
        });
    }, [notifications, filter, search]);

    if (user.role === "citizen") return <CitizenNotificationsCentre />;

    const grievanceUrl = (grievanceId) => {
        if (!grievanceId) return "";
        if (user.role === "department_admin") return "/department-admin/grievances/" + grievanceId;
        if (user.role === "officer") return "/officer/grievances/" + grievanceId;
        return "/admin/grievances/" + grievanceId;
    };

    const clearFilters = () => {
        setFilter("all");
        setSearch("");
    };

    const hasFilters = filter !== "all" || Boolean(search.trim());

    return (
        <div className="space-y-6">
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#526d5a] via-[#69846d] to-[#829981] p-6 text-white shadow-lg shadow-sage/15 sm:p-8">
                <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10 bg-white/5" />
                <div className="pointer-events-none absolute -bottom-24 right-1/4 h-48 w-48 rounded-full bg-white/5" />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
                    <div className="max-w-2xl">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white/90">
                            <BellRing size={14} /> {t(roleCopy.label)}
                        </span>
                        <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">{t("Notification centre")}</h1>
                        <p className="mt-2 max-w-xl text-sm leading-6 text-white/85">{t(roleCopy.description)}</p>
                    </div>
                    <div className="flex min-w-36 items-center gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><Bell size={20} /></span>
                        <div>
                            <p className="text-2xl font-extrabold tabular-nums">{unreadCount}</p>
                            <p className="text-[11px] font-medium text-white/80">{t("Unread")}</p>
                        </div>
                    </div>
                </div>
                <div className="relative z-10 mt-6 flex flex-wrap items-center gap-2">
                    <Button
                        variant="secondary"
                        size="sm"
                        icon={CheckCheck}
                        onClick={markAllRead}
                        disabled={!unreadCount}
                        className="border-white/25 bg-white text-sage hover:bg-cream"
                    >
                        {t("Mark all as read")}
                    </Button>
                    <button
                        type="button"
                        onClick={refreshNotifications}
                        aria-label={t("Refresh inbox")}
                        title={t("Refresh inbox")}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95"
                    >
                        <RefreshCw size={15} />
                    </button>
                </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={t("Notification summary")}>
                <SummaryTile icon={Inbox} value={counts.all} label={t("All notifications")} detail={t(roleCopy.scope)} tone="sage" />
                <SummaryTile icon={BellRing} value={counts.unread} label={t("Need attention")} detail={t("Updates you have not read yet")} tone="rose" />
                <SummaryTile icon={CheckCheck} value={counts.read} label={t("Already read")} detail={t("Notifications you have reviewed")} tone="green" />
                <SummaryTile icon={Timer} value={counts.sla} label={t("SLA alerts")} detail={t("Deadline and service-level warnings")} tone="amber" />
            </section>

            <section className="overflow-hidden rounded-2xl border border-beige/80 bg-white shadow-sm">
                <div className="border-b border-beige/70 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-base font-bold text-slate-900">{t("Your activity inbox")}</h2>
                            <p className="mt-1 text-xs text-slate-500">{t("Search by title, message or grievance ID")}</p>
                        </div>
                        <span className="rounded-full bg-sage-light/15 px-3 py-1.5 text-xs font-semibold text-sage">
                            {shown.length} {t("notifications shown")}
                        </span>
                    </div>
                    <div className="relative mt-4">
                        <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder={t("Search notifications")}
                            aria-label={t("Search notifications")}
                            className="w-full rounded-xl border border-beige bg-white py-3 pl-11 pr-11 text-sm outline-none transition placeholder:text-slate-400 hover:border-sage/50 focus:border-sage focus:ring-4 focus:ring-sage/10"
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={() => setSearch("")}
                                aria-label={t("Clear search")}
                                className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                            >
                                <X size={15} />
                            </button>
                        )}
                    </div>
                    <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t("Filter notifications")}>
                        {FILTERS.map((item) => {
                            const active = filter === item.key;
                            const count = item.key === "all" ? counts.all : counts[item.key] ?? 0;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setFilter(item.key)}
                                    aria-pressed={active}
                                    className={[
                                        "inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 active:scale-95",
                                        active ? "border-sage bg-sage text-white shadow-sm" : "border-beige bg-white text-slate-600 hover:border-sage/50 hover:bg-sage-light/10 hover:text-sage",
                                    ].join(" ")}
                                >
                                    {t(item.label)}
                                    <span className={"rounded-full px-1.5 py-0.5 text-[10px] tabular-nums " + (active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500")}>{count}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {error && <div className="p-4 sm:p-5"><Notice tone="error">{error}</Notice></div>}
                {shown.length === 0 ? (
                    <div className="p-6 sm:p-8">
                        <EmptyState
                            icon={filter === "unread" ? CheckCheck : Bell}
                            title={notifications.length === 0 ? t("No notifications yet") : hasFilters ? t("No notifications match these filters") : t("Your inbox is clear")}
                            message={notifications.length === 0
                                ? t("Updates about assignments, case progress and deadlines will appear here.")
                                : hasFilters
                                    ? t("Try a different search or filter, or clear your filters.")
                                    : t("There are no unread updates right now.")}
                            action={hasFilters ? (
                                <Button size="sm" variant="secondary" onClick={clearFilters}>{t("Clear filters")}</Button>
                            ) : null}
                        />
                    </div>
                ) : (
                    <ul className="divide-y divide-beige/60">
                        {shown.map((item) => {
                            const meta = TYPES[item.type] || TYPES.status;
                            const Icon = meta.icon;
                            const destination = grievanceUrl(item.grievanceId);
                            return (
                                <li
                                    key={item.id}
                                    className={"group relative px-4 py-4 transition-colors sm:px-5 " + (item.read ? "bg-white hover:bg-slate-50/70" : "bg-sage-light/10 hover:bg-sage-light/15")}
                                >
                                    {!item.read && <span className="absolute bottom-4 left-0 top-4 w-1 rounded-r-full bg-red-500" />}
                                    <div className="flex items-start gap-3.5">
                                        <span className={"relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 transition duration-200 group-hover:scale-105 " + meta.styles}>
                                            <Icon size={19} />
                                            {!item.read && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-red-500" />}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className={"text-sm " + (item.read ? "font-semibold text-slate-800" : "font-bold text-slate-900")}>{item.title}</p>
                                                {!item.read && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-red-700">{t("New")}</span>}
                                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500">{t(meta.label)}</span>
                                            </div>
                                            <p className="mt-1 text-sm leading-6 text-slate-600">{item.message}</p>
                                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                                <span className="inline-flex items-center gap-1"><Clock3 size={12} />{item.createdAt ? timeAgo(item.createdAt) || t("Time not available") : t("Time not available")}</span>
                                                {item.createdAt && <span title={formatDateTime(item.createdAt)}>{formatDateTime(item.createdAt)}</span>}
                                                {item.grievanceId && <span className="font-semibold text-sage">{t("Grievance")} #{item.grievanceId}</span>}
                                            </div>
                                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                                {destination && (
                                                    <Link
                                                        to={destination}
                                                        onClick={() => { if (!item.read) markRead(item.id); }}
                                                        className="inline-flex items-center gap-1.5 rounded-lg bg-sage-light/15 px-3 py-2 text-xs font-bold text-sage transition hover:bg-sage-light/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-95"
                                                    >
                                                        {t(roleCopy.action)} <ArrowUpRight size={13} />
                                                    </Link>
                                                )}
                                                {!item.read && (
                                                    <button
                                                        type="button"
                                                        onClick={() => markRead(item.id)}
                                                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-white hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-95"
                                                    >
                                                        <Check size={13} /> {t("Mark as read")}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {notifications.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-beige/70 bg-slate-50/60 px-4 py-3.5 sm:px-5">
                        <p className="text-[11px] text-slate-500">{t("Notifications refresh automatically every 20 seconds while this page is open.")}</p>
                        <button
                            type="button"
                            onClick={refreshNotifications}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-sage transition hover:bg-sage-light/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                        >
                            <RefreshCw size={13} /> {t("Refresh inbox")}
                        </button>
                    </div>
                )}
            </section>

            <div className="flex items-start gap-3 rounded-2xl border border-sage/15 bg-sage-light/10 p-4">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-sage" />
                <p className="text-xs leading-5 text-slate-600">{t("Each notification stays linked to its grievance. Open the case to review its details and current progress.")}</p>
            </div>
        </div>
    );
}

export default Notifications;
