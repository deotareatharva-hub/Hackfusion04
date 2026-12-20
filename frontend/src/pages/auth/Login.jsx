import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";

import AuthLayout from "../../components/layout/AuthLayout";
import Notice from "../../components/common/Notice";
import PasswordInput from "../../components/common/PasswordInput";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "../../config/constants";


function Login() {
    const {
        user,
        googleLogin,
        staffLogin,
        setupStaffMfa,
        confirmStaffMfa,
        verifyStaffMfa,
    } = useAuth();
    const navigate = useNavigate();

    const [mode, setMode] = useState("citizen");
    const [stage, setStage] = useState("credentials");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [code, setCode] = useState("");
    const [setupToken, setSetupToken] = useState("");
    const [mfaToken, setMfaToken] = useState("");
    const [secret, setSecret] = useState("");
    const [qrCode, setQrCode] = useState("");
    const [recoveryCodes, setRecoveryCodes] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    if (user && stage !== "recovery") {
        return <Navigate to={ROLE_HOME[user.role] || "/login"} replace />;
    }

    const showError = (err, fallback) => {
        setError(
            err.response?.data?.detail ||
            err.message ||
            fallback
        );
    };

    const handleGoogleSuccess = async (credentialResponse) => {
        setError("");
        setLoading(true);

        try {
            if (!credentialResponse.credential) {
                throw new Error("Google did not return a credential.");
            }

            const account = await googleLogin(credentialResponse.credential);
            navigate(ROLE_HOME[account.role] || "/login", { replace: true });
        } catch (err) {
            showError(err, "Google login failed. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleStaffLogin = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            const result = await staffLogin({ email, password });

            if (result.mfa_required) {
                setMfaToken(result.mfa_token);
                setStage("verify");
                return;
            }

            if (result.mfa_setup_required) {
                setSetupToken(result.mfa_setup_token);
                const setup = await setupStaffMfa(result.mfa_setup_token);
                const parsed = new URL(setup.provisioning_uri);
                setSecret(parsed.searchParams.get("secret") || "");
                setQrCode(setup.qr_code_data_url || "");
                setStage("setup");
                return;
            }

            throw new Error("The authentication server returned an unexpected response.");
        } catch (err) {
            showError(err, "Unable to sign in. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyMfa = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            const account = await verifyStaffMfa(mfaToken, code.trim());
            navigate(ROLE_HOME[account.role] || "/login", { replace: true });
        } catch (err) {
            showError(err, "Unable to verify your authenticator code.");
        } finally {
            setLoading(false);
        }
    };

    const handleConfirmMfa = async (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);

        try {
            const result = await confirmStaffMfa(setupToken, code.trim());
            setRecoveryCodes(result.recoveryCodes);
            setStage("recovery");
        } catch (err) {
            showError(err, "Unable to complete authenticator setup.");
        } finally {
            setLoading(false);
        }
    };

    const finishRecovery = () => {
        if (!user) return;
        navigate(ROLE_HOME[user.role] || "/login", { replace: true });
    };

    return (
        <AuthLayout
            title={
                stage === "setup" ? "Set up two-factor authentication" :
                stage === "verify" ? "Verify your identity" :
                stage === "recovery" ? "Save your recovery codes" :
                "Welcome to GrievSathi"
            }
            subtitle={
                stage === "setup" ? "Add GrievSathi to an authenticator app before continuing." :
                stage === "verify" ? "Enter the current code from your authenticator app." :
                stage === "recovery" ? "These one-time codes are shown only once." :
                "Choose how you want to sign in."
            }
        >
            <div className="space-y-5">
                {error && <Notice tone="error">{error}</Notice>}

                {stage === "credentials" && (
                    <>
                        <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                            <button
                                type="button"
                                onClick={() => { setMode("citizen"); setError(""); }}
                                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${mode === "citizen" ? "bg-white text-sage shadow-sm" : "text-slate-500"}`}
                            >
                                Citizen
                            </button>
                            <button
                                type="button"
                                onClick={() => { setMode("staff"); setError(""); }}
                                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${mode === "staff" ? "bg-white text-sage shadow-sm" : "text-slate-500"}`}
                            >
                                Official staff
                            </button>
                        </div>

                        {mode === "citizen" ? (
                            <div className="space-y-4">
                                <p className="text-sm text-slate-600">
                                    Citizens can sign in directly with a verified Google account.
                                </p>
                                <div className="flex justify-center">
                                    {loading ? (
                                        <p className="text-sm text-slate-500">Signing you in...</p>
                                    ) : (
                                        <GoogleLogin
                                            onSuccess={handleGoogleSuccess}
                                            onError={() => setError("Google sign-in failed. Please try again.")}
                                            useOneTap={false}
                                        />
                                    )}
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={handleStaffLogin} className="space-y-4">
                                <div>
                                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                                        Official email address
                                    </label>
                                    <input
                                        type="email"
                                        autoComplete="username"
                                        required
                                        value={email}
                                        onChange={(event) => setEmail(event.target.value)}
                                        placeholder="name@department.gov"
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-sage"
                                    />
                                </div>
                                <PasswordInput
                                    label="Password"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    autoComplete="current-password"
                                    placeholder="Your account password"
                                />
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full rounded-xl bg-sage px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                                >
                                    {loading ? "Signing in..." : "Continue"}
                                </button>
                                <p className="text-xs leading-5 text-slate-500">
                                    Staff accounts are created by the system administrator. Use the invitation link to activate your account.
                                </p>
                            </form>
                        )}
                    </>
                )}

                {stage === "setup" && (
                    <form onSubmit={handleConfirmMfa} className="space-y-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <p className="text-sm font-semibold text-slate-800">
                                Scan this QR code with your authenticator app
                            </p>
                            {qrCode && (
                                <div className="mt-3 flex justify-center rounded-lg bg-white p-4">
                                    <img src={qrCode} alt="GrievSathi authenticator setup QR code" className="h-52 w-52" />
                                </div>
                            )}
                            <p className="mt-3 text-xs text-slate-600">
                                Or enter this setup key manually:
                            </p>
                            <p className="mt-2 break-all rounded-lg bg-white p-3 font-mono text-sm tracking-wider text-slate-800">
                                {secret || "Authenticator key unavailable"}
                            </p>
                            <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs leading-5 text-slate-600">
                                <li>Open Google Authenticator, Microsoft Authenticator or another TOTP app.</li>
                                <li>Choose to add an account by scanning a QR code.</li>
                                <li>If scanning is unavailable, enter the setup key above and select time-based code.</li>
                                <li>Enter the six-digit code generated by the app below.</li>
                            </ol>
                        </div>
                        <label className="block text-sm font-medium text-slate-700">
                            Six-digit authenticator code
                            <input
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                required
                                value={code}
                                onChange={(event) => setCode(event.target.value)}
                                maxLength={6}
                                placeholder="123456"
                                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-3 text-center font-mono text-lg tracking-[0.4em] outline-none focus:border-sage"
                            />
                        </label>
                        <button
                            type="submit"
                            disabled={loading || code.length !== 6}
                            className="w-full rounded-xl bg-sage px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                        >
                            {loading ? "Verifying..." : "Enable two-factor authentication"}
                        </button>
                    </form>
                )}

                {stage === "verify" && (
                    <form onSubmit={handleVerifyMfa} className="space-y-4">
                        <p className="text-sm text-slate-600">
                            Enter a six-digit authenticator code. You may also enter one of your unused recovery codes.
                        </p>
                        <input
                            autoComplete="one-time-code"
                            required
                            value={code}
                            onChange={(event) => setCode(event.target.value)}
                            maxLength={32}
                            placeholder="Authenticator or recovery code"
                            className="w-full rounded-xl border border-slate-200 px-3 py-3 text-center font-mono text-sm outline-none focus:border-sage"
                        />
                        <button
                            type="submit"
                            disabled={loading || code.trim().length < 6}
                            className="w-full rounded-xl bg-sage px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                        >
                            {loading ? "Verifying..." : "Verify and sign in"}
                        </button>
                        <button
                            type="button"
                            onClick={() => { setStage("credentials"); setCode(""); setMfaToken(""); }}
                            className="w-full text-sm text-slate-500 hover:text-sage"
                        >
                            Back to staff login
                        </button>
                    </form>
                )}

                {stage === "recovery" && (
                    <div className="space-y-4">
                        <Notice tone="success">
                            Two-factor authentication is enabled. Save these recovery codes somewhere secure.
                        </Notice>
                        <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                            {recoveryCodes.map((recoveryCode) => (
                                <code key={recoveryCode} className="rounded bg-white px-2 py-2 text-center text-xs">
                                    {recoveryCode}
                                </code>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(recoveryCodes.join("\n"))}
                            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
                        >
                            Copy recovery codes
                        </button>
                        <button
                            type="button"
                            onClick={finishRecovery}
                            className="w-full rounded-xl bg-sage px-4 py-3 text-sm font-semibold text-white"
                        >
                            I have saved my codes — continue
                        </button>
                    </div>
                )}
            </div>
        </AuthLayout>
    );
}

export default Login;
