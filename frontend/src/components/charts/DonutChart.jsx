// Dependency-free SVG donut. data: [{ label, value, color }]
function DonutChart({ data, centerValue, centerLabel = "Total", size = 160, thickness = 22 }) {
    const total = data.reduce((sum, d) => sum + d.value, 0);
    const radius = (size - thickness) / 2;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const segments = total
        ? data
            .filter((d) => d.value > 0)
            .map((d) => {
                const length = (d.value / total) * circumference;
                const segment = { ...d, length, offset };
                offset += length;
                return segment;
            })
        : [];

    return (
        <div className="flex flex-wrap items-center gap-6">
            <div className="relative shrink-0" style={{ width: size, height: size }}>
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label="Distribution chart">
                    <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#F1E9DF" strokeWidth={thickness} />
                    {segments.map((s) => (
                        <circle
                            key={s.label}
                            cx={size / 2}
                            cy={size / 2}
                            r={radius}
                            fill="none"
                            stroke={s.color}
                            strokeWidth={thickness}
                            strokeDasharray={`${s.length} ${circumference - s.length}`}
                            strokeDashoffset={-s.offset}
                        />
                    ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-slate-800">{centerValue ?? total}</span>
                    <span className="text-xs text-slate-500">{centerLabel}</span>
                </div>
            </div>

            <ul className="min-w-[140px] flex-1 space-y-2.5">
                {data.map((d) => (
                    <li key={d.label} className="flex items-center justify-between gap-4 text-sm">
                        <span className="flex items-center gap-2 text-slate-600">
                            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                            {d.label}
                        </span>
                        <span className="font-semibold text-slate-800">{d.value}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export default DonutChart;
