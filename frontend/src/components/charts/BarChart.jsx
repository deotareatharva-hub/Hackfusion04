// Dependency-free horizontal bar chart. data: [{ label, value }]
function BarChart({ data, color = "#778872", suffix = "", emptyMessage = "No data to display" }) {
    if (!data.length) {
        return <p className="py-8 text-center text-sm text-slate-500">{emptyMessage}</p>;
    }
    const max = Math.max(...data.map((d) => d.value), 1);

    return (
        <ul className="space-y-3.5">
            {data.map((d) => (
                <li key={d.label}>
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                        <span className="truncate font-medium text-slate-700" title={d.label}>
                            {d.label}
                        </span>
                        <span className="shrink-0 font-semibold text-slate-800">
                            {d.value}
                            {suffix}
                        </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-cream">
                        <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${(d.value / max) * 100}%`, backgroundColor: color }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    );
}

export default BarChart;
