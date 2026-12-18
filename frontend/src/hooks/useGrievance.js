import { useEffect, useMemo, useState } from "react";
import { getGrievance } from "../services/grievanceService";
import { getCategories } from "../services/categoryService";
import {
    applyOverride,
    subscribeOverrides,
} from "../services/mock/demoStatusService";
import { buildCategoryMap, enrichGrievance } from "../utils/grievance";
import { getErrorMessage } from "../utils/errors";

// Loads ONE grievance (REAL GET /api/grievances/{id}) + category policy.
// `id` may be null (nothing to load yet).
export default function useGrievance(id) {
    const [raw, setRaw] = useState(null);
    const [categories, setCategories] = useState([]);
    const [state, setState] = useState({ id: null, error: "", notFound: false });
    const [overrideTick, setOverrideTick] = useState(0);

    useEffect(() => {
        if (id == null) return undefined;
        let cancelled = false;
        Promise.all([getGrievance(id), getCategories()])
            .then(([grievance, cats]) => {
                if (cancelled) return;
                setRaw(grievance);
                setCategories(cats);
                setState({ id, error: "", notFound: false });
            })
            .catch((err) => {
                if (cancelled) return;
                setRaw(null);
                setState({
                    id,
                    error: getErrorMessage(err),
                    notFound: err?.response?.status === 404,
                });
            });
        return () => {
            cancelled = true;
        };
    }, [id]);

    useEffect(() => subscribeOverrides(() => setOverrideTick((t) => t + 1)), []);

    const grievance = useMemo(() => {
        if (!raw) return null;
        return enrichGrievance(applyOverride(raw), buildCategoryMap(categories));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [raw, categories, overrideTick]);

    // Loading = an id was requested and its result hasn't arrived yet.
    const loading = id != null && state.id !== id;

    return {
        grievance: loading ? null : grievance,
        loading,
        error: loading ? "" : state.error,
        notFound: loading ? false : state.notFound,
    };
}
