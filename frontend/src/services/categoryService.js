import api from "./api";

// REAL backend: GET /api/categories/
export async function getCategories() {
    const { data } = await api.get("/api/categories/");
    return data;
}

// REAL backend: GET /api/categories/{category_code}
export async function getCategory(categoryCode) {
    const { data } = await api.get(`/api/categories/${categoryCode}`);
    return data;
}
