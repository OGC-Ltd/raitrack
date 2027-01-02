// Driver conduct follow-up on the server (fleet-server reports/driver-conduct):
// the cases a report run finds and what was done on each, and the incidents
// operators log by hand. Kept there since 2 Nov 2026 so every machine sees the
// same; each browser kept its own before. Shapes are lib/followUp's and
// lib/operatorLog's: epoch ms times, a case id of "<unit key>|<fleet day>".

import { apiFetch } from '../services/api';

const base = (orgId) => `/api/v1/organisations/${orgId}/driver-conduct`;
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Tells the sidebar's count that the cases changed. */
export const CHANGED = 'ft-followup-changed';
const changed = () => window.dispatchEvent(new Event(CHANGED));

/**
 * The fleet days built in advance (fleet-server reports/driver-conduct-days),
 * `from` to `to` both included: { days: [{ day, captured, untyped }], rows:
 * [{ day, vehicleId, plate, times: { accel, brake, seatbelt, phone, covered } }] }.
 */
export async function listDays(orgId, from, to, signal) {
  const q = new URLSearchParams({ from, to });
  return (await apiFetch(`${base(orgId)}/days?${q}`, signal ? { signal } : undefined)).data;
}

export async function listCases(orgId) {
  return (await apiFetch(`${base(orgId)}/cases`)).data;
}

export async function pendingCount(orgId) {
  return (await apiFetch(`${base(orgId)}/cases/pending-count`)).data.pending;
}

/**
 * The cases a run found, merged on the server, and the ids of those it left
 * with nothing but false alarms, closed there; answers with every case.
 */
export async function sendFound(orgId, cases, falseAlarms = []) {
  const out = (await apiFetch(`${base(orgId)}/cases/found`, json('POST', { cases, falseAlarms }))).data;
  changed();
  return out;
}

/** What was done on a case (the server records who and when); a null action reopens it. */
export async function recordAction(orgId, caseId, { action, note, feedbackBy }) {
  // Who gave the feedback, as typed; the server records who is signed in as the one who acted.
  const out = (await apiFetch(`${base(orgId)}/cases/${encodeURIComponent(caseId)}/action`, json('PUT', { action, note: note ?? '', feedbackBy: feedbackBy ?? '' }))).data;
  changed();
  return out;
}

/**
 * Mark a case shared on WhatsApp (the server records who and when), or not.
 * Only the share is written: the case stays pending and no report figure moves.
 */
export async function setCaseShared(orgId, caseId, shared) {
  const out = (await apiFetch(`${base(orgId)}/cases/${encodeURIComponent(caseId)}/shared`, json('PUT', { shared }))).data;
  changed();
  return out;
}

/** Cases from a file or a browser; one held already takes the record acted on last. */
export async function importCases(orgId, cases) {
  const out = (await apiFetch(`${base(orgId)}/cases/import`, json('POST', { cases }))).data;
  changed();
  return out;
}

/**
 * The names "Feedback provided by" may be chosen from: this organisation's
 * list plus the names already on its cases, most-used first
 * ({ name, title, cases, onList }). Read-only.
 */
export async function listSupervisors(orgId, signal) {
  return (await apiFetch(`${base(orgId)}/supervisors`, signal ? { signal } : undefined)).data.people;
}

export async function listIncidents(orgId) {
  return (await apiFetch(`${base(orgId)}/incidents`)).data;
}

export async function saveIncident(orgId, entry) {
  return (await apiFetch(`${base(orgId)}/incidents/${encodeURIComponent(entry.id)}`, json('PUT', entry))).data;
}

export async function deleteIncident(orgId, id) {
  await apiFetch(`${base(orgId)}/incidents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function importIncidents(orgId, entries) {
  return (await apiFetch(`${base(orgId)}/incidents/import`, json('POST', { entries }))).data;
}

/** Mark a logged incident shared (now) or not; answers with the incident. */
export async function setIncidentShared(orgId, id, shared) {
  return (await apiFetch(`${base(orgId)}/incidents/${encodeURIComponent(id)}/shared`, json('PUT', { shared }))).data;
}
