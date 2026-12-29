import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import api from "../services/api";

const NotificationContext = createContext(null);

function normalizeNotification(item) {
    return {
        id: item.id,
        type: item.type || "status",
        title: item.title,
        message: item.message,
        grievanceId: item.grievance_id,
        createdAt: item.created_at,
        read: Boolean(item.is_read),
    };
}

export function NotificationProvider({ children }) {
    const { user } = useAuth();
    const [notifications, setNotifications] = useState([]);
    const [error, setError] = useState("");

    const loadNotifications = useCallback(async () => {
        if (!user?.id) {
            setNotifications([]);
            return;
        }
        try {
            const response = await api.get("/api/notifications/");
            setNotifications(response.data.map(normalizeNotification));
            setError("");
        } catch {
            setError("Unable to load notifications. Refresh to try again.");
        }
    }, [user?.id]);

    useEffect(() => {
        loadNotifications();
        if (!user?.id) return undefined;

        const refreshWhenVisible = () => {
            if (document.visibilityState === "visible") loadNotifications();
        };
        const interval = window.setInterval(refreshWhenVisible, 20000);
        document.addEventListener("visibilitychange", refreshWhenVisible);
        window.addEventListener("focus", refreshWhenVisible);

        return () => {
            window.clearInterval(interval);
            document.removeEventListener("visibilitychange", refreshWhenVisible);
            window.removeEventListener("focus", refreshWhenVisible);
        };
    }, [loadNotifications, user?.id]);

    const markRead = useCallback(async (id) => {
        try {
            await api.patch(`/api/notifications/${id}/read`);
            setNotifications((items) => items.map((item) => item.id === id ? { ...item, read: true } : item));
            setError("");
        } catch {
            setError("Unable to update this notification.");
        }
    }, []);

    const markAllRead = useCallback(async () => {
        try {
            await api.post("/api/notifications/read-all");
            setNotifications((items) => items.map((item) => ({ ...item, read: true })));
            setError("");
        } catch {
            setError("Unable to mark notifications as read.");
        }
    }, []);

    const value = useMemo(() => ({
        notifications,
        unreadCount: notifications.filter((item) => !item.read).length,
        markRead,
        markAllRead,
        refreshNotifications: loadNotifications,
        error,
    }), [notifications, markRead, markAllRead, loadNotifications, error]);

    return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
    const ctx = useContext(NotificationContext);
    if (!ctx) throw new Error("useNotifications must be used inside NotificationProvider");
    return ctx;
}
