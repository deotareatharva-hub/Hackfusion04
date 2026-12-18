import { LoaderCircle } from "lucide-react";

export function Spinner({ size = 18, className = "" }) {
    return <LoaderCircle size={size} className={`animate-spin text-sage ${className}`} />;
}

export function LoadingState({ message = "Loading…" }) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-14 text-sm text-slate-500" role="status">
            <Spinner size={28} />
            {message}
        </div>
    );
}
