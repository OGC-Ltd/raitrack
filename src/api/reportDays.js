// The days held for a report (fleet-server GET /report-days/:report, lib/reportDays).
import { apiFetch } from '../services/api';
import { heldRange } from '../lib/reportDays';

/** The held days of [from, to) for a report, oldest first; [] when none are held or the server cannot say. */
export async function loadHeldDays({ orgId, report, from, to, signal }) {
  const r = heldRange(from, to);
  if (!orgId || !r) return [];
  try {
    const q = new URLSearchParams({ from: r.first, to: r.last });
    const res = await apiFetch(`/api/v1/organisations/${orgId}/report-days/${report}?${q}`, signal ? { signal } : undefined);
    return Array.isArray(res?.data?.days) ? res.data.days : [];
  } catch {
    signal?.throwIfAborted();
    return [];
  }
}
