/**
 * KASULU's fuel figures off the PUMP rather than off the probes (operator,
 * 2026-12-01: "for Kasulu we have been asked to use the fuel issued since they
 * dont have slosh instead of the current data that has slosh").
 *
 * The Analytics fuel card reads /analytics/fuel-cost, which is the Wialon
 * probe ledger: a tank's level jumping is a filling. On machines with no
 * baffles the fuel sloshes, the level jumps without a drop having been put in,
 * and the day's litres come out larger than the pump ever issued. FactorySuite
 * records what the pump issued against each work plan, which that fleet treats
 * as the figure of record — so for this one fleet the card is built from the
 * pump's own issues instead.
 *
 * Only the litres change hands. The price stays the one the server returns
 * with the probe figures: nothing in FactorySuite prices a litre, and two
 * rates on one page would be worse than a rate from one place.
 */
import { addDays } from "./dayRange";
import { fuelRoster, fuelByDay } from "./factoryFuel";

/**
 * The Analytics window (`{ days, to }` — a trailing span with an optional
 * anchor) as the two day strings FactorySuite's fuel feed takes. `to` is an
 * instant at noon in the fleet's zone, so its date is its day; absent, the
 * window ends today.
 */
export function fuelWindow({ days = 30, to } = {}, today) {
  const end = to ? String(to).slice(0, 10) : today;
  return { from: addDays(end, -(Math.max(1, days) - 1)), to: end };
}

/**
 * What the pump issued, day by day and in total, in the shape the card's chart
 * and rows already take.
 *
 * `allow` is the set of vehicle ids the page's filter leaves standing, taken
 * from the fleet-state feed the rest of the page narrows itself with — a
 * machine the filter dropped is dropped here too. Null means the whole fleet.
 * A machine FactorySuite knows but the platform does not has no vehicle id and
 * cannot be matched, so a filtered view leaves it out rather than guessing.
 *
 * Drained and suspected theft come back zero, not absent: they are a probe
 * reading, and the pump has nothing to say about them.
 */
export function issuedFuel(data, { allow = null, pricePerLitre = 0 } = {}) {
  if (!data?.from || !data?.to) return null;
  const roster = fuelRoster(data);
  const rows = allow ? roster.filter((r) => r.vehicleId != null && allow.has(r.vehicleId)) : null;
  const byDay = fuelByDay(data, rows).map((d) => ({
    day: d.day,
    litres: d.issued,
    cost: d.issued * pricePerLitre,
    lost: 0, lossCost: 0, theft: 0, theftCost: 0,
  }));
  const kept = rows ?? roster;
  const litresFilled = kept.reduce((n, r) => n + (r.issued ?? 0), 0);
  const fillings = kept.reduce((n, r) => n + (r.issues ?? 0), 0);
  return {
    byDay,
    totals: {
      litresFilled,
      fillings,
      cost: litresFilled * pricePerLitre,
      litresLost: 0,
      lossCost: 0,
      thefts: 0,
    },
  };
}
