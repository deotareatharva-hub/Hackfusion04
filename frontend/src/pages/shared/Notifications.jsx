import { useState } from "react";
import { Bell, CheckCheck, ClipboardCheck, RefreshCw, Timer, UserCheck } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DemoBadge from "../../components/common/DemoBadge";
import Notice from "../../components/common/Notice";
import { EmptyState } from "../../components/common/States";
import { useNotifications } from "../../context/NotificationContext";
import { timeAgo } from "../../utils/format";

const TYPES = {
    status: { label: "Status updates", icon: RefreshCw },
    assignment: { label: "Assignments", icon: UserCheck },
    resolution: { label: "Resolutions", icon: ClipboardCheck },
    sla: { label: "SLA alerts", icon: Timer },
};

function Notifications() {
    const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
    const [filter, setFilter] = useState("all");

    const shown = filter === "all" ? notifications : notifications.filter((n) => n.type === filter);

    return (
        <>
            <PageHeader
                title="Notifications"
                subtitle={unreadCount ? `${unreadCount} unread` : "You're all caught up."}
                badge={<DemoBadge label="Sample notifications" title="No notifications endpoint exists on the backend yet" />}
                actions={
                    <Button variant="secondary" icon={CheckCheck} onClick={markAllRead} disabled={!unreadCount}>
                        Mark all as read
                    </Button>
                }
            />
            <Notice tone="info" className="mb-6">
                Real notifications need a backend endpoint. These samples show how status, assignment, resolution
                and SLA alerts will appear.
            </Notice>

            <div className="mb-4 flex flex-wrap gap-2">
                {[["all", "All"], ...Object.entries(TYPES).map(([k, v]) => [k, v.label])].map(([key, label]) => (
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
                    <EmptyState icon={Bell} title="No notifications" message="Nothing in this category." />
                ) : (
                    <ul className="divide-y divide-beige/60">
                        {shown.map((n) => {
                            const Icon = TYPES[n.type].icon;
                            return (
                                <li key={n.id} className={`flex items-start gap-4 px-5 py-4 sm:px-6 ${n.read ? "" : "bg-sage-light/10"}`}>
                                    <div className={`rounded-xl p-2.5 ${n.type === "sla" ? "bg-red-50 text-red-600" : "bg-sage-light/30 text-sage"}`}>
                                        <Icon size={18} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-semibold text-slate-800">{n.title}</p>
                                            {!n.read && <span className="h-2 w-2 rounded-full bg-red-500" aria-label="Unread" />}
                                        </div>
                                        <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
                                        <p className="mt-1 text-xs text-slate-400">{timeAgo(n.createdAt)}</p>
                                    </div>
                                    {!n.read && (
                                        <Button size="sm" variant="ghost" onClick={() => markRead(n.id)}>
                                            Mark read
                                        </Button>
                                    )}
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
