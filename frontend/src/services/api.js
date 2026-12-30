import axios from "axios";
import { getToken } from "./tokenStore";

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
// by the authentication context and are never written to browser storage.
api.interceptors.request.use(
    (config) => {
        const token = getToken();

        // Axios must let the browser set the multipart boundary for FormData.
        // The instance-wide JSON default otherwise causes file uploads to be
        // sent with an incorrect Content-Type in some browser/Axios combinations.
        if (typeof FormData !== "undefined" && config.data instanceof FormData) {
            config.headers.delete?.("Content-Type");
            if (config.headers && typeof config.headers === "object") {
                delete config.headers["Content-Type"];
                delete config.headers["content-type"];
            }
        }

        if (token && !config.headers.Authorization) {
            config.headers.Authorization = `Bearer ${token}`;
        }

        return config;
    },
    (error) => Promise.reject(error)
);

export default api;
