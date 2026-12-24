import { useEffect, useMemo, useState } from "react";
import { getGrievance } from "../services/grievanceService";
import { getCategories } from "../services/categoryService";
import {
    buildCategoryMap,
    enrichGrievance,
} from "../utils/grievance";
import { getErrorMessage } from "../utils/errors";

// A grievance detail is always rendered from the backend record.
// Browser-local demo overrides are deliberately not applied to live records.
export default function useGrievance(id) {
    const [raw, setRaw] = useState(null);
    const [categories, setCategories] = useState([]);
    const [state, setState] = useState({ id: null, error: "", notFound: false });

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

    const grievance = useMemo(() => {
        if (!raw) return null;
        return enrichGrievance(raw, buildCategoryMap(categories));
    }, [raw, categories]);

    const loading = id != null && state.id !== id;

    return {
        grievance: loading ? null : grievance,
        loading,
        error: loading ? "" : state.error,
        notFound: loading ? false : state.notFound,
    };
}
