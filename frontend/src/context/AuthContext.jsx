
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";

import {
    getSession,
    mockLogin,
    mockLogout,
    mockRegister,
} from "../services/mock/authService";

import api from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    // Restore the authenticated user when the application loads
    useEffect(() => {
        let cancelled = false;

        const restoreSession = async () => {
            const token = localStorage.getItem("grievsathi_token");

            if (!token) {
                if (!cancelled) {
                    setUser(getSession());
                    setIsLoading(false);
                }
                return;
            }

            try {
                const response = await api.get("/api/auth/me");
                const backendUser = response.data;

                if (!cancelled) {
                    setUser({
                        id: backendUser.id,
                        fullName: backendUser.full_name,
                        email: backendUser.email,
                        role: backendUser.role,
                        departmentId: backendUser.department_id,
                    });
                }
            } catch (error) {
                localStorage.removeItem("grievsathi_token");

                if (!cancelled) {
                    setUser(null);
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        };

        restoreSession();

        return () => {
            cancelled = true;
        };
    }, []);

    // Google login
    const googleLogin = useCallback(async (credential) => {
        const response = await api.post("/api/auth/google", {
            credential,
        });

        const { access_token, user: backendUser } = response.data;

        localStorage.setItem("grievsathi_token", access_token);

        const account = {
            id: backendUser.id,
            fullName: backendUser.full_name,
            email: backendUser.email,
            role: backendUser.role,
            departmentId: backendUser.department_id,
        };

        setUser(account);
        return account;
    }, []);

    // Existing mock login
    const login = useCallback((credentials) => {
        const account = mockLogin(credentials);
        setUser(account);
        return account;
    }, []);

    // Existing mock registration
    const register = useCallback((details) => {
        const account = mockRegister(details);
        setUser(account);
        return account;
    }, []);

    // Logout
    const logout = useCallback(() => {
        localStorage.removeItem("grievsathi_token");
        mockLogout();
        setUser(null);
    }, []);

    const value = useMemo(
        () => ({
            user,
            isLoading,
            login,
            register,
            logout,
            googleLogin,
        }),
        [user, isLoading, login, register, logout, googleLogin]
    );

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const ctx = useContext(AuthContext);

    if (!ctx) {
        throw new Error("useAuth must be used inside AuthProvider");
    }

    return ctx;
}
