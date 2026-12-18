import { useCallback, useEffect, useMemo, useState } from "react";
import { getGrievances } from "../services/grievanceService";
import { getCategories } from "../services/categoryService";
import {
    applyOverridesToList,
    subscribeOverrides,
} from "../services/mock/demoStatusService";
import {
    buildCategoryMap,
    enrichGrievance,
    sortNewestFirst,
} from "../utils/grievance";
import { getErrorMessage } from "../utils/errors";

// Loads grievances + categories from the REAL backend and joins them.
// Locally recorded demo status updates (officer actions) are layered on top.
export default function useGrievanceData() {
    const [raw, setRaw] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [overrideTick, setOverrideTick] = useState(0);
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

    useEffect(() => subscribeOverrides(() => setOverrideTick((t) => t + 1)), []);

    const categoryMap = useMemo(() => buildCategoryMap(categories), [categories]);

    const grievances = useMemo(
        () =>
            sortNewestFirst(
                applyOverridesToList(raw).map((g) => enrichGrievance(g, categoryMap))
            ),
        // overrideTick forces a re-read of locally stored demo updates
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [raw, categoryMap, overrideTick]
    );

    const reload = useCallback(() => {
        setLoading(true);
        setError("");
        setReloadKey((k) => k + 1);
    }, []);

    return { grievances, categories, categoryMap, loading, error, reload };
}
