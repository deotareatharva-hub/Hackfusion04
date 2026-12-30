const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_PATTERN = /(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)/g;
const AADHAAR_PATTERN = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;
const PAN_PATTERN = /\b[A-Z]{5}\d{4}[A-Z]\b/gi;

/** Mask direct identifiers in staff-facing views for identity-protected grievances. */
export function maskPersonalIdentifiers(value) {
    return String(value ?? "")
        .replace(EMAIL_PATTERN, "[redacted email]")
        .replace(PHONE_PATTERN, "[redacted phone]")
        .replace(AADHAAR_PATTERN, "[redacted identifier]")
        .replace(PAN_PATTERN, "[redacted identifier]");
}
