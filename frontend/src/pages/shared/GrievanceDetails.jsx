import { useParams } from "react-router-dom";
import { ArrowLeft, Pencil, CheckCircle2 } from "lucide-react";
import Button from "../../components/common/Button";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import GrievanceDetailView from "../../components/grievance/GrievanceDetailView";
import { useAuth } from "../../context/AuthContext";
import useGrievance from "../../hooks/useGrievance";
import { parseGrievanceId } from "../../utils/format";

const BACK = {
    citizen: { to: "/citizen/grievances", label: "Back to My Grievances" },
    officer: { to: "/officer/grievances", label: "Back to Assigned Grievances" },
    admin: { to: "/admin/grievances", label: "Back to All Grievances" },
};

// One details page for all three roles (route differs per role, view adapts).
function GrievanceDetails() {
    const { id: rawId } = useParams();
    const { user } = useAuth();
    const id = parseGrievanceId(rawId);
    const { grievance, loading, error, notFound } = useGrievance(id);
    const back = BACK[user.role];

    const backButton = (
        <Button to={back.to} variant="ghost" size="sm" icon={ArrowLeft} className="mb-4 -ml-3">
            {back.label}
        </Button>
    );

    if (id == null) {
        return (
            <>
                {backButton}
                <EmptyState title="Invalid grievance ID" message="The grievance ID in the address must be a number." />
            </>
        );
    }
    if (loading) return <LoadingState message="Loading grievance…" />;
    if (notFound) {
        return (
            <>
                {backButton}
                <EmptyState title="Grievance not found" message={`No grievance with ID #${id} exists.`} />
            </>
        );
    }
    if (error) return <ErrorState message={error} onRetry={() => window.location.reload()} />;

    // Citizens may only open their own grievances.
    if (user.role === "citizen" && grievance.citizen_id !== user.backendCitizenId) {
        return (
            <>
                {backButton}
                <EmptyState title="Not available" message="This grievance is not associated with your account." />
            </>
        );
    }

    const actions =
        user.role === "officer" ? (
            <>
                <Button to={`/officer/grievances/${id}/update`} icon={Pencil}>
                    Update Status
                </Button>
                <Button to="/officer/resolutions" variant="secondary" icon={CheckCircle2}>
                    Resolution Management
                </Button>
            </>
        ) : null;

    return (
        <>
            {backButton}
            <GrievanceDetailView grievance={grievance} role={user.role} actions={actions} />
        </>
    );
}

export default GrievanceDetails;
