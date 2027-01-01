/**
 * Daily Output (user, 1 Jan 2027): a day's units on the approved work plans with what the system knows of them, and the
 * Planned vs actual work report made from what staff filled in. Each unit's output is the figure typed on the page, else the
 * one uploaded from the Excel log for it (opsOutput matchOutput), as the monthly report takes them.
 *
 * Pure: no reads, no dates from the clock.
 */

import { deptName, outputUnit } from './opsReport';
import { machineKey, machineName, matchOutput, stateOf } from './opsOutput';

const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });
const sum = (xs, f) => xs.reduce((t, x) => t + (f(x) ?? 0), 0);
/** The sum of what was read; null when nothing was. */
const sumKnown = (xs, f) => (xs.some((x) => f(x) != null) ? sum(xs, f) : null);
const groupBy = (list, f) => { const m = new Map(); for (const x of list) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
const dept = (s) => deptName(String(s ?? '').trim().toUpperCase());

/** What was typed as a figure: null for an empty box, undefined for what is not a figure. */
export function readAmount(text) {
  const s = String(text ?? '').replace(/,/g, '').trim();
  if (!s) return null;
  return /^\d+(\.\d+)?$|^\.\d+$/.test(s) && Number(s) <= 100_000_000 ? Number(s) : undefined;
}
/** "7", "730", "7:30", "07.30" → "07:30"; null for what is not a time. */
export function readClock(text) {
  const m = /^(\d{1,2})(?:[:.h ]?(\d{2}))?$/.exec(String(text ?? '').trim());
  if (!m || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`;
}

/**
 * A read of a day with what was saved here since it was asked for (`saved`: line id → { at, line }): the read may have left
 * before the save, and today's takes long enough for several boxes to be filled in meanwhile.
 */
export function withSaved(data, saved, askedAt) {
  return { ...data, lines: data.lines.map((l) => { const s = saved.get(l.lineId); return s && s.at >= askedAt ? { ...l, ...s.line } : l; }) };
}

function match(data) {
  const lines = data?.lines ?? [];
  const typed = lines.filter((l) => l.typed && l.actual != null).map((l) => ({ lineId: l.lineId, day: l.day, machine: l.machine, actual: l.actual, unit: l.unit }));
  const cleared = lines.filter((l) => l.typed && l.actual == null).map((l) => l.lineId);
  return matchOutput([...(data?.uploaded ?? []), ...typed],
    lines.map((l) => ({ lineId: l.lineId, day: l.day, machine: l.machine, department: l.department, unit: l.unit, quantity: l.planned })), cleared);
}

/**
 * The page's units, and the uploaded entries no unit could take, each with its reason.
 * A unit's `actual` is null until it is filled in, which is not 0; `source` says where the figure came from.
 */
export function dayUnits(data) {
  const { kept, held } = match(data);
  const uploaded = new Map(kept.filter((k) => k.row != null).map((k) => [k.lineId, k]));
  const typedHigh = new Set(held.filter((h) => h.lineId && h.why === 'high').map((h) => h.lineId));
  const units = (data?.lines ?? []).map((l) => {
    const up = l.typed ? null : uploaded.get(l.lineId);
    const actual = l.typed ? l.actual : up?.actual ?? null;
    const planned = Number(l.planned) > 0 ? Number(l.planned) : null;
    const { used, why } = fuelUsed(l);
    return {
      ...l, usedL: used, usedWhy: why, name: machineName(l.machine), dept: dept(l.department), unit: up?.unit ?? outputUnit(l.unit), planned, actual,
      source: actual == null ? null : l.typed ? 'typed' : 'excel',
      state: actual == null ? null : planned == null ? 'no-plan' : stateOf(actual, planned),
      high: typedHigh.has(l.lineId),
    };
  }).sort((a, b) => byName(a.dept, b.dept) || byName(a.name, b.name) || String(a.planStart).localeCompare(String(b.planStart)));
  return { units, held: held.filter((h) => !h.lineId) };
}

export function departments(units) {
  return [...groupBy(units, (u) => u.dept)].map(([name, xs]) => ({ name, all: xs.length, filled: xs.filter((x) => x.actual != null).length }));
}

// ── Fuel probe and burn rate ────────────────────────────────────────────────

/** The sections (user, 1 Jan 2027): with and without a fuel probe, each with and without a burn rate. */
export const PROBE_GROUPS = [
  { key: 'probe-rate', probe: 'With fuel probe', rate: 'Burn rate set' }, { key: 'probe-none', probe: 'With fuel probe', rate: 'No burn rate' },
  { key: 'bare-rate', probe: 'Without fuel probe', rate: 'Burn rate set' }, { key: 'bare-none', probe: 'Without fuel probe', rate: 'No burn rate' },
];
/** While the burn rates are not read: by the probe alone. */
const PROBE_ONLY = [{ key: 'probe', probe: 'With fuel probe' }, { key: 'bare', probe: 'Without fuel probe' }];
export const groupName = (g) => `${g.probe}${g.rate ? `, ${g.rate.toLowerCase()}` : ''}`;
const keyOf = (probe, rated) => `${probe ? 'probe' : 'bare'}-${rated ? 'rate' : 'none'}`;
/** "6 L/h", "2.6 km/L"; null without one. */
export const burnRate = (u) => (u.rate > 0 ? `${u.rate.toLocaleString('en-GB', { maximumFractionDigits: 2 })} ${hourly(u.basis) ? 'L/h' : 'km/L'}` : null);

/** Hours this far above the shift are a counter that jumped (EX 26, 30 Dec 2026: 20 h in a 9 h shift). */
const OVER_SHIFT = 1.05;
/** Driving this far on a counter at 0 h is a counter that stood still (MTR 10, 30 Dec 2026: 0 h over 103 km); less is a parked unit's position moving. */
const STILL_KM = 5;
/**
 * Fuel used, estimated (user, 1 Jan 2027: burn rate × engine hours, as the daily PDFs have it): engine hours × L/h, or the
 * distance ÷ km/L on a unit rated per km. `why` says what is missing where there is no figure.
 */
export function fuelUsed(l) {
  if (!(l.rate > 0)) return { used: null, why: l.rate === undefined ? null : 'No burn rate' };
  if (!hourly(l.basis)) return l.km == null ? { used: null, why: 'No distance' } : { used: l.km / l.rate, why: null };
  if (l.hours == null) return { used: null, why: 'No engine hours' };
  if (!(l.hours > 0) && (l.km >= STILL_KM || span(l) > 0.25)) return { used: null, why: 'Engine hours not counted' };
  if (l.shiftHours > 0 && l.hours > l.shiftHours * OVER_SHIFT) return { used: null, why: 'Engine hours above the shift' };
  return { used: l.hours * l.rate, why: null };
}

/** The sections with their units, the empty ones too. */
export function probeGroups(units) {
  const known = units.every((u) => u.rate !== undefined);
  const section = sectionOf(units);
  const by = groupBy(units, (u) => (known ? section(u.machine) : section(u.machine).split('-')[0]));
  return (known ? PROBE_GROUPS : PROBE_ONLY).map((g) => ({ ...g, units: by.get(g.key) ?? [] }));
}
export const machinesIn = (units) => new Set(units.map((u) => machineKey(u.machine))).size;

/** What a report of from..to can be limited to: the units on the plans in each section, and the departments. */
export function reportChoices(data, { from, to }) {
  const units = (data?.lines ?? []).filter((l) => { const at = `${l.day}T${l.planStart ?? '06:00'}`; return at >= from && at <= to; }).map((l) => ({ ...l, dept: dept(l.department) }));
  const section = sectionOf(units);
  return { depts: [...new Set(units.map((u) => u.dept))].sort(byName), counts: units.some((u) => u.rate === undefined) ? null : Object.fromEntries(PROBE_GROUPS.map((g) => [g.key, machinesIn(units.filter((u) => section(u.machine) === g.key))])) };
}
/** Sections in few words: both halves of "With fuel probe" are just that. */
function named(keys) {
  return [...groupBy(PROBE_GROUPS.filter((g) => keys.includes(g.key)), (g) => g.probe)]
    .map(([probe, gs]) => ({ name: gs.length > 1 ? probe : `${probe} (${gs[0].rate.toLowerCase()})`, keys: gs.map((g) => g.key) }));
}
/** A unit is in one section for the whole period: with a probe when it had one on any of its shifts. */
function sectionOf(rows) {
  const by = new Map([...groupBy(rows, (r) => machineKey(r.machine))].map(([m, xs]) => [m, keyOf(xs.some((x) => x.probe), xs.some((x) => x.rate > 0))]));
  return (machine) => by.get(machineKey(machine));
}

// ── The report ──────────────────────────────────────────────────────────────

/** The register's rate for a machine rated by the hour; others are rated by the kilometre. */
const hourly = (basis) => /^hours?$/i.test(String(basis ?? '').trim());
/** The daily report's bands, in L/h either side of the unit's burn rate. */
export function burnBand(average, rate) {
  const d = Math.abs(average - rate);
  if (d <= 2) return 'Within';
  return `${d > 10 ? 'Extremely ' : d > 5 ? 'Very ' : ''}${average < rate ? 'low' : 'high'}`.replace(/^./, (c) => c.toUpperCase());
}
const span = (l) => (l.engineFrom && l.engineTo ? (Date.parse(l.engineTo) - Date.parse(l.engineFrom)) / 3_600_000 : null);

/**
 * The Planned vs actual work report over the shifts that start from `from` to `to` ("2026-12-30T00:00", wall clock), or null
 * when nothing was filled in for them. One day lists each shift; a longer period adds a unit's shifts together. A unit's
 * hours and fuel are counted once where two plan lines share one stretch of work (`shared`). Fuel is by unit.
 * `groups` (keys of PROBE_GROUPS) and `department` limit it to those units; null is all of them.
 */
export function plannedVsActual(data, { from, to, groups = null, department = null }) {
  const asked = (groups && PROBE_GROUPS.some((g) => !groups.includes(g.key))) || department != null;
  const section = sectionOf([...(data?.planned ?? []), ...(data?.lines ?? [])]);
  const wanted = (machine, d) => !asked || ((!groups || groups.includes(section(machine))) && (department == null || dept(d) === department));
  const inside = (at) => at >= from && at <= to;
  const lineOf = new Map((data?.lines ?? []).map((l) => [l.lineId, l]));
  const { kept, held } = match(data);
  const startOf = (day, line) => `${day}T${line?.planStart ?? '06:00'}`;
  const seen = new Set();
  const shifts = kept.filter((k) => inside(startOf(k.day, lineOf.get(k.lineId))) && wanted(k.machine, lineOf.get(k.lineId)?.department))
    .sort((a, b) => startOf(a.day, lineOf.get(a.lineId)).localeCompare(startOf(b.day, lineOf.get(b.lineId))))
    .map((k) => {
      const l = lineOf.get(k.lineId);
      const again = seen.has(l.shared);
      seen.add(l.shared);
      const on = again ? null : span(l);
      // a counter that stood still while the engine ran says nothing (MTR 10, 30 Dec 2026: 0 h over 57 km)
      return { ...k, l, again, hours: again || (!(l.hours > 0) && on > 0.25) ? null : l.hours, span: on };
    });
  if (!shifts.length) return null;
  const oneDay = from.slice(0, 10) === to.slice(0, 10);

  const rowOf = (xs, name) => {
    const planned = sum(xs, (x) => x.planned); const actual = sum(xs, (x) => x.actual);
    const ran = xs.filter((x) => x.hours != null);
    const timed = xs.filter((x) => x.span != null);
    const hours = sumKnown(xs, (x) => x.hours);
    const spanH = sumKnown(xs, (x) => x.span);
    const both = xs.filter((x) => x.hours != null && x.span != null);
    const off = both.length ? sum(both, (x) => x.span - x.hours) : null;
    return {
      name, machine: xs[0].machine, unit: xs[0].unit, dept: [...new Set(xs.map((x) => x.dept))].join(', '), shifts: xs.length, planned, actual,
      share: actual / planned, state: stateOf(actual, planned), again: xs.every((x) => x.again),
      hours, shiftHours: sum(ran.length ? ran : xs, (x) => x.l.shiftHours), span: spanH,
      engineFrom: xs.length === 1 && !xs[0].again ? xs[0].l.engineFrom ?? null : null, engineTo: xs.length === 1 && !xs[0].again ? xs[0].l.engineTo ?? null : null,
      // the engine cannot run longer than start to stop: a counter that says so has nothing to subtract
      engineOff: off == null || off < -0.1 ? null : Math.max(0, off),
      short: timed.length ? Math.max(0, sum(timed, (x) => x.l.shiftHours - x.span)) : null,
    };
  };
  const units = [...groupBy(shifts, (s) => `${s.machine}|${s.unit}`).values()].map((xs) => ({ ...rowOf(xs, xs[0].machine), xs }));
  const worked = units.filter((u) => u.actual > 0);
  const idle = units.filter((u) => !(u.actual > 0)).sort((a, b) => byName(a.name, b.name));
  const size = (g) => g.units.length;
  const measures = [...groupBy(worked, (u) => u.unit)].map(([unit, us]) => ({
    unit, units: us, planned: sum(us, (u) => u.planned), actual: sum(us, (u) => u.actual), share: sum(us, (u) => u.actual) / sum(us, (u) => u.planned),
    rows: us.flatMap((u) => (oneDay && u.xs.length > 1 ? u.xs.map((x, i) => rowOf([x], `${u.name} · S${i + 1}`)) : [u])).sort((a, b) => byName(a.name, b.name)),
  })).sort((a, b) => size(b) - size(a) || byName(a.unit ?? '', b.unit ?? ''));

  // Fuel by unit, each stretch of work once
  const workedNames = new Set(worked.map((u) => u.machine));
  const fuel = [...groupBy(shifts.filter((s) => workedNames.has(s.machine)), (s) => s.machine)].map(([name, all]) => {
    const xs = all.filter((x) => !x.again);
    const worth = xs.map((x) => ({ ...x, ...fuelUsed(x.l) }));
    const read = worth.filter((x) => x.used != null);
    const planned = all.some((x) => x.l.fullTank) ? 'Full tank' : sumKnown(all, (x) => x.l.plannedFuelL);
    const base = { name, planned, rate: xs[0].l.rate ?? null, hourly: hourly(xs[0].l.basis) };
    // the tank as the first shift began: what went in before that reading is in it already, all that came later was added
    const tank = xs[0].l.tankL ?? null;
    const added = sum(xs, (x) => (x === xs[0] && tank != null ? x.l.addedL : x.l.issuedL));
    if (!read.length) return { ...base, read: false, tank, added, why: worth.find((x) => x.why)?.why ?? 'No engine hours' };
    const used = sum(read, (x) => x.used);
    const timed = read.filter((x) => x.span > 0);
    const average = timed.length ? sum(timed, (x) => x.used) / sum(timed, (x) => x.span) : null;
    // what is left is worked out as the daily PDFs do, so the row adds up; an estimate above what the tank held leaves nothing to show
    const left = tank == null || tank + added - used < 0 ? null : tank + added - used;
    return {
      ...base, read: true, shifts: xs.length, missing: xs.length - read.length, tank, added, used, left, above: tank != null && left == null,
      share: tank != null && tank + added > 0 ? used / (tank + added) : null, average,
      band: average == null ? null : !base.hourly ? 'rated per km' : base.rate ? burnBand(average, base.rate) : null,
    };
  }).sort((a, b) => Number(b.read) - Number(a.read) || (b.share ?? 0) - (a.share ?? 0) || byName(a.name, b.name));
  const known = fuel.filter((f) => f.read);
  const litres = (f) => (typeof f.planned === 'number' ? f.planned : null);
  // the share of the fuel available is of the units whose tank was read and held what was used
  const inTank = known.filter((f) => f.left != null);
  const available = sum(inTank, (f) => f.tank + f.added);
  const fuelTotal = known.length ? {
    units: known.length, planned: sum(known, litres), added: sum(known, (f) => f.added), used: sum(known, (f) => f.used),
    tank: available > 0 ? {
      units: inTank.length, planned: sum(inTank, litres), tank: sum(inTank, (f) => f.tank), added: sum(inTank, (f) => f.added), used: sum(inTank, (f) => f.used), left: sum(inTank, (f) => f.left),
      available, share: sum(inTank, (f) => f.used) / available,
    } : null,
  } : null;

  const plans = (data?.planned ?? []).filter((p) => inside(p.at));
  const chosen = plans.filter((p) => wanted(p.machine, p.department));
  const ofPlan = new Map(plans.map((p) => [p.machine, p]));
  const counted = (keys) => named(keys).map((g) => ({ name: g.name, units: [...ofPlan.keys()].filter((m) => g.keys.includes(section(m))).length }));
  const left = asked && groups ? counted(PROBE_GROUPS.map((g) => g.key).filter((k) => !groups.includes(k))).filter((g) => g.units) : [];
  // a section no unit is in leaves nothing out
  const limited = left.length > 0 || department != null;
  return {
    from, to, oneDay,
    selection: limited ? { included: left.length ? named(groups).map((g) => g.name) : ['All units'], left, department } : null,
    days: [...new Set(shifts.map((s) => s.day))].sort(), shifts: shifts.length,
    reviewed: new Set(units.map((u) => machineKey(u.machine))).size,
    onPlan: new Set(chosen.map((p) => p.machine)).size,
    depts: [...new Set(shifts.map((s) => s.dept))].sort(byName),
    units: units.length, worked: worked.length, idle, met: worked.filter((u) => u.state === 'met').length, measures,
    // what the units that did not work had planned, by measure
    missed: [...groupBy(idle, (u) => u.unit)].map(([unit, us]) => ({ unit, planned: sum(us, (u) => u.planned) })),
    fuel, fuelTotal,
    over: measures.flatMap((m) => m.rows).filter((r) => r.hours != null && r.hours > r.shiftHours * OVER_SHIFT).map((r) => r.name),
    held: held.filter((h) => wanted(h.machine, lineOf.get(h.lineId)?.department ?? h.department)).filter((h) => inside(startOf(h.day, lineOf.get(h.lineId))) || (!h.lineId && h.day >= from.slice(0, 10) && h.day <= to.slice(0, 10))),
  };
}
