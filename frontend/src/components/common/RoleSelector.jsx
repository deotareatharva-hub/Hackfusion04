import { Landmark, ShieldCheck, UserRound } from "lucide-react";

const ICONS = { citizen: UserRound, officer: Landmark, admin: ShieldCheck };
const LABELS = { citizen: "Citizen", officer: "Officer", admin: "Admin" };

function RoleSelector({ value, onChange, roles = ["citizen", "officer", "admin"] }) {
    return (
        <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-700">I am a</legend>
            <div className={`grid gap-3 ${roles.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                {roles.map((role) => {
                    const Icon = ICONS[role];
                    const active = value === role;
                    return (
                        <button
                            key={role}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onChange(role)}
                            className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold transition ${active
                                    ? "border-sage bg-sage text-white shadow-sm"
                                    : "border-beige bg-white text-slate-600 hover:border-sage hover:text-sage"
                                }`}
                        >
                            <Icon size={20} />
                            {LABELS[role]}
                        </button>
                    );
                })}
            </div>
        </fieldset>
    );
}

export default RoleSelector;
