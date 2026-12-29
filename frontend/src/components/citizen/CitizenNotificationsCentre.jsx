import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowUpRight, Bell, BellRing, Check, CheckCheck, Clock3,
    ClipboardCheck, Inbox, RefreshCw, Search, ShieldCheck,
    UserCheck, X,
} from "lucide-react";
import Button from "../common/Button";
import Notice from "../common/Notice";
import { EmptyState } from "../common/States";
import { useNotifications } from "../../context/NotificationContext";
import { formatDateTime, timeAgo } from "../../utils/format";

const TYPES = {
    status: { label: "Status", icon: RefreshCw, styles: "bg-blue-50 text-blue-700 ring-blue-100" },
    assignment: { label: "Assignment", icon: UserCheck, styles: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
    resolution: { label: "Resolution", icon: ClipboardCheck, styles: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
    review: { label: "Review", icon: ShieldCheck, styles: "bg-amber-50 text-amber-700 ring-amber-100" },
    sla: { label: "SLA alert", icon: Clock3, styles: "bg-red-50 text-red-700 ring-red-200" },
};
const FILTERS = [
    { key: "all", label: "All" },
    { key: "unread", label: "Unread" },
    { key: "status", label: "Status" },
    { key: "assignment", label: "Assignments" },
    { key: "resolution", label: "Resolution" },
    { key: "review", label: "Review" },
    { key: "sla", label: "SLA alerts" },
];

function SummaryTile({ icon: Icon, value, label, detail, tone }) {
    const tones = {
        sage: "bg-sage-light/20 text-sage",
        rose: "bg-rose-50 text-rose-600",
        green: "bg-green-50 text-green-700",
    };
    return (
        <div className="group rounded-2xl border border-beige/80 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center justify-between gap-3">
                <span className={"flex h-10 w-10 items-center justify-center rounded-xl transition group-hover:scale-105 " + tones[tone]}><Icon size={19} /></span>
                <span className="text-2xl font-bold tabular-nums text-slate-900">{value}</span>
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">{label}</p>
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
        </div>
    );
}

export default function CitizenNotificationsCentre() {
    const { notifications, unreadCount, markRead, markAllRead, refreshNotifications, error } = useNotifications();
    const [filter, setFilter] = useState("all");
    const [search, setSearch] = useState("");

    const counts = useMemo(() => ({
        all: notifications.length,
        unread: notifications.filter((item) => !item.read).length,
        status: notifications.filter((item) => item.type === "status").length,
        assignment: notifications.filter((item) => item.type === "assignment").length,
        resolution: notifications.filter((item) => item.type === "resolution").length,
        review: notifications.filter((item) => item.type === "review").length,
        sla: notifications.filter((item) => item.type === "sla").length,
    }), [notifications]);

    const shown = useMemo(() => {
        const query = search.trim().toLowerCase().replace(/^#/, "");
        return notifications.filter((item) => {
            if (filter === "unread" && item.read) return false;
            if (filter !== "all" && filter !== "unread" && item.type !== filter) return false;
            if (!query) return true;
            return [item.title, item.message, item.grievanceId || "", item.type].join(" ").toLowerCase().includes(query);
        });
    }, [notifications, filter, search]);

    const clearFilters = () => { setFilter("all"); setSearch(""); };

    return (
        <div className="space-y-6">
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#637c68] via-[#718b75] to-[#849d83] p-6 text-white shadow-lg shadow-sage/15 sm:p-8">
                <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10 bg-white/5" />
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
                    <div className="max-w-2xl">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white/90"><BellRing size={14} /> Citizen updates</span>
                        <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Notifications</h1>
                        <p className="mt-2 max-w-xl text-sm leading-6 text-white/85">Keep up with every important step in your grievance journey—from submission to resolution.</p>
                    </div>
                    <div className="flex items-center gap-3 rounded-2xl border border-white/20 bg-white/10 px-4 py-3 backdrop-blur">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><Bell size={20} /></span>
                        <div><p className="text-2xl font-extrabold tabular-nums">{unreadCount}</p><p className="text-[11px] font-medium text-white/80">Unread updates</p></div>
                    </div>
                </div>
                <div className="relative z-10 mt-6 flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" icon={CheckCheck} onClick={markAllRead} disabled={!unreadCount} className="border-white/25 bg-white text-sage hover:bg-cream">Mark all as read</Button>
                    <button type="button" onClick={refreshNotifications} aria-label="Refresh notifications" title="Refresh notifications" className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-95"><RefreshCw size={15} /></button>
                </div>
            </section>

            <section className="grid gap-3 sm:grid-cols-3" aria-label="Notification summary">
                <SummaryTile icon={Inbox} value={counts.all} label="All notifications" detail="Every update linked to your account" tone="sage" />
                <SummaryTile icon={BellRing} value={counts.unread} label="Need your attention" detail="Updates you have not read yet" tone="rose" />
                <SummaryTile icon={CheckCheck} value={counts.all - counts.unread} label="Already read" detail="Updates you have reviewed" tone="green" />
            </section>

            <section className="overflow-hidden rounded-2xl border border-beige/80 bg-white shadow-sm">
                <div className="border-b border-beige/70 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div><h2 className="text-base font-bold text-slate-900">Your activity inbox</h2><p className="mt-1 text-xs text-slate-500">Search by grievance ID or a word from the message.</p></div>
                        <span className="rounded-full bg-sage-light/15 px-3 py-1.5 text-xs font-semibold text-sage">{shown.length} {shown.length === 1 ? "notification" : "notifications"}</span>
                    </div>
                    <div className="relative mt-4">
                        <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Try grievance #24, officer assigned, resolution…" aria-label="Search notifications" className="w-full rounded-xl border border-beige bg-white py-3 pl-11 pr-11 text-sm outline-none transition placeholder:text-slate-400 hover:border-sage/50 focus:border-sage focus:ring-4 focus:ring-sage/10" />
                        {search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-3 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"><X size={15} /></button>}
                    </div>
                    <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter notifications">
                        {FILTERS.map((item) => {
                            const active = filter === item.key;
                            return <button key={item.key} type="button" onClick={() => setFilter(item.key)} aria-pressed={active} className={"inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 active:scale-95 " + (active ? "border-sage bg-sage text-white shadow-sm" : "border-beige bg-white text-slate-600 hover:border-sage/50 hover:bg-sage-light/10 hover:text-sage")}>{item.label}<span className={"rounded-full px-1.5 py-0.5 text-[10px] tabular-nums " + (active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500")}>{counts[item.key] ?? 0}</span></button>;
                        })}
                    </div>
                </div>

                {error && <div className="p-4 sm:p-5"><Notice tone="error">{error}</Notice></div>}
                {shown.length === 0 ? (
                    <div className="p-6 sm:p-8">
                        <EmptyState icon={filter === "unread" ? CheckCheck : Bell} title={filter === "unread" ? "You're all caught up" : search ? "No matching notifications" : "No notifications yet"} message={filter === "unread" ? "There are no unread updates right now. New grievance activity will appear here." : "When your grievance is submitted, assigned or updated, the message will appear in this inbox."} action={search || filter !== "all" ? <Button size="sm" variant="secondary" onClick={clearFilters}>Show all notifications</Button> : <Button size="sm" variant="secondary" to="/citizen/grievances">View my grievances</Button>} />
                    </div>
                ) : (
                    <ul className="divide-y divide-beige/60">
                        {shown.map((item) => {
                            const meta = TYPES[item.type] || TYPES.status;
                            const Icon = meta.icon;
                            const grievanceUrl = item.grievanceId ? "/citizen/grievances/" + item.grievanceId : "";
                            return (
                                <li key={item.id} className={"group relative px-4 py-4 transition-colors sm:px-5 " + (item.read ? "bg-white hover:bg-slate-50/70" : "bg-red-50/30 hover:bg-red-50/60")}>
                                    {!item.read && <span className="absolute bottom-4 left-0 top-4 w-1 rounded-r-full bg-red-500" />}
                                    <div className="flex items-start gap-3.5">
                                        <span className={"relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 transition duration-200 group-hover:scale-105 " + meta.styles}><Icon size={19} />{!item.read && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-white bg-red-500" />}</span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className={"text-sm " + (item.read ? "font-semibold text-slate-800" : "font-bold text-slate-900")}>{item.title}</p>
                                                {!item.read && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-red-700">New</span>}
                                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-semibold text-slate-500">{meta.label}</span>
                                            </div>
                                            <p className="mt-1 text-sm leading-6 text-slate-600">{item.message}</p>
                                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                                <span className="inline-flex items-center gap-1"><Clock3 size={12} />{timeAgo(item.createdAt) || "Time not available"}</span>
                                                {item.createdAt && <span title={formatDateTime(item.createdAt)}>{formatDateTime(item.createdAt)}</span>}
                                                {item.grievanceId && <span className="font-semibold text-sage">Grievance #{item.grievanceId}</span>}
                                            </div>
                                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                                {grievanceUrl && <Link to={grievanceUrl} onClick={() => { if (!item.read) markRead(item.id); }} className="inline-flex items-center gap-1.5 rounded-lg bg-sage-light/15 px-3 py-2 text-xs font-bold text-sage transition hover:bg-sage-light/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-95">Open grievance <ArrowUpRight size={13} /></Link>}
                                                {!item.read && <button type="button" onClick={() => markRead(item.id)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-white hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-95"><Check size={13} /> Mark as read</button>}
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {notifications.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-beige/70 bg-slate-50/60 px-4 py-3.5 sm:px-5"><p className="text-[11px] text-slate-500">Notifications refresh automatically while this page is open.</p><button type="button" onClick={refreshNotifications} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-sage transition hover:bg-sage-light/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"><RefreshCw size={13} /> Refresh inbox</button></div>}
            </section>

            <div className="flex items-start gap-3 rounded-2xl border border-sage/15 bg-sage-light/10 p-4">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-sage" />
                <p className="text-xs leading-5 text-slate-600">These updates are linked to your GrievSathi account. Open a grievance to see its full progress, department information and resolution evidence.</p>
            </div>
        </div>
    );
}
