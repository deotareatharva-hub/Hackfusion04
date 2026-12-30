import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileText, Search } from "lucide-react";
import Card from "../common/Card";
import Button from "../common/Button";
import DataTable from "../common/DataTable";
import { Select } from "../common/FormFields";
import { LoadingState } from "../common/Loading";
import { EmptyState, ErrorState } from "../common/States";
import { PriorityBadge, SensitiveBadge, StatusBadge } from "../common/StatusBadge";
import { PAGE_SIZE } from "../../config/constants";
import { formatDate, formatGrievanceId } from "../../utils/format";
import { getStatusMeta } from "../../utils/status";
import { maskPersonalIdentifiers } from "../../utils/privacy";
import { useLocale } from "../../context/LocaleContext";

// Shared searchable / filterable grievance table used by citizen, officer and admin.
function GrievanceListPanel({
    grievances,
    categories,
    loading,
    error,
    onRetry,
    basePath,
    showDepartment = false,
    showPriority = false,
    toolbarExtra,
    emptyAction,
    emptyMessage = "No grievances to show yet.",
    compactCards = false,
}) {
    const navigate = useNavigate();
    const { t } = useLocale();
    const [search, setSearch] = useState("");
    const [status, setStatus] = useState("");
    const [category, setCategory] = useState("");
    const [visible, setVisible] = useState(PAGE_SIZE);

    const statusOptions = useMemo(() => {
        const keys = [...new Set(grievances.map((g) => g.statusKey))];
        return keys.map((k) => ({ value: k, label: t(getStatusMeta(k).label) }));
    }, [grievances, t]);

    const categoryOptions = useMemo(() => {
        const names = [...new Set(categories.map((c) => c.category))].sort();
        return names.map((n) => ({ value: n, label: n }));
    }, [categories]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase().replace(/^#/, "");
        return grievances.filter((g) => {
            if (status && g.statusKey !== status) return false;
            if (category && g.categoryName !== category) return false;
            if (!q) return true;
            return (
                String(g.id) === q ||
                g.title?.toLowerCase().includes(q) ||
                g.description?.toLowerCase().includes(q) ||
                g.location?.toLowerCase().includes(q)
            );
        });
    }, [grievances, search, status, category]);

    const resetPaging = () => setVisible(PAGE_SIZE);
    const hasFilters = Boolean(search || status || category);

    const columns = [
        { key: "id", header: "ID", render: (g) => <span className="font-semibold text-sage">{formatGrievanceId(g.id)}</span> },
        {
            key: "title",
            header: t("Title"),
            className: "max-w-xs",
            render: (g) => (
                <div>
                    <p className="truncate font-medium text-slate-800">{g.identityHiding ? maskPersonalIdentifiers(g.title) : g.title}</p>
                    {g.is_sensitive && <SensitiveBadge />}
                </div>
            ),
        },
        { key: "categoryName", header: t("Category"), render: (g) => <span className="text-slate-600">{g.categoryName}</span> },
        ...(showDepartment
            ? [{ key: "departmentName", header: t("Department"), render: (g) => <span className="text-slate-600">{g.departmentName}</span> }]
            : []),
        ...(showPriority ? [{ key: "priority", header: t("Priority"), render: (g) => <PriorityBadge priority={g.priority} /> }] : []),
        { key: "date", header: t("Date"), render: (g) => <span className="whitespace-nowrap text-slate-600">{formatDate(g.created_at, "—")}</span> },
        { key: "status", header: t("Status"), render: (g) => <StatusBadge status={g.status} /> },
    ];

    return (
        <Card padded={false}>
            <div className="flex flex-wrap items-end gap-3 border-b border-beige/70 p-5">
                <div className="relative min-w-[200px] flex-1">
                    <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                        type="search"
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            resetPaging();
                        }}
                        placeholder={t("Search by ID, title, description or location")}
                        aria-label={t("Search grievances")}
                        className="w-full rounded-xl border border-beige bg-white py-3 pl-11 pr-4 text-sm outline-none transition focus:border-sage focus:ring-2 focus:ring-sage/20"
                    />
                </div>
                <div className="w-full sm:w-44">
                    <Select
                        aria-label={t("Filter by status")}
                        value={status}
                        placeholder={t("All statuses")}
                        options={statusOptions}
                        onChange={(e) => {
                            setStatus(e.target.value);
                            resetPaging();
                        }}
                    />
                </div>
                <div className="w-full sm:w-56">
                    <Select
                        aria-label={t("Filter by category")}
                        value={category}
                        placeholder={t("All categories")}
                        options={categoryOptions}
                        onChange={(e) => {
                            setCategory(e.target.value);
                            resetPaging();
                        }}
                    />
                </div>
                {toolbarExtra}
            </div>

            {loading ? (
                <LoadingState message={t("Loading grievances…")} />
            ) : error ? (
                <ErrorState message={error} onRetry={onRetry} />
            ) : !grievances.length ? (
                <EmptyState icon={FileText} title={t("No grievances found")} message={t(emptyMessage)} action={emptyAction} />
            ) : (
                <>
                    {compactCards ? (
                        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                            {filtered.slice(0, visible).map((g) => (
                                <button
                                    key={g.id}
                                    type="button"
                                    onClick={() => navigate(`${basePath}/${g.id}`)}
                                    className="rounded-xl border border-beige bg-white p-4 text-left transition hover:border-sage/60 hover:bg-cream/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <span className="text-xs font-bold text-sage">{formatGrievanceId(g.id)}</span>
                                        <StatusBadge status={g.status} />
                                    </div>
                                    <p className="mt-2 line-clamp-2 text-sm font-semibold text-slate-800">
                                        {g.identityHiding ? maskPersonalIdentifiers(g.title) : g.title}
                                    </p>
                                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                        <span>{g.categoryName || "Uncategorised"}</span>
                                        {showDepartment && g.departmentName && <span>· {g.departmentName}</span>}
                                    </div>
                                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-beige/70 pt-3">
                                        {showPriority ? <PriorityBadge priority={g.priority} /> : <span className="text-xs text-slate-500">{formatDate(g.created_at, "—")}</span>}
                                        <span className="text-xs font-semibold text-sage">View details →</span>
                                    </div>
                                </button>
                            ))}
                        </div>
                    ) : (
                    <DataTable
                        columns={columns}
                        rows={filtered.slice(0, visible)}
                        onRowClick={(g) => navigate(`${basePath}/${g.id}`)}
                        emptyMessage={t("No grievances match your search or filters.")}
                    />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-beige/70 px-5 py-4 text-xs text-slate-500">
                        <span>
                            {t("Showing")} {Math.min(visible, filtered.length)} {t("of")} {filtered.length}
                            {hasFilters && ` (${t("filtered from")} ${grievances.length})`}
                        </span>
                        {filtered.length > visible && (
                            <Button variant="secondary" size="sm" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                                {t("Show more")}
                            </Button>
                        )}
                    </div>
                </>
            )}
        </Card>
    );
}

export default GrievanceListPanel;
