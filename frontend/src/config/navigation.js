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
    AlertTriangle,
    Activity,
    ShieldCheck,
} from "lucide-react";

export const NAVIGATION = {
    citizen: [
        { name: "Dashboard", to: "/citizen", icon: LayoutDashboard, end: true },
        { name: "Submit Grievance", to: "/citizen/submit", icon: PlusCircle },
        { name: "My Grievances", to: "/citizen/grievances", icon: FileText },
        { name: "Track Grievance", to: "/citizen/track", icon: Search },
        { name: "Notifications", to: "/citizen/notifications", icon: Bell },
    ],

    department_officer: [
        { name: "Dashboard", to: "/department-officer", icon: LayoutDashboard, end: true },
        { name: "Department Grievances", to: "/department-officer/grievances", icon: ClipboardList },
        { name: "Resolution Management", to: "/department-officer/resolutions", icon: CheckCircle2 },
        { name: "Notifications", to: "/department-officer/notifications", icon: Bell },
    ],

    grievance_officer: [
        { name: "Dashboard", to: "/grievance-officer", icon: LayoutDashboard, end: true },
        { name: "All Grievances", to: "/grievance-officer/grievances", icon: FileText },
        { name: "Escalated Grievances", to: "/grievance-officer/escalations", icon: AlertTriangle },
        { name: "Monitoring", to: "/grievance-officer/monitoring", icon: Activity },
        { name: "Resolution Oversight", to: "/grievance-officer/resolutions", icon: ShieldCheck },
        { name: "Notifications", to: "/grievance-officer/notifications", icon: Bell },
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

export function getPageTitle(role, pathname) {
    const items = NAVIGATION[role] || [];

    const match = items
        .filter((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))
        .sort((a, b) => b.to.length - a.to.length)[0];

    return match?.name || "GrievSathi";
}
export const DEMO_CITIZEN_ID = 1;