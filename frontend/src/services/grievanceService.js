import api from "./api";

// REAL backend: GET /api/grievances/
export async function getGrievances() {
    const { data } = await api.get("/api/grievances/");
    return data;
}

// REAL backend: GET /api/grievances/{id}
export async function getGrievance(id) {
    const { data } = await api.get(`/api/grievances/${id}`);
    return data;
}

// REAL backend: POST /api/grievances/
export async function createGrievance(payload) {
    const { data } = await api.post("/api/grievances/", payload);
    return data;
}
