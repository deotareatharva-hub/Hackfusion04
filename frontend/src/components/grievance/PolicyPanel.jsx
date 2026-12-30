import { useEffect, useState } from "react";
import Button from "../common/Button";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { addCaseAnswers, getCasePolicy } from "../../services/policyService";
import { getErrorMessage } from "../../utils/errors";
import { formatDateTime } from "../../utils/format";

// Live rules for one case: current department, deadline and only the missing questions.
export default function PolicyPanel({ grievanceId }) {
    const [data, setData] = useState(null);
    const [values, setValues] = useState({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        const load = () => getCasePolicy(grievanceId)
            .then((result) => { if (!cancelled) setData(result); })
            .catch(() => {});
        load();
        const timer = window.setInterval(load, 20000);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [grievanceId]);

    if (!data || (!data.policy_version && !data.answers.length)) return null;

    const submit = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            setData(await addCaseAnswers(grievanceId, values));
            setValues({});
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card title={data.policy_version ? `Current rules (V${data.policy_version})` : "Additional details"}>
            <p className="text-sm text-slate-700">
                Department: <strong>{data.department || "Awaiting review"}</strong>
                {data.sla_due_at && <> · Deadline: <strong>{formatDateTime(data.sla_due_at)}</strong></>}
            </p>
            {data.answers.map((answer) => (
                <p key={answer.key} className="mt-2 text-sm text-slate-600">{answer.label}: {answer.value}</p>
            ))}
            {data.missing_fields.length > 0 && (
                <form onSubmit={submit} className="mt-4 space-y-3">
                    {error && <Notice tone="error">{error}</Notice>}
                    {data.missing_fields.map((field) => (
                        <label key={field.key} className="block text-sm font-semibold text-slate-700">
                            {field.label}
                            <input
                                required
                                maxLength={500}
                                value={values[field.key] || ""}
                                onChange={(e) => setValues((current) => ({ ...current, [field.key]: e.target.value }))}
                                className="mt-1 w-full rounded-xl border border-beige px-4 py-3 text-sm font-normal outline-none focus:border-sage focus:ring-2 focus:ring-sage/20"
                            />
                        </label>
                    ))}
                    <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save details"}</Button>
                </form>
            )}
        </Card>
    );
}
