import IncidentOverview from "../../components/incident/IncidentOverview";
function DepartmentIncidents() {
    return <div className="space-y-6"><div><p className="text-sm font-medium text-sage">Department workspace</p><h1 className="mt-1 text-2xl font-bold text-slate-800">Shared Incidents</h1><p className="mt-2 text-sm text-slate-500">Coordinate multiple citizen reports linked to the same underlying public issue.</p></div><IncidentOverview scope="department" linkBasePath="/department-admin/grievances"/></div>;
}
export default DepartmentIncidents;
