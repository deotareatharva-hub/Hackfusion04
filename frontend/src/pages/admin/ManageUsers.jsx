import { useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Button from "../../components/common/Button";
import DataTable from "../../components/common/DataTable";
import DemoBadge from "../../components/common/DemoBadge";
import Modal from "../../components/common/Modal";
import Notice from "../../components/common/Notice";
import { Input, Select } from "../../components/common/FormFields";
import { ROLE_LABEL } from "../../config/constants";
import { addUser, getUsers, setUserActive } from "../../services/mock/userService";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY = { fullName: "", email: "", role: "citizen", departmentName: "" };

function ManageUsers() {
    const [users, setUsers] = useState(() => getUsers());
    const [search, setSearch] = useState("");
    const [role, setRole] = useState("");
    const [modalOpen, setModalOpen] = useState(false);
    const [form, setForm] = useState(EMPTY);
    const [errors, setErrors] = useState({});

    const refresh = () => setUsers(getUsers());

    const rows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users.filter(
            (u) =>
                (!role || u.role === role) &&
                (!q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
        );
    }, [users, search, role]);

    const submit = () => {
        const next = {};
        if (form.fullName.trim().length < 3) next.fullName = "Enter the full name.";
        if (!EMAIL_RE.test(form.email.trim())) next.email = "Enter a valid email.";
        setErrors(next);
        if (Object.keys(next).length) return;
        try {
            addUser(form);
            refresh();
            setModalOpen(false);
            setForm(EMPTY);
        } catch (err) {
            setErrors({ email: err.message });
        }
    };

    const columns = [
        { key: "fullName", header: "Name", render: (u) => <span className="font-medium">{u.fullName}</span> },
        { key: "email", header: "Email", render: (u) => <span className="text-slate-600">{u.email}</span> },
        { key: "role", header: "Role", render: (u) => <span className="rounded-full bg-sage-light/30 px-2.5 py-1 text-xs font-semibold text-sage">{ROLE_LABEL[u.role]}</span> },
        { key: "departmentName", header: "Department", render: (u) => <span className="text-slate-600">{u.departmentName || "—"}</span> },
        {
            key: "active",
            header: "Status",
            render: (u) => (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${u.active ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-500"}`}>
                    {u.active ? "Active" : "Inactive"}
                </span>
            ),
        },
        {
            key: "action",
            header: "",
            render: (u) => (
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                        setUserActive(u.id, !u.active);
                        refresh();
                    }}
                >
                    {u.active ? "Deactivate" : "Activate"}
                </Button>
            ),
        },
    ];

    return (
        <>
            <PageHeader
                title="Manage Users"
                subtitle="Citizens, officers and administrators on the platform."
                badge={<DemoBadge label="Demo user directory" title="No users endpoint exists on the backend yet" />}
                actions={<Button icon={UserPlus} onClick={() => setModalOpen(true)}>Add User</Button>}
            />
            <Notice tone="info" className="mb-6">
                User accounts aren&apos;t exposed by the backend yet. This directory is sample data plus accounts
                created in this browser; changes are not saved to the database.
            </Notice>

            <Card padded={false}>
                <div className="flex flex-wrap items-end gap-3 border-b border-beige/70 p-5">
                    <div className="relative min-w-[200px] flex-1">
                        <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search by name or email"
                            aria-label="Search users"
                            className="w-full rounded-xl border border-beige py-3 pl-11 pr-4 text-sm outline-none focus:border-sage focus:ring-2 focus:ring-sage/20"
                        />
                    </div>
                    <div className="w-full sm:w-44">
                        <Select
                            aria-label="Filter by role"
                            value={role}
                            onChange={(e) => setRole(e.target.value)}
                            placeholder="All roles"
                            options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))}
                        />
                    </div>
                </div>
                <DataTable columns={columns} rows={rows} emptyMessage="No users match your search." />
            </Card>

            <Modal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                title="Add User"
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
                        <Button onClick={submit}>Add user</Button>
                    </>
                }
            >
                <div className="space-y-4">
                    <Input label="Full name" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} error={errors.fullName} />
                    <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} />
                    <Select
                        label="Role"
                        value={form.role}
                        onChange={(e) => setForm({ ...form, role: e.target.value })}
                        options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))}
                    />
                    {form.role === "officer" && (
                        <Input label="Department (optional)" value={form.departmentName} onChange={(e) => setForm({ ...form, departmentName: e.target.value })} />
                    )}
                    <p className="text-xs text-slate-500">Saved in this browser only (demo).</p>
                </div>
            </Modal>
        </>
    );
}

export default ManageUsers;
