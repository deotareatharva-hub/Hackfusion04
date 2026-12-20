import { useEffect, useMemo, useState } from "react";
import { Search, UserPlus, RefreshCw } from "lucide-react";

import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Notice from "../../components/common/Notice";
import { ROLE_LABEL } from "../../config/constants";
import api from "../../services/api";


function ManageUsers() {
    const [users, setUsers] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const [form, setForm] = useState({
        full_name: "",
        email: "",
        role: "department_admin",
        department_id: "",
    });
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [invitationUrl, setInvitationUrl] = useState("");
    const [invitationExpiresAt, setInvitationExpiresAt] = useState("");
    const [copied, setCopied] = useState(false);

    const loadData = async () => {
        setLoading(true);
        setError("");
        try {
            const [usersResponse, departmentsResponse] = await Promise.all([
                api.get("/api/admin/users"),
                api.get("/api/departments/"),
            ]);
            setUsers(usersResponse.data);
            setDepartments(departmentsResponse.data);
        } catch (err) {
            setError(
                err.response?.data?.detail ||
                "Unable to load accounts. Sign in with a system administrator account."
            );
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, []);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        return users.filter((user) => (
            (!roleFilter || user.role === roleFilter) &&
            (!query ||
                user.full_name?.toLowerCase().includes(query) ||
                user.email?.toLowerCase().includes(query))
        ));
    }, [users, search, roleFilter]);

    const copyInvitationLink = async () => {
        if (!invitationUrl) return;

        try {
            await navigator.clipboard.writeText(invitationUrl);
            setCopied(true);
        } catch {
            // The read-only field remains available for manual selection/copy.
            const field = document.getElementById("generated-invitation-link");
            field?.focus();
            field?.select();
            setError("Automatic copy was blocked by the browser. Select the link and copy it manually.");
        }
    };

    const submitInvitation = async (event) => {
        event.preventDefault();
        setError("");
        setSuccess("");
        setInvitationUrl("");
        setCopied(false);

        if (!form.department_id) {
            setError("Select the department for this staff account.");
            return;
        }

        setSubmitting(true);
        try {
            const response = await api.post("/api/admin/users", {
                full_name: form.full_name.trim(),
                email: form.email.trim().toLowerCase(),
                role: form.role,
                department_id: Number(form.department_id),
            });

            setSuccess(response.data.message || "Staff invitation generated.");
            setInvitationUrl(response.data.invitation_url || "");
            setInvitationExpiresAt(response.data.expires_at || "");
            setForm({
                full_name: "",
                email: "",
                role: "department_admin",
                department_id: "",
            });
            await loadData();
        } catch (err) {
            setInvitationUrl("");
            setError(
                err.response?.data?.detail ||
                "Unable to create the staff invitation."
            );
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="space-y-6">
            <PageHeader
                title="Manage Users"
                subtitle="View platform accounts and generate one-time invitation links for department admins and officers."
                actions={
                    <button
                        type="button"
                        onClick={loadData}
                        disabled={loading}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50"
                    >
                        <RefreshCw size={16} />
                        Refresh
                    </button>
                }
            />

            {error && <Notice tone="error">{error}</Notice>}
            {success && <Notice tone="success">{success}</Notice>}

            {invitationUrl && (
                <Card title="One-time staff invitation link" subtitle="Copy this link and share it directly with the staff member. It is shown only once.">
                    <div className="space-y-3">
                        <textarea
                            id="generated-invitation-link"
                            readOnly
                            value={invitationUrl}
                            rows={3}
                            onFocus={(event) => event.target.select()}
                            className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 outline-none focus:border-sage"
                            aria-label="Generated staff invitation link"
                        />
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={copyInvitationLink}
                                className="rounded-xl bg-sage px-4 py-2.5 text-sm font-semibold text-white"
                            >
                                {copied ? "Copied" : "Copy invitation link"}
                            </button>
                            {invitationExpiresAt && (
                                <span className="text-xs text-slate-500">
                                    Expires: {new Date(invitationExpiresAt).toLocaleString()}
                                </span>
                            )}
                        </div>
                        <p className="text-xs leading-5 text-slate-500">
                            Treat this link like a password. Anyone who has it can activate this account before it expires.
                            The link expires after 24 hours and cannot be used twice. Generating another link revokes earlier unused links for this account.
                        </p>
                    </div>
                </Card>
            )}

            <Card title="Invite staff member" subtitle="Generate a one-time link, then copy and share it with the staff member yourself.">
                <form onSubmit={submitInvitation} className="grid gap-4 md:grid-cols-2">
                    <label className="block text-sm font-medium text-slate-700">
                        Full name
                        <input
                            required
                            minLength={2}
                            maxLength={100}
                            value={form.full_name}
                            onChange={(event) => setForm({ ...form, full_name: event.target.value })}
                            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-sage"
                            placeholder="Staff member name"
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                        Email address
                        <input
                            type="email"
                            required
                            value={form.email}
                            onChange={(event) => setForm({ ...form, email: event.target.value })}
                            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-sage"
                            placeholder="name@example.com"
                        />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                        Role
                        <select
                            value={form.role}
                            onChange={(event) => setForm({ ...form, role: event.target.value })}
                            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-sage"
                        >
                            <option value="department_admin">{ROLE_LABEL.department_admin}</option>
                            <option value="officer">{ROLE_LABEL.officer}</option>
                        </select>
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                        Department
                        <select
                            required
                            value={form.department_id}
                            onChange={(event) => setForm({ ...form, department_id: event.target.value })}
                            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal outline-none focus:border-sage"
                        >
                            <option value="">Select a department</option>
                            {departments.map((department) => (
                                <option key={department.id} value={department.id}>
                                    {department.department_code} — {department.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="md:col-span-2">
                        <button
                            type="submit"
                            disabled={submitting || loading || departments.length === 0}
                            className="inline-flex items-center gap-2 rounded-xl bg-sage px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            <UserPlus size={17} />
                            {submitting ? "Generating link..." : "Create account and generate link"}
                        </button>
                    </div>
                </form>
            </Card>

            <Card padded={false}>
                <div className="flex flex-wrap items-end gap-3 border-b border-beige/70 p-5">
                    <div className="relative min-w-[200px] flex-1">
                        <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search by name or email"
                            aria-label="Search users"
                            className="w-full rounded-xl border border-beige py-3 pl-11 pr-4 text-sm outline-none focus:border-sage focus:ring-2 focus:ring-sage/20"
                        />
                    </div>
                    <div className="w-full sm:w-56">
                        <select
                            aria-label="Filter by role"
                            value={roleFilter}
                            onChange={(event) => setRoleFilter(event.target.value)}
                            className="w-full rounded-xl border border-beige px-3 py-3 text-sm outline-none focus:border-sage"
                        >
                            <option value="">All roles</option>
                            {Object.entries(ROLE_LABEL).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {loading ? (
                    <p className="p-6 text-sm text-slate-500">Loading accounts...</p>
                ) : rows.length === 0 ? (
                    <p className="p-6 text-sm text-slate-500">No accounts match your search.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-sm">
                            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                                <tr>
                                    <th className="px-5 py-3">User</th>
                                    <th className="px-5 py-3">Role</th>
                                    <th className="px-5 py-3">Department</th>
                                    <th className="px-5 py-3">Account</th>
                                    <th className="px-5 py-3">MFA</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rows.map((user) => (
                                    <tr key={user.id}>
                                        <td className="px-5 py-4">
                                            <p className="font-semibold text-slate-800">{user.full_name}</p>
                                            <p className="text-xs text-slate-500">{user.email}</p>
                                        </td>
                                        <td className="px-5 py-4">{ROLE_LABEL[user.role] || user.role}</td>
                                        <td className="px-5 py-4">{user.department_name || "—"}</td>
                                        <td className="px-5 py-4">
                                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.is_active ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-700"}`}>
                                                {user.is_active ? "Active" : "Pending"}
                                            </span>
                                        </td>
                                        <td className="px-5 py-4">
                                            {user.role === "citizen" ? "Not required" : user.mfa_enabled ? "Enabled" : "Pending"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
}

export default ManageUsers;
