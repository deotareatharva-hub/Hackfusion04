import { Link } from "react-router-dom";
import { LoaderCircle } from "lucide-react";

const VARIANTS = {
    primary: "bg-sage text-white hover:bg-sage/90 shadow-sm",
    secondary: "border border-beige bg-white text-slate-700 hover:border-sage hover:text-sage",
    soft: "bg-sage-light/30 text-sage hover:bg-sage-light/50",
    ghost: "text-slate-600 hover:bg-cream hover:text-sage",
    danger: "bg-red-600 text-white hover:bg-red-700",
};

const SIZES = {
    sm: "px-3 py-2 text-xs",
    md: "px-5 py-3 text-sm",
};

// Renders a router <Link> when `to` is given, otherwise a <button>.
function Button({
    variant = "primary",
    size = "md",
    loading = false,
    icon: Icon,
    to,
    className = "",
    children,
    disabled,
    type = "button",
    ...rest
}) {
    const classes = `inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
    const content = (
        <>
            {loading ? <LoaderCircle size={16} className="animate-spin" /> : Icon && <Icon size={16} />}
            {children}
        </>
    );

    if (to) {
        return (
            <Link to={to} className={classes} {...rest}>
                {content}
            </Link>
        );
    }

    return (
        <button type={type} disabled={disabled || loading} className={classes} {...rest}>
            {content}
        </button>
    );
}

export default Button;
