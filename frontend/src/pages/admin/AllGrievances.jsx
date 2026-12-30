import PageHeader from "../../components/common/PageHeader";
import GrievanceListPanel from "../../components/grievance/GrievanceListPanel";
import useGrievanceData from "../../hooks/useGrievanceData";

function AllGrievances() {
    const { grievances, categories, loading, error, reload } = useGrievanceData();

    return (
        <>
            <PageHeader title="All Grievances" subtitle="Monitor every grievance across departments." />
            <GrievanceListPanel
                grievances={grievances}
                categories={categories}
                loading={loading}
                error={error}
                onRetry={reload}
                basePath="/admin/grievances"
                showDepartment
                showPriority
                compactCards
                emptyMessage="No grievances have been submitted yet."
            />
        </>
    );
}

export default AllGrievances;
