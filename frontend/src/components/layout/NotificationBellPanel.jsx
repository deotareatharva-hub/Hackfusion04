import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
    AlertTriangle, ArrowUpRight, Bell, Check, CheckCheck, CheckCircle2,
    Clock3, Inbox, Info, X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";
import { timeAgo } from "../../utils/format";

const NOTIFICATION_HOME = {
    citizen: "/citizen/notifications",
    department_admin: "/department-admin/notifications",
    officer: "/officer/notifications",
    system_admin: "/admin/notifications",
};

function presentationFor(item) {
    const text = `${item.type || ""} ${item.title || ""} ${item.message || ""}`.toLowerCase();
    if (
        item.type === "sla"
        || /overdue|critical|urgent|failed|failure|rejected|escalat|immediate danger|action required/.test(text)
    ) {
        return {
            label: "Needs attention",
            icon: AlertTriangle,
            card: "border-red-200 bg-red-50/80",
            iconBox: "bg-red-100 text-red-700",
            badge: "bg-red-100 text-red-800",
            accent: "bg-red-500",
        };
    }
    if (
        item.type === "resolution"
        || item.type === "assignment"
        || /resolved|approved|assigned|success|submitted|received|confirmed|completed/.test(text)
    ) {
        return {
            label: "Update",
            icon: CheckCircle2,
            card: "border-emerald-200 bg-emerald-50/80",
            iconBox: "bg-emerald-100 text-emerald-700",
            badge: "bg-emerald-100 text-emerald-800",
            accent: "bg-emerald-500",
        };
    }
    if (item.type === "review" || /pending|awaiting|review|deadline|approval/.test(text)) {
        return {
            label: "Pending",
            icon: Clock3,
            card: "border-amber-200 bg-amber-50/80",
            iconBox: "bg-amber-100 text-amber-700",
            badge: "bg-amber-100 text-amber-800",
            accent: "bg-amber-500",
        };
    }
    return {
        label: "Information",
        icon: Info,
        card: "border-blue-200 bg-blue-50/80",
        iconBox: "bg-blue-100 text-blue-700",
        badge: "bg-blue-100 text-blue-800",
        accent: "bg-blue-500",
    };
}

function grievancePath(role, grievanceId) {
    if (!grievanceId) return "";
    if (role === "citizen") return `/citizen/grievances/${grievanceId}`;
    if (role === "department_admin") return `/department-admin/grievances/${grievanceId}`;
    if (role === "officer") return `/officer/grievances/${grievanceId}`;
    return `/admin/grievances/${grievanceId}`;
}

export default function NotificationBellPanel({ open, onClose }) {
    const { user } = useAuth();
    const {
        notifications,
        unreadCount,
        markRead,
        markAllRead,
        refreshNotifications,
        error,
    } = useNotifications();

    useEffect(() => {
        if (!open) return undefined;
        const handleKeyDown = (event) => {
            if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [open, onClose]);

    if (!open) return null;

    const recent = [...notifications]
        .sort((left, right) => Number(left.read) - Number(right.read)
            || new Date(right.createdAt || 0) - new Date(left.createdAt || 0))
        .slice(0, 6);
    const allNotificationsUrl = NOTIFICATION_HOME[user?.role] || "/";

    return (
        <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-[3px] sm:p-6"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="notification-dialog-title"
                className="ui-dialog-enter flex max-h-[min(84vh,760px)] w-full max-w-3xl flex-col overflow-hidden rounded-[1.5rem] border border-white/70 bg-[#fffdfa] shadow-2xl shadow-slate-950/25"
            >
                <div className="flex items-start justify-between gap-4 border-b border-beige/70 bg-white px-5 py-5 sm:px-7">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-light/20 text-sage">
                                <Bell size={20} />
                            </span>
                            <h2 id="notification-dialog-title" className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                                Notifications
                            </h2>
                            <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">
                                {unreadCount} unread
                            </span>
                        </div>
                        <p className="mt-2 text-sm text-slate-500">
                            Important updates and actions for your GrievSathi workspace.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close notifications"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                    >
                        <X size={19} />
                    </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-beige/60 bg-[#fffdfa] px-5 py-3 sm:px-7">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                        <Inbox size={15} />
                        {notifications.length} total notifications
                    </div>
                    <button
                        type="button"
                        onClick={markAllRead}
                        disabled={!unreadCount}
                        className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                        <CheckCheck size={14} />
                        Mark all as read
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
                    {error && (
                        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                            {error}
                        </div>
                    )}
                    {recent.length === 0 ? (
                        <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center">
                            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sage-light/15 text-sage">
                                <Bell size={25} />
                            </span>
                            <h3 className="mt-4 text-base font-bold text-slate-900">You're all caught up</h3>
                            <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">
                                New grievance updates, assignments and important alerts will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {recent.map((item) => {
                                const meta = presentationFor(item);
                                const Icon = meta.icon;
                                const destination = grievancePath(user?.role, item.grievanceId);
                                return (
                                    <article
                                        key={item.id}
                                        className={`relative overflow-hidden rounded-xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md sm:p-4 ${meta.card}`}
                                    >
                                        <span className={`absolute inset-y-0 left-0 w-1 ${meta.accent}`} />
                                        <div className="flex items-start gap-3 pl-1">
                                            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${meta.iconBox}`}>
                                                <Icon size={20} />
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h3 className={`text-sm font-bold ${item.read ? "text-slate-800" : "text-slate-950"}`}>
                                                        {item.title}
                                                    </h3>
                                                    {!item.read && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-red-700">New</span>}
                                                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${meta.badge}`}>
                                                        {meta.label}
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-sm leading-6 text-slate-600">{item.message}</p>
                                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                                                    <span>{timeAgo(item.createdAt) || "Just now"}</span>
                                                    {item.grievanceId && <span className="font-semibold">Grievance #{item.grievanceId}</span>}
                                                </div>
                                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                                    {destination && (
                                                        <Link
                                                            to={destination}
                                                            onClick={() => {
                                                                if (!item.read) markRead(item.id);
                                                                onClose();
                                                            }}
                                                            className="inline-flex items-center gap-1.5 rounded-lg bg-white/85 px-3 py-2 text-xs font-bold text-slate-700 shadow-sm ring-1 ring-black/5 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                                                        >
                                                            Open grievance <ArrowUpRight size={13} />
                                                        </Link>
                                                    )}
                                                    {!item.read && (
                                                        <button
                                                            type="button"
                                                            onClick={() => markRead(item.id)}
                                                            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                                                        >
                                                            <Check size={13} /> Mark as read
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-beige/70 bg-white px-5 py-4 sm:px-7">
                    <p className="text-[11px] text-slate-500">Inbox refreshes automatically every 20 seconds.</p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={refreshNotifications}
                            className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                        >
                            Refresh
                        </button>
                        <Link
                            to={allNotificationsUrl}
                            onClick={onClose}
                            className="inline-flex items-center gap-2 rounded-lg bg-sage px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#667b62] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2"
                        >
                            View all notifications <ArrowUpRight size={14} />
                        </Link>
                    </div>
                </div>
            </section>
        </div>
    );
}
