import { useEffect, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { applyPolicyUpdate, getPolicySamples, getPolicyUpdates } from "../../services/policyService";
import { getErrorMessage } from "../../utils/errors";
import { formatDateTime, formatGrievanceId } from "../../utils/format";

export default function LiveUpdates() {
    const [history, setHistory] = useState({ active_version: 1, updates: [] });
    const [samples, setSamples] = useState([]);
    const [text, setText] = useState("");
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        getPolicyUpdates().then(setHistory).catch((err) => setError(getErrorMessage(err)));
        getPolicySamples().then(setSamples).catch(() => {});
    }, []);

    const apply = async () => {
        setError("");
        setResult(null);
        let payload;
        try {
            payload = JSON.parse(text);
        } catch (err) {
            setError(`This is not valid JSON (${err.message}). Nothing was changed.`);
            return;
        }
        setBusy(true);
        try {
            setResult(await applyPolicyUpdate(payload));
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            getPolicyUpdates().then(setHistory).catch(() => {});
            setBusy(false);
        }
    };

    return (
        <>
            <PageHeader title="Live Updates" subtitle="Change department, deadline and form questions while the app is running." />
            <Notice tone="info" className="mb-6">Active rules: version {history.active_version}.</Notice>
            <Card title="Apply an update">
                <div className="flex flex-wrap gap-2">
                    {samples.map((sample) => (
                        <Button key={sample.name} size="sm" variant="secondary" onClick={() => setText(JSON.stringify(sample.payload, null, 2))}>
                            Load sample {sample.name.toUpperCase()}
                        </Button>
                    ))}
                </div>
                <textarea
                    aria-label="Update JSON"
                    rows={14}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    className="mt-4 w-full rounded-xl border border-beige p-4 font-mono text-xs outline-none focus:border-sage focus:ring-2 focus:ring-sage/20"
                />
                <div className="mt-3">
                    <Button onClick={apply} disabled={busy || !text.trim()}>{busy ? "Applying…" : "Apply update"}</Button>
                </div>
            </Card>

            {error && <Notice tone="error" className="mt-6">{error}</Notice>}
            {result && (
                <Card title={result.status === "already_applied" ? `V${result.version} was already applied. Nothing changed.` : `V${result.version} applied`} className="mt-6">
                    {result.status === "applied" && !result.cases.length && <p className="text-sm text-slate-600">No open cases were affected.</p>}
                    {result.cases.map((item) => (
                        <div key={item.grievance_id} className="border-b border-beige/70 py-3 text-sm last:border-0">
                            <p className="font-semibold">{formatGrievanceId(item.grievance_id)}{item.reassigned ? " · moved" : ""}</p>
                            <p>Department: {item.department || "unchanged"} · Deadline: {item.sla_due_at ? formatDateTime(item.sla_due_at) : "not set"}</p>
                            <p>New question: {item.missing_questions.join(", ") || "none"}</p>
                        </div>
                    ))}
                </Card>
            )}

            <Card title="History" className="mt-6">
                {history.updates.map((update) => (
                    <p key={update.id} className="py-1 text-sm text-slate-700">
                        V{update.version} · {update.status} · {formatDateTime(update.created_at)}
                        {update.error && <span className="block text-xs text-red-700">{update.error}</span>}
                    </p>
                ))}
                {!history.updates.length && <p className="text-sm text-slate-500">No updates yet.</p>}
            </Card>
        </>
    );
}
