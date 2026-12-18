export function getErrorMessage(err, fallback = "Something went wrong. Please try again.") {
    const detail = err?.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
    if (err?.code === "ERR_NETWORK" || (!err?.response && err?.request)) {
        return "Cannot reach the GrievSathi server at http://127.0.0.1:8000. Make sure the backend is running.";
    }
    return err?.message || fallback;
}
