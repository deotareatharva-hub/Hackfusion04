import Notice from "../common/Notice";
import { useLocale } from "../../context/LocaleContext";

// Explains how the officer queue is built and lets the officer widen it.
function QueueScopeNotice({ department, scoped, allDepartments, setAllDepartments }) {
    const { t } = useLocale();
    return (
        <Notice tone="info" className="mb-6">
            {department ? (
                <>
                    {scoped ? (
                        <>{t("Showing grievances routed to ")}<strong>{department}</strong>{t(" by category policy.")}</>
                    ) : (
                        <>{t("Showing grievances from ")}<strong>all departments</strong>.</>
                    )}{" "}
                    {t("Officer assignment isn’t returned by the backend yet, so department routing is used instead.")}{" "}
                    <button
                        onClick={() => setAllDepartments(!allDepartments)}
                        className="font-semibold underline"
                    >
                        {allDepartments ? "{t("Show only my department")}" : "{t("Show all departments")}"}
                    </button>
                </>
            ) : (
                <>
                    {t("No department is set on your account, so all grievances are shown. Officer assignment isn’t returned by the backend yet.")}
                </>
            )}
        </Notice>
    );
}

export default QueueScopeNotice;
