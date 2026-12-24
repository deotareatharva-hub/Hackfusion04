import { CircleAlert, Inbox } from "lucide-react";
import Button from "./Button";
import { useLocale } from "../../context/LocaleContext";

export function EmptyState({ icon: Icon = Inbox, title = "Nothing here yet", message, action }) {
    const { t } = useLocale();
    return (
        <div className="flex flex-col items-center py-12 text-center">
            <div className="rounded-full bg-sage-light/25 p-4 text-sage">
                <Icon size={28} />
            </div>
            <p className="mt-4 text-sm font-semibold text-slate-800">{t(title)}</p>
            {message && <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">{message}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}

export function ErrorState({ message, onRetry }) {
    const { t } = useLocale();
    return (
        <div className="flex flex-col items-center py-12 text-center" role="alert">
            <div className="rounded-full bg-red-50 p-4 text-red-600">
                <CircleAlert size={28} />
            </div>
            <p className="mt-4 text-sm font-semibold text-slate-800">{t("Unable to load data")}</p>
            <p className="mt-1 max-w-md text-xs leading-5 text-slate-500">{message}</p>
            {onRetry && (
                <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>
                    {t("Try again")}
                </Button>
            )}
        </div>
    );
}
