import { useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, Pencil, CheckCircle2 } from "lucide-react";
import Button from "../../components/common/Button";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import GrievanceDetailView from "../../components/grievance/GrievanceDetailView";
import CitizenGrievanceDetailView from "../../components/grievance/CitizenGrievanceDetailView";
import PolicyPanel from "../../components/grievance/PolicyPanel";
import ResolutionReviewPanel from "../../components/grievance/ResolutionReviewPanel";
import { useAuth } from "../../context/AuthContext";
import useGrievance from "../../hooks/useGrievance";
import { parseGrievanceId } from "../../utils/format";

const BACK = {
    citizen: { to: "/citizen/grievances", label: "Back to My Grievances" },
    officer: { to: "/officer/grievances", label: "Back to Assigned Grievances" },
    department_admin: { to: "/department-admin", label: "Back to department queue" },
    system_admin: { to: "/admin/grievances", label: "Back to All Grievances" },
};

function GrievanceDetails() {
    const { id: rawId } = useParams();
    const { user } = useAuth();
    const [resolutionConfirmed, setResolutionConfirmed] = useState(false);
    const id = parseGrievanceId(rawId);
    const { grievance, loading, error, notFound } = useGrievance(id);
    const back = BACK[user.role] || BACK.citizen;

    const backButton = (
        <Button to={back.to} variant="ghost" size="sm" icon={ArrowLeft} className="mb-4 -ml-3">
            {back.label}
        </Button>
    );

    if (id == null) {
        return <>{backButton}<EmptyState title="Invalid grievance ID" message="The grievance ID in the address must be a number." /></>;
    }
    if (loading) return <LoadingState message="Loading grievance…" />;
    if (notFound) {
        return <>{backButton}<EmptyState title="Grievance not found" message={`No grievance with ID #${id} exists.`} /></>;
    }
    if (error) return <ErrorState message={error} onRetry={() => window.location.reload()} />;

    const displayGrievance = resolutionConfirmed ? { ...grievance, status: "resolved" } : grievance;
    const actions = user.role === "officer" ? (
        <>
            <Button to={`/officer/grievances/${id}/update`} icon={Pencil}>Open resolution task</Button>
            <Button to="/officer/resolutions" variant="secondary" icon={CheckCircle2}>Resolution Management</Button>
        </>
    ) : null;

    if (user.role === "citizen") {
        return (
            <>
                {backButton}
                <div className="mb-6"><PolicyPanel grievanceId={id} /></div>
                <CitizenGrievanceDetailView grievance={displayGrievance} />
                <div className="mt-6">
                    <ResolutionReviewPanel grievanceId={id} role="citizen" onConfirmed={() => setResolutionConfirmed(true)} />
                </div>
            </>
        );
    }

    return (
        <>
            {backButton}
            <div className="mb-6"><PolicyPanel grievanceId={id} /></div>
            <GrievanceDetailView grievance={displayGrievance} role={user.role} actions={actions} />
            {user.role === "department_admin" && (
                <div className="mt-6">
                    <ResolutionReviewPanel grievanceId={id} role={user.role} />
                </div>
            )}
        </>
    );
}

export default GrievanceDetails;
