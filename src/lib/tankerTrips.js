/**
 * Menengai's tanker trips over a month (Monthly report 2, operator 30 Nov 2026: "lets do it
 * onsite now"): from each tanker's own readings, as the month is read a day at a time
 * (api/fleetReports loadUsage), the visits to the Mombasa loading point and to MORL; then a
 * trip is a departure from the depot followed by an arrival at MORL, with no depot visit
 * between. The same two places the Tankers and Deliveries reports use.
 *
 * A tracker with long gaps can miss a visit, and so a trip: the count is what the readings show.
 *
 * Pure.
 */

/**
 * Folds readings (oldest first) into visits: { place, in, out }, the first and last reading at
 * each place. `state` carries an open visit from one day's readings to the next.
 */
export function addVisits(pings, placeOf, state) {
  for (const p of pings) {
    if (!Number.isFinite(p?.lat) || !Number.isFinite(p?.lng)) continue;
    const place = placeOf(p);
    const open = state.open;
    if (open && open.place === place) { open.out = p.t; continue; }
    if (open) { state.visits.push(open); state.open = null; }
    if (place) state.open = { place, in: p.t, out: p.t };
  }
  return state;
}

/** The visits so far, the open one included. */
export const visitsOf = (state) => (state.open ? [...state.visits, state.open] : state.visits);

/**
 * Trips depot → MORL from one tanker's visits: left = the last reading at the depot, arrived =
 * the first at MORL after it, with no depot visit between. Only trips arriving in [from, to).
 */
export function tripsOf(visits, from, to) {
  const out = [];
  let left = null;
  for (const v of [...visits].sort((a, b) => a.in - b.in)) {
    if (v.place === 'depot') { left = v.out; continue; }
    if (v.place === 'morl' && left != null) {
      if (v.in >= from && v.in < to) out.push({ left, arrived: v.in, hours: (v.in - left) / 3_600_000 });
      left = null;
    }
  }
  return out;
}
