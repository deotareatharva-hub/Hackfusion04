import { useEffect, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { activatePolicyCsv, getPolicyUpdates, validatePolicyCsv } from "../../services/policyService";
import { getErrorMessage } from "../../utils/errors";
import { formatDateTime, formatGrievanceId } from "../../utils/format";

const REQUIRED_FILES = [
    "department_directory.csv",
    "fields.csv",
    "grievance_category_master.csv",
    "local_rules.csv",
];

export default function LiveUpdates() {
    const [history, setHistory] = useState({ active_version: 1, updates: [] });
    const [files, setFiles] = useState([]);
    const [preview, setPreview] = useState(null);
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        getPolicyUpdates().then(setHistory).catch((err) => setError(getErrorMessage(err)));
    }, []);

    const version = Math.min((history.active_version || 1) + 1, 4);
    const selectedNames = files.map((file) => file.name);
    const selectionValid = files.length === 4 &&
        REQUIRED_FILES.every((name) => selectedNames.filter((item) => item === name).length === 1);

    const removeFile = (index) => {
        setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index));
        setPreview(null);
        setResult(null);
        setError("");
    };

    const chooseFiles = (event) => {
        setFiles(Array.from(event.target.files || []));
        setPreview(null);
        setResult(null);
        setError("");
    };

    const validate = async () => {
        setBusy(true);
        setError("");
        setResult(null);
        setPreview(null);
        try {
            const checked = await validatePolicyCsv(version, files);
            setPreview(checked);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const activate = async () => {
        setBusy(true);
        setError("");
        try {
            const applied = await activatePolicyCsv(version, files);
            setResult(applied);
            setPreview(null);
            const updated = await getPolicyUpdates();
            setHistory(updated);
            setFiles([]);
            const input = document.getElementById("policy-csv-files");
            if (input) input.value = "";
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <PageHeader
                title="Live Policy Updates"
                subtitle="Import the configuration CSV files together to update departments, categories and rules."
            />
            <Notice tone="info" className="mb-5">
                Active policy: V{history.active_version}. Next available version: V{version}.
            </Notice>

            <Card title="Import">
                <label htmlFor="policy-csv-files" className="mb-2 block text-sm font-semibold text-slate-800">
                    Choose the configuration CSV files
                </label>
                <input
                    id="policy-csv-files"
                    type="file"
                    accept=".csv,text/csv"
                    multiple
                    onChange={chooseFiles}
                    disabled={busy || history.active_version >= 4}
                    className="block w-full rounded-xl border border-beige bg-white p-3 text-sm"
                />
                {files.length > 0 && (
                    <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                        <div className="mb-2 flex items-center justify-between">
                            <p className="font-semibold">Selected files ({files.length})</p>
                            <p className="text-xs text-slate-500">Remove any unwanted file</p>
                        </div>
                        <ul className="space-y-2">
                            {files.map((file, index) => (
                                <li key={`${file.name}-${file.size}-${file.lastModified}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
                                    <span className="min-w-0 truncate">{file.name}</span>
                                    <button type="button" onClick={() => removeFile(index)} disabled={busy}
                                        aria-label={`Remove ${file.name}`}
                                        className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                                        Remove
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                    <Button onClick={validate} disabled={busy || !selectionValid || history.active_version >= 4}>
                        {busy ? "Checking…" : "Validate files"}
                    </Button>
                    <Button variant="secondary" onClick={activate} disabled={busy || !preview}>
                        Activate V{version}
                    </Button>
                </div>

                {preview && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                        <p className="font-semibold text-emerald-900">Validation successful · V{preview.version}</p>
                        <p className="mt-1 text-sm text-emerald-800">All four files passed validation. Review the counts, then activate.</p>
                        <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                            {Object.entries(preview.counts).map(([label, count]) => (
                                <div key={label} className="rounded-lg bg-white/80 p-3">
                                    <p className="text-xs capitalize text-slate-500">{label.replace("_", " ")}</p>
                                    <p className="text-xl font-semibold text-slate-900">{count}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </Card>

            {error && <Notice tone="error" className="mt-5">{error}</Notice>}
            {result && (
                <Card title={result.status === "already_applied" ? `V${result.version} was already active` : `V${result.version} activated`} className="mt-5">
                    <p className="text-sm text-slate-600">
                        {result.cases?.length ? `${result.cases.length} open grievance(s) were re-evaluated.` : "No open grievances were affected."}
                    </p>
                    {result.cases?.map((item) => (
                        <div key={item.grievance_id} className="border-b border-beige/70 py-3 text-sm last:border-0">
                            <p className="font-semibold">{formatGrievanceId(item.grievance_id)}{item.reassigned ? " · department changed" : ""}</p>
                            <p>New deadline: {item.sla_due_at ? formatDateTime(item.sla_due_at) : "not set"}</p>
                            <p>Missing details: {item.missing_questions?.join(", ") || "none"}</p>
                        </div>
                    ))}
                </Card>
            )}

            <Card title="Update history" className="mt-5">
                {history.updates.map((update) => (
                    <div key={update.id} className="border-b border-beige/70 py-2 text-sm last:border-0">
                        <p className="font-semibold">V{update.version} · {update.status}</p>
                        <p className="text-xs text-slate-500">{formatDateTime(update.created_at)}</p>
                        {update.error && <p className="mt-1 text-xs text-red-700">{update.error}</p>}
                    </div>
                ))}
                {!history.updates.length && <p className="text-sm text-slate-500">No updates yet.</p>}
            </Card>
        </>
    );
}
