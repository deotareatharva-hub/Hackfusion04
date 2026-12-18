import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Mail } from "lucide-react";
import AuthLayout from "../../components/layout/AuthLayout";
import Button from "../../components/common/Button";
import { Input } from "../../components/common/FormFields";
import PasswordInput from "../../components/common/PasswordInput";
import RoleSelector from "../../components/common/RoleSelector";
import Notice from "../../components/common/Notice";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "../../config/constants";
import { DEMO_ACCOUNTS } from "../../services/mock/authService";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Login() {
    const { user, login } = useAuth();
    const navigate = useNavigate();
    const [role, setRole] = useState("citizen");
    const [form, setForm] = useState({ email: "", password: "" });
    const [errors, setErrors] = useState({});
    const [submitError, setSubmitError] = useState("");

    if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;

    const validate = () => {
        const next = {};
        if (!form.email.trim()) next.email = "Email is required.";
        else if (!EMAIL_RE.test(form.email.trim())) next.email = "Enter a valid email address.";
        if (!form.password) next.password = "Password is required.";
        else if (form.password.length < 6) next.password = "Password must be at least 6 characters.";
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        setSubmitError("");
        if (!validate()) return;
        try {
            const account = login({ email: form.email, role });
            navigate(ROLE_HOME[account.role], { replace: true });
        } catch (err) {
            setSubmitError(err.message);
        }
    };

    const useDemo = () => {
        const account = DEMO_ACCOUNTS.find((a) => a.role === role);
        setForm({ email: account.email, password: "demo123" });
        setErrors({});
        setSubmitError("");
    };

    return (
        <AuthLayout title="Welcome back" subtitle="Sign in to continue to your GrievSathi workspace.">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <RoleSelector value={role} onChange={setRole} />

                <Input
                    label="Email address"
                    type="email"
                    icon={Mail}
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.com"
                    autoComplete="email"
                    error={errors.email}
                />

                <PasswordInput
                    label="Password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="At least 6 characters"
                    autoComplete="current-password"
                    error={errors.password}
                />

                {submitError && <Notice tone="error">{submitError}</Notice>}

                <Button type="submit" className="w-full">
                    Sign in
                </Button>

                <div className="rounded-xl border border-dashed border-beige bg-white p-4 text-xs leading-5 text-slate-500">
                    Demo mode: no real authentication exists yet, so passwords are not checked.{" "}
                    <button type="button" onClick={useDemo} className="font-semibold text-sage hover:underline">
                        Fill in the demo {role} account
                    </button>
                </div>

                <p className="text-center text-sm text-slate-500">
                    New to GrievSathi?{" "}
                    <Link to="/register" className="font-semibold text-sage hover:underline">
                        Create an account
                    </Link>
                </p>
            </form>
        </AuthLayout>
    );
}

export default Login;
