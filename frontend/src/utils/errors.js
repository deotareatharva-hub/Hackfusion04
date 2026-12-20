export function getErrorMessage(err, fallback = "Something went wrong. Please try again.") {
    const detail = err?.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
    if (err?.code === "ERR_NETWORK" || (!err?.response && err?.request)) {
        return "Cannot reach the GrievSathi server. Check your connection and try again.";
    }
    return err?.message || fallback;
}
