import {
    Building2,
    CalendarClock,
    FileText,
    History,
    MapPin,
    ShieldCheck,
    UserRound,
    CheckCircle2,
    Timer,
} from "lucide-react";
import Card from "../common/Card";
import DemoBadge from "../common/DemoBadge";
import Notice from "../common/Notice";
import { PriorityBadge, SensitiveBadge, StatusBadge } from "../common/StatusBadge";
import StatusTimeline from "./StatusTimeline";
import AIInsightsPanel from "./AIInsightsPanel";
import { OFFICER_AI_IDS } from "../../services/mock/aiService";
import { formatDate, formatDateTime, formatGrievanceId } from "../../utils/format";
import { getSlaInfo } from "../../utils/sla";
import { getStatusMeta } from "../../utils/status";

function Row({ label, children }) {
    return (
        <div>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 text-sm font-medium text-slate-800">{children}</dd>
        </div>
    );
}

const SLA_LABEL = {
    met: "SLA met",
    breached: "SLA breached",
    at_risk: "At risk",
    on_track: "On track",
};

// Complete grievance view shared by all roles.
// `role` controls privacy (identity hiding) and extra panels; `actions` is a slot for buttons.
function GrievanceDetailView({ grievance: g, role, actions, compact = false }) {
    const sla = getSlaInfo(g);
    const resolved = getStatusMeta(g.status).group === "resolved";
    const hideIdentity = g.identityHiding && role !== "citizen";
    const history = g.overrideHistory || [];

    return (
        <div className="space-y-6">
            {/* Header */}
            <Card padded={false}>
                <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-sage">Grievance {formatGrievanceId(g.id)}</p>
                        <h2 className="mt-1 text-xl font-bold text-slate-800">{g.title}</h2>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <StatusBadge status={g.status} />
                            <PriorityBadge priority={g.priority} />
                            {g.is_sensitive && <SensitiveBadge />}
                            {g.demoOverride && (
                                <DemoBadge label="Status set locally" title="An officer update stored in this browser only" />
                            )}
                        </div>
                    </div>
                    {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
                </div>
            </Card>

            {g.is_sensitive && (
                <Notice tone="warn" title="Sensitive grievance">
                    This category is marked sensitive by policy.
                    {g.identityHiding && " The complainant's identity is protected from non-citizen roles."}
                </Notice>
            )}

            <div className="grid gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                    <Card title="Complaint Information" icon={FileText}>
                        <p className="whitespace-pre-line text-sm leading-6 text-slate-700">{g.description}</p>
                        <dl className="mt-6 grid gap-5 border-t border-beige/70 pt-5 sm:grid-cols-2">
                            <Row label="Location">
                                <span className="inline-flex items-center gap-1.5">
                                    <MapPin size={14} className="text-sage" />
                                    {g.location || "Not provided"}
                                </span>
                            </Row>
                            <Row label="Submitted by">
                                {hideIdentity ? "Identity hidden per category policy" : `Citizen #${g.citizen_id}`}
                            </Row>
                        </dl>
                    </Card>

                    <Card title="Category & Department" icon={Building2}>
                        <dl className="grid gap-5 sm:grid-cols-2">
                            <Row label="Category">{g.categoryName}</Row>
                            <Row label="Sub-category">{g.subcategory || "—"}</Row>
                            <Row label="Responsible department">{g.departmentName}</Row>
                            <Row label="Default assignee (policy)">{g.defaultAssignee || "—"}</Row>
                            <Row label="Priority">
                                <PriorityBadge priority={g.priority} />
                            </Row>
                            <Row label="Sensitivity">{g.is_sensitive ? "Sensitive" : "Not sensitive"}</Row>
                        </dl>
                        {g.policyNote && (
                            <p className="mt-5 rounded-xl bg-cream p-3.5 text-xs leading-5 text-slate-600">
                                <span className="font-semibold text-sage">Policy note: </span>
                                {g.policyNote}
                            </p>
                        )}
                    </Card>

                    <Card title="Resolution" icon={CheckCircle2}>
                        {g.resolution ? (
                            <div>
                                <p className="whitespace-pre-line text-sm leading-6 text-slate-700">{g.resolution}</p>
                                <p className="mt-3 text-xs text-slate-500">
                                    Recorded locally by an officer — not stored in the backend database.
                                </p>
                            </div>
                        ) : (
                            <p className="text-sm text-slate-500">
                                {resolved
                                    ? "This grievance is marked resolved but no resolution details were recorded."
                                    : "No resolution has been recorded yet."}
                            </p>
                        )}
                    </Card>

                    {!compact && (
                        <Card
                            title="Audit History"
                            icon={History}
                            action={<DemoBadge label="Local activity only" title="No audit-log endpoint exists yet" />}
                        >
                            {history.length ? (
                                <ul className="space-y-4">
                                    {[...history].reverse().map((h, i) => (
                                        <li key={i} className="flex gap-3 text-sm">
                                            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sage" />
                                            <div>
                                                <p className="font-medium text-slate-800">
                                                    Status set to {getStatusMeta(h.status).label}
                                                    {h.actor && <span className="font-normal text-slate-500"> by {h.actor}</span>}
                                                </p>
                                                {h.remarks && <p className="text-xs text-slate-600">{h.remarks}</p>}
                                                <p className="text-xs text-slate-400">{formatDateTime(h.at)}</p>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="text-sm text-slate-500">
                                    The backend does not expose an audit log yet, so no history is available.
                                </p>
                            )}
                        </Card>
                    )}
                </div>

                <div className="space-y-6">
                    <Card title="Progress" icon={CalendarClock}>
                        <StatusTimeline status={g.status} history={history} />
                    </Card>

                    <Card title="Key Details" icon={UserRound}>
                        <dl className="space-y-4">
                            <Row label="Submission date">{formatDate(g.created_at, "Not provided by API")}</Row>
                            <Row label="Expected resolution">
                                {sla.available ? formatDate(sla.due) : "Not available (needs created_at from API)"}
                            </Row>
                            <Row label="Assigned officer">
                                {g.assigned_officer_id ? `Officer #${g.assigned_officer_id}` : "Not available from API yet"}
                            </Row>
                            <Row label="Resolution SLA">{g.slaDays ? `${g.slaDays} days` : "—"}</Row>
                            <Row label="SLA status">
                                {sla.available ? (
                                    <span className="inline-flex items-center gap-1.5">
                                        <Timer size={14} className="text-sage" />
                                        {SLA_LABEL[sla.state]}
                                    </span>
                                ) : (
                                    "Unavailable"
                                )}
                            </Row>
                        </dl>
                    </Card>

                    {role !== "citizen" && !compact && (
                        <AIInsightsPanel title="AI Insights" capabilityIds={OFFICER_AI_IDS} />
                    )}

                    <div className="flex items-start gap-3 rounded-2xl border border-beige bg-white p-5 text-xs leading-5 text-slate-500">
                        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-sage" />
                        Grievance data is loaded live from the GrievSathi backend.
                    </div>
                </div>
            </div>
        </div>
    );
}

export default GrievanceDetailView;
