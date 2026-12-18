import { useMemo } from "react";
import { PlusCircle } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Button from "../../components/common/Button";
import GrievanceListPanel from "../../components/grievance/GrievanceListPanel";
import useGrievanceData from "../../hooks/useGrievanceData";
import { useAuth } from "../../context/AuthContext";

function MyGrievances() {
    const { user } = useAuth();
    const { grievances, categories, loading, error, reload } = useGrievanceData();

    const mine = useMemo(
        () => grievances.filter((g) => g.citizen_id === user.backendCitizenId),
        [grievances, user.backendCitizenId]
    );

    return (
        <>
            <PageHeader
                title="My Grievances"
                subtitle="Search, filter and open any grievance you have submitted."
                actions={
                    <Button to="/citizen/submit" icon={PlusCircle}>
                        New Grievance
                    </Button>
                }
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
