// The Driver Conduct dashboard's figures (fleet-server reports/
// driver-conduct-dashboard). One request answers the whole page.
//
// The server applies every definition — what counts as a breach, which events
// are the device talking about itself, an action against a dismissal, whose
// vehicles these are, which fleet group a unit belongs to. The page draws what
// it is given and works nothing out for itself, so the two cannot drift apart.

import { apiFetch } from '../services/api';

/**
 * Everything the page shows, for one organisation and one period:
 * { meta, coverage, kpis, breachesByType, groups, daily, trend, actionsByType,
 *   effect, repeatOffenders, integrity }.
 *
 * `period` is a number of days up to now, or { days }, or a range of fleet
 * days { from, to } ('YYYY-MM-DD', both included), or separate days { dates }.
 * `full: true` lists every flagged case rather than the most recent 50 (the
 * whole-list PDF).
 */
export async function getConductDashboard(orgId, period, signal) {
  const p = typeof period === 'number' ? { days: period } : (period ?? {});
  const q = new URLSearchParams();
  if (p.dates?.length) q.set('dates', [...p.dates].sort().join(','));
  else if (p.from && p.to) { q.set('from', p.from); q.set('to', p.to); }
  else q.set('days', String(p.days ?? 7));
  if (p.full) q.set('full', '1');
  const path = `/api/v1/organisations/${orgId}/reports/driver-conduct-dashboard?${q}`;
  return (await apiFetch(path, signal ? { signal } : undefined)).data;
}
