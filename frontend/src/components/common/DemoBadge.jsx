import { FlaskConical } from "lucide-react";

// Marks UI that is backed by mock data / not connected to the backend.
function DemoBadge({ label = "Demo data", title = "Not connected to the backend", className = "" }) {
    return (
        <span
            title={title}
            className={`inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 ${className}`}
        >
            <FlaskConical size={12} />
            {label}
        </span>
    );
}

export default DemoBadge;
