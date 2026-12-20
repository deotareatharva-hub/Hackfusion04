import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";

import api from "../services/api";

const AuthContext = createContext(null);

function toAccount(backendUser) {
    return {
        id: backendUser.id,
        fullName: backendUser.full_name,
        email: backendUser.email,
        role: backendUser.role,
        departmentId: backendUser.department_id ?? null,
    };
}

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let cancelled = false;

        const restoreSession = async () => {
            const token = localStorage.getItem("grievsathi_token");

            if (!token) {
                if (!cancelled) {
                    setUser(null);
                    setIsLoading(false);
                }
                return;
            }

            try {
                const response = await api.get("/api/auth/me");
                if (!cancelled) {
                    setUser(toAccount(response.data));
                }
            } catch {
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

    const persistLogin = useCallback((responseData) => {
        const accessToken = responseData?.access_token;
        const backendUser = responseData?.user;

        if (!accessToken || !backendUser) {
            throw new Error("The authentication server returned an incomplete session.");
        }

        localStorage.setItem("grievsathi_token", accessToken);
        const account = toAccount(backendUser);
        setUser(account);
        return account;
    }, []);

    const googleLogin = useCallback(async (credential) => {
        const response = await api.post("/api/auth/google", { credential });
        return persistLogin(response.data);
    }, [persistLogin]);

    const staffLogin = useCallback(async ({ email, password }) => {
        const response = await api.post("/api/auth/staff/login", {
            email,
            password,
        });
        return response.data;
    }, []);

    const activateStaffAccount = useCallback(async ({
        invitationToken,
        password,
        confirmPassword,
    }) => {
        const response = await api.post("/api/auth/staff/activate", {
            invitation_token: invitationToken,
            password,
            confirm_password: confirmPassword,
        });
        return response.data;
    }, []);

    const setupStaffMfa = useCallback(async (setupToken) => {
        const response = await api.post(
            "/api/auth/staff/mfa/setup",
            {},
            { headers: { Authorization: `Bearer ${setupToken}` } }
        );
        return response.data;
    }, []);

    const confirmStaffMfa = useCallback(async (setupToken, code) => {
        const response = await api.post(
            "/api/auth/staff/mfa/confirm",
            { code },
            { headers: { Authorization: `Bearer ${setupToken}` } }
        );
        const account = persistLogin(response.data);
        return {
            account,
            recoveryCodes: response.data.recovery_codes ?? [],
        };
    }, [persistLogin]);

    const verifyStaffMfa = useCallback(async (mfaToken, code) => {
        const response = await api.post(
            "/api/auth/staff/mfa/verify",
            { code },
            { headers: { Authorization: `Bearer ${mfaToken}` } }
        );
        return persistLogin(response.data);
    }, [persistLogin]);

    const logout = useCallback(() => {
        localStorage.removeItem("grievsathi_token");
        setUser(null);
    }, []);

    const value = useMemo(
        () => ({
            user,
            isLoading,
            logout,
            googleLogin,
            staffLogin,
            activateStaffAccount,
            setupStaffMfa,
            confirmStaffMfa,
            verifyStaffMfa,
        }),
        [
            user,
            isLoading,
            logout,
            googleLogin,
            staffLogin,
            activateStaffAccount,
            setupStaffMfa,
            confirmStaffMfa,
            verifyStaffMfa,
        ]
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
