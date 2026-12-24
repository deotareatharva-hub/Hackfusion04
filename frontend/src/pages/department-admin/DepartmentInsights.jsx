import PredictiveInsightsPanel from "../../components/dashboard/PredictiveInsightsPanel";
function DepartmentInsights() {
    return <div className="space-y-6"><div><p className="text-sm font-medium text-sage">Department workspace</p><h1 className="mt-1 text-2xl font-bold text-slate-800">AI & SLA Insights</h1><p className="mt-2 text-sm text-slate-500">Review operational forecasts, priority recommendations and SLA risk signals.</p></div><PredictiveInsightsPanel scope="department"/></div>;
}
export default DepartmentInsights;
