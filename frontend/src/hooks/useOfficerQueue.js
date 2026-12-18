import { useMemo, useState } from "react";
import useGrievanceData from "./useGrievanceData";
import { useAuth } from "../context/AuthContext";

// The backend does not expose officer assignment yet, so an officer's queue is
// every grievance routed to their department by category policy.
export default function useOfficerQueue() {
    const { user } = useAuth();
    const data = useGrievanceData();
    const [allDepartments, setAllDepartments] = useState(false);

    const department = user.departmentName || null;
    const scoped = Boolean(department) && !allDepartments;

    const queue = useMemo(
        () =>
            scoped
                ? data.grievances.filter((g) => g.departmentName === department)
                : data.grievances,
        [data.grievances, scoped, department]
    );

    return { ...data, queue, department, scoped, allDepartments, setAllDepartments };
}
