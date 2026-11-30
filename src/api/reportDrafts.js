// Saved report drafts (fleet-server modules/reports/report-drafts): Monthly report 2 saved as it
// stood, figures, corrections and key notes, so anyone in the organisation can open it again
// without reading the month again (operator, 30 Nov 2026).

import { apiFetch } from '../services/api';

const base = (orgId) => `/api/v1/organisations/${orgId}/report-drafts`;

/** The organisation's drafts of a report for a period, newest first, without their data. */
export async function listDrafts({ orgId, kind, period, signal }) {
  const q = new URLSearchParams({ kind, ...(period ? { period } : {}) });
  return (await apiFetch(`${base(orgId)}?${q}`, { signal })).data ?? [];
}

/** One draft with its data. */
export async function openDraft({ orgId, id }) {
  return (await apiFetch(`${base(orgId)}/${encodeURIComponent(id)}`)).data;
}

/** A new draft, or saved over `id`. Answers with the draft as listed. */
export async function saveDraft({ orgId, id = null, kind, period, title, data }) {
  const res = id
    ? await apiFetch(`${base(orgId)}/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ title, data }) })
    : await apiFetch(base(orgId), { method: 'POST', body: JSON.stringify({ kind, period, title, data }) });
  return res.data;
}

export async function deleteDraft({ orgId, id }) {
  await apiFetch(`${base(orgId)}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
