// The Units filter every report carries: "All · Prime Movers · Trucks ·
// Tractors · Company vehicles" (operator, 14 Dec 2026, pointing at TAT and
// Fuel: "is what i want in all the reports").
//
// ## Why this is in the browser and not asked of the server
//
// TAT and Fuel's dropdown reads a `group` the SERVER stamps on each row
// (fleet-server modules/reports/vehicle-kind). That is where it came from, not
// where it has to be: the report tabs are already handed the organisation's
// live units (ReportsScreen passes `vehicles` down), and each one carries the
// `vehicleType`, `name` and `regPlate` the grouping rule needs. So a report
// whose rows name their unit can be grouped here, with no new endpoint, no
// round trip and nothing to deploy.
//
// The rules below are a port of the server's, kept deliberately line-for-line
// so a unit lands in the same group whichever report shows it. The prime mover
// LIST is copied in data/primeMovers — see that file on keeping the two in step.
//
// ## A row the fleet does not name keeps its place
//
// `groupFor` returns null when a row cannot be matched to a unit, and
// `withGroups` leaves such a row's group as it found it. An unmatched row is
// therefore never silently dropped from "All", and never invented into a group
// it may not belong to. This matters most on reports whose rows outlive the
// fleet: a unit sold last month still has trips in a period that covers it.
//
// Pure: no React, no network.

import { primeMoverTest } from '../data/primeMovers';
import { keyOf } from './fleetGroups';
import { plateIn } from './plate';

/** The server's TYPE_HEADING (modules/reports/vehicle-kind.ts), unchanged. */
const TYPE_HEADING = {
  TRUCK: 'Trucks', LORRY: 'Lorries', TRACTOR: 'Tractors', TRAILER: 'Trailers', PLANT: 'Plant',
  SALOON: 'Saloons', BUS: 'Buses', COMPANY_VEHICLE: 'Company vehicles', UNSPECIFIED: 'Other',
};

/** "COMPANY_VEHICLE" → "Company vehicles"; an unknown type reads as itself. */
export function typeHeading(type) {
  const t = String(type ?? 'UNSPECIFIED').toUpperCase();
  return TYPE_HEADING[t] ?? t.charAt(0) + t.slice(1).toLowerCase().replace(/_/g, ' ');
}

/** A road registration; KTC.. is a tractor, KHMA a machine, KM.. a motorcycle. */
export const ROAD_PLATE = /^K(?!TC|HM|M)[A-Z]{2}\s*\d{3}[A-Z]$/i;
/** Named for what it is, on a road plate like any truck's. */
const NOT_A_TRUCK = /land\s*cruiser|hilux|prado|pick\s*-?\s*up|double\s*cab/i;

/** The kind of vehicle: its type, and an UNTYPED unit on a road plate is a truck. */
export function vehicleHeading({ type, plate, name }) {
  return String(type ?? 'UNSPECIFIED').toUpperCase() === 'UNSPECIFIED'
    && ROAD_PLATE.test(String(plate ?? '')) && !NOT_A_TRUCK.test(String(name ?? ''))
    ? 'Trucks'
    : typeHeading(type);
}

/** The group the reports head a unit under. Mirrors tat-fuel-report's `groupOf`. */
export function groupOf(unit, isPrime) {
  if (isPrime(unit)) return PRIME_MOVERS;
  const type = String(unit?.type ?? 'UNSPECIFIED').toUpperCase();
  return type === 'UNSPECIFIED' && /^KTC/i.test(String(unit?.plate ?? '')) ? 'Tractors' : vehicleHeading(unit);
}

export const PRIME_MOVERS = 'Prime Movers';
/** The value the dropdown uses for "no filter". */
export const ALL = 'all';

/** A live unit as the grouping rule wants it. */
const unitOf = (v) => ({
  type: v?.vehicleType ?? 'UNSPECIFIED',
  plate: plateIn(v?.regPlate, v?.id, v?.name) ?? v?.regPlate ?? '',
  name: `${v?.name ?? ''} ${v?.id ?? ''}`.trim(),
});

/**
 * Look a report row's unit up among the organisation's live units.
 *
 * By `vehicleId` first — the only exact key, and most reports carry it — then
 * by plate, then by the plate written in a name. Built once per vehicle list.
 */
export function unitIndex(vehicles) {
  const byId = new Map();
  const byPlate = new Map();
  for (const v of vehicles ?? []) {
    if (v?.vehicleId != null) byId.set(String(v.vehicleId), v);
    if (v?.id != null) byId.set(String(v.id), v);
    const plate = plateIn(v?.regPlate, v?.id, v?.name);
    const k = keyOf(plate);
    // First one wins: a truck and its camera unit share a plate, and either
    // answers the same for the group, which is all this is asked for.
    if (k && !byPlate.has(k)) byPlate.set(k, v);
  }
  return { byId, byPlate };
}

/** The live unit a row is about, or null. */
export function unitForRow(row, index) {
  if (!row || !index) return null;
  for (const id of [row.vehicleId, row.unitId, row.id]) {
    if (id != null && index.byId.has(String(id))) return index.byId.get(String(id));
  }
  for (const label of [row.plate, row.registrationNumber, row.registration, row.name, row.unit]) {
    const k = keyOf(plateIn(label) ?? label);
    if (k && index.byPlate.has(k)) return index.byPlate.get(k);
  }
  return null;
}

/**
 * The group one report row belongs to, or null when its unit cannot be found.
 * @param {object} row       a report row
 * @param {object} index     unitIndex(vehicles)
 * @param {string} orgCode   the organisation, for its prime mover list
 */
export function groupFor(row, index, orgCode) {
  const v = unitForRow(row, index);
  if (!v) return null;
  return groupOf(unitOf(v), primeMoverTest(orgCode));
}

/**
 * The rows with a `group` on each.
 *
 * A row that ALREADY carries one keeps it: TAT and Fuel's rows are grouped by
 * the server, and this must not quietly answer differently on the one report
 * the operator reads as the reference.
 */
export function withGroups(rows, vehicles, orgCode) {
  const index = unitIndex(vehicles);
  const isPrime = primeMoverTest(orgCode);
  return (rows ?? []).map((r) => {
    if (r?.group) return r;
    const v = unitForRow(r, index);
    return v ? { ...r, group: groupOf(unitOf(v), isPrime) } : r;
  });
}

/** Prime Movers first, then the rest in the order the rows gave them. */
const rank = (g) => (g === PRIME_MOVERS ? 0 : 1);

/** The group names these rows hold, for the dropdown. Rows with no group add none. */
export function groupsOf(rows) {
  const seen = [];
  for (const r of rows ?? []) if (r?.group && !seen.includes(r.group)) seen.push(r.group);
  return seen.sort((a, b) => rank(a) - rank(b));
}

/**
 * Only these units, or all of them for `ALL`.
 *
 * An unmatched row (no group) shows under All and under nothing else — it is
 * never hidden from the whole report, and never claimed by a group.
 */
export function rowsOfGroup(rows, group) {
  return !group || group === ALL ? (rows ?? []) : (rows ?? []).filter((r) => r?.group === group);
}

/** How many rows each group holds, for the dropdown's counts. */
export function groupCounts(rows) {
  const out = {};
  for (const r of rows ?? []) if (r?.group) out[r.group] = (out[r.group] ?? 0) + 1;
  return out;
}

/** What the report calls the units it is showing, for its heading and its files. */
export function groupWords(group) {
  return !group || group === ALL ? 'all units' : group.toLowerCase();
}
