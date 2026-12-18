import { useMemo, useState } from "react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Notice from "../../components/common/Notice";
import { LoadingState } from "../../components/common/Loading";
import { ErrorState } from "../../components/common/States";
import useGrievanceData from "../../hooks/useGrievanceData";

function ManageDepartments() {
    const { grievances, categories, loading, error, reload } = useGrievanceData();
    const [selected, setSelected] = useState(null);

    // No departments endpoint exists, so departments are derived from the real categories endpoint.
    const departments = useMemo(() => {
        const map = new Map();
        categories.forEach((c) => {
            const key = c.responsible_department_id;
            const d = map.get(key) || { id: key, name: c.responsible_department, categories: [], assignee: c.default_assignee };
            d.categories.push(c);
            map.set(key, d);
        });
        return [...map.values()]
            .map((d) => ({
                ...d,
                avgSla: Math.round((d.categories.reduce((s, c) => s + c.sla_days, 0) / d.categories.length) * 10) / 10,
                grievanceCount: grievances.filter((g) => g.departmentId === d.id).length,
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [categories, grievances]);

    const columns = [
        { key: "name", header: "Department", render: (d) => <span className="font-medium">{d.name}</span> },
        { key: "categories", header: "Categories", render: (d) => d.categories.length },
        { key: "avgSla", header: "Avg. SLA", render: (d) => `${d.avgSla} days` },
        { key: "grievanceCount", header: "Grievances", render: (d) => d.grievanceCount },
        { key: "action", header: "", render: (d) => <Button size="sm" variant="secondary" onClick={() => setSelected(d)}>View</Button> },
    ];

    return (
        <>
            <PageHeader title="Manage Departments" subtitle="Departments responsible for grievance categories." />
            <Notice tone="info" className="mb-6">
                Read-only view. There is no departments endpoint yet, so this list is derived from the live category
                policy (<code>GET /api/categories/</code>). Creating or editing departments needs backend support.
            </Notice>

            <Card padded={false}>
                {error ? (
                    <ErrorState message={error} onRetry={reload} />
                ) : loading ? (
                    <LoadingState />
                ) : (
                    <DataTable columns={columns} rows={departments} onRowClick={setSelected} emptyMessage="No departments found." />
                )}
            </Card>

            <Modal open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name || ""} size="lg">
                {selected && (
                    <div className="space-y-4">
                        <p className="text-sm text-slate-600">
                            {selected.grievanceCount} grievance(s) · default assignee: {selected.assignee || "—"}
                        </p>
                        <ul className="divide-y divide-beige/60 rounded-xl border border-beige">
                            {selected.categories.map((c) => (
                                <li key={c.category_code} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                                    <div>
                                        <p className="font-medium">{c.category}</p>
                                        <p className="text-xs text-slate-500">{c.subcategory}</p>
                                    </div>
                                    <span className="shrink-0 text-xs font-semibold text-sage">{c.sla_days} days SLA</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </Modal>
        </>
    );
}

export default ManageDepartments;
