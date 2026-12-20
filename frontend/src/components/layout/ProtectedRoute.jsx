
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "../../config/constants";

function ProtectedRoute({ roles }) {
    const { user, isLoading } = useAuth();
    const location = useLocation();

    // Wait until JWT session restoration is complete
    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <p className="text-slate-500">Loading your account...</p>
            </div>
        );
    }

    if (!user) {
        return (
            <Navigate
                to="/login"
                replace
                state={{ from: location.pathname }}
            />
        );
    }

    if (roles && !roles.includes(user.role)) {
        return <Navigate to={ROLE_HOME[user.role] || "/login"} replace />;
    }

    return <Outlet />;
}

export default ProtectedRoute;
