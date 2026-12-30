import { useMemo } from "react";
import { Download } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { ErrorState } from "../../components/common/States";
import BarChart from "../../components/charts/BarChart";
import DonutChart from "../../components/charts/DonutChart";
import useGrievanceData from "../../hooks/useGrievanceData";
import { groupCount, grievancesToCsv } from "../../utils/grievance";
import { computeSlaSummary } from "../../utils/sla";
import { STATUS_GROUP_COLOR, STATUS_GROUP_LABEL, countByGroup, normalizePriority } from "../../utils/status";
import PredictiveInsightsPanel from "../../components/dashboard/PredictiveInsightsPanel";
import HotspotPreventionPanel from "../../components/dashboard/HotspotPreventionPanel";

function Analytics() {
    const { grievances, loading, error, reload } = useGrievanceData();

    const counts = useMemo(() => countByGroup(grievances), [grievances]);
    const byDepartment = useMemo(() => groupCount(grievances, (g) => g.departmentName), [grievances]);
    const byCategory = useMemo(() => groupCount(grievances, (g) => g.categoryName), [grievances]);
    const byPriority = useMemo(
        () => groupCount(grievances, (g) => normalizePriority(g.priority)).map((d) => ({ ...d, label: d.label[0].toUpperCase() + d.label.slice(1) })),
        [grievances]
    );
    const sla = useMemo(() => computeSlaSummary(grievances), [grievances]);
    const sensitive = grievances.filter((g) => g.is_sensitive).length;

    const exportCsv = () => {
        const blob = new Blob([grievancesToCsv(grievances)], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "grievsathi-grievances.csv";
        a.click();
        URL.revokeObjectURL(url);
    };

    if (error) return <Card><ErrorState message={error} onRetry={reload} /></Card>;
    if (loading) return <LoadingState message="Loading analytics…" />;

    return (
        <>
            <PageHeader
                title="Analytics & Reports"
                subtitle="Computed live from the grievances returned by the backend."
                actions={<Button icon={Download} variant="secondary" onClick={exportCsv} disabled={!grievances.length}>Export CSV</Button>}
            />

            <div className="mb-6">
                <PredictiveInsightsPanel scope="admin" />
                <HotspotPreventionPanel />
            </div>

            {grievances.length === 0 ? (
                <Notice tone="info">No grievances have been submitted yet, so there is nothing to chart.</Notice>
            ) : (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card title="Status Distribution">
                        <DonutChart
                            centerValue={grievances.length}
                            data={Object.keys(STATUS_GROUP_LABEL).map((k) => ({ label: STATUS_GROUP_LABEL[k], value: counts[k], color: STATUS_GROUP_COLOR[k] }))}
                        />
                    </Card>
                    <Card title="Priority Breakdown" subtitle={`${sensitive} sensitive grievance(s)`}>
                        <BarChart data={byPriority} color="#D9A441" />
                    </Card>
                    <Card title="By Department">
                        <BarChart data={byDepartment} />
                    </Card>
                    <Card title="By Category">
                        <BarChart data={byCategory} color="#A1BC98" />
                    </Card>
                    <Card className="lg:col-span-2" title="SLA Performance">
                        {sla.available ? (
                            <DonutChart
                                centerValue={sla.tracked}
                                centerLabel="Tracked"
                                data={[
                                    { label: "Met", value: sla.met, color: "#778872" },
                                    { label: "On track", value: sla.onTrack, color: "#A1BC98" },
                                    { label: "At risk", value: sla.atRisk, color: "#D9A441" },
                                    { label: "Breached", value: sla.breached, color: "#C46B5E" },
                                ]}
                            />
                        ) : (
                            <Notice tone="warn">
                                SLA performance needs submission timestamps (<code>created_at</code>), which the
                                grievance API does not return yet. Adding it to <code>GrievanceResponse</code> will
                                enable this chart automatically.
                            </Notice>
                        )}
                    </Card>
                </div>
            )}
        </>
    );
}

export default Analytics;
