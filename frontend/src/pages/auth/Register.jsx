import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Mail, Phone, UserRound } from "lucide-react";
import AuthLayout from "../../components/layout/AuthLayout";
import Button from "../../components/common/Button";
import { Input, Select } from "../../components/common/FormFields";
import PasswordInput from "../../components/common/PasswordInput";
import RoleSelector from "../../components/common/RoleSelector";
import Notice from "../../components/common/Notice";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "../../config/constants";
import { getCategories } from "../../services/categoryService";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Register() {
    const { user, register } = useAuth();
    const navigate = useNavigate();
    const [role, setRole] = useState("citizen");
    const [form, setForm] = useState({
        fullName: "",
        email: "",
        phone: "",
        departmentName: "",
        password: "",
        confirm: "",
    });
    const [departments, setDepartments] = useState([]);
    const [errors, setErrors] = useState({});
    const [submitError, setSubmitError] = useState("");

    // Departments come from the real categories endpoint (no hardcoding).
    useEffect(() => {
        let cancelled = false;
        getCategories()
            .then((cats) => {
                if (cancelled) return;
                setDepartments([...new Set(cats.map((c) => c.responsible_department))].sort());
            })
            .catch(() => {
                /* department list is optional; officers can still register */
            });
        return () => {
            cancelled = true;
        };
    }, []);

    if (user) return <Navigate to={ROLE_HOME[user.role]} replace />;

    const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

    const validate = () => {
        const next = {};
        if (form.fullName.trim().length < 3) next.fullName = "Enter your full name (at least 3 characters).";
        if (!EMAIL_RE.test(form.email.trim())) next.email = "Enter a valid email address.";
        if (form.phone && !/^\d{10}$/.test(form.phone.trim())) next.phone = "Phone number must be 10 digits.";
        if (form.password.length < 6) next.password = "Password must be at least 6 characters.";
        if (form.confirm !== form.password) next.confirm = "Passwords do not match.";
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        setSubmitError("");
        if (!validate()) return;
        try {
            const account = register({ ...form, role });
            navigate(ROLE_HOME[account.role], { replace: true });
        } catch (err) {
            setSubmitError(err.message);
        }
    };

    return (
        <AuthLayout title="Create your account" subtitle="Join GrievSathi to submit and track grievances.">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <RoleSelector value={role} onChange={setRole} roles={["citizen", "officer"]} />

                <Input label="Full name" icon={UserRound} value={form.fullName} onChange={set("fullName")} placeholder="Your full name" autoComplete="name" error={errors.fullName} />
                <Input label="Email address" type="email" icon={Mail} value={form.email} onChange={set("email")} placeholder="you@example.com" autoComplete="email" error={errors.email} />
                <Input label="Phone (optional)" type="tel" icon={Phone} value={form.phone} onChange={set("phone")} placeholder="10-digit mobile number" autoComplete="tel" error={errors.phone} />

                {role === "officer" && (
                    <Select
                        label="Department"
                        value={form.departmentName}
                        onChange={set("departmentName")}
                        placeholder={departments.length ? "Select your department" : "Departments unavailable"}
                        options={departments.map((d) => ({ value: d, label: d }))}
                        hint="Loaded from the backend category policy."
                    />
                )}

                <PasswordInput label="Password" value={form.password} onChange={set("password")} placeholder="At least 6 characters" autoComplete="new-password" error={errors.password} />
                <PasswordInput label="Confirm password" value={form.confirm} onChange={set("confirm")} placeholder="Re-enter password" autoComplete="new-password" error={errors.confirm} />

                {submitError && <Notice tone="error">{submitError}</Notice>}

                <Button type="submit" className="w-full">
                    Create account
                </Button>

                <p className="text-center text-xs leading-5 text-slate-500">
                    Demo mode: accounts are saved in this browser only. Citizen submissions use the seeded
                    backend citizen (ID 1) until real authentication is added. Administrator accounts are not self-service.
                </p>

                <p className="text-center text-sm text-slate-500">
                    Already registered?{" "}
                    <Link to="/login" className="font-semibold text-sage hover:underline">
                        Sign in
                    </Link>
                </p>
            </form>
        </AuthLayout>
    );
}

export default Register;
