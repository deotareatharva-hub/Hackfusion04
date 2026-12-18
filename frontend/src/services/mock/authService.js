// MOCK authentication. The backend has no auth endpoints yet.
// No passwords are checked or stored: this only simulates a signed-in session
// so the three role experiences can be demonstrated.
import { DEMO_CITIZEN_ID } from "../../config/constants";
import { readJson, writeJson } from "./storage";

const SESSION_KEY = "grievsathi_demo_session";
const REGISTERED_KEY = "grievsathi_demo_registered_users";

export const DEMO_ACCOUNTS = [
    {
        id: 1,
        fullName: "Demo Citizen",
        email: "citizen@grievsathi.demo",
        role: "citizen",
        backendCitizenId: DEMO_CITIZEN_ID,
    },
    {
        id: 101,
        fullName: "Demo Officer",
        email: "officer@grievsathi.demo",
        role: "officer",
        departmentName: "Public Works Department",
    },
    {
        id: 201,
        fullName: "Demo Administrator",
        email: "admin@grievsathi.demo",
        role: "admin",
    },
];

export function getRegisteredUsers() {
    return readJson(REGISTERED_KEY, []);
}

function allAccounts() {
    return [...DEMO_ACCOUNTS, ...getRegisteredUsers()];
}

export function getSession() {
    return readJson(SESSION_KEY, null);
}

export function mockLogin({ email, role }) {
    const account = allAccounts().find(
        (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (!account) {
        throw new Error(
            "No demo account found for this email. Register first or use a demo account."
        );
    }
    if (account.role !== role) {
        throw new Error(`This account is registered as ${account.role}. Select that role to sign in.`);
    }
    writeJson(SESSION_KEY, account);
    return account;
}

export function mockRegister({ fullName, email, phone, role, departmentName }) {
    const exists = allAccounts().some(
        (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );
    if (exists) throw new Error("An account with this email already exists.");

    const user = {
        id: Date.now() % 1000000,
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone?.trim() || "",
        role,
        // Demo citizens submit as the seeded backend citizen until real auth exists.
        ...(role === "citizen" ? { backendCitizenId: DEMO_CITIZEN_ID } : {}),
        ...(role === "officer" ? { departmentName: departmentName || null } : {}),
        registeredAt: new Date().toISOString(),
    };
    writeJson(REGISTERED_KEY, [...getRegisteredUsers(), user]);
    writeJson(SESSION_KEY, user);
    return user;
}

export function mockLogout() {
    try {
        localStorage.removeItem(SESSION_KEY);
    } catch {
        // ignore
    }
}
