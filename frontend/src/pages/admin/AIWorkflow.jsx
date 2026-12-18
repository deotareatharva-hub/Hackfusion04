import { ArrowRight, Workflow } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Notice from "../../components/common/Notice";
import AIInsightsPanel from "../../components/grievance/AIInsightsPanel";

const PIPELINE = [
    "Grievance intake",
    "Classification",
    "Sensitive case check",
    "Duplicate & similar search",
    "Department routing",
    "SLA risk prediction",
    "Officer queue",
];

function AIWorkflow() {
    return (
        <>
            <PageHeader
                title="AI Workflow"
                subtitle="Planned LangGraph multi-agent pipeline for processing grievances."
            />
            <Notice tone="warn" title="Planned — not connected" className="mb-6">
                None of the AI agents are implemented on the backend yet. This page documents the intended
                pipeline and the UI hooks where real results will appear.
            </Notice>

            <Card title="Intended pipeline" icon={Workflow} className="mb-6">
                <ol className="flex flex-wrap items-center gap-2">
                    {PIPELINE.map((step, i) => (
                        <li key={step} className="flex items-center gap-2">
                            <span className="rounded-xl border border-beige bg-cream px-3.5 py-2 text-xs font-semibold text-slate-700">
                                {i + 1}. {step}
                            </span>
                            {i < PIPELINE.length - 1 && <ArrowRight size={14} className="text-slate-400" />}
                        </li>
                    ))}
                </ol>
            </Card>

            <AIInsightsPanel title="AI Capabilities" showEndpoints />
        </>
    );
}

export default AIWorkflow;
