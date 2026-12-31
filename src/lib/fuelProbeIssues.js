// Units whose fuel probe cannot be believed for the month (Monthly report, operator 31 Dec 2026):
// the fuel total adds up every rise the probe saw, so a probe that jumps counts fuel that was never
// put in (West Kenya, December 2026: KCY 526U, a 595 L tank, "took" 2,221 L in one refill). Such a
// unit is left out of the fuel total and listed on the Fuel page with what is wrong.
//
// The bounds were set on every organisation's December 2026 ledger, wide enough that a tank whose
// capacity is on record wrongly (Aquamist: 100 L on record, 200 L taken) is not mistaken for a
// faulty probe.
//
// Pure: no React, no network.
import { counts } from './fuelFilledReport';

/** A refill this many times the tank's capacity is the probe, not a wrong capacity. */
export const OVER_TANK = 3;
/** With no capacity on record, a level above this is not a vehicle's tank, litres. */
export const LEVEL_MAX_L = 1500;
/** The highest value the sensor can send (12 bits). */
export const SENSOR_MAX = 4095;
/** Refills starting from empty, at least this many and most of the unit's litres: the level drops out and comes back. */
export const FROM_EMPTY_MIN = 20;
/** At or under this the tank reads empty, litres. */
const EMPTY_L = 2;

const litres = (ml) => (ml != null && Number.isFinite(Number(ml)) ? Number(ml) / 1000 : null);

/**
 * The units to leave out, off the month's ledger rows (GET /fuel/fillings):
 * Map unit key → { capacityL, fills, largestL, topLevelL, overTank, fromEmpty, reasons }.
 */
export function unreliableProbes(fills, find) {
  const per = new Map();
  for (const f of fills ?? []) {
    if (!counts(f)) continue;
    const u = find({ vehicleId: f.vehicleId ?? f.vehicle?.id });
    if (!u) continue;
    const cap = Number(u.vehicles?.[0]?.tankCapacityL);
    const at = per.get(u.key) ?? { capacityL: cap > 0 ? cap : null, fills: 0, largestL: 0, topLevelL: 0, overTank: 0, fromEmpty: 0, sumL: 0, emptyL: 0 };
    per.set(u.key, at);
    const l = litres(f.filledMl) ?? 0;
    const before = litres(f.initialFuelLevelMl);
    at.fills += 1; at.sumL += l;
    at.largestL = Math.max(at.largestL, l);
    at.topLevelL = Math.max(at.topLevelL, litres(f.finalFuelLevelMl) ?? 0);
    if (at.capacityL && l > at.capacityL) at.overTank += 1;
    if (before != null && before <= EMPTY_L) { at.fromEmpty += 1; at.emptyL += l; }
  }
  const out = new Map();
  for (const [key, x] of per) {
    const reasons = [];
    if (x.capacityL && x.largestL > x.capacityL * OVER_TANK) reasons.push('overTank');
    if (!x.capacityL && x.topLevelL > LEVEL_MAX_L) reasons.push('level');
    if (x.fromEmpty >= FROM_EMPTY_MIN && x.emptyL * 2 > x.sumL) reasons.push('fromEmpty');
    if (reasons.length) {
      out.set(key, { capacityL: x.capacityL, fills: x.fills, largestL: x.largestL, topLevelL: x.topLevelL, overTank: x.overTank, fromEmpty: x.fromEmpty, reasons });
    }
  }
  return out;
}
