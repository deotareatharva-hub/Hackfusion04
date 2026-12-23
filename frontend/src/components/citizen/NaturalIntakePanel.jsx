import { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Languages, Mic, MicOff, Sparkles } from "lucide-react";
import api from "../../services/api";
import Button from "../common/Button";
import Notice from "../common/Notice";

const EMPTY_DRAFT = {
    title: "",
    description: "",
    original_complaint: "",
    location: "",
    category_code: "",
    urgency: "medium",
    missing_details: [],
    confidence: 0,
    requires_human_review: false,
    relevance_status: "in_scope",
};

function NaturalIntakePanel({ categories, onApply }) {
    const [complaint, setComplaint] = useState("");
    const [language, setLanguage] = useState("mr-IN");
    const [listening, setListening] = useState(false);
    const [speechMessage, setSpeechMessage] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [relevanceNotice, setRelevanceNotice] = useState(null);
    const [draft, setDraft] = useState(null);
    const recognitionRef = useRef(null);

    useEffect(() => () => recognitionRef.current?.stop(), []);

    const toggleListening = () => {
        if (listening) {
            recognitionRef.current?.stop();
            setListening(false);
            return;
        }
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setSpeechMessage("Speech recognition is not available in this browser. Please type your complaint.");
            return;
        }
        const recognition = new SpeechRecognition();
        recognition.lang = language;
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognition.onstart = () => {
            setListening(true);
            setSpeechMessage("Listening… speak naturally. Press Stop when you finish.");
        };
        recognition.onresult = (event) => {
            const parts = Array.from(event.results).slice(event.resultIndex).map((result) => result[0]?.transcript || "");
            const transcript = parts.join(" ").trim();
            if (transcript) {
                setComplaint((current) => current.trim() ? current.trim() + " " + transcript : transcript);
                setDraft(null);
                setRelevanceNotice(null);
                setError("");
            }
        };
        recognition.onerror = (event) => {
            const messages = {
                "not-allowed": "Microphone access is blocked. Allow microphone access in browser settings.",
                "no-speech": "No speech was detected. Please try again.",
                "audio-capture": "No microphone was found. Check your microphone.",
                network: "Speech recognition could not connect. You can type your complaint instead.",
            };
            setSpeechMessage(messages[event.error] || "Speech recognition stopped. Please try again.");
            setListening(false);
        };
        recognition.onend = () => setListening(false);
        recognitionRef.current = recognition;
        setSpeechMessage("");
        try { recognition.start(); } catch {
            setListening(false);
            setSpeechMessage("Could not start the microphone. Please try again.");
        }
    };

    const generateDraft = async () => {
        setLoading(true);
        setError("");
        setDraft(null);
        setRelevanceNotice(null);
        try {
            const response = await api.post("/api/grievances/intake/draft", { complaint: complaint.trim() });
            if (response.data.relevance_status && response.data.relevance_status !== "in_scope") {
                setRelevanceNotice({
                    status: response.data.relevance_status,
                    reason: response.data.relevance_reason || "",
                });
                return;
            }
            setDraft({ ...EMPTY_DRAFT, ...response.data });
        } catch (err) {
            setError(err.response?.data?.detail || "We could not understand this complaint right now. Please try again or fill in the form manually.");
        } finally {
            setLoading(false);
        }
    };

    const updateDraft = (field, value) => setDraft((current) => ({ ...current, [field]: value }));

    const applyDraft = () => {
        onApply({
            title: draft.title,
            description: draft.description || complaint.trim(),
            location: draft.location,
            category_code: draft.category_code || "",
            urgency: draft.urgency || "medium",
        });
        setSpeechMessage("Draft added to the form. Review and confirm every field before submitting.");
    };

    return (
        <section className="overflow-hidden rounded-2xl border border-sage/30 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-beige bg-sage-light/20 px-5 py-4 sm:px-6">
                <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-white p-2.5 text-sage shadow-sm"><Sparkles size={21} /></div>
                    <div>
                        <h2 className="font-semibold text-slate-800">Tell us what happened</h2>
                        <p className="mt-0.5 text-xs text-slate-500">Write naturally or speak in Marathi, Hindi or English.</p>
                    </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-sage"><Languages size={14} /> Multilingual intake</span>
            </div>

            <div className="space-y-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <label htmlFor="natural-complaint" className="text-sm font-medium text-slate-700">Your complaint</label>
                    <div className="flex items-center gap-2">
                        <select value={language} onChange={(event) => setLanguage(event.target.value)} disabled={listening} aria-label="Voice input language" className="rounded-lg border border-beige bg-white px-3 py-2 text-xs text-slate-700">
                            <option value="mr-IN">मराठी</option>
                            <option value="hi-IN">हिन्दी</option>
                            <option value="en-IN">English</option>
                        </select>
                        <Button type="button" size="sm" variant="secondary" onClick={toggleListening}>
                            {listening ? <MicOff size={15} /> : <Mic size={15} />}
                            {listening ? "Stop" : "Speak"}
                        </Button>
                    </div>
                </div>
                <textarea
                    id="natural-complaint"
                    value={complaint}
                    onChange={(event) => { setComplaint(event.target.value); setDraft(null); setRelevanceNotice(null); }}
                    rows={4}
                    maxLength={10000}
                    placeholder="उदाहरण: आमच्या भागात तीन दिवसांपासून पाणी येत नाही… / हमारे इलाके में तीन दिन से पानी नहीं आ रहा है… / There has been no water supply in our area for three days…"
                    className="w-full resize-y rounded-xl border border-beige bg-white px-4 py-3 text-sm leading-6 text-slate-700 outline-none transition focus:border-sage focus:ring-2 focus:ring-sage/20"
                />
                {speechMessage && <p role="status" aria-live="polite" className="text-xs text-slate-500">{speechMessage}</p>}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-slate-500">Describe the issue in your own words. You do not need to use official terminology.</p>
                    <Button type="button" onClick={generateDraft} loading={loading} disabled={complaint.trim().length < 10} icon={Sparkles}>
                        Create structured draft
                    </Button>
                </div>

                {error && <Notice tone="error">{error}</Notice>}
                {relevanceNotice && (
                    <Notice tone={relevanceNotice.status === "out_of_scope" ? "error" : "info"}>
                        {relevanceNotice.status === "out_of_scope"
                            ? "This does not appear to be a public-service grievance. GrievSathi is for civic services and public infrastructure. "
                            : "We could not confirm that this concerns a public service. Please add details about the affected public service or facility. "}
                        {relevanceNotice.reason}
                    </Notice>
                )}

                {draft && (
                    <div className="space-y-4 rounded-xl border border-sage/30 bg-cream/50 p-4 sm:p-5">
                        <div className="flex items-start gap-2">
                            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-sage" />
                            <div>
                                <h3 className="text-sm font-semibold text-slate-800">Review the extracted details</h3>
                                <p className="mt-1 text-xs text-slate-500">AI suggestions can be incomplete or incorrect. Edit them before using this draft.</p>
                            </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <label className="block text-xs font-medium text-slate-600 sm:col-span-2">
                                Complaint title
                                <input value={draft.title} onChange={(event) => updateDraft("title", event.target.value)} maxLength={200} className="mt-1.5 w-full rounded-lg border border-beige bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sage" />
                            </label>
                            <label className="block text-xs font-medium text-slate-600 sm:col-span-2">
                                Location
                                <input value={draft.location} onChange={(event) => updateDraft("location", event.target.value)} maxLength={255} placeholder="Area, street, landmark or village" className="mt-1.5 w-full rounded-lg border border-beige bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sage" />
                            </label>
                            <label className="block text-xs font-medium text-slate-600">
                                Suggested category
                                <select value={draft.category_code || ""} onChange={(event) => updateDraft("category_code", event.target.value)} className="mt-1.5 w-full rounded-lg border border-beige bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sage">
                                    <option value="">Select category manually</option>
                                    {categories.map((category) => <option key={category.category_code} value={category.category_code}>{category.category} — {category.subcategory}</option>)}
                                </select>
                            </label>
                            <label className="block text-xs font-medium text-slate-600">
                                Urgency
                                <select value={draft.urgency || "medium"} onChange={(event) => updateDraft("urgency", event.target.value)} className="mt-1.5 w-full rounded-lg border border-beige bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sage">
                                    <option value="low">Low</option>
                                    <option value="medium">Medium</option>
                                    <option value="high">High</option>
                                    <option value="critical">Critical</option>
                                </select>
                            </label>
                        </div>
                        <div>
                            <p className="mb-1.5 text-xs font-medium text-slate-600">Original complaint</p>
                            <p className="mb-3 rounded-lg bg-white/70 px-3 py-2.5 text-sm leading-6 text-slate-600">{draft.original_complaint}</p>
                            <p className="mb-1.5 text-xs font-medium text-slate-600">AI-structured description (editable)</p>
                            <textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} rows={3} className="w-full rounded-lg border border-beige bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-sage" />
                        </div>
                        {draft.missing_details?.length > 0 && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-800"><AlertCircle size={15} /> Details that may be missing</p>
                                <ul className="list-disc space-y-1 pl-5 text-xs text-amber-800">{draft.missing_details.map((item, index) => <li key={index}>{item}</li>)}</ul>
                            </div>
                        )}
                        {draft.requires_human_review && <Notice tone="info">This complaint may need additional verification. The normal safety and policy review still applies after submission.</Notice>}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-beige pt-4">
                            <span className="text-xs text-slate-500">No grievance is submitted at this step.</span>
                            <Button type="button" onClick={applyDraft} disabled={!draft.title.trim() || !draft.description.trim()}>
                                Review draft in submission form
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </section>
    );
}

export default NaturalIntakePanel;
