import axios from "axios";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

if (!apiBaseUrl) {
    throw new Error(
        "VITE_API_BASE_URL is missing. Configure it in Vercel to point to the deployed Render API."
    );
}

const api = axios.create({
    baseURL: apiBaseUrl.replace(/\/+$/, ""),
    headers: {
        "Content-Type": "application/json",
    },
});

// Attach only the full-access JWT. Temporary MFA tokens are passed explicitly
// by the authentication context and are never written to localStorage.
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem("grievsathi_token");

        if (token && !config.headers.Authorization) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => Promise.reject(error)
);

export default api;
