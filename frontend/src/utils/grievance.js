import { normalizeStatus } from "./status";

// Joins a grievance with its category policy (department, SLA, etc.).
// Category data comes from GET /api/categories/ — nothing is hardcoded.
export function enrichGrievance(grievance, categoryMap) {
    const category = categoryMap[grievance.category_code] || null;
    return {
        ...grievance,
        statusKey: normalizeStatus(grievance.status),
        categoryInfo: category,
        categoryName: category
            ? category.category
            : grievance.category_code || "Uncategorized",
        subcategory: category?.subcategory || "",
        departmentName: grievance.department_name || category?.responsible_department || "Unassigned",
        departmentId: grievance.department_id ?? category?.responsible_department_id ?? null,
        defaultAssignee: category?.default_assignee || null,
        slaDays: grievance.sla_days_snapshot ?? category?.sla_days ?? null,
        identityHiding: Boolean(grievance.identity_hiding || category?.identity_hiding),
        policyNote: category?.policy_note || "",
    };
}

export function buildCategoryMap(categories) {
    return categories.reduce((map, c) => {
        map[c.category_code] = c;
        return map;
    }, {});
}

// -> [{ label, value }] sorted by value descending
export function groupCount(items, keyFn) {
    const counts = new Map();
    items.forEach((item) => {
        const key = keyFn(item) || "Unknown";
        counts.set(key, (counts.get(key) || 0) + 1);
    });
    return [...counts.entries()]
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value);
}

export function sortNewestFirst(items) {
    return [...items].sort((a, b) => b.id - a.id);
}

export function grievancesToCsv(grievances) {
    const header = [
        "id",
        "title",
        "category",
        "department",
        "status",
        "priority",
        "sensitive",
        "location",
        "created_at",
    ];
    const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = grievances.map((g) =>
        [
            g.id,
            g.title,
            g.categoryName,
            g.departmentName,
            g.status,
            g.priority,
            g.is_sensitive,
            g.location,
            g.created_at,
        ]
            .map(escape)
            .join(",")
    );
    return [header.join(","), ...rows].join("\n");
}
