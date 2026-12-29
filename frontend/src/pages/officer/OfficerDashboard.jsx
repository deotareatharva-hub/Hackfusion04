import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, Clock, Flame, Timer } from "lucide-react";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { PriorityBadge, StatusBadge } from "../../components/common/StatusBadge";
import StatCard from "../../components/dashboard/StatCard";
import OfficerAvailabilityCard from "../../components/dashboard/OfficerAvailabilityCard";
import OfficerPerformancePanel from "../../components/dashboard/OfficerPerformancePanel";
import useOfficerQueue from "../../hooks/useOfficerQueue";
import { useAuth } from "../../context/AuthContext";
import { getSlaInfo } from "../../utils/sla";
import { getStatusMeta, normalizePriority } from "../../utils/status";
import { formatGrievanceId } from "../../utils/format";
import IncidentOverview from "../../components/incident/IncidentOverview";
import GrievanceMap from "../../components/incident/GrievanceMap";
import { useLocale } from "../../context/LocaleContext";

function OfficerDashboard() {
    const { user } = useAuth();
    const { t } = useLocale();
    const { queue, loading, error, reload } = useOfficerQueue();
    const [incidents, setIncidents] = useState([]);

    const groupedGrievanceIds = useMemo(
        () => new Set(incidents.flatMap((incident) => (incident.grievances || []).map((item) => item.id))),
        [incidents]
    );
    const standaloneQueue = useMemo(
        () => queue.filter((grievance) => !groupedGrievanceIds.has(grievance.id)),
        [queue, groupedGrievanceIds]
    );
    const open = useMemo(
        () => standaloneQueue.filter((g) => ["pending", "in_progress"].includes(getStatusMeta(g.status).group)),
        [standaloneQueue]
    );
    const pending = useMemo(
        () => standaloneQueue.filter((g) => getStatusMeta(g.status).group === "pending"),
        [standaloneQueue]
    );
    const highPriority = useMemo(
        () => open.filter((g) => normalizePriority(g.priority) === "high"),
        [open]
    );
    const slaRows = useMemo(() => open.map((g) => ({ g, sla: getSlaInfo(g) })), [open]);
    const slaTracked = slaRows.some((row) => row.sla.available);
    const slaWarnings = slaRows.filter((row) => row.sla.available && ["breached", "at_risk"].includes(row.sla.state));

    return (
        <div className="space-y-6">
            <div>
                <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">{t("Welcome")}, {user.fullName}</h1><Button to="/officer/tasks" variant="secondary" size="sm">{t("Department tasks")}</Button></div>
                <p className="mt-1 text-sm text-slate-500">{t("Here is what needs your attention.")}</p>
            </div>

            <OfficerAvailabilityCard />
            <GrievanceMap scope="officer" grievancePath="/officer/grievances" />
            <OfficerPerformancePanel personal />
            <IncidentOverview scope="officer" linkBasePath="/officer/grievances" onIncidentsLoaded={setIncidents} />

            {error ? (
                <Card><ErrorState message={error} onRetry={reload} /></Card>
            ) : loading ? (
                <LoadingState message={t("Loading your queue…")} />
            ) : (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <StatCard title={t("Assigned Grievances")} value={queue.length} detail={t("In your queue")} icon={ClipboardList} />
                        <StatCard title={t("Pending")} value={pending.length} detail={t("Awaiting action")} icon={Clock} tone="amber" />
                        <StatCard title={t("High Priority")} value={highPriority.length} detail={t("Open and high priority")} icon={Flame} tone="red" />
                        <StatCard title={t("SLA Warnings")} value={slaTracked ? slaWarnings.length : "—"} detail={slaTracked ? t("Breached or due within a day") : t("SLA dates unavailable")} icon={Timer} tone="red" />
                    </div>

                    <div className="grid gap-6 lg:grid-cols-5">
                        <Card
                            className="lg:col-span-3"
                            title={t("High-priority grievances")}
                            subtitle={t("Open high-priority reports not grouped into a shared incident.")}
                            action={<Button to="/officer/grievances" variant="ghost" size="sm">{t("View queue")}</Button>}
                        >
                            {highPriority.length === 0 ? (
                                <EmptyState title={t("No high-priority standalone items")} message={t("No ungrouped high-priority report is waiting in your queue.")} />
                            ) : (
                                <ul className="divide-y divide-beige/60">
                                    {highPriority.slice(0, 6).map((g) => (
                                        <li key={g.id}>
                                            <Link to={`/officer/grievances/${g.id}`} className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition hover:bg-cream/70">
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-semibold">{g.title}</p>
                                                    <p className="mt-0.5 text-xs text-slate-500">{formatGrievanceId(g.id)} · {g.categoryName}</p>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-2">
                                                    <PriorityBadge priority={g.priority} />
                                                    <StatusBadge status={g.status} />
                                                </div>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>

                        <Card className="lg:col-span-2" title={t("SLA breach warnings")} icon={Timer}>
                            {!slaTracked ? (
                                <Notice tone="warn">{t("SLA countdowns are unavailable because the required dates were not returned by the grievance service.")}</Notice>
                            ) : slaWarnings.length === 0 ? (
                                <p className="py-4 text-center text-sm text-slate-500">{t("No SLA risks right now.")}</p>
                            ) : (
                                <ul className="space-y-3">
                                    {slaWarnings.slice(0, 5).map(({ g, sla }) => (
                                        <li key={g.id}>
                                            <Link to={`/officer/grievances/${g.id}`} className="block rounded-lg px-2 py-1.5 hover:bg-cream/70">
                                                <p className="truncate text-sm font-semibold">{g.title}</p>
                                                <p className={`text-xs ${sla.state === "breached" ? "text-red-600" : "text-amber-600"}`}>
                                                    {sla.state === "breached" ? t("SLA breached") : t("Due within a day")}
                                                </p>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>
                    </div>
                </>
            )}
        </div>
    );
}

export default OfficerDashboard;
