import { useEffect, useState } from "react";
import api from "../../services/api";
import Card from "../common/Card";
import Notice from "../common/Notice";
import { getErrorMessage } from "../../utils/errors";
import { useLocale } from "../../context/LocaleContext";


function OfficerAvailabilityCard() {
    const { t } = useLocale();
    const [status, setStatus] = useState("available");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        let cancelled = false;
        api.get("/api/workflow/officers/me")
            .then((response) => {
                if (!cancelled) setStatus(response.data.availability_status);
            })
            .catch((err) => {
                if (!cancelled) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => { cancelled = true; };
    }, []);

    const update = async (event) => {
        const nextStatus = event.target.value;
        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const response = await api.patch("/api/workflow/officers/availability", {
                availability_status: nextStatus,
            });
            setStatus(response.data.availability_status);
            setSuccess(t("Your availability was updated."));
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card title={t("Your availability")} subtitle={t("Department admins assign new work only to officers marked available.")}>
            <div className="flex flex-wrap items-center gap-3">
                <select
                    value={status}
                    onChange={update}
                    disabled={loading || saving}
                    className="min-w-52 rounded-xl border border-beige bg-white px-4 py-3 text-sm outline-none focus:border-sage"
                >
                    <option value="available">{t("Available for new work")}</option>
                    <option value="busy">{t("Busy — do not assign new work")}</option>
                    <option value="on_leave">{t("On leave")}</option>
                </select>
                {saving && <span className="text-xs text-slate-500">{t("Saving…")}</span>}
                {success && <span className="text-xs text-green-700">{success}</span>}
            </div>
            {error && <Notice tone="error" className="mt-3">{error}</Notice>}
        </Card>
    );
}

export default OfficerAvailabilityCard;
