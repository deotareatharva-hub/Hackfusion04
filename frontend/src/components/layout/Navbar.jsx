import { useCallback, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bell, Menu, Moon, Sun } from "lucide-react";
import { getPageTitle } from "../../config/navigation";
import { ROLE_LABEL } from "../../config/constants";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";
import { useLocale, LanguageSwitcher } from "../../context/LocaleContext";
import { useTheme } from "../../context/ThemeContext";
import NotificationBellPanel from "./NotificationBellPanel";

const WELCOME = {
    citizen: "Welcome to your citizen portal",
    department_admin: "Department administration workspace",
    officer: "Officer workspace",
    system_admin: "System administration console",
};

function Navbar({ setSidebarOpen }) {
    const { user } = useAuth();
    const { unreadCount } = useNotifications();
    const [notificationsOpen, setNotificationsOpen] = useState(false);
    const closeNotifications = useCallback(() => setNotificationsOpen(false), []);
    const { pathname } = useLocation();
    const { t } = useLocale();
    const { isDark, toggleTheme } = useTheme();

    return (
        <>
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-beige bg-cream/95 px-5 backdrop-blur sm:px-8">
            <div className="flex items-center gap-3">
                <button
                    className="rounded-lg p-2 transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 active:scale-95 lg:hidden"
                    aria-label="Open menu"
                    onClick={() => setSidebarOpen(true)}
                >
                    <Menu size={23} />
                </button>

                <div>
                    <h2 className="text-lg font-semibold">{t(getPageTitle(user.role, pathname))}</h2>
                    <p className="hidden text-xs text-slate-500 sm:block">{t(WELCOME[user.role])}</p>
                </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-4">
                <LanguageSwitcher />
                <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
                    aria-pressed={isDark}
                    title={isDark ? "Switch to light theme" : "Switch to dark theme"}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-beige bg-white text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 active:scale-95"
                >
                    {isDark ? <Sun size={18} /> : <Moon size={18} />}
                </button>
                <button
                    type="button"
                    onClick={() => setNotificationsOpen(true)}
                    aria-label={`Open notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
                    aria-haspopup="dialog"
                    aria-expanded={notificationsOpen}
                    className="relative rounded-full bg-white p-2.5 text-sage shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage focus-visible:ring-offset-2 active:scale-95"
                >
                    <Bell size={19} />
                    {unreadCount > 0 && (
                        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                            {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                    )}
                </button>

                <div className="flex items-center gap-3 border-l border-beige pl-4">
                    <div className="hidden text-right sm:block">
                        <p className="text-sm font-semibold">{user.fullName}</p>
                        <p className="text-xs text-slate-500">{t(ROLE_LABEL[user.role])}</p>
                    </div>

                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sage text-sm font-bold text-white">
                        {user.fullName?.charAt(0).toUpperCase()}
                    </div>
                </div>
            </div>
        </header>
        <NotificationBellPanel open={notificationsOpen} onClose={closeNotifications} />
        </>
    );
}

export default Navbar;
