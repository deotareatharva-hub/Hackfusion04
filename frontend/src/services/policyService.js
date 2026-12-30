import api from "./api";

export const getPolicyUpdates = () => api.get("/api/policy/updates").then((r) => r.data);
export const getPolicySamples = () => api.get("/api/policy/samples").then((r) => r.data);
export const applyPolicyUpdate = (payload) => api.post("/api/policy/updates", payload).then((r) => r.data);
export const getPolicyForm = () => api.get("/api/policy/form").then((r) => r.data);
export const getCasePolicy = (id) => api.get(`/api/grievances/${id}/policy`).then((r) => r.data);
export const addCaseAnswers = (id, answers) =>
    api.post(`/api/grievances/${id}/policy-answers`, { answers }).then((r) => r.data);
