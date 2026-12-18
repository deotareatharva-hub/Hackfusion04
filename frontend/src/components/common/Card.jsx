function Card({ title, subtitle, action, icon: Icon, children, className = "", padded = true }) {
    return (
        <section className={`rounded-2xl border border-beige bg-white shadow-sm ${className}`}>
            {(title || action) && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-beige/70 px-5 py-4 sm:px-6">
                    <div className="flex items-center gap-3">
                        {Icon && (
                            <div className="rounded-xl bg-sage-light/30 p-2.5 text-sage">
                                <Icon size={19} />
                            </div>
                        )}
                        <div>
                            <h3 className="text-base font-bold text-slate-800">{title}</h3>
                            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
                        </div>
                    </div>
                    {action}
                </div>
            )}
            <div className={padded ? "p-5 sm:p-6" : ""}>{children}</div>
        </section>
    );
}

export default Card;
