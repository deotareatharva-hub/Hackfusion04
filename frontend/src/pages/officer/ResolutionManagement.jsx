import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck, Eye, Play } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import { LoadingState } from "../../components/common/Loading";
import { EmptyState, ErrorState } from "../../components/common/States";
import { StatusBadge } from "../../components/common/StatusBadge";
import useOfficerQueue from "../../hooks/useOfficerQueue";
import { formatGrievanceId, truncate } from "../../utils/format";

const TABS = [
    { key: "active", label: "My tasks" },
    { key: "awaiting_review", label: "Submitted for review" },
    { key: "resolved", label: "Resolved" },
];

function ResolutionManagement() {
    const { queue, loading, error, reload } = useOfficerQueue();
    const [tab, setTab] = useState("active");

    const rows = useMemo(() => queue.filter((grievance) => {
        if (tab === "resolved") return grievance.status === "resolved";
        if (tab === "awaiting_review") return ["awaiting_department", "awaiting_citizen"].includes(grievance.status);
        return ["assigned", "in_progress"].includes(grievance.status);
    }), [queue, tab]);

    return (
        <>
            <PageHeader
                title="Resolution Management"
                subtitle="Track assigned work, completion submissions and citizen-confirmed resolutions."
            />
            <Card padded={false}>
                <div className="flex flex-wrap gap-2 border-b border-beige/70 p-4">
                    {TABS.map((item) => (
                        <button
                            key={item.key}
                            onClick={() => setTab(item.key)}
                            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === item.key ? "bg-sage text-white" : "text-slate-600 hover:bg-cream"}`}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
                {error ? <ErrorState message={error} onRetry={reload} /> : loading ? <LoadingState /> :
                    rows.length === 0 ? (
                        <EmptyState icon={ClipboardCheck} title="No tasks in this view" message="Assigned tasks and submitted resolutions will appear here." />
                    ) : (
                        <div className="divide-y divide-beige/60">
                            {rows.map((grievance) => (
                                <div key={grievance.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                                    <div className="min-w-0 flex-1">
                                        <Link to={`/officer/grievances/${grievance.id}`} className="text-xs font-semibold text-sage hover:underline">
                                            {formatGrievanceId(grievance.id)}
                                        </Link>
                                        <p className="mt-1 truncate text-sm font-semibold text-slate-800">{truncate(grievance.title, 70)}</p>
                                        <p className="mt-1 text-xs text-slate-500">{grievance.categoryName} · {grievance.location || "Location not provided"}</p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <StatusBadge status={grievance.status} />
                                        <Button
                                            to={tab === "resolved" || tab === "awaiting_citizen" ? `/officer/grievances/${grievance.id}` : `/officer/grievances/${grievance.id}/update`}
                                            size="sm"
                                            variant={tab === "active" ? "primary" : "secondary"}
                                            icon={tab === "active" ? Play : Eye}
                                        >
                                            {tab === "active" ? "Open task" : "View"}
                                        </Button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )
                }
            </Card>
        </>
    );
}

export default ResolutionManagement;
