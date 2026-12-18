// Global frontend constants.

export const ROLES = {
    CITIZEN: "citizen",
    OFFICER: "officer",
    ADMIN: "admin",
};

export const ROLE_HOME = {
    citizen: "/citizen",
    officer: "/officer",
    admin: "/admin",
};

export const ROLE_LABEL = {
    citizen: "Citizen",
    officer: "Officer",
    admin: "Administrator",
};

// The backend has no authentication endpoint yet. Grievance submission needs
// an existing user row with role "citizen", so demo citizens submit as this ID.
export const DEMO_CITIZEN_ID = 1;

export const PAGE_SIZE = 10;
