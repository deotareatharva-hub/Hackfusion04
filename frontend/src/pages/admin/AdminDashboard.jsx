import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Users, FileText, CheckCircle2, Clock } from "lucide-react";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { ErrorState } from "../../components/common/States";
import { StatusBadge } from "../../components/common/StatusBadge";
import StatCard from "../../components/dashboard/StatCard";
import useGrievanceData from "../../hooks/useGrievanceData";
import api from "../../services/api";
import { countByGroup } from "../../utils/status";
import { formatGrievanceId } from "../../utils/format";
import { useLocale } from "../../context/LocaleContext";

function AdminDashboard() {
    const { grievances, loading, error, reload } = useGrievanceData();
    const { t } = useLocale();
    const [totalUsers, setTotalUsers] = useState(null);
    const [usersError, setUsersError] = useState("");

    useEffect(() => {
        let cancelled = false;
        api.get("/api/admin/users")
            .then((response) => {
                if (cancelled) return;
                if (!Array.isArray(response.data)) {
                    throw new Error("The users endpoint returned an invalid response.");
                }
                setTotalUsers(response.data.length);
                setUsersError("");
            })
            .catch((err) => {
                if (cancelled) return;
                setTotalUsers(null);
                setUsersError(err.response?.data?.detail || err.message || "Unable to load user accounts.");
            });
        return () => { cancelled = true; };
    }, []);

    const counts = useMemo(() => countByGroup(grievances), [grievances]);

    if (error) return <Card><ErrorState message={error} onRetry={reload} /></Card>;
    if (loading) return <LoadingState message={t("Loading dashboard…")} />;

    return (
        <div className="space-y-6">
            <div>
                <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">{t("Administrator Dashboard")}</h1><Button to="/admin/coordination" variant="secondary" size="sm">{t("Department coordination")}</Button></div>
                <p className="mt-1 text-sm text-slate-500">
                    {t("A live overview of system accounts and grievance activity.")}
                </p>
            </div>

            {usersError && (
                <Notice tone="warn">
                    {t("User account totals are temporarily unavailable. Other grievance figures remain live.")}
                </Notice>
            )}

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard title={t("Total Users")} value={totalUsers ?? "—"} detail={totalUsers == null ? t("Unable to verify account total") : t("Registered accounts")} icon={Users} />
                <StatCard title={t("Total Grievances")} value={grievances.length} detail={t("Records returned by the backend")} icon={FileText} />
                <StatCard title={t("Resolved")} value={counts.resolved} detail={t("Recorded as resolved")} icon={CheckCircle2} />
                <StatCard title={t("Open Grievances")} value={counts.pending + counts.in_progress} detail={t("Awaiting action or in progress")} icon={Clock} tone="amber" />
            </div>

            <Card
                title={t("Recent grievances")}
                subtitle={t("Latest records returned by the grievance service.")}
                action={<Button to="/admin/grievances" variant="secondary" size="sm">{t("View all")}</Button>}
            >
                {grievances.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                        {t("No grievance records have been submitted yet.")}
                    </p>
                ) : (
                    <ul className="divide-y divide-beige/60">
                        {grievances.slice(0, 8).map((grievance) => (
                            <li key={grievance.id}>
                                <Link
                                    to={`/admin/grievances/${grievance.id}`}
                                    className="flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition hover:bg-cream/70"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-slate-800">{grievance.title}</p>
                                        <p className="mt-1 text-xs text-slate-500">
                                            {formatGrievanceId(grievance.id)} · {grievance.departmentName || t("Department not assigned")}
                                        </p>
                                    </div>
                                    <StatusBadge status={grievance.status} />
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>

            <div className="flex justify-end">
                <Button to="/admin/analytics" variant="ghost" size="sm">{t("Open analytics and reports")}</Button>
            </div>
        </div>
    );
}

export default AdminDashboard;
