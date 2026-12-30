// Each browser tab keeps its own login, so signing in as another role in a
// second tab cannot change who this tab's requests are sent as. localStorage
// only remembers the latest login so that a new tab or a restart stays signed in.
const KEY = "grievsathi_token";

export function getToken() {
    const own = sessionStorage.getItem(KEY);
    // "" means this tab signed out; do not adopt another tab's login.
    if (own !== null) return own || null;
    const remembered = localStorage.getItem(KEY);
    if (remembered) sessionStorage.setItem(KEY, remembered);
    return remembered;
}

export function setToken(token) {
    sessionStorage.setItem(KEY, token);
    localStorage.setItem(KEY, token);
}

export function clearToken() {
    const own = getToken();
    sessionStorage.setItem(KEY, "");
    if (localStorage.getItem(KEY) === own) localStorage.removeItem(KEY);
}
