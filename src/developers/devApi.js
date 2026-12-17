/**
 * The developer portal's own client.
 *
 * Not services/api.js: that one carries a FLEET user's session and sends a 401
 * into the fleet sign-in flow. A developer is not a fleet user; their session
 * is a separate token (typ 'developer') the fleet API refuses, and the fleet's
 * token is refused here.
 *
 * The token lives in sessionStorage: it survives a reload, and goes when the
 * tab does. It expires on the server after 12 hours either way.
 */

const BASE = import.meta.env.VITE_API_URL || "";
const KEY = "rai.developer.session";

export function getSession() {
  try { return sessionStorage.getItem(KEY); } catch { return null; }
}
export function setSession(token) {
  try { token ? sessionStorage.setItem(KEY, token) : sessionStorage.removeItem(KEY); } catch { /* private mode */ }
}

export class DevApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

let onExpired = null;
export function onSessionExpired(fn) { onExpired = fn; }

export async function devFetch(path, { method = "GET", body, auth = true } = {}) {
  const token = auth ? getSession() : null;
  const res = await fetch(`${BASE}/api/v1/developers${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && auth) { setSession(null); onExpired?.(); }
    throw new DevApiError(json.message || `HTTP ${res.status}`, res.status);
  }
  return json.data;
}

export const signUp = (form) => devFetch("/signup", { method: "POST", body: form, auth: false });
export const signIn = (form) => devFetch("/login", { method: "POST", body: form, auth: false });
export const getMe = () => devFetch("/me");
export const updateMe = (patch) => devFetch("/me", { method: "PATCH", body: patch });
export const changePassword = (body) => devFetch("/me/password", { method: "POST", body });

export const createKey = (label) => devFetch("/keys", { method: "POST", body: { label } });
export const revokeKey = (id) => devFetch(`/keys/${id}`, { method: "DELETE" });

export const createHook = (body) => devFetch("/hooks", { method: "POST", body });
export const updateHook = (id, body) => devFetch(`/hooks/${id}`, { method: "PATCH", body });
export const deleteHook = (id) => devFetch(`/hooks/${id}`, { method: "DELETE" });
export const testHook = (id) => devFetch(`/hooks/${id}/test`, { method: "POST", body: {} });

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "")).toString();
export const listDeliveries = (q) => devFetch(`/deliveries?${qs(q)}`);
export const retryDelivery = (id) => devFetch(`/deliveries/${id}/retry`, { method: "POST", body: {} });
export const listRequests = (q) => devFetch(`/requests?${qs(q)}`);

/** Where the API is, as a developer's code should call it. */
export const apiOrigin = () => (BASE || window.location.origin).replace(/\/$/, "");
