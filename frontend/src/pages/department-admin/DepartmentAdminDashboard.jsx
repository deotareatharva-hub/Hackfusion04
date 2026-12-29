import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, Users, CheckCircle2, Clock3, ArrowRight, AlertTriangle, GitBranch } from "lucide-react";
import api from "../../services/api";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import { LoadingState } from "../../components/common/Loading";
import { ErrorState } from "../../components/common/States";
import StatCard from "../../components/dashboard/StatCard";
import { getErrorMessage } from "../../utils/errors";
import { useLocale } from "../../context/LocaleContext";

const SHORTCUTS = [
    { title: "Incoming Grievances", description: "Review new reports and assign them to officers.", to: "/department-admin/grievances", icon: ClipboardList },
    { title: "Officer Workload", description: "Check officer availability and active assignments.", to: "/department-admin/officers", icon: Users },
    { title: "Shared Incidents", description: "Coordinate reports linked to the same public issue.", to: "/department-admin/incidents", icon: AlertTriangle },
    { title: "AI & SLA Insights", description: "Review workload forecasts, priority signals and SLA risks.", to: "/department-admin/insights", icon: Clock3 },
    { title: "Resolution Approvals", description: "Verify officer evidence before citizen confirmation.", to: "/department-admin/approvals", icon: CheckCircle2 },
    { title: "Department Tasks", description: "Assign departmental work, transfer tasks and monitor dependencies.", to: "/department-admin/tasks", icon: GitBranch },
];

function DepartmentAdminDashboard() {
    const { t } = useLocale();
    const [summary, setSummary] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [grievanceResponse, officerResponse, incidentResponse] = await Promise.all([
                api.get("/api/grievances/"),
                api.get("/api/workflow/officers"),
                api.get("/api/incidents/"),
            ]);
            const rows = grievanceResponse.data || [];
            setSummary({
                incoming: rows.filter((g) => ["submitted", "assigned"].includes(g.status)).length,
                active: rows.filter((g) => g.status === "in_progress").length,
                approvals: rows.filter((g) => g.status === "awaiting_department").length,
                officers: (officerResponse.data || []).length,
                incidents: (incidentResponse.data || []).length,
            });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        reload();
        const interval = window.setInterval(reload, 30000);
        return () => window.clearInterval(interval);
    }, [reload]);

    return (
        <div className="space-y-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-sage">{t("Department workspace")}</p>
                    <h1 className="mt-1 text-2xl font-bold text-slate-800">{t("Department Dashboard")}</h1>
                    <p className="mt-2 text-sm text-slate-500">{t("A quick overview of your department. Open a dedicated workspace to manage each activity.")}</p>
                </div>
                <Button variant="secondary" onClick={reload} loading={loading}>{t("Refresh overview")}</Button>
            </div>

            {error && <ErrorState message={error} onRetry={reload} />}
            {loading && !summary ? <LoadingState message={t("Loading department overview…")} /> : summary && (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard title={t("Incoming queue")} value={summary.incoming} detail={t("Waiting for assignment")} icon={ClipboardList} tone="amber" />
                    <StatCard title={t("Work in progress")} value={summary.active} detail={t("Officer tasks underway")} icon={Clock3} />
                    <StatCard title={t("Pending approvals")} value={summary.approvals} detail={t("Completion reviews required")} icon={CheckCircle2} tone="amber" />
                    <StatCard title={t("Department officers")} value={summary.officers} detail={t("Registered officers")} icon={Users} />
                </div>
            )}

            <section>
                <div className="mb-4">
                    <h2 className="text-lg font-semibold text-slate-800">{t("Department workspaces")}</h2>
                    <p className="mt-1 text-sm text-slate-500">{t("Each activity has its own page to keep this dashboard focused.")}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {SHORTCUTS.map(({ title, description, to, icon: Icon }) => (
                        <Link key={to} to={to} className="group rounded-2xl border border-beige bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-sage/50 hover:shadow-md">
                            <div className="flex items-start justify-between gap-3">
                                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sage/10 text-sage"><Icon size={21} /></span>
                                <ArrowRight size={18} className="text-slate-400 transition group-hover:translate-x-1 group-hover:text-sage" />
                            </div>
                            <h3 className="mt-4 font-semibold text-slate-800">{t(title)}</h3>
                            <p className="mt-1 text-sm leading-6 text-slate-500">{t(description)}</p>
                        </Link>
                    ))}
                </div>
            </section>
        </div>
    );
}

export default DepartmentAdminDashboard;
