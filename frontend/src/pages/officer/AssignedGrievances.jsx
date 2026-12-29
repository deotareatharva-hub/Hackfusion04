import { useMemo, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import GrievanceListPanel from "../../components/grievance/GrievanceListPanel";
import QueueScopeNotice from "../../components/grievance/QueueScopeNotice";
import useOfficerQueue from "../../hooks/useOfficerQueue";
import IncidentOverview from "../../components/incident/IncidentOverview";
import GrievanceMap from "../../components/incident/GrievanceMap";
import { useLocale } from "../../context/LocaleContext";

function AssignedGrievances() {
    const { t } = useLocale();
    const { queue, categories, loading, error, reload, ...scope } = useOfficerQueue();
    const [incidents, setIncidents] = useState([]);
    const groupedGrievanceIds = useMemo(
        () => new Set(incidents.flatMap((incident) => (incident.grievances || []).map((item) => item.id))),
        [incidents]
    );
    const standaloneQueue = useMemo(
        () => queue.filter((grievance) => !groupedGrievanceIds.has(grievance.id)),
        [queue, groupedGrievanceIds]
    );

    return (
        <>
            <PageHeader title={t("Assigned Work")} subtitle={t("Review shared incidents once, while keeping each citizen grievance reference available for individual updates.")} />
            <GrievanceMap scope="officer" grievancePath="/officer/grievances" />
            <IncidentOverview scope="officer" linkBasePath="/officer/grievances" onIncidentsLoaded={setIncidents} />
            <QueueScopeNotice department={scope.department} scoped={scope.scoped} allDepartments={scope.allDepartments} setAllDepartments={scope.setAllDepartments} />
            <GrievanceListPanel
                grievances={standaloneQueue}
                categories={categories}
                loading={loading}
                error={error}
                onRetry={reload}
                basePath="/officer/grievances"
                showPriority
                emptyMessage={t("No standalone grievances are waiting in your queue. Shared incidents are shown above.")}
            />
        </>
    );
}

export default AssignedGrievances;
