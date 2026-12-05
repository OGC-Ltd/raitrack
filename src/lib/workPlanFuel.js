/**
 * Fuel at each work location, for the map's Work plans layer: the litres the
 * pumps issued there, by the location FactorySuite records on each fill. These
 * are the figures of FactorySuite's fuel screen, Consumption › By location
 * ("Litres issued by location"). The user, 4 Dec 2026, showing that screen:
 * "these are the actual consumption by location".
 *
 * From 2 to 4 Dec the layer showed the fuel probe's burn on each location's
 * planned shifts (the Fuel page's Consumed) instead. That left out every litre
 * no probe measured: November's probe burn came to 43,568 L, against 88,589 L
 * issued.
 *
 * The fills are the Fuel page's own read (api/factoryFuel getFactoryFuel
 * `issues`). On each, `pump` is the location FactorySuite records for the fill
 * and `litres` is what the pump issued. Each fill goes to the layer's place of
 * that name: the place of the plan lines that name it as their work location,
 * matched on the folded name (lib/workPlanMap foldPlaceName).
 *   - A fill whose location no plan line in view names is kept under its own
 *     name (`apart`). Every location is named, and the litres add up.
 *   - A fill that records no location is counted under Not recorded (`none`).
 *   - A fill with no litres yet (still at the pump) adds nothing. It is
 *     counted (`noLitres`), not guessed.
 *   - On a department tab, only the fills FactorySuite books to that
 *     department count.
 * On the All tab the places, `apart` and `none` add up to the day's litres
 * issued, location by location as FactorySuite lists them.
 */

import { foldPlaceName } from "./workPlanMap";

const r1 = (v) => Math.round(v * 10) / 10;
const sameDept = (a, b) => String(a ?? "").trim().toUpperCase() === String(b ?? "").trim().toUpperCase();
const byLitres = (a, b) => b.litres - a.litres || a.name.localeCompare(b.name, undefined, { numeric: true });

/** Fills that record no location: their row's name in the card. */
export const NOT_RECORDED = "Not recorded";
/** A location no fill names yet. */
export const NO_FILL_HERE = "No fill records this location yet";

const tallyOf = (key, name, none = false) => ({ key, name, none, litres: 0, fills: 0, noLitres: 0, names: new Map() });
const settle = (t) => ({
  ...t,
  litres: r1(t.litres),
  // the location names FactorySuite gave these fills, most litres first
  names: [...t.names.values()].map((n) => ({ ...n, litres: r1(n.litres) })).sort(byLitres),
});

/**
 * @param {object[]} lines  the layer's plan lines (workPlanView or scopeView), each
 *                          with workLocation and placeKey
 * @param {object[]|null} issues  the day's fills (getFactoryFuel issues): pump,
 *                          litres, department; null while unread
 * @param {string|null} department  the department tab, or null for all of them
 * @returns {null | {
 *   places: Map<string, Tally>,  by the layer's place key
 *   apart: Tally[],              locations no plan line in view names, most litres first
 *   none: Tally,                 fills that record no location
 *   total: { litres, fills, noLitres },
 * }} where Tally = { key, name, none, litres, fills, noLitres, names: [{ name, litres, fills, noLitres }] }
 */
export function zoneFuel(lines, issues, department = null) {
  if (!issues) return null;
  // Each location a plan line in view names, folded, to its place on the layer
  const placeOf = new Map();
  for (const l of lines ?? []) {
    const k = foldPlaceName(l.workLocation);
    if (k && l.placeKey && !placeOf.has(k)) placeOf.set(k, { key: l.placeKey, name: String(l.workLocation).trim() });
  }

  const places = new Map();
  const apart = new Map();
  const none = tallyOf(null, NOT_RECORDED, true);
  for (const i of issues) {
    if (department && !sameDept(i.department, department)) continue;
    const name = String(i.pump ?? "").trim();
    let t = none;
    let n = null;
    if (name) {
      const k = foldPlaceName(name);
      const at = placeOf.get(k);
      if (at) {
        t = places.get(at.key);
        if (!t) places.set(at.key, t = tallyOf(at.key, at.name));
      } else {
        t = apart.get(k);
        if (!t) apart.set(k, t = tallyOf(null, name));
      }
      n = t.names.get(name);
      if (!n) t.names.set(name, n = { name, litres: 0, fills: 0, noLitres: 0 });
    }
    if (i.litres == null) {
      t.noLitres += 1;
      if (n) n.noLitres += 1;
      continue;
    }
    t.litres += i.litres;
    t.fills += 1;
    if (n) { n.litres += i.litres; n.fills += 1; }
  }

  const out = {
    places: new Map([...places].map(([k, t]) => [k, settle(t)])),
    apart: [...apart.values()].map(settle).sort(byLitres),
    none: settle(none),
  };
  // The total of the rounded parts, so the card's rows add up to it
  const all = [...out.places.values(), ...out.apart, out.none];
  out.total = {
    litres: r1(all.reduce((s, t) => s + t.litres, 0)),
    fills: all.reduce((s, t) => s + t.fills, 0),
    noLitres: all.reduce((s, t) => s + t.noLitres, 0),
  };
  return out;
}

/** "1,240 L", "20,697.5 L": to the tenth of a litre where there is one, as FactorySuite and the Fuel page print it. */
export const litresText = (v) => `${(v ?? 0).toLocaleString("en-GB", { maximumFractionDigits: 1 })} L`;

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const andList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/**
 * A location's fuel in words, for its hover: what the figure is, and each name
 * FactorySuite gave where more than one comes to one place on the map.
 */
export function fuelWords(f) {
  if (!f) return "";
  const parts = [];
  if (!f.fills) {
    if (!f.noLitres) parts.push(f.none ? "No fill without a location" : NO_FILL_HERE);
  } else if (f.none) parts.push(`${litresText(f.litres)} issued at the pump on ${count(f.fills, "fill")} that ${f.fills === 1 ? "records" : "record"} no location`);
  else {
    const at = f.names?.length > 1
      ? andList(f.names.map((n) => `${n.name} (${litresText(n.litres)})`))
      : f.names?.[0]?.name ?? f.name;
    parts.push(`${litresText(f.litres)} issued at the pump on ${count(f.fills, "fill")} recorded at ${at}, as FactorySuite's Consumption by location counts them`);
  }
  if (f.noLitres) parts.push(`${count(f.noLitres, "fill")} with no litres yet`);
  return `${parts.join("; ")}.`;
}
