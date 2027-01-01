/**
 * Planned against actual output for the Operations performance report (user, 1 Jan 2027: "we want to add a page or
 * two"). FactorySuite's plan lines carry the planned output; the actual is kept by hand in the daily output log, an
 * Excel sheet. Only the actual output is taken from the log: its fuel is an estimate (burn rate × engine time), about
 * double what the tanks measured, and its hours are typed, so the report's own fuel and hours stand.
 *
 *  - readOutputLog: the sheet's rows → log entries;
 *  - matchOutput: each entry with its approved plan line, and the entries left out with the reason;
 *  - outputFigures: the figures the two pages print.
 *
 * Pure: no reads, no dates from the clock.
 */

import { deptName, normRef, outputUnit } from './opsReport';

/** A figure this many times its plan is left out until it is confirmed: 5,053 m² against 200 (22 Dec 2026). */
export const FAR_ABOVE = 5;
/** The units with fewer shifts reviewed are in the totals, not in the table by unit. */
export const UNIT_SHIFTS = 4;
/** Listed for no output from this many shifts. */
export const NIL_SHIFTS = 2;

/** "FT-01", "FT 1" and " ft 01" are one machine. */
export const machineKey = (s) => normRef(s).replace(/^([A-Z]+)0+(?=\d)/, '$1');
/** "MTR-10" → "MTR 10" */
export const machineName = (s) => String(s ?? '').trim().toUpperCase().replace(/^([A-Z]+)[\s\-_]*(\d+)$/, '$1 $2');
/** Loads are counted with trips, as the daily reports do. */
export const unitOf = (s) => { const u = outputUnit(s); return u === 'loads' ? 'trips' : u; };
const near = (a, b) => Math.abs(a - b) < 0.05;

// ── The log ─────────────────────────────────────────────────────────────────

const clean = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
const COLS = { day: 'DATE', machine: 'REG NO', department: 'DEPARTMENT', planned: 'EXPECTED OUTPUT', actual: 'ACTUAL OUTPUT', unit: 'OUTPUT UNITS' };
const NEEDED = ['day', 'machine', 'actual', 'unit'];

/** A cell's day: a date, "2026-12-30", or "30/12/2026" (day first). */
function dayOf(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s);
  return dmy ? `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}` : null;
}
/** A cell's number; blank, a dash or words is none, which is not 0. */
const numberOf = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').replace(/,/g, '').trim();
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
};

/**
 * The output log in a sheet's rows (arrays of cell values): its heading row is found by its titles, and a date stands for
 * the rows under it until the next one. Null when the sheet is not the log.
 * `{ entries: [{ row, day, machine, department, planned, actual, unit }], blank, undated }`: `blank` counts the rows
 * with no actual output, which are not reviewed shifts.
 */
export function readOutputLog(rows) {
  const at = (rows ?? []).findIndex((r) => { const h = Array.from(r ?? [], clean); return NEEDED.every((k) => h.includes(COLS[k])); });
  if (at < 0) return null;
  const head = Array.from(rows[at], clean);
  const col = Object.fromEntries(Object.entries(COLS).map(([k, t]) => [k, head.indexOf(t)]));
  const cell = (r, k) => (col[k] < 0 ? null : r[col[k]] ?? null);
  const out = { entries: [], blank: 0, undated: 0 };
  let day = null;
  for (let i = at + 1; i < rows.length; i += 1) {
    const r = rows[i] ?? [];
    const d = cell(r, 'day');
    // a date that cannot be read must not leave its rows on the day before
    if (d != null && String(d).trim() !== '') day = dayOf(d);
    const machine = String(cell(r, 'machine') ?? '').trim();
    if (!machine) continue;
    const actual = numberOf(cell(r, 'actual'));
    if (actual == null || actual < 0) { out.blank += 1; continue; }
    if (!day) { out.undated += 1; continue; }
    out.entries.push({
      row: i + 1, day, machine, department: String(cell(r, 'department') ?? '').trim() || null,
      planned: numberOf(cell(r, 'planned')), actual, unit: String(cell(r, 'unit') ?? '').trim() || null,
    });
  }
  return out;
}

/** 'none' | 'short' | 'met': an output against its plan. */
export const stateOf = (actual, planned) => (actual === 0 ? 'none' : actual >= planned - 1e-6 ? 'met' : 'short');

// ── Matching ────────────────────────────────────────────────────────────────

/**
 * Each log entry with its approved plan line (planner/factory-ops `outputLines`), by day and machine; where a machine
 * has several lines that day, the one with the entry's quantity and unit. A line is used once. The planned output, its
 * unit and the department are the plan's. Left out, each with its reason:
 *  - 'no-plan': no approved line for that machine that day;
 *  - 'twice': every line of that machine that day is taken by an earlier entry;
 *  - 'unit': the log's unit is not the plan's, so the two cannot be compared;
 *  - 'high': over FAR_ABOVE times the plan, to be confirmed.
 *
 * A figure typed on the Daily Output page names its plan line (`lineId`) and stands over whatever was uploaded for that
 * line; `cleared` are the lines whose figure was emptied there, which count as not filled in.
 */
export function matchOutput(entries, outputLines, cleared = []) {
  const typed = new Map((entries ?? []).filter((e) => e.lineId).map((e) => [e.lineId, e]));
  const taken = (id) => id != null && settled.has(id);
  const settled = new Set([...typed.keys(), ...cleared]);
  const log = (entries ?? []).filter((e) => !e.lineId);
  const plans = new Map();
  for (const l of outputLines ?? []) {
    if (!(Number(l.quantity) > 0)) continue;
    const k = `${l.day}|${machineKey(l.machine)}`;
    if (!plans.has(k)) plans.set(k, []);
    plans.get(k).push({ line: l, used: false });
  }
  const kept = []; const held = [];
  for (const e of log) {
    const all = plans.get(`${e.day}|${machineKey(e.machine)}`);
    const drop = (why, plan = null, lineId = null) => { if (!taken(lineId)) held.push({ ...e, machine: machineName(e.machine), why, plan }); };
    if (!all) { drop('no-plan'); continue; }
    // every shift of the unit that day was filled in on the page: the upload has nothing left to add
    if (all.every((p) => settled.has(p.line.lineId))) continue;
    const free = all.filter((p) => !p.used);
    if (!free.length) { drop('twice'); continue; }
    const eu = e.unit ? unitOf(e.unit) : null;
    const score = (p) => (e.planned != null && near(p.line.quantity, e.planned) ? 0 : 2) + (eu && unitOf(p.line.unit) === eu ? 0 : 1);
    const best = free.reduce((a, b) => (score(b) < score(a) ? b : a));
    const q = Number(best.line.quantity);
    let unit = unitOf(best.line.unit);
    // Pipe hauling's trips are entered as "L" (loads) on the plan: the same quantity in the log says trips
    if (unit === 'L' && (eu === 'trips' || !eu) && e.planned != null && near(q, e.planned)) unit = 'trips';
    const plan = { quantity: q, unit };
    if (eu && eu !== unit) { drop('unit', plan, best.line.lineId); continue; }
    best.used = true;
    if (taken(best.line.lineId)) continue;
    if (e.actual > q * FAR_ABOVE) { drop('high', plan); continue; }
    kept.push({
      ...(best.line.lineId ? { lineId: best.line.lineId } : {}),
      row: e.row, day: e.day, machine: machineName(best.line.machine ?? e.machine), dept: deptName(String(best.line.department ?? '').trim().toUpperCase()), unit,
      planned: q, actual: e.actual, state: stateOf(e.actual, q),
    });
  }
  for (const { line } of [...plans.values()].flat()) {
    const e = typed.get(line.lineId);
    if (!e) continue;
    typed.delete(line.lineId);
    const q = Number(line.quantity); const unit = unitOf(line.unit);
    const own = { lineId: line.lineId, row: null, day: line.day, machine: machineName(line.machine) };
    if (e.actual > q * FAR_ABOVE) { held.push({ ...e, ...own, unit, why: 'high', plan: { quantity: q, unit } }); continue; }
    kept.push({ ...own, dept: deptName(String(line.department ?? '').trim().toUpperCase()), unit, planned: q, actual: e.actual, state: stateOf(e.actual, q) });
  }
  // filled in, then its plan was withdrawn
  for (const e of typed.values()) held.push({ ...e, row: null, machine: machineName(e.machine), why: 'no-plan', plan: null });
  return { kept, held };
}

// ── Figures ─────────────────────────────────────────────────────────────────

const groupBy = (list, f) => { const m = new Map(); for (const x of list) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m]; };
const tally = (xs) => {
  const n = (s) => xs.filter((x) => x.state === s).length;
  return { shifts: xs.length, met: n('met'), short: n('short'), none: n('none') };
};
const amounts = (xs) => {
  const planned = xs.reduce((t, x) => t + x.planned, 0); const actual = xs.reduce((t, x) => t + x.actual, 0);
  return { planned, actual, share: planned > 0 ? actual / planned : null };
};
const byName = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/**
 * What the pages print, or null when no log entry could be matched: a month with none keeps the report as it was.
 * `approved` is the approved lines with a planned output on the days reviewed, so the share reviewed is never read as
 * the whole operation. Quantities are summed within a unit only.
 */
export function outputFigures(log, outputLines, firstDay, lastDay, cleared = []) {
  const inMonth = (x) => x.day >= firstDay && x.day <= lastDay;
  const lines = (outputLines ?? []).filter((l) => inMonth(l) && Number(l.quantity) > 0);
  const { kept, held } = matchOutput((log ?? []).filter(inMonth), lines, cleared);
  if (!kept.length) return null;
  const days = [...new Set(kept.map((x) => x.day))].sort();
  const seen = new Set(days);
  const machines = groupBy(kept, (x) => x.machine);
  return {
    days, approved: lines.filter((l) => seen.has(l.day)).length, units: machines.length, ...tally(kept),
    measures: groupBy(kept, (x) => x.unit).map(([unit, xs]) => ({ unit, ...tally(xs), ...amounts(xs) })).sort((a, b) => b.shifts - a.shifts),
    depts: groupBy(kept, (x) => x.dept).map(([name, xs]) => ({ name, ...tally(xs) })).sort((a, b) => b.met / b.shifts - a.met / a.shifts || byName(a.name, b.name)),
    machines: groupBy(kept, (x) => `${x.machine}|${x.unit}`).filter(([, xs]) => xs.length >= UNIT_SHIFTS)
      .map(([, xs]) => ({ machine: xs[0].machine, unit: xs[0].unit, ...tally(xs), ...amounts(xs) })).sort((a, b) => b.share - a.share || byName(a.machine, b.machine)),
    nil: machines.map(([machine, xs]) => ({ machine, ...tally(xs) })).filter((x) => x.none >= NIL_SHIFTS)
      .sort((a, b) => b.none - a.none || b.none / b.shifts - a.none / a.shifts || byName(a.machine, b.machine)),
    held: held.map(({ sheet, row, day, machine, actual, unit, why, plan }) => ({ sheet: sheet ?? null, row, day, machine, actual, unit, why, plan })),
  };
}
