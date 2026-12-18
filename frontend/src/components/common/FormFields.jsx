import { useId } from "react";

const BASE =
    "w-full rounded-xl border bg-white px-4 py-3 text-sm outline-none transition focus:border-sage focus:ring-2 focus:ring-sage/20";

function Field({ label, error, hint, htmlFor, required, children }) {
    return (
        <div>
            {label && (
                <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium text-slate-700">
                    {label}
                    {required && <span className="text-red-500"> *</span>}
                </label>
            )}
            {children}
            {hint && !error && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
            {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
        </div>
    );
}

export function Input({ label, error, hint, icon: Icon, right, required, className = "", ...rest }) {
    const id = useId();
    return (
        <Field label={label} error={error} hint={hint} htmlFor={id} required={required}>
            <div className="relative">
                {Icon && (
                    <Icon size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                )}
                <input
                    id={id}
                    className={`${BASE} ${error ? "border-red-300" : "border-beige"} ${Icon ? "pl-11" : ""} ${right ? "pr-12" : ""} ${className}`}
                    {...rest}
                />
                {right && <div className="absolute right-3 top-1/2 -translate-y-1/2">{right}</div>}
            </div>
        </Field>
    );
}

export function Textarea({ label, error, hint, required, className = "", ...rest }) {
    const id = useId();
    return (
        <Field label={label} error={error} hint={hint} htmlFor={id} required={required}>
            <textarea
                id={id}
                className={`${BASE} resize-y ${error ? "border-red-300" : "border-beige"} ${className}`}
                {...rest}
            />
        </Field>
    );
}

export function Select({ label, error, hint, required, options = [], placeholder, className = "", ...rest }) {
    const id = useId();
    return (
        <Field label={label} error={error} hint={hint} htmlFor={id} required={required}>
            <select
                id={id}
                className={`${BASE} ${error ? "border-red-300" : "border-beige"} ${className}`}
                {...rest}
            >
                {placeholder && <option value="">{placeholder}</option>}
                {options.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        </Field>
    );
}
