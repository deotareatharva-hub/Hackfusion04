import useGrievanceData from "./useGrievanceData";

// The backend returns only grievances assigned to the authenticated officer.
// Department-wide queues belong to the department_admin role.
export default function useOfficerQueue() {
    const data = useGrievanceData();
    return { ...data, queue: data.grievances };
}
