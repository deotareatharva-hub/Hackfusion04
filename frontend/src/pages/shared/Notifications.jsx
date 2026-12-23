import { useState } from "react";
import { Bell, CheckCheck, ClipboardCheck, RefreshCw, ShieldCheck, Timer, UserCheck } from "lucide-react";
import { Link } from "react-router-dom";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { EmptyState } from "../../components/common/States";
import { useNotifications } from "../../context/NotificationContext";
import { useAuth } from "../../context/AuthContext";
import { timeAgo } from "../../utils/format";
import CitizenNotificationsCentre from "../../components/citizen/CitizenNotificationsCentre";

const TYPES = {
    status: { label: "Status updates", icon: RefreshCw },
    assignment: { label: "Assignments", icon: UserCheck },
    resolution: { label: "Resolutions", icon: ClipboardCheck },
    review: { label: "Review updates", icon: ShieldCheck },
    sla: { label: "SLA alerts", icon: Timer },
};

function Notifications() {
    const { notifications, unreadCount, markRead, markAllRead, error } = useNotifications();
    const { user } = useAuth();
    const [filter, setFilter] = useState("all");
    const grievanceBase = user.role === "citizen" ? "/citizen/grievances" :
        user.role === "officer" ? "/officer/grievances" :
        user.role === "department_admin" ? "/department-admin" : "/admin/grievances";
    const shown = filter === "all" ? notifications : notifications.filter((item) => item.type === filter);

    if (user.role === "citizen") return <CitizenNotificationsCentre />;

    return (
        <>
            <PageHeader
                title="Notifications"
                subtitle={unreadCount ? `${unreadCount} unread` : "You're all caught up."}
                actions={<Button variant="secondary" icon={CheckCheck} onClick={markAllRead} disabled={!unreadCount}>Mark all as read</Button>}
            />
            {error && <Notice tone="error" className="mb-5">{error}</Notice>}
            <div className="mb-4 flex flex-wrap gap-2">
                {[[ "all", "All" ], ...Object.entries(TYPES).map(([key, value]) => [key, value.label])].map(([key, label]) => (
                    <button
                        key={key}
                        onClick={() => setFilter(key)}
                        className={`rounded-full px-4 py-2 text-xs font-semibold transition ${filter === key ? "bg-sage text-white" : "border border-beige bg-white text-slate-600 hover:border-sage hover:text-sage"}`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <Card padded={false}>
                {shown.length === 0 ? (
                    <EmptyState icon={Bell} title="No notifications" message="Updates about submissions, assignments and resolutions will appear here." />
                ) : (
                    <ul className="divide-y divide-beige/60">
                        {shown.map((item) => {
                            const meta = TYPES[item.type] || TYPES.status;
                            const Icon = meta.icon;
                            return (
                                <li key={item.id} className={`flex items-start gap-4 px-5 py-4 sm:px-6 ${item.read ? "" : "bg-sage-light/10"}`}>
                                    <div className="rounded-xl bg-sage-light/30 p-2.5 text-sage"><Icon size={18} /></div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-semibold text-slate-800">{item.title}</p>
                                            {!item.read && <span className="h-2 w-2 rounded-full bg-red-500" aria-label="Unread" />}
                                        </div>
                                        <p className="mt-0.5 text-sm text-slate-600">{item.message}</p>
                                        <p className="mt-1 text-xs text-slate-400">{timeAgo(item.createdAt)}</p>
                                        {item.grievanceId && (
                                            <Link
                                                to={user.role === "department_admin" ? grievanceBase : `${grievanceBase}/${item.grievanceId}`}
                                                className="mt-2 inline-block text-xs font-semibold text-sage hover:underline"
                                            >
                                                {user.role === "department_admin" ? "Open department queue" : `Open grievance #${item.grievanceId}`}
                                            </Link>
                                        )}
                                    </div>
                                    {!item.read && <Button size="sm" variant="ghost" onClick={() => markRead(item.id)}>Mark read</Button>}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Card>
        </>
    );
}

export default Notifications;
