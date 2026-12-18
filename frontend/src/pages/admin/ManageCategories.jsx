import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Notice from "../../components/common/Notice";
import { Select } from "../../components/common/FormFields";
import { LoadingState } from "../../components/common/Loading";
import { ErrorState } from "../../components/common/States";
import { PriorityBadge, SensitiveBadge } from "../../components/common/StatusBadge";
import useGrievanceData from "../../hooks/useGrievanceData";

function Field({ label, children }) {
    return (
        <div>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 text-sm font-medium">{children}</dd>
        </div>
    );
}

function ManageCategories() {
    const { categories, loading, error, reload } = useGrievanceData();
    const [search, setSearch] = useState("");
    const [department, setDepartment] = useState("");
    const [selected, setSelected] = useState(null);

    const departmentOptions = useMemo(
        () => [...new Set(categories.map((c) => c.responsible_department))].sort().map((d) => ({ value: d, label: d })),
        [categories]
    );

    const rows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return categories.filter(
            (c) =>
                (!department || c.responsible_department === department) &&
                (!q || `${c.category} ${c.subcategory} ${c.category_code}`.toLowerCase().includes(q))
        );
    }, [categories, search, department]);

    const columns = [
        { key: "category_code", header: "Code", render: (c) => <span className="font-semibold text-sage">{c.category_code}</span> },
        { key: "category", header: "Category", render: (c) => <div><p className="font-medium">{c.category}</p><p className="text-xs text-slate-500">{c.subcategory}</p></div> },
        { key: "responsible_department", header: "Department", render: (c) => <span className="text-slate-600">{c.responsible_department}</span> },
        { key: "sla_days", header: "SLA", render: (c) => `${c.sla_days} d` },
        { key: "default_priority", header: "Priority", render: (c) => <PriorityBadge priority={c.default_priority} /> },
        { key: "sensitive", header: "Sensitive", render: (c) => (c.sensitive ? <SensitiveBadge /> : <span className="text-slate-400">No</span>) },
        { key: "action", header: "", render: (c) => <Button size="sm" variant="secondary" onClick={() => setSelected(c)}>Policy</Button> },
    ];

    return (
        <>
            <PageHeader title="Manage Categories" subtitle="Grievance categories and the policy applied to each." />
            <Notice tone="info" className="mb-6">
                Read-only view of live category policy from <code>GET /api/categories/</code>. The backend has no
                create or update category endpoints yet.
            </Notice>

            <Card padded={false}>
                <div className="flex flex-wrap items-end gap-3 border-b border-beige/70 p-5">
                    <div className="relative min-w-[200px] flex-1">
                        <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search categories"
                            aria-label="Search categories"
                            className="w-full rounded-xl border border-beige py-3 pl-11 pr-4 text-sm outline-none focus:border-sage focus:ring-2 focus:ring-sage/20"
                        />
                    </div>
                    <div className="w-full sm:w-64">
                        <Select aria-label="Filter by department" value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="All departments" options={departmentOptions} />
                    </div>
                </div>
                {error ? <ErrorState message={error} onRetry={reload} /> : loading ? <LoadingState /> : (
                    <DataTable columns={columns} rows={rows} rowKey="category_code" onRowClick={setSelected} emptyMessage="No categories match your filters." />
                )}
            </Card>

            <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `${selected.category_code} · ${selected.subcategory}` : ""} size="lg">
                {selected && (
                    <>
                        <dl className="grid gap-5 sm:grid-cols-2">
                            <Field label="Category">{selected.category}</Field>
                            <Field label="Responsible department">{selected.responsible_department}</Field>
                            <Field label="Default assignee">{selected.default_assignee || "—"}</Field>
                            <Field label="Resolution SLA">{selected.sla_days} days</Field>
                            <Field label="Default priority"><PriorityBadge priority={selected.default_priority} /></Field>
                            <Field label="Sensitive">{selected.sensitive ? "Yes" : "No"}</Field>
                            <Field label="Identity hiding">{selected.identity_hiding ? "Yes" : "No"}</Field>
                            <Field label="Auto-resolution allowed">{selected.auto_resolution_allowed ? "Yes" : "No"}</Field>
                        </dl>
                        {selected.policy_note && (
                            <p className="mt-5 rounded-xl bg-cream p-4 text-xs leading-5 text-slate-600">
                                <span className="font-semibold text-sage">Policy note: </span>
                                {selected.policy_note}
                            </p>
                        )}
                    </>
                )}
            </Modal>
        </>
    );
}

export default ManageCategories;
