import { useCallback, useEffect, useMemo, useState } from "react";
import { getGrievances } from "../services/grievanceService";
import { getCategories } from "../services/categoryService";
import {
    buildCategoryMap,
    enrichGrievance,
    sortNewestFirst,
} from "../utils/grievance";
import { getErrorMessage } from "../utils/errors";

// Loads grievances and categories from the deployed backend and joins them.
export default function useGrievanceData() {
    const [raw, setRaw] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        Promise.all([getGrievances(), getCategories()])
            .then(([grievances, cats]) => {
                if (cancelled) return;
                setRaw(grievances);
                setCategories(cats);
                setError("");
            })
            .catch((err) => {
                if (!cancelled) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [reloadKey]);

    // Refresh the role-scoped queue periodically so newly assigned work appears
    // without requiring the user to reload the dashboard.
    useEffect(() => {
        const interval = window.setInterval(() => {
            setReloadKey((key) => key + 1);
        }, 20000);
        return () => window.clearInterval(interval);
    }, []);

    const categoryMap = useMemo(() => buildCategoryMap(categories), [categories]);

    const grievances = useMemo(
        () => sortNewestFirst(raw.map((g) => enrichGrievance(g, categoryMap))),
        [raw, categoryMap]
    );

    const reload = useCallback(() => {
        setLoading(true);
        setError("");
        setReloadKey((k) => k + 1);
    }, []);

    return { grievances, categories, categoryMap, loading, error, reload };
}
