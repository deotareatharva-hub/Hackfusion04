import { useState, useEffect } from "react";
import { FileText, MapPin, Send, LoaderCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import AIInsightsPanel from "../../components/grievance/AIInsightsPanel";

import { CITIZEN_AI_IDS } from "../../services/mock/aiService";

// Reusable read-only policy summary (department / SLA / sensitivity).
function PolicyInfo({ category }) {
    return (
        <div className="mt-4 space-y-3 rounded-xl border border-beige bg-cream p-4">
            <h3 className="font-semibold text-sage">Category Policy Information</h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                    <p className="text-xs text-slate-500">Responsible Department</p>
                    <p className="text-sm font-medium text-slate-800">{category.department_name}</p>
                </div>
                <div>
                    <p className="text-xs text-slate-500">Default Assignee</p>
                    <p className="text-sm font-medium text-slate-800">{category.default_assignee || "—"}</p>
                </div>
                <div>
                    <p className="text-xs text-slate-500">Resolution SLA</p>
                    <p className="text-sm font-medium text-slate-800">{category.sla_days} days</p>
                </div>
                <div>
                    <p className="text-xs text-slate-500">Default Priority</p>
                    <p className="text-sm font-medium capitalize text-slate-800">
                        {String(category.default_priority).toLowerCase()}
                    </p>
                </div>
                <div>
                    <p className="text-xs text-slate-500">Sensitive Category</p>
                    <p className="text-sm font-medium text-slate-800">{category.sensitive ? "Yes" : "No"}</p>
                </div>
                <div>
                    <p className="text-xs text-slate-500">Identity Protection</p>
                    <p className="text-sm font-medium text-slate-800">
                        {category.identity_hiding ? "Identity hidden from officers" : "Standard"}
                    </p>
                </div>
            </div>

            {category.policy_note && <p className="text-xs leading-5 text-slate-600">{category.policy_note}</p>}
        </div>
    );
}

const EMPTY_FORM = {
    title: "",
    description: "",
    category_code: "",
    location: "",
    priority: "medium",
};

function SubmitGrievance() {


    const [formData, setFormData] = useState(EMPTY_FORM);

    const [selectedCategory, setSelectedCategory] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(null);
    const [aiAnalysis, setAiAnalysis] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);


    const handleChange = (e) => {
        const { name, value } = e.target;

        setFormData((prev) => ({
            ...prev,
            [name]: value,
            ...(["title", "description", "location"].includes(name)
                ? { category_code: "" }
                : {}),
        }));

        if (["title", "description", "location"].includes(name)) {
            setAiAnalysis(null);
            setSelectedCategory(null);
        }
    };

    const handleAnalyze = async () => {
        if (!formData.title.trim() || !formData.description.trim()) {
            setError("Please enter the complaint title and description first.");
            return;
        }

        setAnalyzing(true);
        setError("");
        setAiAnalysis(null);
        setSelectedCategory(null);

        try {
            const response = await api.post("/api/grievances/analyze", {
                title: formData.title,
                description: formData.description,
                location: formData.location,
            });

            const result = response.data;
            setAiAnalysis(result);

            if (result.category_match_status !== "matched" || !result.category_code) {
                setFormData((prev) => ({ ...prev, category_code: "" }));
                const reason = result.category_match_details?.reason;
                const hasProviderError = (result.errors || []).length > 0;
                setError(
                    hasProviderError
                        ? "AI category detection could not complete. Please try again; if this continues, contact the platform administrator."
                        : reason || "AI could not confidently identify an official category. Human review is required."
                );
                return;
            }

            setFormData((prev) => ({
                ...prev,
                category_code: result.category_code,
            }));

            const categoryResponse = await api.get(
                `/api/categories/${result.category_code}`
            );

            setSelectedCategory(categoryResponse.data);

        } catch (err) {
            console.error("AI analysis error:", err);
            setError(
                err.response?.data?.detail ||
                "Unable to analyze the grievance. Please try again."
            );
        } finally {
            setAnalyzing(false);
        }
    };


    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!aiAnalysis) {
            setError("Please analyze your grievance with AI before submitting.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const response = await api.post("/api/grievances/", {
                title: formData.title,
                description: formData.description,
                location: formData.location,
            });

            // Keep a snapshot of what was submitted for the success screen.
            setSubmitted({
                grievance: response.data,
                category: selectedCategory,
            });

            setFormData(EMPTY_FORM);
            setSelectedCategory(null);

        } catch (err) {
            setError(
                err.response?.data?.detail ||
                "Unable to submit grievance. Please try again."
            );
        } finally {
            setLoading(false);
        }
    };


    if (submitted) {
        const { grievance, category } = submitted;
        return (
            <div className="mx-auto max-w-2xl space-y-6">
                <div className="rounded-2xl border border-beige bg-white p-8 text-center shadow-sm">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-50 text-green-600">
                        <CheckCircle2 size={34} />
                    </div>
                    <h1 className="mt-5 text-2xl font-bold text-slate-800">Grievance submitted</h1>
                    <p className="mt-2 text-sm text-slate-500">
                        Your Grievance ID is <span className="font-bold text-sage">#{grievance.id}</span>. Keep it
                        to track progress.
                    </p>

                    <dl className="mt-6 grid gap-4 rounded-xl bg-cream p-5 text-left sm:grid-cols-2">
                        <div>
                            <dt className="text-xs text-slate-500">Title</dt>
                            <dd className="text-sm font-medium">{grievance.title}</dd>
                        </div>
                        <div>
                            <dt className="text-xs text-slate-500">Status</dt>
                            <dd className="text-sm font-medium capitalize">{grievance.status}</dd>
                        </div>
                        {category && (
                            <>
                                <div>
                                    <dt className="text-xs text-slate-500">Assigned Department</dt>
                                    <dd className="text-sm font-medium">{category.department_name}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-slate-500">Resolution SLA</dt>
                                    <dd className="text-sm font-medium">{category.sla_days} days</dd>
                                </div>
                            </>
                        )}
                    </dl>

                    {grievance.is_sensitive && (
                        <Notice tone="warn" title="Handled as a sensitive grievance" className="mt-5 text-left">
                            This case follows sensitive-case handling under the category policy.
                        </Notice>
                    )}

                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                        <Button to={`/citizen/track?id=${grievance.id}`}>Track this grievance</Button>
                        <Button to="/citizen/grievances" variant="secondary">
                            View my grievances
                        </Button>
                        <Button variant="ghost" onClick={() => setSubmitted(null)}>
                            Submit another
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-4xl space-y-6">

            <div>
                <h1 className="text-2xl font-bold text-slate-800">
                    Submit a Grievance
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                    Tell us about the issue. Our team will review your complaint.
                </p>
            </div>

            <form
                onSubmit={handleSubmit}
                className="space-y-6 rounded-2xl border border-beige bg-white p-6 shadow-sm sm:p-8"
            >
                <div className="flex items-center gap-3 border-b border-beige pb-5">
                    <div className="rounded-xl bg-sage-light/30 p-3 text-sage">
                        <FileText size={22} />
                    </div>
                    <div>
                        <h2 className="font-semibold">Complaint Information</h2>
                        <p className="text-xs text-slate-500">
                            Please provide accurate details.
                        </p>
                    </div>
                </div>

                {/* Title */}
                <div>
                    <label className="mb-2 block text-sm font-medium">
                        Complaint Title *
                    </label>
                    <input
                        type="text"
                        name="title"
                        value={formData.title}
                        onChange={handleChange}
                        placeholder="e.g. Water leakage in residential area"
                        required
                        maxLength={200}
                        className="w-full rounded-xl border border-beige px-4 py-3 text-sm outline-none transition focus:border-sage focus:ring-2 focus:ring-sage/20"
                    />
                </div>

                {/* Description */}
                <div>
                    <label className="mb-2 block text-sm font-medium">
                        Complaint Description *
                    </label>
                    <textarea
                        name="description"
                        value={formData.description}
                        onChange={handleChange}
                        placeholder="Explain the issue in detail..."
                        rows={5}
                        required
                        className="w-full resize-y rounded-xl border border-beige px-4 py-3 text-sm outline-none transition focus:border-sage focus:ring-2 focus:ring-sage/20"
                    />
                </div>

                {/* AI Category Detection */}
                <div className="space-y-4">
                    <div>
                        <h3 className="mb-2 text-sm font-semibold text-slate-800">
                            Grievance Category
                        </h3>
                        <p className="text-xs text-slate-500">
                            Our AI will automatically identify the appropriate department and category.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={handleAnalyze}
                        disabled={analyzing || !formData.title.trim() || !formData.description.trim()}
                        className="flex items-center gap-2 rounded-xl bg-sage px-5 py-3 text-sm font-semibold text-white transition hover:bg-sage/90 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        {analyzing ? (
                            <>
                                <LoaderCircle size={18} className="animate-spin" />
                                Analyzing grievance...
                            </>
                        ) : (
                            <>
                                <FileText size={18} />
                                Detect Category with AI
                            </>
                        )}
                    </button>

                    {aiAnalysis?.category_match_status === "matched" && selectedCategory && (
                        <div className="rounded-xl border border-green-200 bg-green-50 p-4">
                            <div className="flex items-center gap-2 text-green-700">
                                <CheckCircle2 size={20} />
                                <span className="font-semibold">AI Category Identified</span>
                            </div>

                            <p className="mt-3 text-sm font-semibold text-slate-800">
                                {selectedCategory.category} - {selectedCategory.subcategory}
                            </p>

                            <p className="mt-1 text-xs text-slate-600">
                                Category Code: {selectedCategory.category_code}
                            </p>

                            <p className="mt-1 text-xs text-slate-600">
                                AI Confidence: {(aiAnalysis.confidence * 100).toFixed(1)}%
                            </p>

                            <p className="mt-1 text-xs text-slate-600">
                                Matching Score: {aiAnalysis.category_match_details?.match_score}%
                            </p>
                        </div>
                    )}

                    {aiAnalysis?.requires_human_review && aiAnalysis?.category_match_status === "matched" && (
                        <Notice tone="warn" title="Human approval required">
                            AI identified the official category successfully. The category policy requires a human to review this case before it can proceed.
                            {aiAnalysis.human_review_reason && (
                                <span className="mt-1 block">{aiAnalysis.human_review_reason}</span>
                            )}
                        </Notice>
                    )}

                    {aiAnalysis?.requires_human_review && aiAnalysis?.category_match_status !== "matched" && (
                        <Notice tone="warn" title="Category needs human review">
                            AI could not safely match the complaint to one official category. A reviewer will need to identify the correct category.
                        </Notice>
                    )}

                    {selectedCategory?.sensitive && (
                        <Notice tone="warn" title="Sensitive category">
                            This grievance will be handled as a sensitive case
                            {selectedCategory.identity_hiding &&
                                " and your identity will be hidden from officers"}.
                        </Notice>
                    )}

                    {selectedCategory && <PolicyInfo category={selectedCategory} />}
                </div>
                {/* Location */}
                <div>
                    <label className="mb-2 flex items-center gap-2 text-sm font-medium">
                        <MapPin size={16} className="text-sage" />
                        Issue Location *
                    </label>
                    <input
                        type="text"
                        name="location"
                        value={formData.location}
                        onChange={handleChange}
                        placeholder="Enter area, city or locality"
                        required
                        className="w-full rounded-xl border border-beige px-4 py-3 text-sm outline-none focus:border-sage focus:ring-2 focus:ring-sage/20"
                    />
                </div>

                {/* Priority */}
                <div>
                    <label className="mb-2 block text-sm font-medium">
                        Priority
                    </label>
                    <select
                        name="priority"
                        value={formData.priority}
                        onChange={handleChange}
                        className="w-full rounded-xl border border-beige bg-white px-4 py-3 text-sm outline-none focus:border-sage"
                    >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                    </select>
                    <p className="mt-2 text-xs text-slate-500">
                        Final priority is set from the category policy.
                    </p>
                </div>

                {error && (
                    <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
                        {error}
                    </div>
                )}

                {/* Submit */}
                <div className="flex justify-end border-t border-beige pt-5">
                    <button
                        type="submit"
                        disabled={loading}
                        className="flex items-center gap-2 rounded-xl bg-sage px-6 py-3 text-sm font-semibold text-white transition hover:bg-sage/90 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {loading ? (
                            <>
                                <LoaderCircle size={18} className="animate-spin" />
                                Submitting...
                            </>
                        ) : (
                            <>
                                <Send size={17} />
                                Submit Grievance
                            </>
                        )}
                    </button>
                </div>
            </form>

            <AIInsightsPanel title="AI Assistance (Planned)" capabilityIds={CITIZEN_AI_IDS} />
        </div>
    );
}

export default SubmitGrievance;
