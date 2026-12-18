import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Pencil } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DataTable from "../../components/common/DataTable";
import DemoBadge from "../../components/common/DemoBadge";
import Modal from "../../components/common/Modal";
import Notice from "../../components/common/Notice";
import { Textarea } from "../../components/common/FormFields";
import { LoadingState } from "../../components/common/Loading";
import { ErrorState } from "../../components/common/States";
import { StatusBadge } from "../../components/common/StatusBadge";
import QueueScopeNotice from "../../components/grievance/QueueScopeNotice";
import useOfficerQueue from "../../hooks/useOfficerQueue";
import { useAuth } from "../../context/AuthContext";
import { saveResolution } from "../../services/mock/demoStatusService";
import { getStatusMeta } from "../../utils/status";
import { formatGrievanceId, truncate } from "../../utils/format";

const TABS = [
    { key: "open", label: "Awaiting resolution" },
    { key: "resolved", label: "Resolved" },
];

function ResolutionManagement() {
    const { user } = useAuth();
    const { queue, loading, error, reload, ...scope } = useOfficerQueue();
    const [tab, setTab] = useState("open");
    const [editing, setEditing] = useState(null);
    const [text, setText] = useState("");
    const [textError, setTextError] = useState("");

    const rows = useMemo(
        () =>
            queue.filter((g) => {
                const group = getStatusMeta(g.status).group;
                return tab === "resolved" ? group === "resolved" : group === "pending" || group === "in_progress";
            }),
        [queue, tab]
    );

    const openEditor = (g) => {
        setEditing(g);
        setText(g.resolution || "");
        setTextError("");
    };

    const save = () => {
        if (text.trim().length < 10) {
            setTextError("Describe the resolution (at least 10 characters).");
            return;
        }
        saveResolution(editing.id, { resolution: text.trim(), actor: user.fullName });
        setEditing(null);
    };

    const columns = [
        { key: "id", header: "ID", render: (g) => <Link to={`/officer/grievances/${g.id}`} className="font-semibold text-sage hover:underline">{formatGrievanceId(g.id)}</Link> },
        { key: "title", header: "Title", render: (g) => <span className="font-medium">{truncate(g.title, 50)}</span> },
        { key: "status", header: "Status", render: (g) => <StatusBadge status={g.status} /> },
        { key: "resolution", header: "Resolution", render: (g) => <span className="text-slate-600">{g.resolution ? truncate(g.resolution, 60) : "—"}</span> },
        {
            key: "action",
            header: "",
            render: (g) => (
                <Button size="sm" variant={tab === "open" ? "primary" : "secondary"} icon={tab === "open" ? CheckCircle2 : Pencil} onClick={() => openEditor(g)}>
                    {tab === "open" ? "Resolve" : "Edit"}
                </Button>
            ),
        },
    ];

    return (
        <>
            <PageHeader
                title="Resolution Management"
                subtitle="Record how grievances were resolved and review past resolutions."
                badge={<DemoBadge label="Saved in this browser only" title="No resolution endpoint exists on the backend yet" />}
            />
            <QueueScopeNotice department={scope.department} scoped={scope.scoped} allDepartments={scope.allDepartments} setAllDepartments={scope.setAllDepartments} />

            <Card padded={false}>
                <div className="flex gap-2 border-b border-beige/70 p-4">
                    {TABS.map((t) => (
                        <button
                            key={t.key}
                            onClick={() => setTab(t.key)}
                            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === t.key ? "bg-sage text-white" : "text-slate-600 hover:bg-cream"}`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                {error ? (
                    <ErrorState message={error} onRetry={reload} />
                ) : loading ? (
                    <LoadingState />
                ) : (
                    <DataTable columns={columns} rows={rows} emptyMessage={tab === "open" ? "Nothing is waiting for a resolution." : "No resolved grievances yet."} />
                )}
            </Card>

            <Modal
                open={Boolean(editing)}
                onClose={() => setEditing(null)}
                title={editing ? `Resolution for ${formatGrievanceId(editing.id)}` : ""}
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
                        <Button onClick={save}>Save & mark resolved</Button>
                    </>
                }
            >
                {editing && (
                    <div className="space-y-4">
                        <p className="text-sm font-medium">{editing.title}</p>
                        <Notice tone="warn">Stored locally for demonstration; not written to the database.</Notice>
                        <Textarea
                            label="Resolution details"
                            required
                            rows={5}
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            placeholder="What action resolved this grievance?"
                            error={textError}
                        />
                    </div>
                )}
            </Modal>
        </>
    );
}

export default ResolutionManagement;
