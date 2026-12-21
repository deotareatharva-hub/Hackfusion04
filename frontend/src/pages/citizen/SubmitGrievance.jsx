import { useState } from "react";
import { CheckCircle2, FileText, MapPin, Send } from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { Input, Textarea } from "../../components/common/FormFields";
import { getErrorMessage } from "../../utils/errors";


const EMPTY_FORM = { title: "", description: "", location: "" };

function SubmitGrievance() {
    const [form, setForm] = useState(EMPTY_FORM);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(null);

    const handleChange = (event) => {
        const { name, value } = event.target;
        setForm((current) => ({ ...current, [name]: value }));
        setError("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        setError("");
        try {
            const response = await api.post("/api/grievances/", {
                title: form.title.trim(),
                description: form.description.trim(),
                location: form.location.trim(),
            });
            setSubmitted(response.data);
            setForm(EMPTY_FORM);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSubmitting(false);
        }
    };

    if (submitted) {
        const needsReview = submitted.status === "pending_review";
        return (
            <div className="mx-auto max-w-2xl">
                <div className="rounded-2xl border border-beige bg-white p-8 text-center shadow-sm">
                    <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${needsReview ? "bg-amber-50 text-amber-600" : "bg-green-50 text-green-600"}`}>
                        <CheckCircle2 size={34} />
                    </div>
                    <h1 className="mt-5 text-2xl font-bold text-slate-800">Grievance submitted</h1>
                    <p className="mt-2 text-sm text-slate-500">
                        Your Grievance ID is <strong className="text-sage">#{submitted.id}</strong>.
                    </p>
                    <div className="mt-6 space-y-3 rounded-xl bg-cream p-5 text-left">
                        <div>
                            <p className="text-xs text-slate-500">Complaint</p>
                            <p className="text-sm font-semibold">{submitted.title}</p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Location</p>
                            <p className="text-sm font-medium">{submitted.location}</p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Status</p>
                            <p className="text-sm font-medium">{needsReview ? "Waiting for System Admin review" : "Forwarded to the responsible department"}</p>
                        </div>
                    </div>
                    {needsReview ? (
                        <Notice tone="info" className="mt-5 text-left">
                            Our AI system has sent your grievance for additional verification. A System Admin will review it before it is forwarded to the responsible department. You can track its status from My Grievances.
                        </Notice>
                    ) : (
                        <Notice tone="success" className="mt-5 text-left">
                            Our AI system identified the responsible category and department. Your grievance has been forwarded to that department.
                        </Notice>
                    )}
                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                        <Button to={`/citizen/grievances/${submitted.id}`}>View grievance</Button>
                        <Button to="/citizen/grievances" variant="secondary">My grievances</Button>
                        <Button variant="ghost" onClick={() => setSubmitted(null)}>Submit another</Button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-slate-800">Submit a Grievance</h1>
                <p className="mt-2 text-sm text-slate-500">
                    Describe the issue and where it happened. GrievSathi AI will identify the category and responsible department for you.
                </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-beige bg-white p-6 shadow-sm sm:p-8">
                <div className="flex items-center gap-3 border-b border-beige pb-5">
                    <div className="rounded-xl bg-sage-light/30 p-3 text-sage"><FileText size={22} /></div>
                    <div>
                        <h2 className="font-semibold">Complaint Information</h2>
                        <p className="text-xs text-slate-500">Our AI agents will classify and route your complaint.</p>
                    </div>
                </div>

                <Input
                    label="Complaint title"
                    name="title"
                    value={form.title}
                    onChange={handleChange}
                    placeholder="e.g. Water pipeline leaking near my home"
                    maxLength={200}
                    minLength={3}
                    required
                />

                <Textarea
                    label="Complaint description"
                    name="description"
                    value={form.description}
                    onChange={handleChange}
                    placeholder="Explain what happened, how long it has been happening and any useful details."
                    rows={5}
                    minLength={10}
                    maxLength={10000}
                    required
                />

                <Input
                    label="Issue location"
                    name="location"
                    value={form.location}
                    onChange={handleChange}
                    placeholder="Enter area, street, landmark, taluka or city"
                    icon={MapPin}
                    maxLength={255}
                    minLength={2}
                    required
                />

                <Notice tone="info">
                    You do not need to choose a category. The AI agents will match your complaint with the official category master. Sensitive or uncertain cases are checked by the System Admin before department routing.
                </Notice>

                {error && <Notice tone="error">{error}</Notice>}

                <div className="flex justify-end border-t border-beige pt-5">
                    <Button type="submit" icon={Send} loading={submitting}>
                        Submit grievance
                    </Button>
                </div>
            </form>
        </div>
    );
}

export default SubmitGrievance;
