// Work in progress kept per user (fleet-server modules/work-state, in Redis): a report as built,
// its corrections and notes, an edited sheet, saved as they change and read back when the page
// opens again, after a reload, a tab the browser put to sleep, or on another machine (operator,
// 1 Dec 2026: "my data or progress not lost").
//
// Best effort: when the server cannot keep it (no Redis, not deployed yet, offline) a small piece
// of work is kept in this browser instead, and a big one is not kept; nothing here ever stops the
// page. Keys are the page's own ("monthly2:2026-11:edits"); the server adds the organisation and
// the user.

import { apiFetch } from '../services/api';

const base = (orgId) => `/api/v1/organisations/${orgId}/work-state`;
/** Kept in this browser when the server cannot: at most this much JSON. */
const LOCAL_MAX_CHARS = 200_000;
const localKey = (orgId, key) => `ft-work:${orgId}:${key}`;

function keepLocal(orgId, key, data) {
  try {
    const text = JSON.stringify({ data, savedAt: new Date().toISOString() });
    if (text.length <= LOCAL_MAX_CHARS) { localStorage.setItem(localKey(orgId, key), text); return true; }
  } catch { /* full, or private mode */ }
  return false;
}
function readLocal(orgId, key) {
  try {
    const kept = JSON.parse(localStorage.getItem(localKey(orgId, key)) ?? 'null');
    return kept && typeof kept === 'object' ? { data: kept.data ?? null, savedAt: kept.savedAt ?? null } : null;
  } catch { return null; }
}
function dropLocal(orgId, key) {
  try { localStorage.removeItem(localKey(orgId, key)); } catch { /* nothing kept */ }
}

/** What was kept under `key`: `{ data, savedAt }`, data null when nothing is. */
export async function readWork(orgId, key) {
  if (!orgId) return { data: null, savedAt: null };
  try {
    const res = await apiFetch(`${base(orgId)}/${encodeURIComponent(key)}`);
    const kept = res.data ?? {};
    if (kept.data != null) return { data: kept.data, savedAt: kept.savedAt ?? null };
  } catch { /* the server could not say: this browser's copy, if any */ }
  return readLocal(orgId, key) ?? { data: null, savedAt: null };
}

/** Keep `data` under `key`. Answers where it went: 'server', 'browser' or null (not kept). */
export async function saveWork(orgId, key, data) {
  if (!orgId) return null;
  try {
    await apiFetch(`${base(orgId)}/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ data }) });
    dropLocal(orgId, key);
    return 'server';
  } catch {
    return keepLocal(orgId, key, data) ? 'browser' : null;
  }
}

/** Let go of what was kept under `key` (saved properly, or thrown away). */
export async function dropWork(orgId, key) {
  if (!orgId) return;
  dropLocal(orgId, key);
  try { await apiFetch(`${base(orgId)}/${encodeURIComponent(key)}`, { method: 'DELETE' }); } catch { /* gone on its own in a week */ }
}

/** A short fingerprint of anything JSON can hold: the same report gives the same one. */
export function fingerprint(value) {
  const text = JSON.stringify(value) ?? '';
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}${text.length.toString(36)}`;
}
