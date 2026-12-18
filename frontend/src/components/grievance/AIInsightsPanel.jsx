import { useState } from "react";
import {
    Sparkles,
    Tags,
    Layers,
    Copy,
    ShieldAlert,
    Timer,
    Route,
} from "lucide-react";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { AI_BACKEND_READY, AI_CAPABILITIES } from "../../services/mock/aiService";

const ICONS = { Tags, Layers, Copy, ShieldAlert, Timer, Route };

// Shows planned AI capabilities. Nothing here calls an AI backend: every item
// is labelled "Planned" and the optional preview is explicit sample text.
function AIInsightsPanel({ capabilityIds, title = "AI Assistance", showEndpoints = false }) {
    const [openId, setOpenId] = useState(null);
    const items = capabilityIds
        ? AI_CAPABILITIES.filter((c) => capabilityIds.includes(c.id))
        : AI_CAPABILITIES;

    return (
        <Card
            title={title}
            subtitle="LangGraph multi-agent workflow"
            icon={Sparkles}
            action={
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                    {AI_BACKEND_READY ? "Connected" : "Planned · backend not connected"}
                </span>
            }
        >
            <Notice tone="info" className="mb-4">
                These AI features are not live yet. The previews below are illustrative
                sample output, not results generated for this grievance.
            </Notice>

            <ul className="divide-y divide-beige/60">
                {items.map((cap) => {
                    const Icon = ICONS[cap.icon] || Sparkles;
                    const open = openId === cap.id;
                    return (
                        <li key={cap.id} className="py-3.5">
                            <div className="flex items-start gap-3">
                                <div className="rounded-lg bg-cream p-2 text-sage">
                                    <Icon size={17} />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-slate-800">{cap.title}</p>
                                    <p className="mt-0.5 text-xs leading-5 text-slate-500">{cap.description}</p>
                                    {showEndpoints && (
                                        <p className="mt-1 font-mono text-[11px] text-slate-400">
                                            Proposed: {cap.plannedEndpoint} (not implemented)
                                        </p>
                                    )}
                                </div>
                                <button
                                    onClick={() => setOpenId(open ? null : cap.id)}
                                    className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-sage transition hover:bg-sage-light/30"
                                >
                                    {open ? "Hide sample" : "Sample"}
                                </button>
                            </div>

                            {open && (
                                <div className="ml-11 mt-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/50 p-3.5">
                                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-amber-700">
                                        Sample output · demo only
                                    </p>
                                    <dl className="space-y-1.5 text-xs">
                                        {cap.sample.map(([label, value]) => (
                                            <div key={label} className="flex flex-wrap gap-x-2">
                                                <dt className="text-slate-500">{label}:</dt>
                                                <dd className="font-medium text-slate-700">{value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </Card>
    );
}

export default AIInsightsPanel;
