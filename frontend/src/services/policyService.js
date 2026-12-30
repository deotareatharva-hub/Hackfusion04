import api from "./api";

export const getPolicyUpdates = () => api.get("/api/policy/updates").then((r) => r.data);
export const getPolicyForm = () => api.get("/api/policy/form").then((r) => r.data);
export const getCasePolicy = (id) => api.get(`/api/grievances/${id}/policy`).then((r) => r.data);
export const addCaseAnswers = (id, answers) =>
    api.post(`/api/grievances/${id}/policy-answers`, { answers }).then((r) => r.data);

const policyCsvForm = (version, files) => {
    const data = new FormData();
    data.append("version", String(version));
    files.forEach((file) => data.append("files", file));
    return data;
};

export const validatePolicyCsv = (version, files) =>
    api.post("/api/policy/csv/validate", policyCsvForm(version, files)).then((r) => r.data);

export const activatePolicyCsv = (version, files) =>
    api.post("/api/policy/csv/activate", policyCsvForm(version, files)).then((r) => r.data);
