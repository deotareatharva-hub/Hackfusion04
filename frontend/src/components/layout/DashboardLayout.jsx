import { useState } from "react";
import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import Navbar from "./Navbar";

// Role-aware shell. Pages render through <Outlet /> (or `children` if given).
function DashboardLayout({ children }) {
    const [sidebarOpen, setSidebarOpen] = useState(false);

    return (
        <div className="min-h-screen bg-cream text-slate-800">
            <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

            <main className="min-h-screen lg:ml-72">
                <Navbar setSidebarOpen={setSidebarOpen} />

                <div className="mx-auto max-w-7xl p-5 sm:p-8">
                    {children ?? <Outlet />}
                </div>
            </main>
        </div>
    );
}

export default DashboardLayout;
