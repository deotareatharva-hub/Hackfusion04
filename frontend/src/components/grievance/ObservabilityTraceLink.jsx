import { useEffect, useState } from "react";
import { Activity, ExternalLink } from "lucide-react";
import Card from "../common/Card";
import api from "../../services/api";

export default function ObservabilityTraceLink({ grievanceId, role }) {
    const [trace, setTrace] = useState(null);

    useEffect(() => {
        if (!grievanceId || role === "citizen") return undefined;
        let cancelled = false;

        api.get(`/api/grievances/${grievanceId}/trace`)
            .then(({ data }) => {
                if (!cancelled && data?.available && data?.trace_url) setTrace(data);
            })
            .catch(() => {
                // Older grievances and unconfigured Langfuse projects have no trace.
                if (!cancelled) setTrace(null);
            });

        return () => {
            cancelled = true;
        };
    }, [grievanceId, role]);

    if (role === "citizen" || !trace?.trace_url) return null;

    return (
        <Card title="AI Execution Trace" icon={Activity}>
            <p className="text-sm leading-6 text-slate-600">
                Inspect the recorded intake, retrieval, policy checks, and workflow outcome in Langfuse.
            </p>
            <a
                href={trace.trace_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sage px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-sage focus:ring-offset-2"
            >
                Open live trace
                <ExternalLink size={15} />
            </a>
            <p className="mt-3 break-all text-xs text-slate-400">
                Trace ID: {trace.trace_id}
            </p>
        </Card>
    );
}
