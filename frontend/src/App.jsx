import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { AuthProvider, useAuth } from "./context/AuthContext";
import { NotificationProvider } from "./context/NotificationContext";
import { ROLE_HOME } from "./config/constants";

import DashboardLayout from "./components/layout/DashboardLayout";
import ProtectedRoute from "./components/layout/ProtectedRoute";

import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";

import CitizenDashboard from "./pages/citizen/CitizenDashboard";
import SubmitGrievance from "./pages/citizen/SubmitGrievance";
import MyGrievances from "./pages/citizen/MyGrievances";
import TrackGrievance from "./pages/citizen/TrackGrievance";

import OfficerDashboard from "./pages/officer/OfficerDashboard";
import AssignedGrievances from "./pages/officer/AssignedGrievances";
import UpdateStatus from "./pages/officer/UpdateStatus";
import ResolutionManagement from "./pages/officer/ResolutionManagement";

import AdminDashboard from "./pages/admin/AdminDashboard";
import ManageUsers from "./pages/admin/ManageUsers";
import ManageDepartments from "./pages/admin/ManageDepartments";
import ManageCategories from "./pages/admin/ManageCategories";
import AllGrievances from "./pages/admin/AllGrievances";
import Analytics from "./pages/admin/Analytics";
import AIWorkflow from "./pages/admin/AIWorkflow";

import GrievanceDetails from "./pages/shared/GrievanceDetails";
import Notifications from "./pages/shared/Notifications";

// "/" and the legacy "/submit-grievance" path send people to the right place.
function HomeRedirect() {
    const { user } = useAuth();
    return <Navigate to={user ? ROLE_HOME[user.role] : "/login"} replace />;
}

function LegacySubmitRedirect() {
    const { user } = useAuth();
    return <Navigate to={user ? "/citizen/submit" : "/login"} replace />;
}

function App() {
    return (
        <AuthProvider>
            <NotificationProvider>
                <BrowserRouter>
                    <Routes>
                        <Route path="/" element={<HomeRedirect />} />
                        <Route path="/submit-grievance" element={<LegacySubmitRedirect />} />
                        <Route path="/login" element={<Login />} />
                        <Route path="/register" element={<Register />} />

                        <Route element={<ProtectedRoute roles={["citizen"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/citizen" element={<CitizenDashboard />} />
                                <Route path="/citizen/submit" element={<SubmitGrievance />} />
                                <Route path="/citizen/grievances" element={<MyGrievances />} />
                                <Route path="/citizen/grievances/:id" element={<GrievanceDetails />} />
                                <Route path="/citizen/track" element={<TrackGrievance />} />
                                <Route path="/citizen/notifications" element={<Notifications />} />
                            </Route>
                        </Route>

                        {/* Department Officer Routes */}
                        <Route element={<ProtectedRoute roles={["department_officer"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/department-officer" element={<OfficerDashboard />} />
                                <Route path="/department-officer/grievances" element={<AssignedGrievances />} />
                                <Route path="/department-officer/grievances/:id" element={<GrievanceDetails />} />
                                <Route path="/department-officer/grievances/:id/update" element={<UpdateStatus />} />
                                <Route path="/department-officer/resolutions" element={<ResolutionManagement />} />
                                <Route path="/department-officer/notifications" element={<Notifications />} />
                            </Route>
                        </Route>

                        {/* Grievance Officer Routes */}
                        <Route element={<ProtectedRoute roles={["grievance_officer"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/grievance-officer" element={<OfficerDashboard />} />
                                <Route path="/grievance-officer/grievances" element={<AssignedGrievances />} />
                                <Route path="/grievance-officer/grievances/:id" element={<GrievanceDetails />} />
                                <Route path="/grievance-officer/grievances/:id/update" element={<UpdateStatus />} />
                                <Route path="/grievance-officer/resolutions" element={<ResolutionManagement />} />
                                <Route path="/grievance-officer/notifications" element={<Notifications />} />
                            </Route>
                        </Route>

                        <Route element={<ProtectedRoute roles={["admin"]} />}>
                            <Route element={<DashboardLayout />}>
                                <Route path="/admin" element={<AdminDashboard />} />
                                <Route path="/admin/grievances" element={<AllGrievances />} />
                                <Route path="/admin/grievances/:id" element={<GrievanceDetails />} />
                                <Route path="/admin/users" element={<ManageUsers />} />
                                <Route path="/admin/departments" element={<ManageDepartments />} />
                                <Route path="/admin/categories" element={<ManageCategories />} />
                                <Route path="/admin/analytics" element={<Analytics />} />
                                <Route path="/admin/ai" element={<AIWorkflow />} />
                                <Route path="/admin/notifications" element={<Notifications />} />
                            </Route>
                        </Route>

                        <Route path="*" element={<HomeRedirect />} />
                    </Routes>
                </BrowserRouter>
            </NotificationProvider>
        </AuthProvider>
    );
}

export default App;
