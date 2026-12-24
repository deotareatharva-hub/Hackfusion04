import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, Camera, CheckCircle2, Play, Upload, Users } from "lucide-react";
import api from "../../services/api";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { Textarea } from "../../components/common/FormFields";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { getErrorMessage } from "../../utils/errors";
import { formatGrievanceId } from "../../utils/format";

function OfficerIncidentTask() {
    const { id } = useParams();
    const [incident, setIncident] = useState(null);
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploadingType, setUploadingType] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const reload = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await api.get("/api/incidents/");
            const row = (response.data || []).find((item) => String(item.id) === String(id));
            setIncident(row || null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => { reload(); }, [reload]);

    const startWork = async () => {
        setSaving(true); setError(""); setSuccess("");
        try {
            const response = await api.post(`/api/incidents/${id}/start`);
            setSuccess(`Shared work started for ${response.data.grievance_count} linked grievance(s).`);
            await reload();
        } catch (err) { setError(getErrorMessage(err)); }
        finally { setSaving(false); }
    };

    const uploadPhoto = async (photoType, file) => {
        if (!file) return;
        setUploadingType(photoType); setError(""); setSuccess("");
        try {
            const formData = new FormData();
            formData.append("photo_type", photoType);
            formData.append("file", file);
            const response = await api.post(`/api/incidents/${id}/photos`, formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });
            setSuccess(`${photoType === "before" ? "Before-work" : "After-work"} photo shared across ${response.data.linked_grievance_count} linked grievance(s).`);
        } catch (err) { setError(getErrorMessage(err)); }
        finally { setUploadingType(""); }
    };

    const submitCompletion = async (event) => {
        event.preventDefault();
        if (message.trim().length < 10) {
            setError("Describe the work completed in at least 10 characters.");
            return;
        }
        setSaving(true); setError(""); setSuccess("");
        try {
            const response = await api.post(`/api/incidents/${id}/complete`, {
                resolution_message: message.trim(),
            });
            setSuccess(`One shared completion was submitted for ${response.data.grievance_count} grievance(s). The Department Admin must approve it before each citizen can give feedback.`);
            await reload();
        } catch (err) { setError(getErrorMessage(err)); }
        finally { setSaving(false); }
    };

    if (loading) return <LoadingState message="Loading shared incident task…" />;
    if (error && !incident) return <ErrorState message={error} onRetry={reload} />;
    if (!incident) return <EmptyState title="Shared incident not found" message="This incident is not assigned to your officer account." />;

    const stage = incident.resolution_stage || "not_started";
    const canStart = stage === "not_started" && incident.assignment_status === "single_officer";
    const canComplete = stage === "in_progress";
    const waitingForDepartment = stage === "awaiting_department";
    const waitingForCitizens = ["awaiting_citizen", "citizen_feedback"].includes(stage);

    return (
        <div className="space-y-6">
            <Button to="/officer/grievances" variant="ghost" size="sm" icon={ArrowLeft}>Back to assigned work</Button>
            <PageHeader
                title="Shared Incident Resolution"
                subtitle={`${incident.incident_code} · Resolve the common public issue once while keeping every citizen grievance separate.`}
            />
            {error && <Notice tone="error">{error}</Notice>}
            {success && <Notice tone="success">{success}</Notice>}

            <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-sage">Consolidated public issue</p>
                        <h2 className="mt-1 text-lg font-bold text-slate-800">{incident.title}</h2>
                        <p className="mt-2 text-sm text-slate-600">{incident.summary || "No additional incident summary was provided."}</p>
                        <p className="mt-3 text-xs text-slate-500">{incident.category_name || incident.category_code} · {incident.location_label || "Location not provided"}</p>
                    </div>
                    <div className="rounded-xl bg-cream px-4 py-3 text-center">
                        <Users className="mx-auto text-sage" size={20} />
                        <p className="mt-1 text-xl font-bold text-slate-800">{incident.grievance_count || 0}</p>
                        <p className="text-[11px] text-slate-500">linked reports</p>
                        <p className="mt-1 text-xs font-semibold text-slate-700">{incident.affected_citizen_count || 0} affected citizens</p>
                    </div>
                </div>
                <div className="mt-5 border-t border-beige pt-4">
                    <h3 className="text-sm font-semibold text-slate-800">Citizen reports included in this task</h3>
                    <div className="mt-3 space-y-2">
                        {(incident.grievances || []).map((grievance) => (
                            <div key={grievance.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-beige px-3 py-3">
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold text-sage">{formatGrievanceId(grievance.id)}</p>
                                    <p className="mt-0.5 truncate text-sm font-medium text-slate-700">{grievance.is_sensitive ? "Protected grievance details" : grievance.title}</p>
                                    <p className="mt-0.5 text-xs text-slate-500">{grievance.location || "Location not provided"}</p>
                                </div>
                                <span className="rounded-full bg-slate-50 px-2.5 py-1 text-xs capitalize text-slate-600">{(grievance.status || "assigned").replaceAll("_", " ")}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </Card>

            {canStart && (
                <Card title="Start the shared field task" subtitle="Starting here updates every linked grievance together.">
                    <Button icon={Play} onClick={startWork} loading={saving}>Start shared work</Button>
                </Card>
            )}
            {canComplete && (
                <Card title="Shared work evidence" subtitle="Upload each before/after photo once. The same evidence will be attached to every linked citizen grievance.">
                    <div className="grid gap-4 sm:grid-cols-2">
                        {["before", "after"].map((photoType) => (
                            <label key={photoType} className="flex cursor-pointer items-center gap-3 rounded-xl border border-beige p-4 transition hover:bg-cream/60">
                                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage/10 text-sage"><Camera size={19} /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold capitalize text-slate-800">{photoType}-work photo</span>
                                    <span className="mt-0.5 block text-xs text-slate-500">JPG, PNG or WEBP · up to 5 MB</span>
                                </span>
                                <span className="text-xs font-semibold text-sage">{uploadingType === photoType ? "Uploading…" : "Choose"}</span>
                                <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    disabled={Boolean(uploadingType) || saving}
                                    onChange={(event) => uploadPhoto(photoType, event.target.files?.[0])}
                                />
                            </label>
                        ))}
                    </div>
                </Card>
            )}
            {canComplete && (
                <Card title="Submit one common resolution" subtitle="Your completion message will be attached to every linked grievance. Each citizen will later review the same work independently.">
                    <form onSubmit={submitCompletion} className="space-y-4">
                        <Textarea
                            label="Work completed and resolution details"
                            required
                            rows={5}
                            minLength={10}
                            maxLength={5000}
                            value={message}
                            onChange={(event) => setMessage(event.target.value)}
                            placeholder="Describe the shared repair or action taken, where the work was performed, and how the flooding or other public issue was addressed."
                        />
                        <div className="flex justify-end">
                            <Button type="submit" icon={CheckCircle2} loading={saving} disabled={message.trim().length < 10}>Submit shared completion</Button>
                        </div>
                    </form>
                </Card>
            )}
            {waitingForDepartment && <Notice tone="info">Shared completion has been submitted. The Department Admin must approve it before individual citizens are asked for feedback.</Notice>}
            {waitingForCitizens && <Notice tone="success">The Department Admin approved the shared work. Each citizen can now independently confirm the resolution or request further work from their own grievance page.</Notice>}
            {stage === "resolved" && <Notice tone="success">All linked grievances have been individually confirmed by their citizens. This shared incident is resolved.</Notice>}
            {!canStart && !canComplete && !waitingForDepartment && !waitingForCitizens && stage !== "resolved" && (
                <Notice tone="warn">The linked reports are not all in a consistent state for a shared action. Ask the Department Admin to review the incident assignment.</Notice>
            )}
        </div>
    );
}

export default OfficerIncidentTask;
