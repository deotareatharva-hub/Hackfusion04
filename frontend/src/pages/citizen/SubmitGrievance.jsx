import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, FileText, MapPin, Send } from "lucide-react";
import api from "../../services/api";
import { getCategories } from "../../services/categoryService";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { Input, Select, Textarea } from "../../components/common/FormFields";
import { getErrorMessage } from "../../utils/errors";


const EMPTY_FORM = {
    title: "",
    description: "",
    category_code: "",
    taluka: "",
    locality: "",
    manual_location: "",
};

function parseJurisdictionLocations(mapping) {
    if (!mapping) return [];
    const listText = mapping.includes(":") ? mapping.slice(mapping.indexOf(":") + 1) : mapping;
    return [...new Set(listText.split(";").map((item) => item.trim()).filter(Boolean))];
}

function SubmitGrievance() {
    const [form, setForm] = useState(EMPTY_FORM);
    const [categories, setCategories] = useState([]);
    const [departments, setDepartments] = useState([]);
    const [loadingCategories, setLoadingCategories] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(null);

    useEffect(() => {
        let cancelled = false;

        const loadFormData = async () => {
            // Categories and departments are independent resources. A failure in
            // the department directory must not prevent the category dropdown
            // from being populated.
            const [categoryResult, departmentResult] = await Promise.allSettled([
                getCategories(),
                api.get("/api/departments/"),
            ]);

            if (cancelled) return;

            if (categoryResult.status === "fulfilled" && Array.isArray(categoryResult.value)) {
                setCategories(categoryResult.value);
            } else {
                const categoryError = categoryResult.status === "rejected"
                    ? categoryResult.reason
                    : new Error("The category service returned an invalid response.");
                setError(getErrorMessage(categoryError));
            }

            if (departmentResult.status === "fulfilled" && Array.isArray(departmentResult.value.data)) {
                setDepartments(departmentResult.value.data);
            }
            // If the department directory is unavailable, category selection
            // still works and the form falls back to manual location entry.

            setLoadingCategories(false);
        };

        loadFormData();
        return () => { cancelled = true; };
    }, []);

    const selectedCategory = useMemo(
        () => categories.find((item) => item.category_code === form.category_code) || null,
        [categories, form.category_code]
    );

    const selectedDepartment = useMemo(
        () => departments.find((item) => item.id === selectedCategory?.responsible_department_id) || null,
        [departments, selectedCategory]
    );

    const jurisdictionOptions = useMemo(
        () => parseJurisdictionLocations(selectedDepartment?.jurisdiction_mapping),
        [selectedDepartment]
    );

    const categoryOptions = categories.map((item) => ({
        value: item.category_code,
        label: `${item.category} — ${item.subcategory}`,
    }));

    const handleChange = (event) => {
        const { name, value } = event.target;
        setForm((current) => ({
            ...current,
            [name]: value,
            ...(name === "category_code" ? { taluka: "", locality: "", manual_location: "" } : {}),
        }));
        setError("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!form.category_code) {
            setError("Please select the category that best describes your grievance.");
            return;
        }

        const location = jurisdictionOptions.length
            ? [form.taluka, form.locality].filter(Boolean).join(" — ")
            : form.manual_location.trim();

        if (jurisdictionOptions.length && !form.taluka) {
            setError("Please select the taluka or jurisdiction where the issue occurred.");
            return;
        }
        if (!location || location.length < 2) {
            setError("Please enter the grievance location.");
            return;
        }

        setSubmitting(true);
        setError("");
        try {
            const response = await api.post("/api/grievances/", {
                title: form.title.trim(),
                description: form.description.trim(),
                category_code: form.category_code,
                location,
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
        const category = categories.find((item) => item.category_code === submitted.category_code);
        return (
            <div className="mx-auto max-w-2xl">
                <div className="rounded-2xl border border-beige bg-white p-8 text-center shadow-sm">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-50 text-green-600">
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
                            <p className="text-xs text-slate-500">Selected category</p>
                            <p className="text-sm font-medium">{category ? `${category.category} — ${category.subcategory}` : submitted.category_code}</p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Responsible department</p>
                            <p className="text-sm font-medium">{category?.responsible_department || "Department queue"}</p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Location</p>
                            <p className="text-sm font-medium">{submitted.location}</p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Status</p>
                            <p className="text-sm font-medium">Submitted — waiting for department review</p>
                        </div>
                    </div>
                    <Notice tone="success" className="mt-5 text-left">
                        Your grievance has been forwarded to the selected department. You will be notified when an officer is assigned and when the work is completed.
                    </Notice>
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
                    Choose the category, describe the issue and select where it occurred. Your grievance will go to the department responsible for that category.
                </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6 rounded-2xl border border-beige bg-white p-6 shadow-sm sm:p-8">
                <div className="flex items-center gap-3 border-b border-beige pb-5">
                    <div className="rounded-xl bg-sage-light/30 p-3 text-sage"><FileText size={22} /></div>
                    <div>
                        <h2 className="font-semibold">Complaint Information</h2>
                        <p className="text-xs text-slate-500">All fields are required unless marked optional.</p>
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

                <Select
                    label="Grievance category"
                    name="category_code"
                    value={form.category_code}
                    onChange={handleChange}
                    placeholder={loadingCategories ? "Loading categories…" : "Select the category that best matches the issue"}
                    options={categoryOptions}
                    disabled={loadingCategories || categories.length === 0}
                    required
                />

                {selectedCategory && (
                    <div className="rounded-xl border border-beige bg-cream p-4">
                        <p className="text-sm font-semibold text-slate-800">{selectedCategory.responsible_department}</p>
                        <p className="mt-1 text-xs text-slate-600">
                            This grievance will be sent to this department. Expected service timeline: {selectedCategory.sla_days} days.
                        </p>
                        {selectedCategory.sensitive && (
                            <p className="mt-2 text-xs font-medium text-amber-700">
                                This category follows additional human-review and identity-protection safeguards.
                            </p>
                        )}
                    </div>
                )}

                {selectedCategory && jurisdictionOptions.length > 0 && (
                    <>
                        <Select
                            label="Taluka / jurisdiction"
                            name="taluka"
                            value={form.taluka}
                            onChange={handleChange}
                            placeholder="Select the taluka where the issue occurred"
                            options={jurisdictionOptions.map((value) => ({ value, label: value }))}
                            required
                        />
                        <Input
                            label="Area, street or landmark (optional)"
                            name="locality"
                            value={form.locality}
                            onChange={handleChange}
                            placeholder="e.g. Near bus stand, Shivaji Nagar"
                            icon={MapPin}
                            maxLength={180}
                        />
                    </>
                )}

                {selectedCategory && jurisdictionOptions.length === 0 && (
                    <Input
                        label="Issue location"
                        name="manual_location"
                        value={form.manual_location}
                        onChange={handleChange}
                        placeholder="Enter area, street, landmark and city"
                        icon={MapPin}
                        maxLength={255}
                        minLength={2}
                        required
                    />
                )}

                {!selectedCategory && (
                    <Notice tone="info">Select a category first. The available jurisdiction options will then be shown.</Notice>
                )}

                {error && <Notice tone="error">{error}</Notice>}

                {categories.length === 0 && !loadingCategories && (
                    <Notice tone="warn">No categories could be loaded. Please refresh the page or contact the platform administrator.</Notice>
                )}

                <div className="flex justify-end border-t border-beige pt-5">
                    <Button type="submit" icon={Send} loading={submitting} disabled={loadingCategories || categories.length === 0}>
                        Submit grievance
                    </Button>
                </div>
            </form>
        </div>
    );
}

export default SubmitGrievance;
