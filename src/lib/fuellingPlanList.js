/*
 * The Fuelling plan report's machine list (Reports › Movements › Fuel ›
 * Fuelling plan), narrowed on the page by the plan that put a machine on it
 * (operator 2026-12-04, "where can I see the 27 vehicle request"): a work
 * plan, a vehicle request no work plan names (fleet-server planner/
 * fuelling-plan marks those `request`), or nothing at all, for a machine the
 * pumps fuelled off plan.
 */

export const OFF_PLAN = 'Off plan';

/** What put a row on the list: 'plan', 'request', or 'off' (fuelled off plan). */
export const planSource = (m) => (m.status === OFF_PLAN ? 'off' : m.request ? 'request' : 'plan');

/** The rows from one source; none (null) keeps every row, off plan included. */
export const fromSource = (rows, source) => (source ? rows.filter((m) => planSource(m) === source) : rows);

/** Planned machines on work plans and on vehicle requests, for the filter's counts. */
export function sourceCounts(machines) {
  let plan = 0;
  let request = 0;
  for (const m of machines) {
    if (m.request) request += 1;
    else plan += 1;
  }
  return { plan, request };
}
