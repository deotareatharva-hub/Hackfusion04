import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ArrowLeft, Camera, CheckCircle2, Clock3, Play, Upload } from "lucide-react";
import api from "../../services/api";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { Textarea } from "../../components/common/FormFields";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { StatusBadge } from "../../components/common/StatusBadge";
import AIResolutionAssistant from "../../components/dashboard/AIResolutionAssistant";
import FieldVerificationPanel from "../../components/grievance/FieldVerificationPanel";
import useGrievance from "../../hooks/useGrievance";
import { getErrorMessage } from "../../utils/errors";
import { formatGrievanceId, parseGrievanceId } from "../../utils/format";


function PhotoEvidence({ photo }) {
    const [src, setSrc] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        let objectUrl = "";
        api.get(`/api/workflow/photos/${photo.id}`, { responseType: "blob" })
            .then((response) => {
                objectUrl = URL.createObjectURL(response.data);
                if (active) setSrc(objectUrl);
            })
            .catch(() => {
                if (active) setError("Unable to load this proof photo.");
            });
        return () => {
            active = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [photo.id]);

    return (
        <div className="overflow-hidden rounded-xl border border-beige bg-white">
            {src ? <img src={src} alt={`${photo.photo_type} work proof`} className="h-52 w-full object-cover" /> :
                <div className="flex h-52 items-center justify-center bg-cream text-xs text-slate-500">{error || "Loading photo…"}</div>}
            <div className="p-3">
                <p className="text-sm font-semibold capitalize">{photo.photo_type}-work photo</p>
                <p className="mt-1 truncate text-xs text-slate-500">{photo.file_name}</p>
            </div>
        </div>
    );
}


function requestBrowserLocation() {
    return new Promise((resolve) => {
        if (!navigator.geolocation) {
            resolve(null);
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (position) => resolve({
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy_m: position.coords.accuracy,
            }),
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
        );
    });
}

function UpdateStatus() {
    const { id: rawId } = useParams();
    const id = parseGrievanceId(rawId);
    const { grievance, loading: grievanceLoading, error: grievanceError, notFound } = useGrievance(id);

    const [resolution, setResolution] = useState(null);
    const [loadingTask, setLoadingTask] = useState(true);
    const [taskError, setTaskError] = useState("");
    const [actionError, setActionError] = useState("");
    const [success, setSuccess] = useState("");
    const [uploadingType, setUploadingType] = useState("");
    const [message, setMessage] = useState("");
    const [saving, setSaving] = useState(false);

    const loadTask = useCallback(async () => {
        if (id == null) return;
        setLoadingTask(true);
        setTaskError("");
        try {
            const response = await api.get(`/api/workflow/grievances/${id}/resolution`);
            setResolution(response.data.resolution);
            setMessage(response.data.resolution?.resolution_message || "");
        } catch (err) {
            setTaskError(getErrorMessage(err));
        } finally {
            setLoadingTask(false);
        }
    }, [id]);

    useEffect(() => { loadTask(); }, [loadTask]);

    const startTask = async () => {
        setSaving(true);
        setActionError("");
        setSuccess("");
        try {
            await api.post(`/api/workflow/grievances/${id}/start`);
            setSuccess("Task started. Record the before-work photo before carrying out the work.");
            await loadTask();
        } catch (err) {
            setActionError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const uploadPhoto = async (photoType, file) => {
        if (!file) return;
        setUploadingType(photoType);
        setActionError("");
        setSuccess("");
        try {
            const formData = new FormData();
            formData.append("photo_type", photoType);
            formData.append("file", file);
            const browserLocation = await requestBrowserLocation();
            if (browserLocation) {
                formData.append("latitude", String(browserLocation.latitude));
                formData.append("longitude", String(browserLocation.longitude));
                formData.append("location_accuracy_m", String(browserLocation.accuracy_m));
            }
            await api.post(
                `/api/workflow/grievances/${id}/photos`,
                formData,
                { headers: { "Content-Type": "multipart/form-data" } }
            );
            setSuccess(
                (photoType === "before" ? "Before-work" : "After-work")
                + " photo uploaded."
                + (browserLocation ? " Browser location was attached." : " No browser location was available; the photo can still be reviewed.")
            );
            await loadTask();
        } catch (err) {
            setActionError(getErrorMessage(err));
        } finally {
            setUploadingType("");
        }
    };

    const submitCompletion = async (event) => {
        event.preventDefault();
        if (message.trim().length < 10) {
            setActionError("Enter at least 10 characters describing the work completed.");
            return;
        }
        setSaving(true);
        setActionError("");
        setSuccess("");
        try {
            await api.post(`/api/workflow/grievances/${id}/complete`, {
                resolution_message: message.trim(),
            });
            setSuccess("Completion submitted. The department admin has been notified and must approve the evidence before citizen confirmation.");
            await loadTask();
        } catch (err) {
            setActionError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const beforePhoto = resolution?.photos?.find((photo) => photo.photo_type === "before");
    const afterPhoto = resolution?.photos?.find((photo) => photo.photo_type === "after");
    const evidenceRequested = resolution?.field_verification_request?.status === "requested";
    const canEdit = resolution?.status === "in_progress";

    if (id == null) return <EmptyState title="Invalid grievance ID" />;
    if (grievanceLoading || loadingTask) return <LoadingState message="Loading assigned task…" />;
    if (notFound) return <EmptyState title="Grievance not found" message={`No grievance with ID #${id} exists.`} />;
    if (grievanceError) return <ErrorState message={grievanceError} />;
    if (taskError) return <ErrorState message={taskError} />;

    return (
        <div className="space-y-6">
            <Button to={`/officer/grievances/${rawId}`} variant="ghost" size="sm" icon={ArrowLeft}>Back to grievance</Button>
            <PageHeader title="Resolution Task" subtitle={`${formatGrievanceId(id)} · ${grievance.title}`} />

            {resolution?.field_verification_request?.status === "requested" && (
                <Notice tone="warn" title="Department requested additional evidence">
                    <p>{resolution.field_verification_request.note}</p>
                    <p className="mt-1">Review the department's request, replace or improve the relevant work photo, and submit the completion again. Upload time and available location information will be checked; metadata alone is not proof.</p>
                </Notice>
            )}

            <Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="text-sm font-semibold">{grievance.categoryName}{grievance.subcategory ? ` — ${grievance.subcategory}` : ""}</p>
                        <p className="mt-1 text-sm text-slate-500">{grievance.location}</p>
                    </div>
                    <StatusBadge status={grievance.status} />
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{grievance.description}</p>
            </Card>

            {success && <Notice tone="success">{success}</Notice>}
            {actionError && <Notice tone="error">{actionError}</Notice>}

            {!resolution && (
                <Notice tone="warn">No resolution task is assigned to your account for this grievance.</Notice>
            )}

            {resolution && ["assigned", "in_progress"].includes(resolution.status) && (
                <AIResolutionAssistant grievanceId={id} />
            )}

            {resolution?.status === "assigned" && (
                <Card title="Task assigned" subtitle="Start the task when you are ready to begin the field work.">
                    <p className="text-sm text-slate-600">Once started, the system records the start date and time.</p>
                    <div className="mt-4"><Button icon={Play} onClick={startTask} loading={saving}>Start task</Button></div>
                </Card>
            )}

            {resolution && (
                <Card title="Task timeline">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-xl bg-cream p-4">
                            <p className="text-xs text-slate-500">Started at</p>
                            <p className="mt-1 text-sm font-semibold">{resolution.start_at ? new Date(resolution.start_at).toLocaleString() : "Not started"}</p>
                        </div>
                        <div className="rounded-xl bg-cream p-4">
                            <p className="text-xs text-slate-500">Completed at</p>
                            <p className="mt-1 text-sm font-semibold">{resolution.completed_at ? new Date(resolution.completed_at).toLocaleString() : "Not completed"}</p>
                        </div>
                    </div>
                </Card>
            )}

            {canEdit && (
                <>
                    <Card title="Before and after work proof" subtitle="Upload one photo for each stage. JPG, PNG or WEBP, up to 5 MB per photo.">
                        <Notice tone="info">When you select a photo, your browser may ask to share the current location. This is optional. The server records upload time; an image capture time is used only when it exists in the photo metadata.</Notice>
                        <div className="grid gap-5 md:grid-cols-2">
                            <div className="space-y-3">
                                <div className="flex items-center gap-2 text-sm font-semibold"><Camera size={17}/> Before work</div>
                                {beforePhoto ? <PhotoEvidence photo={beforePhoto} /> : <Notice tone="info">Before-work photo not uploaded yet.</Notice>}
                                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-beige px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-cream">
                                    <Upload size={16}/>{uploadingType === "before" ? "Uploading…" : beforePhoto ? "Replace before photo" : "Upload before photo"}
                                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={Boolean(uploadingType)} onChange={(event) => uploadPhoto("before", event.target.files?.[0])}/>
                                </label>
                            </div>
                            <div className="space-y-3">
                                <div className="flex items-center gap-2 text-sm font-semibold"><Camera size={17}/> After work</div>
                                {afterPhoto ? <PhotoEvidence photo={afterPhoto} /> : <Notice tone="info">After-work photo not uploaded yet.</Notice>}
                                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-beige px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-cream">
                                    <Upload size={16}/>{uploadingType === "after" ? "Uploading…" : afterPhoto ? "Replace after photo" : "Upload after photo"}
                                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={Boolean(uploadingType)} onChange={(event) => uploadPhoto("after", event.target.files?.[0])}/>
                                </label>
                            </div>
                        </div>
                    </Card>

                    <Card title="Submit work completion">
                        <form onSubmit={submitCompletion} className="space-y-4">
                            <Textarea
                                label={evidenceRequested ? "Work completed and additional evidence details" : "Work completed and resolution details"}
                                required
                                rows={5}
                                minLength={10}
                                maxLength={5000}
                                value={message}
                                onChange={(event) => setMessage(event.target.value)}
                                placeholder="Describe the work performed and how the grievance was addressed."
                            />
                            {evidenceRequested ? (
                                <Notice tone="warn">The Department Admin requested additional photo evidence. Upload at least one new or replacement before/after photo before resubmitting.</Notice>
                            ) : (
                                <Notice tone="info">Photos are optional for the initial submission. The department admin will review the resolution before citizen confirmation.</Notice>
                            )}
                            <div className="flex justify-end">
                                <Button type="submit" icon={CheckCircle2} loading={saving} disabled={message.trim().length < 10 || saving || Boolean(uploadingType)}>
                                    {evidenceRequested ? "Resubmit updated evidence" : "Submit completion for department review"}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </>
            )}

            {resolution?.field_verification && ["awaiting_department", "awaiting_citizen", "resolved"].includes(resolution.status) && (
                <FieldVerificationPanel assessment={resolution.field_verification} />
            )}

            {resolution && ["awaiting_department", "awaiting_citizen", "resolved"].includes(resolution.status) && (
                <Card title={resolution.status === "resolved" ? "Resolution confirmed" : "Completion submitted"}>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{resolution.resolution_message}</p>
                    <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
                        <p>Completed: {resolution.completed_at ? new Date(resolution.completed_at).toLocaleString() : "—"}</p>
                        <p>Completed by: {resolution.completed_by || "—"}</p>
                    </div>
                    <div className="mt-5 grid gap-4 md:grid-cols-2">
                        {resolution.photos.map((photo) => <PhotoEvidence key={photo.id} photo={photo}/>)}
                    </div>
                    {resolution.status === "awaiting_department" && (
                        <Notice tone="info" className="mt-4">Waiting for the department admin to review and approve the completion evidence.</Notice>
                    )}
                    {resolution.status === "awaiting_citizen" && (
                        <Notice tone="info" className="mt-4">Department approved the evidence. Waiting for the citizen to review the completion message and photos.</Notice>
                    )}
                </Card>
            )}
        </div>
    );
}

export default UpdateStatus;
