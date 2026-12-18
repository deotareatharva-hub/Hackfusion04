import Notice from "../common/Notice";

// Explains how the officer queue is built and lets the officer widen it.
function QueueScopeNotice({ department, scoped, allDepartments, setAllDepartments }) {
    return (
        <Notice tone="info" className="mb-6">
            {department ? (
                <>
                    {scoped ? (
                        <>Showing grievances routed to <strong>{department}</strong> by category policy.</>
                    ) : (
                        <>Showing grievances from <strong>all departments</strong>.</>
                    )}{" "}
                    Officer assignment isn&apos;t returned by the backend yet, so department routing is used instead.{" "}
                    <button
                        onClick={() => setAllDepartments(!allDepartments)}
                        className="font-semibold underline"
                    >
                        {allDepartments ? "Show only my department" : "Show all departments"}
                    </button>
                </>
            ) : (
                <>
                    No department is set on your account, so all grievances are shown. Officer assignment isn&apos;t
                    returned by the backend yet.
                </>
            )}
        </Notice>
    );
}

export default QueueScopeNotice;
