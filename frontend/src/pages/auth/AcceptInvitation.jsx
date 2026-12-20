import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import AuthLayout from "../../components/layout/AuthLayout";
import Notice from "../../components/common/Notice";
import PasswordInput from "../../components/common/PasswordInput";
import { useAuth } from "../../context/AuthContext";

const ROLE_LOGIN_PATH = {
    system_admin: "/login/admin",
    department_admin: "/login/department-admin",
    officer: "/login/officer",
};

const ROLE_LABEL = {
    system_admin: "System Admin",
    department_admin: "Department Admin",
    officer: "Officer",
};

function AcceptInvitation() {
    // The invitation token is carried in the URL fragment, which is not sent
    // to Vercel, Render, or Referer headers.
    const [invitationToken] = useState(() => {
        const fragment = window.location.hash.startsWith("#")
            ? window.location.hash.slice(1)
            : "";
        return new URLSearchParams(fragment).get("token") || "";
    });

    // Remove the bearer token from browser history after it has been captured.
    // Keeping this side effect in useEffect is safe with React Strict Mode.
    useEffect(() => {
        if (!invitationToken) return;

        window.history.replaceState(
            {},
            document.title,
            window.location.pathname + window.location.search
        );
    }, [invitationToken]);
    const { activateStaffAccount, logout } = useAuth();

    // An invitation belongs to its own account. Clear any previous user's
    // session so an already signed-in officer/admin cannot hijack the redirect.
    useEffect(() => {
        logout();
    }, [logout]);

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [activated, setActivated] = useState(false);
    const [activatedRole, setActivatedRole] = useState("");
    const [roleLoginPath, setRoleLoginPath] = useState("/login");

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!invitationToken) {
            setError("This invitation link is missing its token. Ask your system administrator to send a new invitation.");
            return;
        }

        if (password !== confirmPassword) {
            setError("The passwords do not match.");
            return;
        }

        setLoading(true);
        try {
            const result = await activateStaffAccount({
                invitationToken,
                password,
                confirmPassword,
            });

            // The backend identifies the account from the one-time invitation,
            // so this role is authoritative rather than taken from the URL.
            setActivatedRole(result.role || "");
            setRoleLoginPath(ROLE_LOGIN_PATH[result.role] || "/login");
            setActivated(true);
        } catch (err) {
            setError(
                err.response?.data?.detail ||
                err.message ||
                "Unable to activate this account."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout
            title={activated ? "Account activated" : "Activate your staff account"}
            subtitle={activated
                ? "Your password is set. Continue to your role-specific sign-in to configure two-factor authentication."
                : "Create a strong password for your GrievSathi staff account."}
        >
            {activated ? (
                <div className="space-y-4">
                    <Notice tone="success">
                        Your {ROLE_LABEL[activatedRole] || "staff"} account has been activated. Continue to the matching sign-in page to configure two-factor authentication.
                    </Notice>
                    <Link
                        to={roleLoginPath}
                        className="block w-full rounded-xl bg-sage px-4 py-3 text-center text-sm font-semibold text-white"
                    >
                        Continue to {ROLE_LABEL[activatedRole] || "staff"} login
                    </Link>
                </div>
            ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                    {error && <Notice tone="error">{error}</Notice>}
                    <PasswordInput
                        label="Create password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete="new-password"
                        placeholder="At least 12 characters"
                    />
                    <PasswordInput
                        label="Confirm password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        autoComplete="new-password"
                        placeholder="Enter the same password again"
                    />
                    <p className="text-xs leading-5 text-slate-500">
                        Use at least 12 characters. Do not reuse a password from another service.
                    </p>
                    <button
                        type="submit"
                        disabled={loading || password.length < 12 || confirmPassword.length < 12}
                        className="w-full rounded-xl bg-sage px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                    >
                        {loading ? "Activating..." : "Set password and activate"}
                    </button>
                </form>
            )}
        </AuthLayout>
    );
}

export default AcceptInvitation;
