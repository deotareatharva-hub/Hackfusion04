import { useEffect, useMemo, useState } from "react";
import { Search, UserPlus, RefreshCw, Building2, ClipboardList, Check } from "lucide-react";

import PageHeader from "../../components/common/PageHeader";
import Card from "../../components/common/Card";
import Notice from "../../components/common/Notice";
import { ROLE_LABEL } from "../../config/constants";
import api from "../../services/api";


function parseCsvRows(source) {
    const input = source.replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let value = "";
    let insideQuotes = false;

    for (let index = 0; index < input.length; index += 1) {
        const character = input[index];

        if (character === '"') {
            if (insideQuotes && input[index + 1] === '"') {
                value += '"';
                index += 1;
            } else {
                insideQuotes = !insideQuotes;
            }
        } else if (character === "," && !insideQuotes) {
            row.push(value);
            value = "";
        } else if ((character === "\n" || character === "\r") && !insideQuotes) {
            if (character === "\r" && input[index + 1] === "\n") index += 1;
            row.push(value);
            value = "";
            if (row.some((cell) => cell.trim())) rows.push(row);
            row = [];
        } else {
            value += character;
        }
    }

    if (insideQuotes) {
        throw new Error("The CSV contains an unclosed quotation mark.");
    }

    if (value.length || row.length) {
        row.push(value);
        if (row.some((cell) => cell.trim())) rows.push(row);
    }

    return rows;
}

function normalizeStaffRole(value) {
    const role = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
    if (["department_admin", "dept_admin", "department_administrator"].includes(role)) {
        return "department_admin";
    }
    if (role === "officer") return "officer";
    if (role === "supervisor") return "supervisor";
    return "";
}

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
    const [invitedRole, setInvitedRole] = useState("");
    const [invitationExpiresAt, setInvitationExpiresAt] = useState("");
    const [copied, setCopied] = useState(false);
    const [bulkRows, setBulkRows] = useState([]);
    const [bulkResults, setBulkResults] = useState([]);
    const [bulkError, setBulkError] = useState("");
    const [bulkSummary, setBulkSummary] = useState("");
    const [bulkSubmitting, setBulkSubmitting] = useState(false);
    const [bulkCopied, setBulkCopied] = useState(false);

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
        setInvitedRole("");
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
            setInvitedRole(response.data.user?.role || form.role);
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

    const downloadBulkTemplate = () => {
        const csv = [
            "full_name,email,role,department",
            "Asha Patil,asha@example.com,department_admin,Water Supply Department",
            "Rahul More,rahul@example.com,officer,Water Supply Department",
            "Neha Joshi,neha@example.com,supervisor,Water Supply Department",
        ].join("\n");
        const fileUrl = window.URL.createObjectURL(
            new Blob([csv], { type: "text/csv;charset=utf-8;" })
        );
        const link = document.createElement("a");
        link.href = fileUrl;
        link.download = "grievsathi-staff-template.csv";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.URL.revokeObjectURL(fileUrl);
    };

    const handleBulkFile = async (event) => {
        const file = event.target.files?.[0];
        setBulkRows([]);
        setBulkResults([]);
        setBulkError("");
        setBulkSummary("");
        setBulkCopied(false);
        if (!file) return;

        try {
            const csvRows = parseCsvRows(await file.text());
            if (csvRows.length < 2) {
                throw new Error("The CSV must contain a header row and at least one staff row.");
            }
            if (csvRows.length - 1 > 100) {
                throw new Error("Upload up to 100 staff members at a time.");
            }

            const headers = csvRows[0].map((header) =>
                header.trim().toLowerCase().replace(/[\s-]+/g, "_")
            );
            const hasName = headers.includes("full_name") || headers.includes("name");
            const hasEmail = headers.includes("email");
            const hasRole = headers.includes("role");
            const hasDepartment = ["department", "department_name", "department_code", "department_id"]
                .some((header) => headers.includes(header));
            if (!hasName || !hasEmail || !hasRole || !hasDepartment) {
                throw new Error(
                    "Required CSV columns: full_name, email, role, department. The department may be its name, code, or ID."
                );
            }

            const seenEmails = new Set();
            const parsedRows = csvRows.slice(1).map((cells, index) => {
                const read = (...keys) => {
                    const columnIndex = headers.findIndex((header) => keys.includes(header));
                    return columnIndex >= 0 ? (cells[columnIndex] || "").trim() : "";
                };
                const full_name = read("full_name", "name");
                const email = read("email").toLowerCase();
                const role = normalizeStaffRole(read("role"));
                const departmentValue = read(
                    "department",
                    "department_name",
                    "department_code",
                    "department_id"
                );
                const department = departments.find((item) => (
                    String(item.id) === departmentValue ||
                    item.name?.trim().toLowerCase() === departmentValue.toLowerCase() ||
                    item.department_code?.trim().toLowerCase() === departmentValue.toLowerCase()
                ));
                const errors = [];

                if (full_name.length < 2 || full_name.length > 100) {
                    errors.push("Enter a name between 2 and 100 characters.");
                }
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    errors.push("Enter a valid email address.");
                } else if (seenEmails.has(email)) {
                    errors.push("This email is duplicated in the CSV.");
                } else {
                    seenEmails.add(email);
                }
                if (!role) errors.push("Role must be department_admin or officer.");
                if (!department) errors.push("Department name, code, or ID was not found.");

                return {
                    row: index + 2,
                    full_name,
                    email,
                    role,
                    department_id: department?.id || "",
                    department_name: department?.name || departmentValue,
                    error: errors.join(" "),
                };
            });

            setBulkRows(parsedRows);
        } catch (err) {
            setBulkError(err.message || "Unable to read this CSV file.");
        } finally {
            event.target.value = "";
        }
    };

    const submitBulkInvitations = async () => {
        setBulkError("");
        setBulkSummary("");
        setBulkResults([]);
        setBulkCopied(false);

        const validRows = bulkRows.filter((row) => !row.error);
        const invalidRows = bulkRows.filter((row) => row.error);
        if (!validRows.length) {
            setBulkError("There are no valid rows to submit. Correct the CSV and upload it again.");
            return;
        }

        setBulkSubmitting(true);
        try {
            const response = await api.post("/api/admin/users/bulk", {
                staff: validRows.map((row) => ({
                    full_name: row.full_name,
                    email: row.email,
                    role: row.role,
                    department_id: Number(row.department_id),
                })),
            });
            const serverResults = (response.data.results || []).map((item) => {
                const sourceRow = validRows[(item.row || 1) - 1];
                return {
                    ...item,
                    row: sourceRow?.row ?? item.row,
                    department_name: sourceRow?.department_name || "",
                    source: "server",
                };
            });
            const clientResults = invalidRows.map((row) => ({
                row: row.row,
                status: "invalid",
                full_name: row.full_name,
                email: row.email,
                role: row.role,
                department_name: row.department_name,
                detail: row.error,
                source: "client",
            }));
            const combined = [...serverResults, ...clientResults]
                .sort((first, second) => first.row - second.row);
            setBulkResults(combined);
            setBulkSummary(
                (response.data.message || "Bulk invitation processing completed.") +
                (invalidRows.length ? " Invalid CSV rows were skipped." : "")
            );
            await loadData();
        } catch (err) {
            setBulkError(
                err.response?.data?.detail ||
                "Unable to process the bulk invitation request."
            );
        } finally {
            setBulkSubmitting(false);
        }
    };

    const copyAllBulkInvitations = async () => {
        const successful = bulkResults.filter(
            (item) => item.status === "created" && item.invitation_url
        );
        if (!successful.length) return;

        const text = successful.map((item) =>
            item.full_name + " (" + item.email + ") — " + item.invitation_url
        ).join("\n");
        try {
            await navigator.clipboard.writeText(text);
            setBulkCopied(true);
        } catch {
            setBulkError("Automatic copy was blocked by the browser. Copy each link from its field below.");
        }
    };

    return (
        <div className="space-y-6">
            <PageHeader
                title="Manage Users"
                subtitle="Manage platform accounts. Department admins receive an invitation link; officers are activated when a department admin assigns their first grievance."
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
                <Card title={invitedRole ? `${ROLE_LABEL[invitedRole]} invitation link` : "One-time staff invitation link"} subtitle={invitedRole ? `This link activates the ${ROLE_LABEL[invitedRole]} account you just created. Share it directly with that staff member.` : "Copy this link and share it directly with the staff member. It is shown only once."}>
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

            <Card title="Bulk register staff" subtitle="Upload department admins and officers. Every officer receives an activation link immediately after registration.">
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <button
                            type="button"
                            onClick={downloadBulkTemplate}
                            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-sage"
                        >
                            Download CSV template
                        </button>
                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-sage px-4 py-2.5 text-sm font-semibold text-white">
                            <UserPlus size={16} />
                            Choose CSV file
                            <input
                                type="file"
                                accept=".csv,text/csv"
                                onChange={handleBulkFile}
                                className="sr-only"
                            />
                        </label>
                        <span className="text-xs text-slate-500">Maximum 100 staff rows per upload.</span>
                    </div>

                    <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                        Required columns: <strong>full_name, email, role, department</strong>.
                        Role must be <code>department_admin</code> or <code>officer</code>.
                        Department can be its exact name, department code, or ID. Each email must be unique. Officers are added to the roster as pending and receive an activation email only when assigned a grievance.
                    </div>

                    {bulkError && <Notice tone="error">{bulkError}</Notice>}
                    {bulkSummary && <Notice tone="success">{bulkSummary}</Notice>}

                    {bulkRows.length > 0 && (
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm font-semibold text-slate-800">
                                    CSV preview: {bulkRows.filter((row) => !row.error).length} valid, {bulkRows.filter((row) => row.error).length} invalid
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setBulkRows([]);
                                        setBulkResults([]);
                                        setBulkSummary("");
                                        setBulkError("");
                                    }}
                                    className="text-sm font-semibold text-slate-500 underline"
                                >
                                    Clear file
                                </button>
                            </div>
                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="min-w-full text-left text-xs">
                                    <thead className="bg-slate-50 uppercase tracking-wide text-slate-500">
                                        <tr>
                                            <th className="px-3 py-2">CSV row</th>
                                            <th className="px-3 py-2">Name / email</th>
                                            <th className="px-3 py-2">Role</th>
                                            <th className="px-3 py-2">Department</th>
                                            <th className="px-3 py-2">Validation</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {bulkRows.map((row) => (
                                            <tr key={row.row}>
                                                <td className="px-3 py-3">{row.row}</td>
                                                <td className="px-3 py-3">
                                                    <p className="font-semibold text-slate-800">{row.full_name || "—"}</p>
                                                    <p className="text-slate-500">{row.email || "—"}</p>
                                                </td>
                                                <td className="px-3 py-3">{row.role ? ROLE_LABEL[row.role] : "Invalid"}</td>
                                                <td className="px-3 py-3">{row.department_name || "—"}</td>
                                                <td className={"px-3 py-3 " + (row.error ? "text-red-600" : "text-emerald-700")}>
                                                    {row.error || "Ready"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <button
                                type="button"
                                onClick={submitBulkInvitations}
                                disabled={bulkSubmitting || !bulkRows.some((row) => !row.error)}
                                className="inline-flex items-center gap-2 rounded-xl bg-sage px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                <UserPlus size={17} />
                                {bulkSubmitting ? "Creating invitations..." : "Create invitations for valid rows"}
                            </button>
                        </div>
                    )}

                    {bulkResults.length > 0 && (
                        <div className="space-y-3 border-t border-slate-200 pt-4">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <p className="text-sm font-semibold text-slate-800">
                                    Results: {bulkResults.filter((item) => item.status === "created").length} created, {bulkResults.filter((item) => item.status !== "created").length} not created
                                </p>
                                <button
                                    type="button"
                                    onClick={copyAllBulkInvitations}
                                    disabled={!bulkResults.some((item) => item.status === "created")}
                                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                                >
                                    {bulkCopied ? "All links copied" : "Copy all created invitation links"}
                                </button>
                            </div>
                            <div className="space-y-3">
                                {bulkResults.map((item) => (
                                    <div key={"row-" + item.row + "-" + item.email} className="rounded-xl border border-slate-200 p-3">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div>
                                                <p className="text-sm font-semibold text-slate-800">
                                                    Row {item.row}: {item.full_name || "Unnamed staff member"}
                                                </p>
                                                <p className="text-xs text-slate-500">{item.email} · {ROLE_LABEL[item.role] || item.role || "Unknown role"}</p>
                                            </div>
                                            <span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (item.status === "created" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700")}>
                                                {item.status === "created" ? (item.role === "officer" ? "Officer registered" : "Invitation created") : "Not created"}
                                            </span>
                                        </div>
                                        {item.invitation_url ? (
                                            <textarea
                                                readOnly
                                                value={item.invitation_url}
                                                rows={2}
                                                onFocus={(event) => event.target.select()}
                                                className="mt-3 w-full resize-y rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700"
                                                aria-label={"Invitation link for " + item.email}
                                            />
                                        ) : (
                                            <p className={"mt-2 text-xs " + (item.status === "created" ? "text-emerald-700" : "text-red-600")}>{item.status === "created" && item.role === "officer" ? "Officer registered. Activation link generation or email queueing needs attention; use the link above if available." : item.detail || "The row could not be processed."}</p>
                                        )}
                                        {item.expires_at && (
                                            <p className="mt-1 text-xs text-slate-500">
                                                Link expires: {new Date(item.expires_at).toLocaleString()}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                            <p className="text-xs leading-5 text-slate-500">
                                Staff activation links expire after 24 hours and can be used only once. Officer invitation emails are queued for the configured n8n workflow; verify delivery in Brevo transactional logs.
                            </p>
                        </div>
                    )}
                </div>
            </Card>

            <Card title={form.role === "officer" ? "Register officer" : form.role === "supervisor" ? "Invite supervisor" : "Invite department admin"} subtitle={form.role === "officer" ? "Register an officer and generate a one-time activation link immediately. The email is queued for delivery." : form.role === "supervisor" ? "Generate a one-time activation link for the department supervisor." : "Generate a one-time activation link for the department administrator."}>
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
                    <div className="md:col-span-2">
                        <p className="mb-2 block text-sm font-semibold text-slate-700">
                            Choose the staff account type
                        </p>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <button
                                type="button"
                                aria-pressed={form.role === "department_admin"}
                                onClick={() => {
                                    setForm({ ...form, role: "department_admin" });
                                    setInvitationUrl("");
                                    setInvitedRole("");
                                    setSuccess("");
                                    setCopied(false);
                                }}
                                className={`rounded-2xl border p-4 text-left transition ${form.role === "department_admin" ? "border-sage bg-sage/5 ring-2 ring-sage/20" : "border-slate-200 bg-white hover:border-sage/60"}`}
                            >
                                <span className="flex items-center justify-between">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                                        <Building2 size={20} />
                                    </span>
                                    {form.role === "department_admin" && <Check size={18} className="text-sage" />}
                                </span>
                                <span className="mt-3 block font-semibold text-slate-800">
                                    Invite Department Admin
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">
                                    Manage the department's grievance queue and officers.
                                </span>
                            </button>

                            <button
                                type="button"
                                aria-pressed={form.role === "officer"}
                                onClick={() => {
                                    setForm({ ...form, role: "officer" });
                                    setInvitationUrl("");
                                    setInvitedRole("");
                                    setSuccess("");
                                    setCopied(false);
                                }}
                                className={`rounded-2xl border p-4 text-left transition ${form.role === "officer" ? "border-sage bg-sage/5 ring-2 ring-sage/20" : "border-slate-200 bg-white hover:border-sage/60"}`}
                            >
                                <span className="flex items-center justify-between">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                                        <ClipboardList size={20} />
                                    </span>
                                    {form.role === "officer" && <Check size={18} className="text-sage" />}
                                </span>
                                <span className="mt-3 block font-semibold text-slate-800">
                                    Register Officer
                                </span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">
                                    Handle assigned grievances and submit progress updates.
                                </span>
                            </button>
                            <button
                                type="button"
                                aria-pressed={form.role === "supervisor"}
                                onClick={() => {
                                    setForm({ ...form, role: "supervisor" });
                                    setInvitationUrl("");
                                    setInvitedRole("");
                                    setSuccess("");
                                    setCopied(false);
                                }}
                                className={`rounded-2xl border p-4 text-left transition ${form.role === "supervisor" ? "border-sage bg-sage/5 ring-2 ring-sage/20" : "border-slate-200 bg-white hover:border-sage/60"}`}
                            >
                                <span className="flex items-center justify-between">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                                        <ClipboardList size={20} />
                                    </span>
                                    {form.role === "supervisor" && <Check size={18} className="text-sage" />}
                                </span>
                                <span className="mt-3 block font-semibold text-slate-800">Invite Supervisor</span>
                                <span className="mt-1 block text-xs leading-5 text-slate-500">Review escalated cases and monitor officer follow-up.</span>
                            </button>
                        </div>
                    </div>
                    <label className="block text-sm font-medium text-slate-700">
                        Assign department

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
                            {submitting ? "Saving..." : (form.role === "officer" ? "Register Officer" : form.role === "supervisor" ? "Generate Supervisor invitation" : "Generate Department Admin invitation")}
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
