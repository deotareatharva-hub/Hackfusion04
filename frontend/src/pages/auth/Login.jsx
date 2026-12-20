
import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";

import AuthLayout from "../../components/layout/AuthLayout";
import Notice from "../../components/common/Notice";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "../../config/constants";

function Login() {
    const { user, googleLogin } = useAuth();
    const navigate = useNavigate();
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    if (user) {
        return <Navigate to={ROLE_HOME[user.role] || "/login"} replace />;
    }

    const handleGoogleSuccess = async (credentialResponse) => {
        setError("");
        setLoading(true);

        try {
            if (!credentialResponse.credential) {
                throw new Error("Google did not return a credential.");
            }

            const account = await googleLogin(
                credentialResponse.credential
            );

            navigate(ROLE_HOME[account.role] || "/login", {
                replace: true,
            });
        } catch (err) {
            setError(
                err.response?.data?.detail ||
                err.message ||
                "Google login failed. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout
            title="Welcome to GrievSathi"
            subtitle="Sign in securely using your Google account."
        >
            <div className="space-y-5">
                {error && <Notice tone="error">{error}</Notice>}

                <div className="flex justify-center">
                    {loading ? (
                        <p className="text-sm text-slate-500">
                            Signing you in...
                        </p>
                    ) : (
                        <GoogleLogin
                            onSuccess={handleGoogleSuccess}
                            onError={() =>
                                setError("Google sign-in failed. Please try again.")
                            }
                            useOneTap={false}
                        />
                    )}
                </div>

                <p className="text-center text-xs text-slate-500">
                    New users will automatically be registered as citizens.
                </p>
            </div>
        </AuthLayout>
    );
}

export default Login;
