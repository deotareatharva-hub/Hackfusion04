import { useAuth } from "../../context/AuthContext";


function DepartmentAdminDashboard() {
    const { user } = useAuth();

    return (
        <section className="space-y-6">
            <div>
                <p className="text-sm font-medium text-sage">Department workspace</p>
                <h1 className="mt-1 text-2xl font-bold text-slate-800">
                    Department Admin Dashboard
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                    Signed in as {user?.fullName || "Department Admin"}.
                </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <h2 className="text-base font-semibold text-slate-800">
                    Department grievance queue
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                    The department queue and officer assignment workflow will be connected
                    after the role permissions and grievance assignment APIs are migrated.
                    This account is restricted to its assigned department.
                </p>
            </div>
        </section>
    );
}

export default DepartmentAdminDashboard;
