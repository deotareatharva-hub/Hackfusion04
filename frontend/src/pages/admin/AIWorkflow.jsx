import { ArrowRight, Workflow, Languages, Tags, ShieldCheck, GitMerge, Timer, Users } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import { useLocale } from "../../context/LocaleContext";
import Card from "../../components/common/Card";

const PIPELINE = [
    {
        title: "Multilingual grievance intake",
        description: "Accept citizen grievance details through the supported text and voice intake experience.",
        icon: Languages,
    },
    {
        title: "Category and policy assessment",
        description: "Apply category matching, sensitivity checks and human-review rules before department routing.",
        icon: Tags,
    },
    {
        title: "Duplicate and incident grouping",
        description: "Identify related reports while preserving every citizen's individual grievance reference.",
        icon: GitMerge,
    },
    {
        title: "SLA and priority assessment",
        description: "Use live grievance deadlines and explainable rules to identify cases requiring attention.",
        icon: Timer,
    },
    {
        title: "Department and officer workflow",
        description: "Route reviewed grievances to departments and let department administrators assign officers.",
        icon: Users,
    },
];

function AIWorkflow() {
    const { t } = useLocale();
    return (
        <>
            <PageHeader
                title={t("AI Workflow")}
                subtitle={t("Operational overview of the grievance processing workflow.")}
            />
            <Card title={t("Grievance processing")} icon={Workflow} className="mb-6">
                <ol className="space-y-3">
                    {PIPELINE.map((step, index) => {
                        const Icon = step.icon;
                        return (
                            <li key={step.title} className="flex items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sage-light/25 text-sage">
                                    <Icon size={18} />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-slate-800">{index + 1}. {t(step.title)}</p>
                                    <p className="mt-1 text-xs leading-5 text-slate-500">{t(step.description)}</p>
                                </div>
                                {index < PIPELINE.length - 1 && <ArrowRight size={15} className="mt-2 hidden text-slate-300 sm:block" />}
                            </li>
                        );
                    })}
                </ol>
            </Card>
            <div className="flex items-start gap-3 rounded-2xl border border-sage/15 bg-sage-light/10 p-4">
                <ShieldCheck size={18} className="mt-0.5 shrink-0 text-sage" />
                <p className="text-xs leading-5 text-slate-600">
                    {t("This page describes the workflow used by GrievSathi. Case-level decisions, status changes and assignments are shown from live backend records in their respective dashboards. No sample AI output is displayed here.")}
                </p>
            </div>
        </>
    );
}

export default AIWorkflow;
