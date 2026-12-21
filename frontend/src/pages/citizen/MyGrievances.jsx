import { PlusCircle } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import GrievanceListPanel from "../../components/grievance/GrievanceListPanel";
import useGrievanceData from "../../hooks/useGrievanceData";

function MyGrievances() {
    const { grievances, categories, loading, error, reload } = useGrievanceData();
    // The API scopes this list to grievances submitted or supported by this citizen.
    const mine = grievances;

    return (
        <>
            <PageHeader
                title="My Grievances"
                subtitle="Search, filter and open any grievance you have submitted."
                actions={<Button to="/citizen/submit" icon={PlusCircle}>New Grievance</Button>}
            />
            <GrievanceListPanel
                grievances={mine}
                categories={categories}
                loading={loading}
                error={error}
                onRetry={reload}
                basePath="/citizen/grievances"
                emptyMessage="You haven't submitted any grievances yet."
                emptyAction={<Button to="/citizen/submit">Submit a Grievance</Button>}
            />
        </>
    );
}

export default MyGrievances;
