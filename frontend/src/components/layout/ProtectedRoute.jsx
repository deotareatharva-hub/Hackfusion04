import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ROLE_HOME } from "../../config/constants";

// Redirects to /login when signed out, and to the user's own home when the
// role is not allowed on this branch.
function ProtectedRoute({ roles }) {
    const { user } = useAuth();
    const location = useLocation();

    if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    if (roles && !roles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role]} replace />;
    return <Outlet />;
}

export default ProtectedRoute;
