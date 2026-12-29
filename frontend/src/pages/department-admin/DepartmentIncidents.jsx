import { useCallback, useEffect, useState } from "react";
import api from "../../services/api";
import IncidentOverview from "../../components/incident/IncidentOverview";
import GrievanceMap from "../../components/incident/GrievanceMap";

function DepartmentIncidents() {
    const [officers, setOfficers] = useState([]);

    const loadOfficers = useCallback(async () => {
        try {
            const response = await api.get("/api/workflow/officers");
            setOfficers((response.data || []).filter((officer) => officer.eligible_for_assignment));
        } catch {
            setOfficers([]);
        }
    }, []);

    useEffect(() => {
        loadOfficers();
    }, [loadOfficers]);

    return (
        <div className="space-y-6">
            <div>
                <p className="text-sm font-medium text-sage">Department workspace</p>
                <h1 className="mt-1 text-2xl font-bold text-slate-800">Shared Incidents</h1>
                <p className="mt-2 text-sm text-slate-500">
                    Coordinate reports linked to the same public issue, assign one officer to the shared task, and approve its common resolution.
                </p>
            </div>
            <GrievanceMap scope="department" grievancePath="/department-admin/grievances" />
            <IncidentOverview
                scope="department"
                linkBasePath="/department-admin/grievances"
                officers={officers}
            />
        </div>
    );
}

export default DepartmentIncidents;
