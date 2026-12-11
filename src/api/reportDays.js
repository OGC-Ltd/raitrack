// The days held for a report (fleet-server GET /report-days/:report, lib/reportDays).
import { apiFetch } from '../services/api';
import { heldRange, allHeld, heldAsOf, wholeDays } from '../lib/reportDays';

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

/**
 * The Movements sheets of `windows` and each day's unit sums, held on the server, when every
 * window is a whole fleet day and every day is held: { sheets, units, at }, else null.
 */
export async function movementsHeld(orgId, windows, signal) {
  const days = wholeDays(windows);
  if (!days) return null;
  const from = windows[0].from;
  const to = windows[windows.length - 1].to;
  const [sheets, units] = await Promise.all([
    loadHeldDays({ orgId, report: 'movements', from, to, signal }),
    loadHeldDays({ orgId, report: 'unitdays', from, to, signal }),
  ]);
  const s = allHeld(sheets, from, to);
  const u = allHeld(units, from, to);
  if (!s || !u || s.length !== days.length) return null;
  return { sheets: s.map((d) => d.data), units: u.map((d) => d.data ?? {}), at: heldAsOf([...s, ...u]) };
}

/** A report's last 7 fleet days as held on the server ({ from, to, builtAt, data }), or null. */
export async function loadHeldWeek(orgId, report) {
  if (!orgId) return null;
  try {
    return (await apiFetch(`/api/v1/organisations/${orgId}/report-days/${report}/week`)).data?.week ?? null;
  } catch {
    return null;
  }
}

/**
 * The report over the fleet days `from` to `to`: on opening, the week held on the server when it
 * is that very period; otherwise `live()`. Answers [data, when it was built or null].
 */
export async function weekOr({ orgId, report, from, to, open }, live) {
  if (open) {
    const w = await loadHeldWeek(orgId, report);
    if (w && w.from === from && w.to === to && w.data) return [w.data, w.builtAt];
  }
  return [await live(), null];
}
