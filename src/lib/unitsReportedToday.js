/**
 * How many units have reported since midnight (operator, 13 Dec 2026: a line
 * of "Units active today" under the tracker split, and asked what it should
 * count — "Units whose tracker reported today").
 *
 * REPORTED, not moved. This counts units whose tracker sent a fix today,
 * whatever the unit was doing: parked and reporting counts, driven all day
 * with a dead tracker does not. The map snapshot carries only each unit's
 * LATEST fix, so what a unit did across the day is not knowable here — that
 * would be a server figure (distance or engine hours since midnight) and a
 * slower card. The wording on screen has to stay honest about which of the
 * two it is.
 *
 * Midnight is the BROWSER's midnight, which is the operator's: they read this
 * beside a clock on the same wall.
 *
 * Distinct from ONLINE below it. Online is "reporting now"; this is "has
 * reported at all today", so it is always the larger of the two and does not
 * fall away as units are switched off through the evening.
 */

/** Midnight that starts the local day containing `now`. */
export function startOfDay(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The unit's last fix, in ms, or null where it has never reported. */
export function lastFixMs(vehicle) {
  const ms = vehicle?.capturedAtMs ?? (vehicle?.capturedAt ? Date.parse(vehicle.capturedAt) : null);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Has this unit's tracker reported since `from`?
 *
 * The per-unit form of the count below, and the test the Units window's
 * "Reported today" filter uses (operator, 14 Dec 2026), so the filter can
 * never disagree with the figure on the Fleet size card: one rule, both.
 *
 * `from` is handed in rather than read from the clock, because a pass over the
 * fleet must judge every unit against the same midnight.
 */
export function reportedSince(vehicle, from) {
  const ms = lastFixMs(vehicle);
  return ms !== null && ms >= from;
}

/**
 * Units whose tracker has reported since local midnight.
 *
 * A fix dated in the FUTURE still counts: tracker clocks run fast, and a unit
 * reporting from ten minutes ahead of us is plainly alive today. Refusing it
 * would make the figure smaller than ONLINE, which cannot be true.
 */
export function reportedToday(vehicles, now = Date.now()) {
  if (!Array.isArray(vehicles)) return 0;
  const from = startOfDay(now);
  let n = 0;
  for (const v of vehicles) {
    if (reportedSince(v, from)) n += 1;
  }
  return n;
}
