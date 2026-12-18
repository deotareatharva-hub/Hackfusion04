import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import { Input } from "../../components/common/FormFields";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import GrievanceDetailView from "../../components/grievance/GrievanceDetailView";
import useGrievance from "../../hooks/useGrievance";
import { useAuth } from "../../context/AuthContext";
import { parseGrievanceId } from "../../utils/format";

function TrackGrievance() {
    const { user } = useAuth();
    const [params, setParams] = useSearchParams();
    const queryId = params.get("id");
    const id = parseGrievanceId(queryId);

    const [input, setInput] = useState(queryId || "");
    const [inputError, setInputError] = useState("");

    // The URL (?id=) is the source of truth so results are linkable.
    const { grievance, loading, error, notFound } = useGrievance(id);

    const handleSearch = (e) => {
        e.preventDefault();
        if (parseGrievanceId(input) == null) {
            setInputError("Enter a numeric grievance ID, for example 12 or #12.");
            return;
        }
        setInputError("");
        setParams({ id: String(parseGrievanceId(input)) });
    };

    const notMine = grievance && grievance.citizen_id !== user.backendCitizenId;

    return (
        <>
            <PageHeader
                title="Track Grievance"
                subtitle="Enter your Grievance ID to see its status, department and progress."
            />

            <Card className="mb-6">
                <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
                    <div className="flex-1">
                        <Input
                            icon={Search}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Grievance ID, e.g. 12"
                            aria-label="Grievance ID"
                            error={inputError}
                        />
                    </div>
                    <Button type="submit" icon={Search} loading={loading} className="sm:py-3">
                        Track
                    </Button>
                </form>
            </Card>

            {queryId && id == null && (
                <EmptyState title="Invalid grievance ID" message="Use the numeric ID shown when you submitted the grievance." />
            )}
            {loading && <LoadingState message="Finding your grievance…" />}
            {!loading && notFound && (
                <EmptyState title="Grievance not found" message={`No grievance with ID #${id} exists. Check the ID and try again.`} />
            )}
            {!loading && error && !notFound && <ErrorState message={error} />}
            {!loading && notMine && (
                <EmptyState title="Not available" message="This grievance is not associated with your account." />
            )}
            {!loading && grievance && !notMine && (
                <GrievanceDetailView grievance={grievance} role="citizen" compact />
            )}
            {!queryId && (
                <EmptyState
                    icon={Search}
                    title="Search for a grievance"
                    message="Your latest status, department details and timeline will appear here."
                />
            )}
        </>
    );
}

export default TrackGrievance;
