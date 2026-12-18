import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import {
    getNotifications,
    markAllRead as markAllReadMock,
    markRead as markReadMock,
} from "../services/mock/notificationService";

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
    const { user } = useAuth();
    const role = user?.role;
    const [version, setVersion] = useState(0);

    // `version` is bumped after every read-state change to re-read storage.
    const notifications = useMemo(
        () => (role ? getNotifications(role) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [role, version]
    );

    const markRead = useCallback(
        (id) => {
            if (!role) return;
            markReadMock(role, id);
            setVersion((v) => v + 1);
        },
        [role]
    );

    const markAllRead = useCallback(() => {
        if (!role) return;
        markAllReadMock(role);
        setVersion((v) => v + 1);
    }, [role]);

    const value = useMemo(
        () => ({
            notifications,
            unreadCount: notifications.filter((n) => !n.read).length,
            markRead,
            markAllRead,
        }),
        [notifications, markRead, markAllRead]
    );

    return (
        <NotificationContext.Provider value={value}>
            {children}
        </NotificationContext.Provider>
    );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotifications() {
    const ctx = useContext(NotificationContext);
    if (!ctx) throw new Error("useNotifications must be used inside NotificationProvider");
    return ctx;
}
