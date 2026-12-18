import { ShieldCheck, Clock, Sparkles } from "lucide-react";
import DemoBadge from "../common/DemoBadge";

const POINTS = [
    { icon: ShieldCheck, text: "Policy-driven routing to the right department" },
    { icon: Clock, text: "Transparent tracking with SLA visibility" },
    { icon: Sparkles, text: "AI-assisted processing (planned)" },
];

// Split-screen shell shared by Login and Register.
function AuthLayout({ title, subtitle, children }) {
    return (
        <div className="grid min-h-screen bg-cream lg:grid-cols-2">
            <aside className="relative hidden overflow-hidden bg-sage p-12 text-white lg:flex lg:flex-col lg:justify-between">
                <div className="relative z-10">
                    <h1 className="text-3xl font-bold">GrievSathi</h1>
                    <p className="mt-1 text-sm text-white/80">Smart Grievance Redressal Platform</p>
                </div>

                <div className="relative z-10 max-w-md">
                    <h2 className="text-4xl font-bold leading-tight">
                        Your voice matters.
                        <br />
                        We&apos;re here to help.
                    </h2>
                    <p className="mt-4 text-sm leading-6 text-white/80">
                        Report public issues, follow every step of the resolution, and hold
                        departments accountable — all in one place.
                    </p>
                    <ul className="mt-8 space-y-4">
                        {POINTS.map(({ icon: Icon, text }) => (
                            <li key={text} className="flex items-center gap-3 text-sm">
                                <span className="rounded-lg bg-white/15 p-2">
                                    <Icon size={18} />
                                </span>
                                {text}
                            </li>
                        ))}
                    </ul>
                </div>

                <p className="relative z-10 text-xs text-white/70">HackFusion 4.0 · © 2026 GrievSathi</p>

                <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10" />
                <div className="absolute -bottom-32 left-10 h-80 w-80 rounded-full bg-white/10" />
            </aside>

            <main className="flex items-center justify-center p-5 sm:p-10">
                <div className="w-full max-w-md">
                    <h1 className="mb-6 text-2xl font-bold text-sage lg:hidden">GrievSathi</h1>
                    <h2 className="text-2xl font-bold text-slate-800">{title}</h2>
                    <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
                    <div className="mt-4">
                        <DemoBadge label="Demo authentication" title="No auth endpoint exists on the backend yet" />
                    </div>
                    <div className="mt-6">{children}</div>
                </div>
            </main>
        </div>
    );
}

export default AuthLayout;
