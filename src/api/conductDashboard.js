// The Driver Conduct dashboard's figures (fleet-server reports/
// driver-conduct-dashboard). One request answers the whole page.
//
// The server applies every definition — what counts as a breach, which events
// are the device talking about itself, an action against a dismissal, whose
// vehicles these are, which fleet group a unit belongs to. The page draws what
// it is given and works nothing out for itself, so the two cannot drift apart.

import { apiFetch } from '../services/api';

/**
 * Everything the page shows, for one organisation and a window of `days`:
 * { meta, coverage, kpis, breachesByType, groups, daily, trend, actionsByType,
 *   effect, repeatOffenders, integrity }.
 */
export async function getConductDashboard(orgId, days, signal) {
  const q = new URLSearchParams({ days: String(days) });
  const path = `/api/v1/organisations/${orgId}/reports/driver-conduct-dashboard?${q}`;
  return (await apiFetch(path, signal ? { signal } : undefined)).data;
}
