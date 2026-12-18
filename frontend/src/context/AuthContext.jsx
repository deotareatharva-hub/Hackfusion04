import { createContext, useCallback, useContext, useMemo, useState } from "react";
import {
    getSession,
    mockLogin,
    mockLogout,
    mockRegister,
} from "../services/mock/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(() => getSession());

    const login = useCallback((credentials) => {
        const account = mockLogin(credentials);
        setUser(account);
        return account;
    }, []);

    const register = useCallback((details) => {
        const account = mockRegister(details);
        setUser(account);
        return account;
    }, []);

    const logout = useCallback(() => {
        mockLogout();
        setUser(null);
    }, []);

    const value = useMemo(
        () => ({ user, login, register, logout }),
        [user, login, register, logout]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
    return ctx;
}
