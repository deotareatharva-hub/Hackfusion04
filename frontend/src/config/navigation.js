import {
    LayoutDashboard,
    PlusCircle,
    FileText,
    Search,
    Bell,
    ClipboardList,
    CheckCircle2,
    Users,
    Building2,
    Tags,
    BarChart3,
    Sparkles,
} from "lucide-react";

// Sidebar entries per role. `end` makes NavLink match the exact path only.
export const NAVIGATION = {
    citizen: [
        { name: "Dashboard", to: "/citizen", icon: LayoutDashboard, end: true },
        { name: "Submit Grievance", to: "/citizen/submit", icon: PlusCircle },
        { name: "My Grievances", to: "/citizen/grievances", icon: FileText },
        { name: "Track Grievance", to: "/citizen/track", icon: Search },
        { name: "Notifications", to: "/citizen/notifications", icon: Bell },
    ],
    officer: [
        { name: "Dashboard", to: "/officer", icon: LayoutDashboard, end: true },
        { name: "Assigned Grievances", to: "/officer/grievances", icon: ClipboardList },
        { name: "Resolution Management", to: "/officer/resolutions", icon: CheckCircle2 },
        { name: "Notifications", to: "/officer/notifications", icon: Bell },
    ],
    admin: [
        { name: "Dashboard", to: "/admin", icon: LayoutDashboard, end: true },
        { name: "All Grievances", to: "/admin/grievances", icon: FileText },
        { name: "Manage Users", to: "/admin/users", icon: Users },
        { name: "Manage Departments", to: "/admin/departments", icon: Building2 },
        { name: "Manage Categories", to: "/admin/categories", icon: Tags },
        { name: "Analytics & Reports", to: "/admin/analytics", icon: BarChart3 },
        { name: "AI Workflow", to: "/admin/ai", icon: Sparkles },
        { name: "Notifications", to: "/admin/notifications", icon: Bell },
    ],
};

// Title shown in the navbar: the longest nav path that prefixes the current URL.
export function getPageTitle(role, pathname) {
    const items = NAVIGATION[role] || [];
    const match = items
        .filter((i) => pathname === i.to || pathname.startsWith(`${i.to}/`))
        .sort((a, b) => b.to.length - a.to.length)[0];
    return match?.name || "GrievSathi";
}
