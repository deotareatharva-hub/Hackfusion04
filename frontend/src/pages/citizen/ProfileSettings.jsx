import { useEffect, useState } from "react";
import {
    BellRing, Check, Languages, LockKeyhole,
    Mail, Mic2, Save, ShieldCheck, UserRound, Volume2, VolumeX,
} from "lucide-react";
import api from "../../services/api";
import Button from "../../components/common/Button";
import Notice from "../../components/common/Notice";
import { Input } from "../../components/common/FormFields";
import { useAuth } from "../../context/AuthContext";
import { getErrorMessage } from "../../utils/errors";
import { useLocale } from "../../context/LocaleContext";

const LANGUAGES = [
    { value: "en", name: "English", native: "English", helper: "Guided questions will use English." },
    { value: "hi", name: "Hindi", native: "हिन्दी", helper: "सवाल हिन्दी में पूछे जाएंगे।" },
    { value: "mr", name: "Marathi", native: "मराठी", helper: "प्रश्न मराठीत विचारले जातील." },
];

function ProfileSettings() {
    const { user, updateAccount } = useAuth();
    const { setLanguage } = useLocale();
    const [fullName, setFullName] = useState(user?.fullName || "");
    const [phone, setPhone] = useState(user?.phone || "");
    const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || "en");
    const [voiceGuidanceEnabled, setVoiceGuidanceEnabled] = useState(user?.voiceGuidanceEnabled ?? true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);

    useEffect(() => {
        setFullName(user?.fullName || "");
        setPhone(user?.phone || "");
        setPreferredLanguage(user?.preferredLanguage || "en");
        setVoiceGuidanceEnabled(user?.voiceGuidanceEnabled ?? true);
    }, [user]);

    const saveProfile = async (event) => {
        event.preventDefault();
        setError("");
        setSuccess(false);

        if (fullName.trim().length < 2) {
            setError("Please enter your full name.");
            return;
        }

        setSaving(true);
        try {
            const response = await api.patch("/api/auth/me", {
                full_name: fullName.trim(),
                phone: phone.trim() || null,
                preferred_language: preferredLanguage,
                voice_guidance_enabled: voiceGuidanceEnabled,
            });
            updateAccount(response.data);
            setLanguage(preferredLanguage);
            setSuccess(true);
        } catch (saveError) {
            setError(getErrorMessage(saveError));
        } finally {
            setSaving(false);
        }
    };

    const initials = (fullName || user?.email || "C")
        .trim()
        .split(/\\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("");

    const selectedLanguage = LANGUAGES.find((item) => item.value === preferredLanguage) || LANGUAGES[0];

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <section className="relative overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#637c68] via-[#718b75] to-[#849d83] p-6 text-white shadow-lg shadow-sage/15 sm:p-8">
                <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10 bg-white/5" />
                <div className="relative z-10 flex flex-wrap items-center gap-5">
                    <div className="flex h-20 w-20 items-center justify-center rounded-[1.6rem] border border-white/25 bg-white/15 text-2xl font-extrabold shadow-inner backdrop-blur">
                        {initials || <UserRound size={30} />}
                    </div>
                    <div className="min-w-0 flex-1">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/90">
                            <ShieldCheck size={13} /> Citizen account
                        </span>
                        <h1 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Profile & Settings</h1>
                        <p className="mt-1 text-sm text-white/80">Manage your contact details, language and voice guidance preferences.</p>
                    </div>
                </div>
            </section>

            {success && (
                <Notice tone="success" title="Your settings have been saved">
                    Your profile and guided grievance preferences are updated.
                </Notice>
            )}
            {error && <Notice tone="error">{error}</Notice>}

            <form onSubmit={saveProfile} className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,.85fr)]">
                <div className="space-y-5">
                    <section className="rounded-2xl border border-beige/80 bg-white p-5 shadow-sm sm:p-6">
                        <div className="mb-5 flex items-center gap-3">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-light/20 text-sage"><UserRound size={19} /></span>
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Personal information</h2>
                                <p className="text-xs text-slate-500">Keep your contact details up to date.</p>
                            </div>
                        </div>
                        <div className="space-y-4">
                            <Input
                                label="Full name"
                                value={fullName}
                                onChange={(event) => { setFullName(event.target.value); setSuccess(false); }}
                                placeholder="Example: Ramesh Patil"
                                autoComplete="name"
                                maxLength={100}
                                required
                            />
                            <Input
                                label="Mobile number"
                                type="tel"
                                value={phone}
                                onChange={(event) => { setPhone(event.target.value); setSuccess(false); }}
                                placeholder="Example: 9876543210"
                                hint="Optional. Include your country code when needed, for example +919876543210."
                                autoComplete="tel"
                                maxLength={15}
                            />
                            <div>
                                <label className="mb-2 block text-sm font-medium text-slate-700">Google account email</label>
                                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                                    <Mail size={17} className="shrink-0 text-slate-400" />
                                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700">{user?.email || "Not available"}</span>
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-[10px] font-semibold text-green-700"><LockKeyhole size={11} /> Linked</span>
                                </div>
                                <p className="mt-1.5 text-xs text-slate-500">Your sign-in email is managed by Google and cannot be changed here.</p>
                            </div>
                        </div>
                    </section>

                    <section className="rounded-2xl border border-beige/80 bg-white p-5 shadow-sm sm:p-6">
                        <div className="mb-5 flex items-center gap-3">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Languages size={19} /></span>
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Preferred language</h2>
                                <p className="text-xs text-slate-500">Used as the default language in guided grievance submission.</p>
                            </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                            {LANGUAGES.map((language) => {
                                const active = preferredLanguage === language.value;
                                return (
                                    <button
                                        key={language.value}
                                        type="button"
                                        onClick={() => { setPreferredLanguage(language.value); setSuccess(false); }}
                                        aria-pressed={active}
                                        className={"group rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-[.99] " + (active ? "border-sage bg-sage-light/10 ring-2 ring-sage/15" : "border-slate-200 hover:border-sage/40")}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className={"text-lg font-bold " + (active ? "text-sage" : "text-slate-800")}>{language.native}</span>
                                            <span className={"flex h-6 w-6 items-center justify-center rounded-full " + (active ? "bg-sage text-white" : "bg-slate-100 text-transparent")}><Check size={14} /></span>
                                        </div>
                                        <p className="mt-3 text-xs font-semibold text-slate-700">{language.name}</p>
                                        <p className="mt-1 text-[11px] leading-4 text-slate-500">{language.helper}</p>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                </div>

                <aside className="space-y-5">
                    <section className="rounded-2xl border border-beige/80 bg-white p-5 shadow-sm sm:p-6">
                        <div className="mb-5 flex items-center gap-3">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Volume2 size={19} /></span>
                            <div>
                                <h2 className="text-base font-bold text-slate-900">Voice guidance</h2>
                                <p className="text-xs text-slate-500">Choose whether GrievSathi reads each guided question aloud.</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={voiceGuidanceEnabled}
                            onClick={() => { setVoiceGuidanceEnabled((current) => !current); setSuccess(false); }}
                            className={"flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage active:scale-[.99] " + (voiceGuidanceEnabled ? "border-sage/30 bg-sage-light/10" : "border-slate-200 bg-slate-50")}
                        >
                            <span className="flex min-w-0 items-center gap-3">
                                <span className={"flex h-10 w-10 shrink-0 items-center justify-center rounded-xl " + (voiceGuidanceEnabled ? "bg-sage text-white" : "bg-slate-200 text-slate-500")}>
                                    {voiceGuidanceEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
                                </span>
                                <span>
                                    <span className="block text-sm font-bold text-slate-800">{voiceGuidanceEnabled ? "Read questions aloud" : "Voice guidance is off"}</span>
                                    <span className="mt-1 block text-xs leading-5 text-slate-500">{voiceGuidanceEnabled ? "Questions will be spoken automatically as you move through the form." : "Questions will stay on screen. You can still use the speaker button when needed."}</span>
                                </span>
                            </span>
                            <span className={"relative h-6 w-11 shrink-0 rounded-full transition " + (voiceGuidanceEnabled ? "bg-sage" : "bg-slate-300")}>
                                <span className={"absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition " + (voiceGuidanceEnabled ? "left-[22px]" : "left-0.5")} />
                            </span>
                        </button>
                        <div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3">
                            <Mic2 size={16} className="mt-0.5 shrink-0 text-sage" />
                            <p className="text-[11px] leading-5 text-slate-500">Microphone input remains optional and is controlled by the Speak button during grievance submission. This setting only controls spoken questions.</p>
                        </div>
                    </section>

                    <section className="rounded-2xl border border-sage/15 bg-sage-light/10 p-5">
                        <div className="flex items-center gap-2">
                            <BellRing size={17} className="text-sage" />
                            <p className="text-sm font-bold text-slate-800">Your account</p>
                        </div>
                        <p className="mt-2 text-xs leading-5 text-slate-600">Your grievance history, status updates and notifications remain linked to this Google account. Changing your language or voice preference does not affect existing grievances.</p>
                        <div className="mt-4 flex items-center justify-between border-t border-sage/10 pt-3 text-xs">
                            <span className="text-slate-500">Current default language</span>
                            <span className="font-semibold text-sage">{selectedLanguage.name}</span>
                        </div>
                    </section>
                </aside>

                <div className="flex flex-wrap items-center justify-end gap-3 xl:col-span-2">
                    <Button type="submit" icon={Save} loading={saving} disabled={saving}>Save profile & settings</Button>
                </div>
            </form>
        </div>
    );
}

export default ProfileSettings;
