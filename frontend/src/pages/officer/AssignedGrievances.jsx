import PageHeader from "../../components/common/PageHeader";
import GrievanceListPanel from "../../components/grievance/GrievanceListPanel";
import QueueScopeNotice from "../../components/grievance/QueueScopeNotice";
import useOfficerQueue from "../../hooks/useOfficerQueue";

function AssignedGrievances() {
    const { queue, categories, loading, error, reload, ...scope } = useOfficerQueue();

    return (
        <>
            <PageHeader title="Assigned Grievances" subtitle="Review, open and process the grievances in your queue." />
            <QueueScopeNotice department={scope.department} scoped={scope.scoped} allDepartments={scope.allDepartments} setAllDepartments={scope.setAllDepartments} />
            <GrievanceListPanel
                grievances={queue}
                categories={categories}
                loading={loading}
                error={error}
                onRetry={reload}
                basePath="/officer/grievances"
                showPriority
                emptyMessage="No grievances are routed to your queue yet."
            />
        </>
    );
}

export default AssignedGrievances;
