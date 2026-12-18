// MOCK user management. The backend has no users endpoints yet.
// Seeded sample users + accounts registered through the demo sign-up flow.
import { DEMO_ACCOUNTS, getRegisteredUsers } from "./authService";
import { readJson, writeJson } from "./storage";

const ADDED_KEY = "grievsathi_demo_added_users";
const INACTIVE_KEY = "grievsathi_demo_inactive_users";

const SEEDED = [
    { id: 301, fullName: "Asha Kulkarni", email: "asha.k@example.invalid", role: "citizen", phone: "9000000001" },
    { id: 302, fullName: "Ravi Deshmukh", email: "ravi.d@example.invalid", role: "citizen", phone: "9000000002" },
    { id: 303, fullName: "Meera Joshi", email: "meera.j@example.invalid", role: "citizen", phone: "9000000003" },
    { id: 401, fullName: "Officer Patil", email: "patil@example.invalid", role: "officer", departmentName: "Water Supply Department" },
    { id: 402, fullName: "Officer Shaikh", email: "shaikh@example.invalid", role: "officer", departmentName: "Public Works Department" },
];

export function getUsers() {
    const inactive = new Set(readJson(INACTIVE_KEY, []));
    const added = readJson(ADDED_KEY, []);
    const seen = new Set();
    return [...DEMO_ACCOUNTS, ...SEEDED, ...getRegisteredUsers(), ...added]
        .filter((u) => (seen.has(u.id) ? false : seen.add(u.id)))
        .map((u) => ({ ...u, active: !inactive.has(u.id) }));
}

export function addUser({ fullName, email, role, departmentName }) {
    const users = getUsers();
    if (users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
        throw new Error("A user with this email already exists.");
    }
    const user = {
        id: Date.now() % 1000000,
        fullName: fullName.trim(),
        email: email.trim(),
        role,
        ...(departmentName ? { departmentName } : {}),
    };
    writeJson(ADDED_KEY, [...readJson(ADDED_KEY, []), user]);
    return user;
}

export function setUserActive(id, active) {
    const inactive = new Set(readJson(INACTIVE_KEY, []));
    if (active) inactive.delete(id);
    else inactive.add(id);
    writeJson(INACTIVE_KEY, [...inactive]);
}
