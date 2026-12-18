import { useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, Save } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DemoBadge from "../../components/common/DemoBadge";
import Notice from "../../components/common/Notice";
import { Select, Textarea } from "../../components/common/FormFields";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { PriorityBadge, StatusBadge } from "../../components/common/StatusBadge";
import StatusTimeline from "../../components/grievance/StatusTimeline";
import useGrievance from "../../hooks/useGrievance";
import { useAuth } from "../../context/AuthContext";
import { saveStatusUpdate } from "../../services/mock/demoStatusService";
import { OFFICER_STATUS_OPTIONS, getStatusMeta } from "../../utils/status";
import { formatGrievanceId, parseGrievanceId } from "../../utils/format";

function UpdateForm({ grievance }) {
    const { user } = useAuth();
    const [status, setStatus] = useState(grievance.statusKey);
    const [remarks, setRemarks] = useState("");
    const [resolution, setResolution] = useState(grievance.resolution || "");
    const [errors, setErrors] = useState({});
    const [saved, setSaved] = useState(false);

    const needsResolution = status === "resolved";
    const needsRemarks = status === "rejected";

    const handleSubmit = (e) => {
        e.preventDefault();
        const next = {};
        if (needsResolution && resolution.trim().length < 10) next.resolution = "Describe the resolution (at least 10 characters).";
        if (needsRemarks && remarks.trim().length < 5) next.remarks = "Give a reason for rejecting this grievance.";
        setErrors(next);
        if (Object.keys(next).length) return;

        saveStatusUpdate(grievance.id, {
            status,
            remarks: remarks.trim(),
            resolution: needsResolution ? resolution.trim() : undefined,
            actor: user.fullName,
        });
        setSaved(true);
        setRemarks("");
    };

    return (
        <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2" title="Update Status" action={<DemoBadge label="Saved in this browser only" title="No status-update endpoint exists on the backend yet" />}>
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                    <Notice tone="warn">
                        The backend has no endpoint to update a grievance, so this change is stored locally for
                        demonstration and is not written to the database.
                    </Notice>

                    <Select
                        label="New status"
                        value={status}
                        onChange={(e) => {
                            setStatus(e.target.value);
                            setSaved(false);
                        }}
                        options={OFFICER_STATUS_OPTIONS.map((s) => ({ value: s, label: getStatusMeta(s).label }))}
                    />

                    {needsResolution && (
                        <Textarea
                            label="Resolution details"
                            required
                            rows={4}
                            value={resolution}
                            onChange={(e) => setResolution(e.target.value)}
                            placeholder="What action resolved this grievance?"
                            error={errors.resolution}
                        />
                    )}

                    <Textarea
                        label={needsRemarks ? "Reason for rejection" : "Remarks (optional)"}
                        required={needsRemarks}
                        rows={3}
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="Add a note for the audit trail"
                        error={errors.remarks}
                    />

                    {saved && (
                        <Notice tone="success">
                            Status updated to {getStatusMeta(status).label} (local demo update).{" "}
                            <Button to={`/officer/grievances/${grievance.id}`} variant="ghost" size="sm" className="!px-1 underline">
                                View grievance
                            </Button>
                        </Notice>
                    )}

                    <div className="flex justify-end gap-3 border-t border-beige pt-5">
                        <Button to={`/officer/grievances/${grievance.id}`} variant="secondary">Cancel</Button>
                        <Button type="submit" icon={Save}>Save status</Button>
                    </div>
                </form>
            </Card>

            <div className="space-y-6">
                <Card title="Grievance Summary">
                    <p className="text-xs font-semibold text-sage">{formatGrievanceId(grievance.id)}</p>
                    <p className="mt-1 text-sm font-semibold">{grievance.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{grievance.categoryName} · {grievance.departmentName}</p>
                    <div className="mt-3 flex gap-2">
                        <StatusBadge status={grievance.status} />
                        <PriorityBadge priority={grievance.priority} />
                    </div>
                </Card>
                <Card title="Current Progress">
                    <StatusTimeline status={grievance.status} history={grievance.overrideHistory} />
                </Card>
            </div>
        </div>
    );
}

function UpdateStatus() {
    const { id: rawId } = useParams();
    const id = parseGrievanceId(rawId);
    const { grievance, loading, error, notFound } = useGrievance(id);

    return (
        <>
            <Button to={`/officer/grievances/${rawId}`} variant="ghost" size="sm" icon={ArrowLeft} className="mb-4 -ml-3">
                Back to grievance
            </Button>
            <PageHeader title="Update Grievance Status" subtitle="Move the grievance forward and keep the citizen informed." />
            {id == null ? (
                <EmptyState title="Invalid grievance ID" />
            ) : loading ? (
                <LoadingState />
            ) : notFound ? (
                <EmptyState title="Grievance not found" message={`No grievance with ID #${id} exists.`} />
            ) : error ? (
                <ErrorState message={error} />
            ) : (
                // key resets form state if the grievance changes
                <UpdateForm key={grievance.id} grievance={grievance} />
            )}
        </>
    );
}

export default UpdateStatus;
