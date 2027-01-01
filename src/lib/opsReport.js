/**
 * The Operations performance report's figures (Reports › Operations performance, Mufindi,
 * operator 2 Dec 2026: "we can proceed to build"). The report was built outside the app first,
 * from the November 2026 pull and its data map, and approved; this is that build's rules, read
 * from the app's own loaders and fleet-server planner/factory-ops.
 *
 * Every figure has a source and a rule:
 *  - Fuel: every pump fill's voucher in the month (factory-ops `fills`), by the department on the
 *    fill; requested = the litres on the request each fill answered; a full-tank request with no litres
 *    counts as the machine's tank size (the register's, else Wialon's), and carries none when neither is known.
 *  - Against standard: Fuel › Performance review over the month's pump days (`review`).
 *  - Fuel points: the voucher's dispenser, guard and flags.
 *  - Plans: approved plan lines (`fuel.lines`) against the hours the tracker logged in each
 *    planned window (`kept` shifts); plans sent by 16:00 the day before (factory-ops `onTime`).
 *  - Breaches: overspeeds, harsh driving and the dashcams' alarms.
 *  - Operators: an event inside a machine's planned window belongs to that line's operator.
 *
 * Pure: loaders' answers in, figures out. Maps or plain objects are both taken where a loader
 * may give either.
 */

import { monthPeriod } from './monthlyReport';
import { fleetDay } from './fleetReports';
import { ticketLoad } from './weighbridgeTonnage';
import { outputFigures } from './opsOutput';

// ── Small helpers ────────────────────────────────────────────────────────────

const entries = (x) => (x instanceof Map ? [...x.entries()] : Object.entries(x ?? {}));
const getOf = (x, k) => (x instanceof Map ? x.get(k) : x?.[k]);
const sum = (list, f) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);
/**
 * Rounded on the value as stored, an exact tie to the even digit, as the approved November build
 * was (47,817.85 is stored just under, so 47,817.8; 0.25 is a tie, so 0.2).
 */
function roundEven(x, dp) {
  const v = Number(x);
  const exact = Math.abs(v).toFixed(dp + 25);
  const dot = exact.indexOf('.');
  if (!/^50*$/.test(exact.slice(dot + 1 + dp))) return Number(v.toFixed(dp));
  const kept = Number(exact.slice(0, dot + 1 + dp).replace(/\.$/, ''));
  const last = Math.round(kept * 10 ** dp) % 2;
  return (v < 0 ? -1 : 1) * (last === 0 ? kept : Number((kept + 10 ** -dp).toFixed(dp)));
}
const r1 = (x) => roundEven(x, 1);
const r2 = (x) => roundEven(x, 2);
/** Insertion-ordered counts; the first counted wins a tie, as Python's Counter. */
class Counter extends Map {
  add(k, n = 1) { this.set(k, (this.get(k) ?? 0) + n); return this; }
  /** [key, count] pairs, most first; ties keep their first-counted order. */
  common() { return [...this.entries()].sort((a, b) => b[1] - a[1]); }
  top() { return this.common()[0]?.[0]; }
  total() { let t = 0; for (const v of this.values()) t += v; return t; }
}
const counter = () => new Counter();
const counterOf = (map, k) => { let c = map.get(k); if (!c) { c = counter(); map.set(k, c); } return c; };
/** Stable sort by a key, smallest first. */
const sortBy = (list, key) => list.map((x, i) => [x, i]).sort((a, b) => {
  const ka = key(a[0]); const kb = key(b[0]);
  for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
  return a[1] - b[1];
}).map(([x]) => x);

/** A machine reference compared: no spaces, dashes or underscores, upper case ("EX 18" = "EX-18"). */
export const normRef = (s) => String(s ?? '').replace(/[\s\-_]+/g, '').toUpperCase();
/** The same for a unit's name, colons dropped too ("MUFINDI: DB 02"). */
const normUnit = (s) => String(s ?? '').replace(/[\s\-_:]+/g, '').toUpperCase();
const dkey = (s) => String(s ?? '').trim().toUpperCase();
const isControlRoomDept = (s) => {
  const normalized = dkey(s).replace(/[\s_-]+/g, '');
  return normalized === 'CONTROLROOM';
};
/** FactorySuite's department as the report names it: "LAND DEV" → "Land Dev", "FES" stays. */
const DEPT_NAME = { 'LAND DEV': 'Land Dev', FES: 'FES', 'CONTROL ROOM': 'Control Room', 'DATA CENTRE': 'Data Centre', 'ADMIN/FINANCE': 'Admin/Finance' };
const title = (s) => s.toLowerCase().replace(/(^|[^a-z'])([a-z])/g, (m, a, b) => a + b.toUpperCase());
export const deptName = (k) => (k ? DEPT_NAME[k] ?? title(k) : 'No department');
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const daysFrom = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const isoMs = (s) => Date.parse(String(s).endsWith('Z') || /[+-]\d\d:\d\d$/.test(String(s)) ? s : `${s}Z`);

/** The last part of a unit's name: "MUFINDI: DB 02" → "DB 02", "MUFINDI - BH 01" → "BH 01". */
export function unitRef(name) {
  const parts = String(name ?? '').split(/\s*:\s*|\s+[-–]\s*|\s*[-–]\s+/).map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : String(name ?? '').trim();
}

/**
 * The report's machine types, from the register's category, else the unit's reference: the same rule as
 * fleet-server's Performance review. FactorySuite's own categories decide the generators and the
 * Challengers (user, 2 Dec 2026): diesel generators are its DIESEL GENERATORS category, or a DG unit it
 * gives no category, and its other generator categories (small, FES's own, hired) are other equipment.
 * FES files its machines as "FES - <make>", so the make is read; an FES number alone says nothing.
 */
export function equipmentGroup(category, name) {
  const c = String(category ?? '').trim().toLowerCase().replace(/^fes\s*-\s*/, '');
  const ref = unitRef(name).toUpperCase();
  if (/generator/.test(c)) return c === 'diesel generators' ? 'Diesel generators' : 'Other equipment';
  if (/excavat/.test(c) || /^EX\b/.test(ref)) return 'Excavators';
  if (/dozer/.test(c) || /^DZ\b/.test(ref)) return 'Bulldozers';
  if (!c && /^DG\b/.test(ref)) return 'Diesel generators';
  if (/^case\b/.test(c)) return 'CASE tractors';
  if (/challenger/.test(c)) return 'Challenger tractors';
  if (/tractor|massey|mahindra|fendt/.test(c) || /^CTR\b/.test(ref)) return 'Other tractors';
  if (/truck/.test(c) || /^(FTT?|DB|HFT|HPT|HST)\b/.test(ref)) return 'Trucks';
  if (/loader/.test(c) || /^WL\b/.test(ref)) return 'Wheel loaders';
  if (/grader/.test(c) || /^GR\b/.test(ref)) return 'Graders';
  if (/lmv/.test(c) || /^LMV\b/.test(ref)) return 'Light vehicles';
  return 'Other equipment';
}

/** A fuel point as the report names it: FactorySuite spells the pumps "Logisitics", and some bowsers without the dash ("DB04"). */
export function fuelPoint(name) {
  const s = String(name ?? '').trim();
  if (!s) return '?';
  const code = /^([A-Za-z]{2,3})-?(\d+)$/.exec(s);
  if (code) return `${code[1].toUpperCase()}-${code[2]}`;
  return s.replace(/logisitics/gi, (m) => (m[0] === 'L' ? 'Logistics' : 'logistics'));
}

/**
 * A fill's fuel point as FactorySuite names the tank it came from (user, 30 Dec 2026: "switch to FactorySuite
 * tanks"): "Log 2 Filling Station Tank 3" and "… Tank 4" are the Logistics 2 pump, "DB - 02" is DB-02, "Fuel Drums"
 * the fuel drums. With no tank recorded, the dispenser on the fill record.
 */
export function tankPoint(tank, dispenser = null) {
  const s = String(tank ?? '').trim();
  if (!s) return fuelPoint(dispenser);
  const log = /^log\w*\s*(\d+)/i.exec(s);
  if (log) return `Logistics ${log[1]} pump`;
  if (/drum/i.test(s)) return 'Fuel drums';
  const code = /^([A-Za-z]{2,3})\s*-?\s*(\d+)$/.exec(s);
  if (code) return `${code[1].toUpperCase()}-${code[2]}`;
  return s;
}

/**
 * Planned output units as entered, read alike: "Mtrs" = "m", "HA" = "ha", "Cubic Metres" = "m³", "Kilometres" = "km".
 * "m²" is square metres: a loose "m." once read it as m³, and Roads' 4,820 m² went into its m³ (user, 3 Dec 2026).
 */
const UNIT = [
  [/^(mtrs?|m|meters?|metres?)$/, 'm'], [/^(ha|hectares?)$/, 'ha'], [/^(cubic ?met(er|re)s?|cubic m|m³|m\^?3)$/, 'm³'],
  [/^(square ?met(er|re)s?|sq\.? ?m|m²|m\^?2)$/, 'm²'], [/^trips?$/, 'trips'], [/^loads?$/, 'loads'], [/^(tons?|tonnes?)$/, 't'], [/^kwh$/, 'kWh'],
  [/^(l|lit(er|re)s?)$/, 'L'], [/^(kms?|kilomet(er|re)s?)$/, 'km'], [/^hours?$/, 'h'], [/^(pcs|no\.?)$/, 'pcs'],
];
export function outputUnit(s) {
  const t = String(s ?? '').trim().toLowerCase();
  for (const [re, u] of UNIT) if (re.test(t)) return u;
  return t || null;
}

// ── Rules ───────────────────────────────────────────────────────────────────

/** A shift ran when the tracker logged this long inside its window (h): 15 minutes. */
export const RAN_HOURS = 0.25;
/**
 * …or when a machine that travels to work moved this far inside it (km), the server's own MIN_KM for a worked shift.
 * A shift's hours are the engine-hour counter's advance, and some counters never move: MTR-10, HFT-03, DZ-02 and
 * LMV-12 read 0 h on shifts they drove 50–140 km in (November 2026; user, 3 Dec 2026).
 */
export const RAN_KM = 1;

/**
 * Machines that work standing still, so distance says nothing of them and GPS drift adds a few km a day (November's
 * diesel generators read 1–17 km in 30 of their 168 windows): generators, pumps, drills and mixers by the register's
 * category, or a DG, WP or DWP unit it gives none.
 */
export function worksStanding(category, name) {
  const c = String(category ?? '').toLowerCase();
  if (/generator|pump|drill|mixer|drum/.test(c)) return true;
  return !c && /^(DG|WP|DWP)\b/.test(unitRef(name).toUpperCase());
}

/** A kept shift ran: its engine-hour counter moved 15 minutes, or a machine that travels to work moved 1 km in it. */
const shiftRan = (k, travels) => k.hours >= RAN_HOURS || (travels && (k.km ?? 0) >= RAN_KM);

/** The register's broken-down states. */
const DOWN_STATUS = new Set(['BROKEN_DOWN', 'IN_WORKSHOP']);
/** A planned machine was not used when it drew no fuel and its tracker logged less than this over the plan days (h). */
export const IDLE_ENGINE_H = 2;
/** A tracker to check: its machine drew at least this much (L) while the tracker logged under an hour. */
export const GAP_LITRES = 500;
/** The voucher flags that question the litres. */
export const QTY_FLAGS = ['Sensor mismatch', 'Bowser meter gap', 'Bowser meter went back', 'Bowser meters disagree', 'Over planned litres'];
const METER_FLAGS = ['Bowser meter gap', 'Bowser meter went back', 'Bowser meters disagree'];
/** A fill larger than the room the probe showed: more than 5% + 5 L over it. */
export const overRoom = (f) => f.sensorRoomL != null && f.litres > f.sensorRoomL * 1.05 + 5;
/** Fuelling began 18:00–06:00 (FactorySuite's local wall clock). */
const night = (f) => { const h = /T(\d\d):/.exec(f.startedAt ?? ''); return h ? Number(h[1]) >= 18 || Number(h[1]) < 6 : false; };
/** High severity: no seatbelt, phone use. */
export const HIGH = new Set(['No seat belt', 'Phone use']);
/** The dashcam alarms counted, by code; every other alarm is an ADAS warning and is not. */
const CAM_TYPE = { 125: 'No seat belt', 51: 'No seat belt', 116: 'Phone use', 264: 'Phone use', 117: 'Smoking', 123: 'Camera covered', 3: 'Camera covered' };
/** Eyes closing (fatigue) is not a policy breach (user, 4 Dec 2026: "remove the policy breach for eye closing"); its
 *  alarms are counted apart, so the note on what is not counted can name them, not as ADAS warnings. */
const CAM_EYES_CLOSING = 121;
const HARSH_TYPE = { HARSH_ACCELERATION: 'Harsh acceleration', HARSH_BRAKING: 'Harsh braking', HARSH_CORNERING: 'Harsh cornering' };
/** A test or development account on a live record ("Dev Admin", "Test Guard"). */
export const isTestAccount = (name) => /^(dev|test)\b/i.test(String(name ?? '').trim());

// ── Fuel (the pump's vouchers) ─────────────────────────────────────────────────

/**
 * Each machine's tank size in litres, by its normalised reference (user, 3 Dec 2026: "we can pick the
 * tank capacity from wialon"): the register's tankLitres first, else the Wialon unit's tank capacity,
 * by the unit the register links or the last part of the unit's name ("MUFINDI: CTR 22" → CTR22).
 */
export function tankSizes(fuel, vehicles) {
  const out = new Map();
  const vs = vehicles instanceof Map ? [...vehicles.values()] : Array.isArray(vehicles) ? vehicles : Object.values(vehicles ?? {});
  const capById = new Map();
  for (const v of vs) {
    const cap = Number(v?.tankCapacityL);
    if (!(cap > 0)) continue;
    if (v.vehicleId) capById.set(v.vehicleId, cap);
    const k = normUnit(unitRef(v.name));
    if (k && !out.has(k)) out.set(k, cap);
  }
  for (const m of fuel?.machines ?? []) {
    const k = normRef(m.reference);
    if (!k) continue;
    const own = Number(m.tankLitres);
    if (own > 0) out.set(k, own);
    else if (m.vehicleId && capById.has(m.vehicleId)) out.set(k, capById.get(m.vehicleId));
  }
  return out;
}

function fuelFigures(fills, lastDay, tanks = new Map()) {
  const out = {
    litres: r1(sum(fills, (f) => f.litres)), fills: fills.length, machines: new Set(fills.map((f) => normRef(f.machine))).size,
    from: fills.length ? fills.reduce((a, f) => (f.day < a ? f.day : a), fills[0].day) : null,
    to: fills.length ? fills.reduce((a, f) => (f.day > a ? f.day : a), fills[0].day) : null,
  };
  const dep = new Map();
  for (const f of fills) {
    const k = dkey(f.department);
    let x = dep.get(k);
    if (!x) dep.set(k, x = { fills: 0, litres: 0, machines: new Set(), reqL: 0, reqIssuedL: 0, reqFills: 0, tankL: 0, tankFills: 0, fullTankL: 0, fullTankFills: 0, noReqL: 0 });
    x.fills += 1;
    x.litres += f.litres;
    x.machines.add(normRef(f.machine));
    if (f.request && f.request.litres != null) {
      x.reqL += f.request.litres; x.reqIssuedL += f.litres; x.reqFills += 1;
      // A full tank goes to requested at the tank's size where it is known (user, 3 Dec 2026: "the fulltank cases
      // are to go to request if we have the tank capacity"): FactorySuite writes the size on the request itself
      if (f.request.fullTank) { x.tankL += f.request.litres; x.tankFills += 1; }
    }
    else if (f.request && tanks.get(normRef(f.machine)) > 0) {
      const cap = tanks.get(normRef(f.machine));
      x.reqL += cap; x.reqIssuedL += f.litres; x.reqFills += 1; x.tankL += cap; x.tankFills += 1;
    } else if (f.request) {
      // A full tank of unknown size asked for no amount, so it stays out of requested and out of issued against
      // requested (user, 18 Dec 2026: counted at what it drew it made a department's issued vs requested read as
      // met, FES −1% on 7,321 L of them); its litres are told apart, under the table
      x.fullTankL += f.litres; x.fullTankFills += 1;
    } else x.noReqL += f.litres;
  }
  out.byDept = sortBy([...dep].map(([k, x]) => ({
    key: k, label: deptName(k), fills: x.fills, litres: r1(x.litres), machines: x.machines.size,
    reqL: r1(x.reqL), reqIssuedL: r1(x.reqIssuedL), reqFills: x.reqFills, tankL: r1(x.tankL), tankFills: x.tankFills, fullTankL: r1(x.fullTankL), fullTankFills: x.fullTankFills, noReqL: r1(x.noReqL),
  })), (r) => [-r.litres]);
  const tot = (k) => r1(sum(out.byDept, (r) => r[k]));
  out.requested = { reqL: tot('reqL'), reqIssuedL: tot('reqIssuedL'), reqFills: sum(out.byDept, (r) => r.reqFills), tankL: tot('tankL'), tankFills: sum(out.byDept, (r) => r.tankFills), fullTankL: tot('fullTankL'), fullTankFills: sum(out.byDept, (r) => r.fullTankFills), noReqL: tot('noReqL') };
  out.days = out.from ? daysFrom(out.from, lastDay) : [];
  out.byDay = out.days.map((d) => { const mine = fills.filter((f) => f.day === d); return { day: d, litres: r1(sum(mine, (f) => f.litres)), fills: mine.length }; });
  // Litres issued by location, the cover map's figure: each fill on the location it records, as FactorySuite's
  // fuel screen counts its Consumption by location (user, 4 Dec 2026, showing that screen: "these are the actual
  // consumption by location"). They add up to the litres issued; a fill that records no location is counted apart.
  const at = new Map();
  const noLocation = { litres: 0, fills: 0 };
  for (const f of fills) {
    const p = String(f.location ?? '').trim();
    let x = noLocation;
    if (p) { x = at.get(p); if (!x) at.set(p, x = { litres: 0, fills: 0 }); }
    x.litres += f.litres ?? 0;
    x.fills += 1;
  }
  out.byLocation = Object.fromEntries([...at].map(([p, x]) => [p, { litres: r1(x.litres), fills: x.fills }]));
  out.noLocation = { litres: r1(noLocation.litres), fills: noLocation.fills };
  return out;
}

// ── Against standard (Fuel › Performance review) ────────────────────────────────

/**
 * Where the fuel issued went (user, 29 Dec 2026): every litre, in the two cumulative charts or not. In the charts: the
 * litres the server put on the shifts each chart shows. Not in the charts, machine by machine, the rest of its fills:
 *  - a machine with no standard rate on record: all of it in "machines with no standard rate";
 *  - a machine with a rate (user, 29 Dec 2026: one reason a line, so one with too few fills is here too): its fills on
 *    a day it had no approved plan line in "no planned shifts that day", the rest in "planned shifts with no usable
 *    reading".
 * The last is what is left, so the lines add up to the litres issued; `ok` is false only if it would go below nothing,
 * and the page is then left out rather than printed wrong. `overL`: litres a machine's charted shifts drew past its
 * own fills (the server's shift fuel and the pump fills read apart), taken up by the last line.
 * Also the no-plan litres over every machine, and those on machines with no plan line in the month.
 */
export function breakdownFigures(fills, lines, review, chartedBy) {
  const U = new Map((review?.units ?? []).map((u) => [normRef(u.ref), u]));
  const planDays = new Map();
  for (const l of lines) {
    const k = normRef(l.machine);
    if (!k) continue;
    if (!planDays.has(k)) planDays.set(k, new Set());
    planDays.get(k).add(String(l.day).slice(0, 10));
  }
  const byM = new Map();
  for (const f of fills) {
    const k = normRef(f.machine);
    let x = byM.get(k);
    if (!x) byM.set(k, x = { litres: 0, noPlanL: 0 });
    x.litres += f.litres ?? 0;
    if (!planDays.get(k)?.has(String(f.day).slice(0, 10))) x.noPlanL += f.litres ?? 0;
  }
  let total = 0; let charted = 0; let noStd = 0; let noPlan = 0; let noPlanAll = 0; let noPlanMonth = 0; let over = 0;
  for (const [k, x] of byM) {
    total += x.litres;
    noPlanAll += x.noPlanL;
    if (!planDays.has(k)) noPlanMonth += x.noPlanL;
    const c = chartedBy?.get(k) ?? 0;
    charted += c;
    const rest = x.litres - c;
    if (rest < -0.5) over += -rest;
    const u = U.get(k);
    if (!u || !u.rate) { noStd += Math.max(0, rest); continue; }
    noPlan += Math.min(Math.max(0, rest), x.noPlanL);
  }
  const notMeasured = total - charted - noStd - noPlan;
  return { total: r1(total), charted: r1(charted), noStd: r1(noStd), noPlan: r1(noPlan), notMeasured: r1(notMeasured),
    noPlanAll: r1(noPlanAll), noPlanMonth: r1(noPlanMonth), ok: notMeasured > -1, overL: r1(over) };
}

function standardFigures(review, fills, kept, days, trackedRefs) {
  const U = review?.units ?? [];
  const t = review?.totals ?? {};
  const pick = ['litres', 'judgedL', 'excessL', 'excessShare', 'consumedL', 'shiftStandardL', 'units', 'unitsWithStandard', 'assessedUnits'];
  const out = Object.fromEntries(pick.map((k) => [k, t[k] ?? null]));
  out.shifts = t.shifts ?? { judged: 0 };
  // each type's machines with a standard rate on record (the review's unitsWithStandard rule), so the report gives
  // "no standard burn rate on record" only where it is so (user, 28 Dec 2026: option B)
  out.groups = (review?.groups ?? []).map((g) => (U.length
    ? { ...g, withRate: U.filter((u) => u.group === g.group && u.rate != null && u.basis != null).length } : g));
  const judgedUnitsL = sum(U.filter((u) => u.judgedOn), (u) => u.litres);
  out.notJudgedL = r1((t.litres ?? 0) - judgedUnitsL);
  out.judgedUnitsL = r1(judgedUnitsL);
  // The machines that drew those litres, judged or not: the summary's opening splits the fuel issued between them,
  // so its parts add up to the litres issued and the machines fuelled (user, 4 Dec 2026: "no vague data")
  out.judgedFuelled = U.filter((u) => u.judgedOn && (u.litres ?? 0) > 0).length;
  out.notJudgedFuelled = U.filter((u) => !u.judgedOn && (u.litres ?? 0) > 0).length;
  // The machines judged on their refills, not on probe-measured shifts: the judged-shifts point adds their litres to
  // the shifts' burn, so its litres add up to those on the Fuel above standard card (user, 4 Dec 2026: "the burn
  // 44.3kl wont match the Judged shifts burned … machines burned 35,323 L")
  const onRefills = U.filter((u) => u.judgedOn === 'refills');
  out.refills = { units: onRefills.length, judgedL: r1(sum(onRefills, (u) => u.judgedL ?? 0)), groups: [...new Set(onRefills.map((u) => u.group))] };
  // each machine's department: where most of its pump litres went
  const litBy = new Map();
  for (const f of fills) counterOf(litBy, normRef(f.machine)).add(dkey(f.department), f.litres);
  const unitDept = new Map(U.map((u) => [u.id, litBy.get(normRef(u.ref))?.top() ?? '']));
  out.top = sortBy(U.filter((u) => (u.excessL ?? 0) > 0), (u) => [-(u.excessL ?? 0)]).map((u) => ({
    ref: u.ref, group: u.group, dept: deptName(unitDept.get(u.id)), judgedOn: u.judgedOn, blockFrom: u.blockFrom ?? null, rate: u.rate, basis: u.basis ?? null,
    work: r1(u.work ?? 0), judgedL: r1(u.judgedL ?? 0), standardL: u.judgedOn === 'shifts' ? r1(u.shiftStandardL ?? 0) : null,
    // refills: the fills after the first that its meter can measure; fills: all its fills, as FactorySuite lists them
    // (user, 4 Dec 2026: "dg-21 has 8 refills, why do you have 7?")
    excessL: r1(u.excessL ?? 0), ratio: u.ratio, litres: r1(u.litres ?? 0), shifts: u.judgedShifts, refills: u.usableRefills, fills: u.refills ?? null,
    tracked: trackedRefs.has(normRef(u.ref)),
  }));
  const bd = new Map();
  for (const u of U) {
    const k = deptName(unitDept.get(u.id));
    let x = bd.get(k);
    if (!x) bd.set(k, x = { units: 0, judgedUnits: 0, judgedL: 0, excessL: 0, consumedL: 0, standardL: 0 });
    x.units += 1;
    if (u.judgedOn) {
      x.judgedUnits += 1; x.judgedL += u.judgedL ?? 0; x.excessL += u.excessL ?? 0;
      if (u.judgedOn === 'shifts') { x.consumedL += u.consumedL ?? 0; x.standardL += u.shiftStandardL ?? 0; }
    }
  }
  out.byDept = Object.fromEntries([...bd].map(([k, x]) => [k, { ...x, judgedL: r1(x.judgedL), excessL: r1(x.excessL), consumedL: r1(x.consumedL), standardL: r1(x.standardL) }]));
  // The judged shifts day by day, with the review's own rules: an hour-rated machine's planned
  // shift, once per machine and window, its burn within 0.1–5× its standard
  const byRef = new Map(U.map((u) => [normRef(u.ref), u]));
  const seen = new Set();
  // the litres issued for the shifts the two charts show, machine by machine: the fuel breakdown's first lines
  const charted = new Map();
  const perDay = new Map(days.map((d) => [d, [0, 0, 0, 0]]));
  let n = 0; let cons = 0; let std = 0;
  // The same shifts machine by machine, for the two Fuel by machine tables (user, 30 Dec 2026: "based on things that
  // we could measure from the shifts, like what's in the charts"): its planned windows, those measured, their hours
  // (or km), the tank-sensor burn and the standard
  const machLh = new Map(); const machKm = new Map();
  const machRow = (map, k, u) => {
    const key = normRef(k.machine);
    let x = map.get(key);
    // its department as the machines above standard give it: where most of its pump litres went (user, 30 Dec 2026)
    if (!x) map.set(key, x = { key, machine: String(u.ref ?? k.machine).trim(), group: u.group ?? null, dept: deptName(litBy.get(key)?.top() ?? ''), rate: u.rate, planned: 0, shifts: 0, work: 0, consumedL: 0, standardL: 0 });
    return x;
  };
  // The shifts with a tank reading at both ends, on any machine, once per machine and window (a line with no window
  // is its own shift): the chart's line gives its shifts out of these (user, 28 Dec 2026: "Tank levels were measured
  // at the start and end of 1,738 shifts. Of these, 1,133 …")
  const measuredSeen = new Set();
  for (const k of kept) {
    if (!perDay.has(k.day) || k.consumedL == null) continue;
    measuredSeen.add(k.windowStart ? `${normRef(k.machine)}|${k.windowStart}|${k.windowEnd}` : `line|${k.lineId}`);
  }
  out.measuredShifts = measuredSeen.size;
  for (const k of kept) {
    if (!perDay.has(k.day)) continue;
    const u = byRef.get(normRef(k.machine));
    if (!u || u.basis !== 'HOURS' || !u.rate || !k.windowStart) continue;
    // One per machine and window, start AND end, as the review keeps them (fuel-performance-review.service
    // plannedShifts): two windows that share a start are two shifts (MTR-12, 21 and 22 Dec 2026: the chart kept one,
    // the review both, and the chart read 33,020 L under against the summary's 32,976 L)
    const key = `${normRef(k.machine)}|${k.windowStart}|${k.windowEnd}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const mx = machRow(machLh, k, u);
    mx.planned += 1;
    if (k.consumedL == null || !(k.hours > 0)) continue;
    // never more hours than the window, as the review counts them (29 Dec 2026 shifts read more engine hours than it)
    const windowH = k.windowEnd ? (Date.parse(k.windowEnd) - Date.parse(k.windowStart)) / 3_600_000 : null;
    const hours = windowH > 0 && k.hours > windowH ? windowH : k.hours;
    const s = u.rate * hours;
    const r = k.consumedL / s;
    if (r > 5 || r < 0.1) continue;
    const d = perDay.get(k.day);
    // issued: the litres the pumps put into the machine during the shift, the burn's own "+ issued" (user, 28 Dec 2026)
    d[0] += k.consumedL; d[1] += s; d[2] += 1; d[3] += k.issuedL ?? 0;
    cons += k.consumedL; std += s; n += 1;
    mx.shifts += 1; mx.work += hours; mx.consumedL += k.consumedL; mx.standardL += s;
    charted.set(normRef(k.machine), (charted.get(normRef(k.machine)) ?? 0) + (k.issuedL ?? 0));
  }
  out.shiftDays = days.map((d) => ({ day: d, consumedL: r1(perDay.get(d)[0]), standardL: r1(perDay.get(d)[1]), shifts: perDay.get(d)[2], issuedL: r1(perDay.get(d)[3]) }));
  // The same, for machines rated in km per litre (user, 29 Dec 2026: "lets draw a second chart for km/l"): each
  // planned shift once per machine and window, its tank-sensor burn against the tracker's km ÷ the km/L rate, within
  // 0.1–5× as the hour-rated shifts. The review checks these machines on the month, not by shift, so this chart's
  // figures are its own: no card or table adds them up
  const kmDay = new Map(days.map((d) => [d, [0, 0, 0, 0]]));
  const kmSeen = new Set();
  let kmN = 0; let kmKm = 0;
  for (const k of kept) {
    if (!kmDay.has(k.day)) continue;
    const u = byRef.get(normRef(k.machine));
    if (!u || u.basis !== 'DISTANCE' || !(u.rate > 0) || !k.windowStart) continue;
    const key = `${normRef(k.machine)}|${k.windowStart}|${k.windowEnd}`;
    if (kmSeen.has(key)) continue;
    kmSeen.add(key);
    const mk = machRow(machKm, k, u);
    mk.planned += 1;
    if (k.consumedL == null || !(k.km > 0)) continue;
    const s = k.km / u.rate;
    const r = k.consumedL / s;
    if (r > 5 || r < 0.1) continue;
    const d = kmDay.get(k.day);
    d[0] += k.consumedL; d[1] += s; d[2] += 1; d[3] += k.issuedL ?? 0;
    kmN += 1; kmKm += k.km;
    mk.shifts += 1; mk.work += k.km; mk.consumedL += k.consumedL; mk.standardL += s;
    charted.set(normRef(k.machine), (charted.get(normRef(k.machine)) ?? 0) + (k.issuedL ?? 0));
  }
  out.kmShiftDays = days.map((d) => ({ day: d, consumedL: r1(kmDay.get(d)[0]), standardL: r1(kmDay.get(d)[1]), shifts: kmDay.get(d)[2], issuedL: r1(kmDay.get(d)[3]) }));
  out.kmShifts = kmN;
  out.kmShiftKm = r1(kmKm);
  // Machine by machine, most litres over the standard first: every machine and shift the two charts show, so each
  // table's totals are its chart's (user, 30 Dec 2026: "they should align with what's in the charts")
  const machTable = (map) => ({
    rows: sortBy([...map.values()].filter((x) => x.shifts > 0), (x) => [-(x.consumedL - x.standardL), x.machine])
      .map((x) => ({ machine: x.machine, group: x.group, dept: x.dept, rate: x.rate, planned: x.planned, shifts: x.shifts, work: r1(x.work), consumedL: r1(x.consumedL), standardL: r1(x.standardL) })),
  });
  out.machineShifts = { lh: machTable(machLh), km: machTable(machKm) };
  out.chartedBy = charted;
  // The same shifts as the review judged: if not, the cumulative chart is not the review's
  out.shiftDaysMatch = n === (out.shifts.judged ?? 0) && Math.abs(cons - (t.consumedL ?? 0)) < 1 && Math.abs(std - (t.shiftStandardL ?? 0)) < 1;
  return out;
}

// ── Fuel points, guards, the voucher's flags ──────────────────────────────────

function pointRow(label, ss) {
  const lit = sum(ss, (f) => f.litres);
  const qty = ss.filter((f) => f.flags.some((x) => QTY_FLAGS.includes(x)));
  return {
    label, fills: ss.length, machines: new Set(ss.map((f) => normRef(f.machine))).size, litres: r1(lit), avg: ss.length ? r1(lit / ss.length) : 0,
    night: ss.filter(night).length, noMeter: ss.filter((f) => f.meter == null).length, overRoom: ss.filter(overRoom).length,
    sensorMismatch: ss.filter((f) => f.flags.includes('Sensor mismatch')).length,
    meterFlags: ss.filter((f) => f.flags.some((x) => METER_FLAGS.includes(x))).length,
    qtyFlagged: qty.length, qtyShare: ss.length ? qty.length / ss.length : 0, anyFlag: ss.filter((f) => f.flags.length).length,
  };
}

function pointFigures(fills) {
  const g = new Map();
  for (const f of fills) { const k = tankPoint(f.tank, f.dispenser); if (!g.has(k)) g.set(k, []); g.get(k).push(f); }
  const rows = sortBy([...g].map(([k, v]) => pointRow(k, v)), (r) => [-r.litres]);
  const flagCount = counter();
  for (const f of fills) for (const x of f.flags) flagCount.add(x);
  const mm = fills.filter((f) => f.sensorCheck === 'MISMATCH');
  const ro = fills.filter(overRoom);
  const gd = new Map();
  for (const f of fills) { const k = f.guard ?? 'None recorded'; if (!gd.has(k)) gd.set(k, []); gd.get(k).push(f); }
  const operatorConfirmed = counter();
  for (const f of fills) operatorConfirmed.add(f.operatorConfirmed ?? 'None');
  const sensor = counter();
  for (const f of fills) sensor.add(f.sensorCheck ?? 'NONE');
  // A machine filled again within 6 hours of its last fill (FactorySuite's start times), and the closest two fills
  // of any one machine, so the note can say how near the month came
  const byMachine = new Map();
  for (const f of fills) { if (!f.startedAt) continue; const k = normRef(f.machine); if (!byMachine.has(k)) byMachine.set(k, []); byMachine.get(k).push(f); }
  const quick = [];
  let closest = null;
  for (const list of byMachine.values()) {
    list.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    for (let i = 1; i < list.length; i++) {
      const h = (isoMs(list[i].startedAt.slice(0, 19)) - isoMs(list[i - 1].startedAt.slice(0, 19))) / 3_600_000;
      if (h < 6) quick.push({ machine: list[i].machine, hours: r1(h) });
      if (!closest || h < closest.hours) closest = { machine: list[i].machine, hours: h };
    }
  }
  // A machine can draw from several points: the table's All row counts it once
  const pointsOf = new Map();
  for (const f of fills) { const k = normRef(f.machine); if (!pointsOf.has(k)) pointsOf.set(k, new Set()); pointsOf.get(k).add(tankPoint(f.tank, f.dispenser)); }
  // Over the tank's room with no rise on the probe: a dead probe, or fuel that did not go into the tank
  const noRise = sortBy(ro.filter((f) => f.sensorRiseL != null && f.sensorRiseL <= Math.max(2, 0.02 * f.litres)), (f) => [-f.litres])
    .map((f) => ({ machine: f.machine, litres: r1(f.litres), roomL: r1(f.sensorRoomL), riseL: r1(f.sensorRiseL) }));
  return {
    rows,
    total: pointRow('All', fills),
    // the bowsers and the tanker: DB and DT
    bowserL: r1(sum(rows.filter((r) => /^(DB|DT)/.test(r.label)), (r) => r.litres)),
    flags: flagCount.common().map(([flag, n]) => ({ flag, fills: n, litres: r1(sum(fills.filter((f) => f.flags.includes(flag)), (f) => f.litres)) })),
    sensor: Object.fromEntries(sensor),
    mismatch: { fills: mm.length, issuedL: r1(sum(mm, (f) => f.litres)), riseL: r1(sum(mm, (f) => f.sensorRiseL ?? 0)) },
    overRoom: { fills: ro.length, of: fills.filter((f) => f.sensorRoomL != null).length, excessL: r1(sum(ro, (f) => f.litres - f.sensorRoomL)), noRise },
    photos: {
      meter: fills.filter((f) => f.photos.includes('Meter')).length,
      bowserBoth: fills.filter((f) => f.photos.includes('Bowser meter before') && f.photos.includes('Bowser meter after')).length,
    },
    guards: sortBy([...gd].map(([k, v]) => ({ guard: k, fills: v.length, litres: r1(sum(v, (f) => f.litres)), notPosted: v.filter((f) => f.flags.includes('Guard not posted here')).length })), (r) => [-r.fills]),
    operatorConfirmed: Object.fromEntries(operatorConfirmed),
    refill6h: quick.length,
    refills6h: sortBy(quick, (q) => [q.hours]),
    closestRefill: closest && { machine: closest.machine, hours: r1(closest.hours) },
    multiPoint: [...pointsOf.values()].filter((s) => s.size > 1).length,
  };
}

// ── Plans sent on time, plan headers ──────────────────────────────────────────

function planFigures(ops, monthFrom, monthTo) {
  const board = ops?.onTime;
  const onTime = board ? sortBy(sortBy((board.departments ?? []).filter((d) => !isControlRoomDept(d.department)), (d) => [dkey(d.department)]).map((d) => ({
    key: dkey(d.department), label: deptName(dkey(d.department)), onTime: d.onTime, late: d.late, lateAdded: d.lateAdded ?? null, none: d.none, days: board.days,
  })), (r) => [-r.onTime]) : [];
  const plans = (ops?.plans ?? []).filter((p) => p.day >= monthFrom && p.day <= monthTo && !isControlRoomDept(p.department));
  const headers = counter();
  for (const p of plans) headers.add(p.status);
  const approvedBy = counter();
  for (const p of plans) if (p.status === 'APPROVED') approvedBy.add(p.reviewedBy ?? 'None recorded');
  return {
    from: board?.from ?? null, to: board?.to ?? null, days: board?.days ?? 0, onTime,
    onTimeTotal: sum(onTime, (r) => r.onTime), cells: onTime.length * (board?.days ?? 0),
    // The late days, and those whose first plan was on time, so only a plan added after the cut-off was late
    // (user, 3 Dec 2026: 24 of November's 48); null when the server does not say
    lateTotal: sum(onTime, (r) => r.late),
    lateAdded: onTime.length && onTime.every((r) => r.lateAdded != null) ? sum(onTime, (r) => r.lateAdded) : null,
    headers: Object.fromEntries(headers), approvedBy: Object.fromEntries(approvedBy),
  };
}

// ── Planned machine-shifts against the trackers ──────────────────────────────────

/**
 * A line's state against its tracker: ran, not-run, untracked, open (no window kept), silent (no engine hours in the
 * window) or no-hours. `standing`: the machines that work standing still, for which distance does not count.
 */
function lineState(l, tracked, kept, standing) {
  const k = kept.get(l.lineId);
  if (!((l.plannedHours ?? 0) > 0)) return 'no-hours';
  if (!tracked.has(normRef(l.machine))) return 'untracked';
  if (!k || !k.windowStart) return 'open';
  if (k.hours == null) return 'silent';
  return shiftRan(k, !standing?.has(normRef(l.machine))) ? 'ran' : 'not-run';
}

/** The planned machines that work standing still, by the register's category (else the line's machine name). */
function standingRefsOf(lines, register) {
  const cat = new Map((register ?? []).map((m) => [normUnit(m.reference), m.category]));
  return new Set(lines.filter((l) => worksStanding(cat.get(normUnit(l.machine)) ?? l.machineName, l.machine)).map((l) => normRef(l.machine)));
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** No machine averages more than this over a shift (km/h), so more km than this per planned hour cannot be right. */
const MAX_KM_PER_HOUR = 100;

/**
 * Planned quantities to check at plan entry, judged line by line, not on a department's total (user, 3 Dec 2026):
 *  - distance: km no machine could cover in its shift (Roads' water bowsers, 80,000 km in 8 h);
 *  - line: one line at ten times the rate of its activity's other lines (5 or more), that alone makes a quarter of its
 *    department's total in that unit (Irrigation's DWP.No 7, 24,000,000 L in 10 h against 5,280,000 L in 22 h);
 *  - unit: a unit one department enters for activities a thousand times apart, so it stands for two things
 *    (Irrigation's "L" on dewatering, in millions, and on pipe hauling, about 4 a shift).
 * Rates are per planned hour; lines with no planned hours are left out of them.
 */
export function outputChecks(outputLines) {
  const ls = (outputLines ?? []).map((l) => ({
    dept: deptName(dkey(l.department)), unit: outputUnit(l.unit), act: String(l.activity ?? '').trim(), machine: String(l.machine ?? '').trim(),
    quantity: Number(l.quantity) || 0, hours: l.plannedHours ?? null, rate: (l.plannedHours ?? 0) > 0 ? (Number(l.quantity) || 0) / l.plannedHours : null,
  })).filter((l) => l.unit && l.quantity > 0);
  const total = new Map();
  for (const l of ls) total.set(`${l.dept}\u0000${l.unit}`, (total.get(`${l.dept}\u0000${l.unit}`) ?? 0) + l.quantity);
  const tooFast = (l) => l.unit === 'km' && l.rate != null && l.rate > MAX_KM_PER_HOUR;
  const out = [];
  const fast = new Map();
  for (const l of ls.filter(tooFast)) { const k = `${l.dept}\u0000${l.act}`; fast.set(k, [...(fast.get(k) ?? []), l]); }
  for (const xs of fast.values()) {
    out.push({ kind: 'distance', dept: xs[0].dept, activity: xs[0].act, unit: 'km', lines: xs.length, least: Math.min(...xs.map((x) => x.quantity)), quantity: r1(sum(xs, (x) => x.quantity)) });
  }
  const acts = new Map();
  for (const l of ls) {
    if (l.rate == null) continue;
    const k = `${l.dept}\u0000${l.unit}\u0000${l.act}`;
    if (!acts.has(k)) acts.set(k, { dept: l.dept, unit: l.unit, act: l.act, xs: [] });
    acts.get(k).xs.push(l);
  }
  for (const a of acts.values()) {
    if (a.xs.length < 5) continue;
    for (const x of a.xs) {
      if (tooFast(x)) continue;
      const typical = median(a.xs.filter((y) => y !== x).map((y) => y.rate));
      if (typical > 0 && x.rate / typical >= 10 && x.quantity >= 0.25 * total.get(`${x.dept}\u0000${x.unit}`)) {
        out.push({ kind: 'line', dept: x.dept, activity: x.act, unit: x.unit, machine: x.machine, quantity: x.quantity, hours: x.hours, times: r1(x.rate / typical) });
      }
    }
  }
  const units = new Map();
  for (const a of acts.values()) {
    const k = `${a.dept}\u0000${a.unit}`;
    if (!units.has(k)) units.set(k, []);
    units.get(k).push({ ...a, typical: median(a.xs.map((x) => x.rate)) });
  }
  for (const as of units.values()) {
    if (as.length < 2) continue;
    const top = Math.max(...as.map((a) => a.typical));
    const low = as.filter((a) => a.typical > 0 && top / a.typical >= 1000);
    if (!low.length) continue;
    const xs = low.flatMap((a) => a.xs);
    out.push({
      kind: 'unit', dept: as[0].dept, unit: as[0].unit, activities: low.map((a) => a.act), lines: xs.length,
      typical: median(xs.map((x) => x.quantity)), beside: as.filter((a) => a.typical === top).map((a) => a.act),
    });
  }
  return out;
}

/**
 * The register's machines with a tracker the platform monitors: linked to a vehicle among the month's
 * units. A link to any other vehicle is stale, and that machine counts as having no tracker (user,
 * 2 Dec 2026: the units list is the fleet monitored now). With no units list, every link counts.
 */
function trackedRefsOf(fuel, units) {
  const live = new Set((units ?? []).flatMap((u) => (u.vehicles ?? []).map((v) => (typeof v === 'string' ? v : v.vehicleId))));
  return new Set((fuel?.machines ?? []).filter((m) => m.vehicleId && (!live.size || live.has(m.vehicleId))).map((m) => normRef(m.reference)));
}

/**
 * Each machine's tank balance over the month, by its tracker's fuel sensor (user, 31 Dec 2026): `opening` is the tank
 * at the end of the last day of the month before, `closing` at the end of the month's last day, or its latest reading
 * while the month runs. Both from the server's fuel/tank-state, vehicleId → row. Under a litre is a dead sensor, not an
 * empty tank (fleet-server fuel-balance DEAD_PROBE_ML), so it reads as nothing.
 * @param {{ opening: Map, closing: Map, running: boolean }|null} tanks
 * @returns {(machine: string) => { openingL: number|null, closingL: number|null }}
 */
export function tankBalances(tanks, machines) {
  const idOf = new Map((machines ?? []).filter((m) => m.vehicleId).map((m) => [normRef(m.reference), m.vehicleId]));
  const litres = (ml) => (Number.isFinite(ml) && ml >= 1000 ? r1(ml / 1000) : null);
  return (machine) => {
    const id = idOf.get(normRef(machine));
    const closing = tanks?.closing?.get(id);
    return {
      openingL: litres(tanks?.opening?.get(id)?.currentMl),
      // nothing yet today: the tank as yesterday left it is still its latest reading
      closingL: litres(closing?.currentMl) ?? (tanks?.running ? litres(closing?.initialMl) : null),
    };
  };
}

function workFigures(lines, tracked, kept, ops, { standing = null, fills = [] } = {}) {
  const keptBy = new Map(kept.map((k) => [k.lineId, k]));
  const st = new Map(lines.map((l) => [l.lineId, lineState(l, tracked, keptBy, standing)]));
  // One window per machine and planned window: two operations sharing it count once in the hours
  const windows = new Map();
  let sharedH = 0;
  for (const l of lines) {
    if (!['ran', 'not-run'].includes(st.get(l.lineId))) continue;
    const k = keptBy.get(l.lineId);
    const wk = `${normRef(l.machine)}|${k.windowStart}|${k.windowEnd}`;
    if (windows.has(wk)) { sharedH += l.plannedHours ?? 0; continue; }
    const len = (isoMs(k.windowEnd) - isoMs(k.windowStart)) / 3_600_000;
    windows.set(wk, { line: l, planned: len, run: Math.min(Math.max(k.hours, 0), len) });
  }
  const block = (keyf) => {
    const out = new Map();
    const of = (k) => { let x = out.get(k); if (!x) out.set(k, x = { lines: 0, plannedH: 0, ran: 0, notRun: 0, untracked: 0, untrackedH: 0, other: 0, trackedH: 0, runH: 0, machines: new Set() }); return x; };
    for (const l of lines) {
      const x = of(keyf(l));
      x.lines += 1;
      x.plannedH += l.plannedHours ?? 0;
      x.machines.add(normRef(l.machine));
      const s = st.get(l.lineId);
      if (s === 'ran') x.ran += 1;
      else if (s === 'not-run') x.notRun += 1;
      else if (s === 'untracked') { x.untracked += 1; x.untrackedH += l.plannedHours ?? 0; } else x.other += 1;
    }
    for (const w of windows.values()) { const x = of(keyf(w.line)); x.trackedH += w.planned; x.runH += w.run; }
    return Object.fromEntries([...out].map(([k, x]) => [k, { ...x, plannedH: r1(x.plannedH), untrackedH: r1(x.untrackedH), trackedH: r1(x.trackedH), runH: r1(x.runH), machines: x.machines.size }]));
  };
  const states = counter();
  for (const s of st.values()) states.add(s);
  const machines = new Set(lines.map((l) => normRef(l.machine)));
  const out = {
    lines: lines.length, plannedH: r1(sum(lines, (l) => l.plannedHours)),
    from: lines.length ? lines.reduce((a, l) => (l.day < a ? l.day : a), lines[0].day) : null,
    to: lines.length ? lines.reduce((a, l) => (l.day > a ? l.day : a), lines[0].day) : null,
    states: { ran: 0, 'not-run': 0, untracked: 0, open: 0, silent: 0, 'no-hours': 0, ...Object.fromEntries(states) },
    windows: windows.size, trackedH: r1(sum([...windows.values()], (w) => w.planned)), runH: r1(sum([...windows.values()], (w) => w.run)),
    machines: machines.size, machinesTracked: [...machines].filter((m) => tracked.has(m)).length,
    supervisors: new Set(lines.map((l) => String(l.supervisor ?? '').trim().toLowerCase())).size,
    operators: new Set(lines.flatMap((l) => (l.operators?.length ? l.operators : [l.operator])).filter(Boolean).map((o) => String(o).trim().toUpperCase())).size,
  };
  out.untrackedH = r1(sum(lines.filter((l) => st.get(l.lineId) === 'untracked'), (l) => l.plannedHours));
  // The planned hours on tracked machines that no window holds: the tracker sent nothing, no window was kept, or
  // the line shares its window with another (the type table's note accounts for them, user 3 Dec 2026)
  out.silentH = r1(sum(lines.filter((l) => st.get(l.lineId) === 'silent'), (l) => l.plannedHours));
  out.openH = r1(sum(lines.filter((l) => st.get(l.lineId) === 'open'), (l) => l.plannedHours));
  out.sharedH = r1(sharedH);
  out.byDept = Object.fromEntries(entries(block((l) => dkey(l.department))).map(([k, v]) => [deptName(k), v]));
  out.bySupervisor = block((l) => String(l.supervisor ?? '').trim());
  // where the plans sent the machines: the line's work location, as the sheet names it (the cover map
  // outlines each one; its litres are the fills', fuel.byLocation)
  const placeOf = (l) => String(l.workLocation ?? '').trim() || '(none)';
  out.byLocation = block(placeOf);
  const supDept = new Map();
  for (const l of lines) counterOf(supDept, String(l.supervisor ?? '').trim()).add(deptName(dkey(l.department)));
  out.supervisorDept = Object.fromEntries([...supDept].map(([k, c]) => [k, c.top()]));
  // …and what their machines are: lines by the register's machine type, most first (user, 3 Dec 2026: the
  // supervisors with no tracked machine are FES's tractors and the factory's generators)
  const catOf = new Map((ops?.register ?? []).map((m) => [normUnit(m.reference), m.category]));
  const supGroups = new Map();
  for (const l of lines) counterOf(supGroups, String(l.supervisor ?? '').trim()).add(equipmentGroup(catOf.get(normUnit(l.machine)) ?? null, l.machine));
  out.supervisorGroups = Object.fromEntries([...supGroups].map(([k, c]) => [k, c.common()]));
  // machines planned and tracked that never started a shift
  const bym = new Map();
  for (const l of lines) {
    const k = normRef(l.machine);
    let m = bym.get(k);
    if (!m) bym.set(k, m = { judged: 0, ran: 0, dept: counter(), name: '' });
    m.name = l.machine;
    m.dept.add(deptName(dkey(l.department)));
    const s = st.get(l.lineId);
    if (s === 'ran' || s === 'not-run') m.judged += 1;
    if (s === 'ran') m.ran += 1;
  }
  // …each with what the register and the pumps record of it (user, 3 Dec 2026): down since when, or the fuel it drew
  const regBy = new Map((ops?.register ?? []).map((m) => [normUnit(m.reference), m]));
  const drew = new Map();
  for (const f of fills ?? []) drew.set(normRef(f.machine), (drew.get(normRef(f.machine)) ?? 0) + (f.litres ?? 0));
  out.neverRan = sortBy([...bym.entries()].filter(([, m]) => m.judged > 0 && m.ran === 0).map(([k, m]) => {
    const r = regBy.get(normUnit(m.name));
    const downSince = r && DOWN_STATUS.has(String(r.status ?? '').toUpperCase()) && r.downSince ? String(r.downSince).slice(0, 10) : null;
    return { machine: m.name, dept: m.dept.top(), shifts: m.judged, downSince, litres: r1(drew.get(k) ?? 0) };
  }), (r) => [-r.shifts]);
  // planned output, by department, the units read alike
  const po = new Map();
  for (const o of ops?.output ?? []) {
    if (!isControlRoomDept(o.department)) counterOf(po, deptName(dkey(o.department))).add(outputUnit(o.unit), o.quantity);
  }
  out.output = Object.fromEntries([...po].map(([k, c]) => [k, Object.fromEntries(c.common().map(([u, v]) => [u, r1(v)]))]));
  // and line by line, the quantities to check at plan entry (null: the server sent no lines)
  out.outputChecks = ops?.outputLines ? outputChecks(ops.outputLines) : null;
  return out;
}

// ── Engine hours, breaches and operators (trackers) ─────────────────────────────

function trackerFigures({ period, units, vehicles, usage, overspeeds, harsh, cam, conduct, fuel, register, lines, kept, fills, review, tracked, standing }) {
  const vById = new Map((vehicles ?? []).map((v) => [v.vehicleId, v]));
  // The whole register (factory-ops), else the Fuel page's machines: the types come from its categories
  const regList = register?.length ? register : (fuel?.machines ?? []);
  const reg = new Map(regList.map((m) => [normUnit(m.reference), m]));
  const machOf = new Map((fuel?.machines ?? []).filter((m) => m.vehicleId).map((m) => [m.vehicleId, m.reference]));
  const planDept = new Map();
  for (const l of lines) counterOf(planDept, normUnit(l.machine)).add(dkey(l.department));
  const pumpDept = new Map();
  for (const f of fills) counterOf(pumpDept, normUnit(f.machine)).add(dkey(f.department), f.litres);

  // Each unit: its register machine, department (where it was planned most, else fuelled most) and type
  const info = new Map();
  // The month day by day, over every unit's chosen tracker: how many ran, and the hours and km they
  // covered. The executive summary's activity chart reads it, so every organisation has one figure
  // that is purely the trackers' (operator, 3 Dec 2026).
  const dayAgg = new Map();
  for (const u of units) {
    const ids = u.vehicles.map((v) => (typeof v === 'string' ? v : v.vehicleId));
    const v = vById.get(ids[0]) ?? (typeof u.vehicles[0] === 'object' ? u.vehicles[0] : {});
    const ref = machOf.get(ids[0]);
    const own = unitRef(v.name ?? u.plate);
    const r = (ref ? reg.get(normUnit(ref)) : null) ?? reg.get(normUnit(own));
    const key = ref ? normUnit(ref) : normUnit(own);
    const dep = planDept.get(key)?.top() ?? pumpDept.get(key)?.top() ?? '';
    const category = r?.category ?? v.machineName ?? null;
    // engine hours, idle and km: the unit's tracker with the most km, as the monthly report picks it
    let best = null;
    for (const id of ids) {
      const rec = getOf(usage, id);
      if (!rec) continue;
      const km = sum(entries(rec.days), ([, d]) => d.km);
      if (best == null || km > best[0]) best = [km, rec];
    }
    const days = entries(best?.[1]?.days);
    for (const [day, d] of days) {
      let a = dayAgg.get(day);
      if (!a) dayAgg.set(day, a = { units: 0, engineH: 0, km: 0 });
      if ((d.engineOnMin ?? 0) > 0) a.units += 1;
      a.engineH += (d.engineOnMin ?? 0) / 60;
      a.km += d.km ?? 0;
    }
    info.set(u.key, {
      plate: u.plate, vehicles: ids, ref: ref ?? own, dept: deptName(dep), group: equipmentGroup(category, v.name ?? u.plate),
      engineH: sum(days, ([, d]) => d.engineOnMin) / 60, idleH: sum(days, ([, d]) => d.idleMin) / 60,
      km: sum(days, ([, d]) => d.km), readings: sum(days, ([, d]) => d.readings),
    });
  }
  const unitOf = new Map();
  for (const [k, i] of info) for (const id of i.vehicles) unitOf.set(id, k);

  // ── Breaches: (unit, type, ms)
  const inMonth = (t) => t >= period.from && t < period.to;
  const ev = [];
  for (const [vid, list] of entries(overspeeds)) {
    for (const e of list ?? []) { const t = isoMs(e.startedAt); if (inMonth(t) && unitOf.has(vid)) ev.push([unitOf.get(vid), 'Speeding', t]); }
  }
  for (const e of harsh?.events ?? []) {
    const t = isoMs(e.ts);
    const typ = HARSH_TYPE[e.alertType];
    if (typ && inMonth(t) && unitOf.has(e.vehicleId)) ev.push([unitOf.get(e.vehicleId), typ, t]);
  }
  const adas = counter();
  let eyesClosing = 0;
  for (const a of cam?.alarms ?? []) {
    const t = a.occurredMs;
    if (!inMonth(t) || !unitOf.has(a.vehicleId)) continue;
    if (Number(a.code) === CAM_EYES_CLOSING) { eyesClosing += 1; continue; }
    const typ = CAM_TYPE[a.code];
    if (typ) ev.push([unitOf.get(a.vehicleId), typ, t]);
    else adas.add(a.label);
  }
  let logged = 0;
  const byType = counter();
  for (const e of ev) byType.add(e[1]);
  const camUnits = new Set((cam?.alarms ?? []).filter((a) => unitOf.has(a.vehicleId)).map((a) => unitOf.get(a.vehicleId)));
  const per = new Map();
  for (const [k, typ] of ev) counterOf(per, k).add(typ);
  const rows = [...per].map(([k, c]) => {
    const i = info.get(k);
    const total = c.total();
    return {
      plate: i.plate, ref: i.ref, group: i.group, dept: i.dept, engineH: r1(i.engineH), km: Math.round(i.km),
      speed: c.get('Speeding') ?? 0, harsh: (c.get('Harsh acceleration') ?? 0) + (c.get('Harsh braking') ?? 0) + (c.get('Harsh cornering') ?? 0),
      belt: c.get('No seat belt') ?? 0, phone: c.get('Phone use') ?? 0, smoking: c.get('Smoking') ?? 0,
      total, high: sum([...c].filter(([t]) => HIGH.has(t)), ([, n]) => n), per100h: i.engineH >= 20 ? r1((total / i.engineH) * 100) : null,
    };
  });
  const breaches = {
    total: ev.length, high: ev.filter((e) => HIGH.has(e[1])).length, byType: byType.common(), units: new Set(ev.map((e) => e[0])).size,
    camFrom: cam && Number.isFinite(cam.reach) ? fleetDay(Math.max(cam.reach, period.from)) : null, cameras: cam?.cameras ?? 0, camUnits: camUnits.size,
    notCounted: adas.common(), eyesClosing, logged,
    harshMTR: ev.filter(([k, typ]) => typ.startsWith('Harsh') && /^MTR/.test(String(info.get(k).ref).toUpperCase())).length,
    top: sortBy(rows, (r) => [-r.high, -r.total]).slice(0, 10),
    topTotal: sortBy(rows, (r) => [-r.total]).slice(0, 10),
    unitsWith: rows.length,
  };
  // by department and type: breaches per 100 engine hours over every unit in it (50 h or more)
  for (const keyname of ['dept', 'group']) {
    const agg = new Map();
    for (const [k, i] of info) {
      let a = agg.get(i[keyname]);
      if (!a) agg.set(i[keyname], a = { units: 0, engineH: 0, total: 0, high: 0 });
      a.units += 1; a.engineH += i.engineH;
      const c = per.get(k);
      if (c) { a.total += c.total(); a.high += sum([...c].filter(([t]) => HIGH.has(t)), ([, n]) => n); }
    }
    breaches[keyname === 'dept' ? 'byDept' : 'byGroup'] = sortBy([...agg].map(([label, a]) => ({
      label, ...a, engineH: r1(a.engineH), per100h: a.engineH >= 50 ? r2((a.total / a.engineH) * 100) : null,
    })), (r) => [-(r.per100h ?? 0)]);
  }
  // The units under no department (no plan line or pump fill in the month) by type, with their breaches, most
  // first: the department chart leaves them out and says so (user, 3 Dec 2026: 371 of their 506 on light vehicles)
  const noDept = new Map();
  for (const [k, i] of info) {
    if (i.dept !== deptName('')) continue;
    const x = noDept.get(i.group) ?? { group: i.group, units: 0, total: 0 };
    x.units += 1; x.total += per.get(k)?.total() ?? 0;
    noDept.set(i.group, x);
  }
  breaches.noDeptGroups = sortBy([...noDept.values()], (x) => [-x.total, -x.units]);

  // ── Operators on the plan: events inside their machine's planned window
  const keptBy = new Map(kept.map((k) => [k.lineId, k]));
  const win = new Map();
  for (const l of lines) {
    const k = keptBy.get(l.lineId);
    if (!k || !k.windowStart || !k.vehicleId) continue;
    const op = String((l.operators?.length ? l.operators : [l.operator])[0] ?? '').trim();
    if (!win.has(k.vehicleId)) win.set(k.vehicleId, []);
    win.get(k.vehicleId).push([isoMs(k.windowStart), isoMs(k.windowEnd), op, l, k]);
  }
  const opEv = new Map();
  const opHours = new Map();
  const opMach = new Map();
  const opDept = new Map();
  const seenW = new Set();
  for (const [vid, ws] of win) {
    for (const [s, e, op, l, k] of ws) {
      if (!op) continue;
      const wk = `${vid}|${s}|${e}|${op}`;
      if (seenW.has(wk)) continue;
      seenW.add(wk);
      opHours.set(op, (opHours.get(op) ?? 0) + Math.max(k.hours ?? 0, 0));
      counterOf(opMach, op).add(l.machine);
      counterOf(opDept, op).add(deptName(dkey(l.department)));
    }
  }
  let attributed = 0;
  for (const [uk, typ, t] of ev) {
    if (t == null) continue;
    let found = false;
    for (const vid of info.get(uk).vehicles) {
      for (const [s, e, op] of win.get(vid) ?? []) {
        if (s <= t && t < e && op) { counterOf(opEv, op).add(typ); attributed += 1; found = true; break; }
      }
      if (found) break;
    }
  }
  const ops = [...opHours].map(([name, h]) => {
    const c = opEv.get(name) ?? counter();
    const total = c.total();
    return {
      name, hours: r1(h), machine: opMach.get(name).top(), dept: opDept.get(name).top(),
      speed: c.get('Speeding') ?? 0, harsh: (c.get('Harsh acceleration') ?? 0) + (c.get('Harsh braking') ?? 0), belt: c.get('No seat belt') ?? 0,
      phone: c.get('Phone use') ?? 0, total, per100h: h > 0 ? r1((total / h) * 100) : null,
    };
  });
  const elig = ops.filter((o) => o.hours >= 50);
  const operators = {
    onPlans: ops.length, eligible: elig.length, attributed, events: ev.length, withNone: elig.filter((o) => o.total === 0).length,
    worst: sortBy(elig.filter((o) => o.total > 0), (o) => [-o.per100h, -o.total]).slice(0, 5),
    best: sortBy(elig.filter((o) => o.total === 0), (o) => [-o.hours]).slice(0, 5),
  };

  // ── Use by machine type: planned, tracked and run hours; burn on judged shifts
  const groupOf = new Map(lines.map((l) => [normRef(l.machine), equipmentGroup(reg.get(normUnit(l.machine))?.category ?? l.machineName, l.machine)]));
  const windows = new Map();
  for (const l of lines) {
    const k = keptBy.get(l.lineId);
    if (!((l.plannedHours ?? 0) > 0) || !tracked.has(normRef(l.machine)) || !k || !k.windowStart || k.hours == null) continue;
    const wk = `${normRef(l.machine)}|${k.windowStart}|${k.windowEnd}`;
    if (windows.has(wk)) continue;
    const len = (isoMs(k.windowEnd) - isoMs(k.windowStart)) / 3_600_000;
    windows.set(wk, { k: normRef(l.machine), g: groupOf.get(normRef(l.machine)), planned: len, run: Math.min(Math.max(k.hours, 0), len), ran: shiftRan(k, !standing?.has(normRef(l.machine))) });
  }
  const G = new Map();
  const gOf = (name) => { let g = G.get(name); if (!g) G.set(name, g = { machinesPlanned: new Set(), plannedH: 0, lines: 0, untrackedH: 0, trackedH: 0, runH: 0, windows: 0, ranWindows: 0, units: 0, engineH: 0, idleH: 0 }); return g; };
  for (const l of lines) {
    const g = gOf(groupOf.get(normRef(l.machine)));
    g.machinesPlanned.add(normRef(l.machine));
    g.plannedH += l.plannedHours ?? 0;
    g.lines += 1;
    if (!tracked.has(normRef(l.machine))) g.untrackedH += l.plannedHours ?? 0;
  }
  for (const w of windows.values()) { const g = gOf(w.g); g.trackedH += w.planned; g.runH += w.run; g.windows += 1; g.ranWindows += w.ran ? 1 : 0; }
  for (const i of info.values()) { const g = gOf(i.group); g.units += 1; g.engineH += i.engineH; g.idleH += i.idleH; }
  // every type the register rates by the hour has a row, planned or not
  for (const m of regList) if (m.rate && m.basis === 'HOUR') gOf(equipmentGroup(m.category, m.reference));
  // What FactorySuite says of each type's planned machines (user, 3 Dec 2026: "lets validate this data across
  // factorysuite"): those planned after the day its register marked them down, those that drew no fuel and
  // barely ran, and those that drew plenty while their tracker logged nothing. The register's status is the one at
  // the read: a machine repaired since shows no down day.
  const planFrom = lines.reduce((a, l) => (a == null || l.day < a ? l.day : a), null);
  const planTo = lines.reduce((a, l) => (a == null || l.day > a ? l.day : a), null);
  const vidOf = new Map((fuel?.machines ?? []).filter((m) => m.vehicleId).map((m) => [normRef(m.reference), m.vehicleId]));
  const engineOf = (k) => {
    const rec = getOf(usage, vidOf.get(k));
    return rec ? sum(entries(rec.days).filter(([d]) => d >= planFrom && d <= planTo), ([, d]) => d.engineOnMin ?? 0) / 60 : null;
  };
  const fuelOf = new Map();
  for (const f of fills) fuelOf.set(normRef(f.machine), (fuelOf.get(normRef(f.machine)) ?? 0) + f.litres);
  const mach = new Map();
  for (const l of lines) {
    const k = normRef(l.machine);
    let m = mach.get(k);
    if (!m) {
      const r = reg.get(normUnit(l.machine));
      const since = r && DOWN_STATUS.has(String(r.status ?? '').toUpperCase()) && r.downSince ? String(r.downSince).slice(0, 10) : null;
      mach.set(k, m = { key: k, machine: String(l.machine).trim(), group: groupOf.get(k), plannedH: 0, downH: 0, since });
    }
    m.plannedH += l.plannedHours ?? 0;
    // a plan for the day it went down was made before; the days after are the plans it stayed on
    if (m.since && l.day > m.since) m.downH += l.plannedHours ?? 0;
  }
  const fsOf = (name) => {
    const ms = [...mach.values()].filter((m) => m.group === name);
    const down = sortBy(ms.filter((m) => m.downH > 0), (m) => [-m.downH]);
    const idle = ms.filter((m) => !(m.downH > 0) && tracked.has(m.key) && !(fuelOf.get(m.key) > 0) && (engineOf(m.key) ?? Infinity) < IDLE_ENGINE_H);
    const gap = sortBy(ms.filter((m) => tracked.has(m.key) && (fuelOf.get(m.key) ?? 0) >= GAP_LITRES && (engineOf(m.key) ?? Infinity) < 1), (m) => [-fuelOf.get(m.key)]);
    return {
      downPlanned: down.map((m) => ({ machine: m.machine, since: m.since, plannedH: r1(m.downH) })),
      idle: { machines: idle.length, plannedH: r1(sum(idle, (m) => m.plannedH)), names: idle.map((m) => m.machine) },
      trackerGap: gap.map((m) => ({ machine: m.machine, litres: r1(fuelOf.get(m.key)) })),
    };
  };
  const pg = new Map((review?.groups ?? []).map((g) => [g.group, g]));
  const pu = new Map();
  for (const u of review?.units ?? []) {
    if (u.judgedOn !== 'shifts') continue;
    let x = pu.get(u.group);
    if (!x) pu.set(u.group, x = { consumedL: 0, standardL: 0, hours: 0, judged: 0, over: 0 });
    x.consumedL += u.consumedL ?? 0; x.standardL += u.shiftStandardL ?? 0; x.hours += u.shiftHours ?? 0; x.judged += 1;
    x.over += ['over', 'slightly-over'].includes(u.status) ? 1 : 0;
  }
  const groups = sortBy([...G].map(([name, g]) => {
    const p = pg.get(name) ?? {};
    const x = pu.get(name);
    return {
      group: name, units: g.units, machinesPlanned: g.machinesPlanned.size, lines: g.lines, plannedH: r1(g.plannedH), untrackedH: r1(g.untrackedH),
      trackedH: r1(g.trackedH), runH: r1(g.runH), runShare: g.trackedH ? g.runH / g.trackedH : null, windows: g.windows, ranWindows: g.ranWindows,
      engineH: r1(g.engineH), idleH: r1(g.idleH), shiftConsumedL: r1(x?.consumedL ?? 0), shiftStandardL: r1(x?.standardL ?? 0), shiftHours: r1(x?.hours ?? 0),
      actualRate: x?.hours ? x.consumedL / x.hours : null, vsStd: x?.standardL ? x.consumedL / x.standardL - 1 : null,
      litres: p.litres ?? null, excessL: p.excessL ?? null, assessed: p.assessed ?? null, reviewUnits: p.units ?? null, medianRatio: p.ratio ?? null,
      ...fsOf(name),
    };
  }), (r) => [-(r.plannedH ?? 0)]);
  // ── Fuel by machine: each hour-rated machine on the plans, its shifts, the hours it worked of those planned, the
  // fuel issued to it split into work and idle by its tracker's idle share, and its burn in L/h against its register
  // rate (user, 18 Dec 2026, sketch: Machine · Shifts · Work hrs · Issued · Consumed: Work, Idle · L/h · Std · Above
  // std; "we do not include L/KM"). L/h is the fuel issued over the hours worked on its planned shifts; idle is the
  // share of its engine hours outside them.
  const monthFrom = fleetDay(period.from);
  const monthTo = fleetDay(period.to - 1);
  const hourRated = (m) => m && m.rate > 0 && /^HOUR/i.test(String(m.basis ?? ''));
  const perMach = new Map();
  for (const l of lines) {
    if (!((l.plannedHours ?? 0) > 0)) continue;
    const k = normRef(l.machine);
    const r = reg.get(normUnit(l.machine));
    let m = perMach.get(k);
    if (!m) perMach.set(k, m = { machine: String(l.machine).trim(), group: groupOf.get(k), rate: hourRated(r) ? r.rate : null, km: Boolean(r?.rate) && !hourRated(r), shifts: new Set(), plannedH: 0, workedH: 0 });
    const kk = keptBy.get(l.lineId);
    m.shifts.add(kk?.windowStart ? `${kk.windowStart}|${kk.windowEnd}` : `${l.day}|${l.lineId}`);
    m.plannedH += l.plannedHours;
  }
  for (const w of windows.values()) { const m = perMach.get(w.k); if (m) m.workedH += w.run; }
  // The engine's hours in the month, on the tracker; the hours past those worked on planned shifts are idle (user,
  // 18 Dec 2026). Not the tracker's idle minutes: those count the engine on while not moving, and an excavator digs
  // standing still (EX-17 read 99% idle in November).
  const engineHOf = (k) => {
    const rec = getOf(usage, vidOf.get(k));
    if (!rec) return null;
    return sum(entries(rec.days).filter(([d]) => d >= monthFrom && d <= monthTo), ([, d]) => d.engineOnMin ?? 0) / 60;
  };
  // A machine whose tracker logged under a quarter of its planned hours has its L/h off its own hour meter, the
  // month end less start, against the fills after the first (user, 28 Dec 2026: DG-12 read 6 of 254 h, 1,619 L/h;
  // its meter gives 117 h); with fewer than 5 readings, no L/h
  const fillsBy = new Map();
  for (const f of fills ?? []) { const k = normRef(f.machine); if (!fillsBy.has(k)) fillsBy.set(k, []); fillsBy.get(k).push(f); }
  const meterOf = (k) => {
    const fs = sortBy((fillsBy.get(k) ?? []), (f) => [f.startedAt ?? f.day]);
    const read = fs.map((f, i) => [i, f.meter == null ? NaN : Number(f.meter)]).filter(([, v]) => Number.isFinite(v));
    if (read.length < 5) return null;
    const [i0, v0] = read[0]; const [i1, v1] = read[read.length - 1];
    const h = v1 - v0;
    return h > 0 ? { h, litres: sum(fs.slice(i0 + 1, i1 + 1), (f) => f.litres ?? 0) } : null;
  };
  const machinesFuel = { rows: [], kmRated: 0, unrated: 0, untracked: 0 };
  for (const [k, m] of perMach) {
    if (m.km) { machinesFuel.kmRated += 1; continue; }
    if (!m.rate) { machinesFuel.unrated += 1; continue; }
    if (!tracked.has(k)) { machinesFuel.untracked += 1; continue; }
    const issuedL = Math.round(fuelOf.get(k) ?? 0);
    const engineH = engineHOf(k);
    const share = engineH > 0 ? Math.min(Math.max(1 - m.workedH / engineH, 0), 1) : null;
    const idleL = share != null ? Math.round(issuedL * share) : null;
    const silent = m.plannedH > 0 && m.workedH < 0.25 * m.plannedH && issuedL > 0;
    const meter = silent ? meterOf(k) : null;
    // no fuel issued in the month: no L/h to set against the rate, and none in the total (user, 18 Dec 2026)
    const [lphL, lphH] = meter ? [meter.litres, meter.h] : silent ? [0, 0] : [issuedL, m.workedH];
    const lph = lphH > 0 && lphL > 0 ? lphL / lphH : null;
    machinesFuel.rows.push({
      machine: m.machine, group: m.group, shifts: m.shifts.size, plannedH: r1(m.plannedH), workedH: r1(m.workedH),
      issuedL, workL: idleL != null && !silent ? issuedL - idleL : null, idleL: silent ? null : idleL, engineH: engineH != null ? r1(engineH) : null, lph, std: m.rate,
      diff: lph != null ? lph - m.rate : null, hoursFrom: meter ? 'meter' : silent ? 'none' : 'tracker', meterH: meter ? r1(meter.h) : null, lphL, lphH,
    });
  }
  machinesFuel.rows = sortBy(machinesFuel.rows, (r) => [-r.issuedL, r.machine]);
  const all = [...info.values()];
  const byDay = sortBy([...dayAgg].filter(([day]) => day >= fleetDay(period.from) && day <= fleetDay(period.to - 1)), ([day]) => [day])
    .map(([day, a]) => ({ day, units: a.units, engineH: r1(a.engineH), km: Math.round(a.km) }));
  const worked = all.filter((i) => i.engineH >= 1);
  const fleet = {
    units: all.length, engineH: r1(sum(all, (i) => i.engineH)), idleH: r1(sum(all, (i) => i.idleH)),
    km: Math.round(sum(all, (i) => i.km)), noData: all.filter((i) => i.readings === 0).length,
    // Worked at all this month: an hour or more on its own tracker. Units that only idled, or that
    // logged minutes, are not "active" — the figure is meant to answer "how much of the fleet earned".
    active: worked.length,
    activeShare: all.length ? worked.length / all.length : null,
    // Hours a day across the units that ran, and the busiest day: the summary's one-line shape of the month
    byDay,
    peakDay: byDay.length ? byDay.reduce((b, d) => (d.units > b.units ? d : b), byDay[0]) : null,
    // What share of the hours the engines ran was spent idling (idle is counted inside engine-on)
    idleShare: sum(all, (i) => i.engineH) > 0 ? sum(all, (i) => i.idleH) / sum(all, (i) => i.engineH) : null,
  };
  return { breaches, operators, groups, fleet, machinesFuel };
}

// ── Weighbridge: what the scales actually weighed (the organisations that have them) ──────────

/**
 * The month's weighed loads, from the weighbridge tickets the Drivers page already reads
 * (api/weighbridgeTonnage loadTickets → lib/weighbridgeTonnage ticketLoad). Only some
 * organisations have scales, and only some users the right to read them, so this is null
 * whenever there is nothing to show and the summary simply leaves the tonnage out.
 *
 * A load is credited to the fleet day of its gross weighing, the same instant ticketLoad
 * picks, so a ticket opened before midnight and weighed after it counts once, on one day.
 */
export function weighbridgeFigures(tickets, firstDay, lastDay) {
  const loads = [];
  for (const t of tickets ?? []) {
    const l = ticketLoad(t);
    if (!l) continue;
    const day = fleetDay(l.at);
    if (day < firstDay || day > lastDay) continue;
    loads.push({ ...l, day });
  }
  if (!loads.length) return null;
  const byDayMap = new Map();
  const centres = new Map();
  for (const l of loads) {
    let d = byDayMap.get(l.day);
    if (!d) byDayMap.set(l.day, d = { loads: 0, kg: 0 });
    d.loads += 1; d.kg += l.kg;
    const where = l.where ?? 'Not recorded';
    let c = centres.get(where);
    if (!c) centres.set(where, c = { loads: 0, kg: 0 });
    c.loads += 1; c.kg += l.kg;
  }
  const byDay = sortBy([...byDayMap], ([day]) => [day]).map(([day, d]) => ({ day, loads: d.loads, tonnes: r1(d.kg / 1000) }));
  const kg = sum(loads, (l) => l.kg);
  return {
    loads: loads.length,
    tonnes: r1(kg / 1000),
    // The average load, in tonnes: a scale reading that tells management whether trucks run full
    avgTonnes: r1(kg / 1000 / loads.length),
    units: new Set(loads.map((l) => l.plate).filter(Boolean)).size,
    toMill: loads.filter((l) => l.toMill).length,
    days: byDay.length,
    byDay,
    peakDay: byDay.reduce((b, d) => (d.tonnes > b.tonnes ? d : b), byDay[0]),
    centres: sortBy([...centres].map(([label, c]) => ({ label, loads: c.loads, tonnes: r1(c.kg / 1000) })), (r) => [-r.tonnes]),
    from: byDay[0].day,
    to: byDay[byDay.length - 1].day,
  };
}

/** The units with the most no-seatbelt alerts, as the monthly report ranks them. */
function seatbeltTop(conduct) {
  return sortBy((conduct ?? []).filter((r) => r.seatbelt > 0), (r) => [-r.seatbelt]).slice(0, 5)
    .map((r) => ({ plate: r.unit?.plate ?? '', alerts: r.seatbelt }));
}

// ── Shift fills as the pumps record them now ────────────────────────────────

const PUMP_OFFSET = '+03:00';
const DAY_MS = 86_400_000;
const eatDayOf = (t) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 10);
/** A pump time, FactorySuite's offsetless EAT wall clock, as ms; null when unreadable. */
function pumpMs(s) {
  if (!s) return null;
  const v = String(s).trim().replace(' ', 'T');
  const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v}${PUMP_OFFSET}`);
  return Number.isNaN(t) ? null : t;
}
/** fleet-server shift-fuel placeFuelling: the window running at `t`, else the day's next, else the day's last started. */
function placeFill(spans, t) {
  const day = eatDayOf(t);
  let running = -1;
  for (let i = 0; i < spans.length; i++) if (spans[i].from <= t && t < spans[i].to) running = i;
  if (running >= 0) return running;
  const next = spans.findIndex((s) => s.from > t && s.from - t < DAY_MS && eatDayOf(s.from) === day);
  if (next >= 0) return next;
  for (let i = spans.length - 1; i >= 0; i--) if (spans[i].from <= t && eatDayOf(spans[i].from) === day) return i;
  return -1;
}

/** A kept shift's fills the server marked in or out of its fuel used, and the litres that were in. */
function keptFills(k) {
  const marks = (k.fuellings ?? []).filter((f) => typeof f.counted === 'boolean');
  const out = marks.reduce((t, f) => t + (f.counted ? 0 : f.litres ?? 0), 0);
  return { marked: marks.length > 0 || k.fuellings?.length === 0, counted: new Map(marks.map((f) => [String(f.issueId), f.counted])), countedL: (k.issuedL ?? 0) - out };
}

/**
 * Each kept window's fuel used with its fills as the pumps record them now: window key → litres.
 * A shift keeps the litres its fills read when it settled, and a fill FactorySuite corrects later
 * stays wrong in it (28 Dec 2026: GR-04's 2 Dec fill kept as 10,010 L, corrected to 100 L, so the
 * shift read 9,934 L used and Roads' Fuel used read above its issued). The fills are placed as the
 * server places them; a window is left as kept when it overlaps another of the machine's (the
 * placement is not certain there), when it runs outside `fills`' days, or when a fill on its days has
 * no start time. Only windows whose litres change are in the map.
 *
 * Only the fills between the shift's start and end tank readings are part of its fuel used (31 Dec 2026: CTR-03's
 * 800 L pumped after its shift had ended read as burned in it). The server marks each fill it kept (`counted`); one it
 * did not keep counts when it went in during the shift. A shift kept before the marks counted every fill.
 */
export function refreshedUse(kept, fills, firstDay, lastDay) {
  const out = new Map();
  const from = pumpMs(`${firstDay}T00:00:00`);
  const to = pumpMs(`${lastDay}T00:00:00`) + DAY_MS;
  const byMachine = new Map();
  for (const k of kept ?? []) {
    if (!k.windowStart || !k.windowEnd) continue;
    const m = normRef(k.machine);
    const key = `${m}|${k.windowStart}|${k.windowEnd}`;
    let w = byMachine.get(m);
    if (!w) byMachine.set(m, w = new Map());
    if (!w.has(key)) w.set(key, { key, from: Date.parse(k.windowStart), to: Date.parse(k.windowEnd), issuedL: k.issuedL, consumedL: k.consumedL, now: 0, open: [], ...keptFills(k) });
  }
  const fillsOf = new Map();
  for (const f of fills ?? []) {
    const m = normRef(f.machine);
    if (byMachine.has(m)) fillsOf.set(m, [...(fillsOf.get(m) ?? []), f]);
  }
  for (const [m, w] of byMachine) {
    const spans = [...w.values()].sort((a, b) => a.from - b.from);
    const days = new Set();
    for (const f of fillsOf.get(m) ?? []) {
      const t = pumpMs(f.startedAt);
      if (t == null) { days.add(f.day); continue; }
      const n = placeFill(spans, t);
      if (n < 0) continue;
      const s = spans[n];
      const inUse = s.counted.get(String(f.id)) ?? (!s.marked || (s.from <= t && t < s.to));
      if (inUse) s.now += Number(f.litres) || 0;
    }
    spans.forEach((s, i) => {
      if (s.consumedL == null || s.issuedL == null) return;
      if (Math.abs(s.now - s.countedL) < 0.5) return;
      if (s.from < from || s.to > to) return;
      if ((i > 0 && spans[i - 1].to > s.from) || (i < spans.length - 1 && spans[i + 1].from < s.to)) return;
      if (days.has(eatDayOf(s.from)) || days.has(eatDayOf(s.to - 1))) return;
      const used = s.consumedL - s.countedL + s.now;
      out.set(s.key, used < 0 ? null : r1(used));
    });
  }
  return out;
}

// ── The report ──────────────────────────────────────────────────────────────

/** The month's fleet days, first and last, as the report counts them: to date for the month running. */
export function monthDays(month, now = Date.now()) {
  const period = monthPeriod(month, now);
  return { period, firstDay: fleetDay(period.from), lastDay: fleetDay(period.to - 1) };
}

/**
 * The month's pump days, the first and last day with a fill in it: the days Fuel › Performance review
 * is read over, as the approved November build read it (15–30 Nov). Null when the month has no fill.
 */
export function pumpDays(ops, month, now = Date.now()) {
  const { firstDay, lastDay } = monthDays(month, now);
  let from = null;
  let to = null;
  for (const f of ops?.fills ?? []) {
    if (!(f.day >= firstDay && f.day <= lastDay)) continue;
    if (from == null || f.day < from) from = f.day;
    if (to == null || f.day > to) to = f.day;
  }
  return from ? { from, to } : null;
}

/**
 * @param {object} o
 * @param {string} o.month  "YYYY-MM"
 * @param {number} [o.now]
 * @param {object[]} o.vehicles  the organisation's vehicles (mapSnapshotVehicle)
 * @param {object[]} o.units  monthUnits(vehicles).units
 * @param {Map|object} o.usage  vehicleId → { days: { [day]: { km, engineOnMin, idleMin, readings } } } (loadUsage)
 * @param {Map|object} o.overspeeds  vehicleId → overspeed events (loadOverspeeds byVehicle)
 * @param {{ events: object[] }|null} o.harsh  harsh driving (loadConductPeriod)
 * @param {object|null} o.cam  the dashcams' alarms (loadConductPeriod)
 * @param {object[]} o.conduct  behaviourRows: each unit's no-seatbelt count
 * @param {object} o.fuel  planner/factory-fuel: plan lines and the register
 * @param {{ shifts: object[] }} o.kept  planner/factory-fuel/kept: each past line's window and hours run
 * @param {object|null} o.review  Fuel › Performance review over the month's pump days
 * @param {object} o.ops  planner/factory-ops: the vouchers, plan headers, output, field records, places
 * @param {{ opening: Map, closing: Map, running: boolean }|null} [o.tanks]  the tanks at the month's two ends (tankBalances)
 * @param {object[]|null} [o.outputLog]  the month's actual output from the daily output log (opsOutput readOutputLog entries); null without one
 * @param {string[]} [o.outputCleared]  plan lines whose output was emptied on the Daily Output page
 * @param {object[]|null} [o.weighbridge]  the month's weighbridge tickets (api/weighbridgeTonnage loadTickets); null without scales or rights
 */
export function buildOpsReport(o) {
  const { period, firstDay, lastDay } = monthDays(o.month, o.now ?? Date.now());
  // Each fill with the location it records: the Fuel page's read carries it as the issue's `pump` (the voucher's
  // own read does not), matched on the issue's id
  const locationOf = new Map((o.fuel?.issues ?? []).map((i) => [String(i.id), i.pump]));
  // and the tank FactorySuite says it came from, which names its fuel point (user, 30 Dec 2026)
  const tankOf = new Map((o.fuel?.issues ?? []).map((i) => [String(i.id), i.tank ?? null]));
  const fills = (o.ops?.fills ?? []).filter((f) => f.day >= firstDay && f.day <= lastDay)
    .map((f) => ({ ...f, location: f.location ?? locationOf.get(String(f.id)) ?? null, tank: f.tank ?? tankOf.get(String(f.id)) ?? null }));
  const workFills = fills.filter((f) => !isControlRoomDept(f.department));
  const lines = (o.fuel?.lines ?? []).filter((l) => l.day >= firstDay && l.day <= lastDay && String(l.planStatus ?? '').toUpperCase() === 'APPROVED' && !isControlRoomDept(l.department));
  const kept = o.kept?.shifts ?? [];
  const fuel = fuelFigures(fills, lastDay, tankSizes(o.fuel, o.vehicles));
  // Actual burn by department, in place of the planned hours at register rates (user, 4 Dec 2026: "on the fuel by
  // department remove the Expected burn and add the actual burn computed"; picked the probe-measured burn): on each
  // approved planned shift from the first pump day, so it sits beside the litres issued, the fuel at its start − the
  // fuel at its end + the litres issued during it, as the Work Plans board's Consumed (fleet-server shift-fuel, kept
  // once the shift settles). A machine's window counts once however many lines share it, under the first line's
  // department; a shift with no probe reading at both ends adds nothing and is counted.
  const lineById = new Map(lines.map((l) => [l.lineId, l]));
  const burnAt = new Map();
  const burned = { litres: 0, shifts: 0, unmeasured: 0, from: fuel.from };
  const windowsSeen = new Set();
  // Each shift's fills as the pumps record them now, so a fill corrected after its shift settled counts as corrected
  const refreshed = refreshedUse(kept, o.ops?.fills, firstDay, lastDay);
  burned.refreshed = [];
  for (const k of kept) {
    const l = lineById.get(k.lineId);
    if (!l || (fuel.from && l.day < fuel.from)) continue;
    // A window by machine, start and end, as the review keeps them; a line with no window is its own shift (28 Dec
    // 2026: windowless lines folded into one per machine, under-counting the shifts without both readings)
    const win = k.windowStart ? `${normRef(k.machine)}|${k.windowStart}|${k.windowEnd}` : `line|${k.lineId}`;
    if (windowsSeen.has(win)) continue;
    windowsSeen.add(win);
    const usedL = refreshed.has(win) ? refreshed.get(win) : k.consumedL;
    if (refreshed.has(win)) burned.refreshed.push({ machine: k.machine, day: l.day, keptL: k.consumedL, usedL });
    if (usedL == null) { burned.unmeasured += 1; continue; }
    burned.shifts += 1;
    burned.litres += usedL;
    const dk = dkey(l.department);
    burnAt.set(dk, (burnAt.get(dk) ?? 0) + usedL);
  }
  burned.litres = r1(burned.litres);
  for (const d of fuel.byDept) d.burnedL = r1(burnAt.get(d.key) ?? 0);
  fuel.burned = burned;
  const trackedRefs = trackedRefsOf(o.fuel, o.units);
  const standard = standardFigures(o.review, fills, kept, fuel.days, trackedRefs);
  // Each machine's month in its tank, for the Fuel by machine tables: opening balance + the litres the pumps issued to it
  // − closing balance = what it used, on a measured shift or not (user, 31 Dec 2026)
  const balanceOf = tankBalances(o.tanks, o.fuel?.machines);
  const issuedTo = new Map();
  for (const f of fills) issuedTo.set(normRef(f.machine), (issuedTo.get(normRef(f.machine)) ?? 0) + (f.litres ?? 0));
  for (const t of Object.values(standard.machineShifts ?? {})) t.rows = t.rows.map((x) => ({ ...x, ...balanceOf(x.machine), issuedL: r1(issuedTo.get(normRef(x.machine)) ?? 0) }));
  // every approved plan line of the month, the control room's too: a machine on its own department's plan has a plan
  const allPlanLines = (o.fuel?.lines ?? []).filter((l) => l.day >= firstDay && l.day <= lastDay && String(l.planStatus ?? '').toUpperCase() === 'APPROVED');
  standard.breakdown = breakdownFigures(fills, allPlanLines, o.review, standard.chartedBy);
  delete standard.chartedBy;
  // Where the fuel to machines with no plan all month went, by type and department (Key findings, user, 29 Dec 2026):
  // the same fills as the breakdown's noPlanMonth, so the finding and page 8 rest on one count
  {
    const reg = new Map((o.ops?.register ?? []).map((m) => [normUnit(m.reference), m]));
    const planned = new Set(allPlanLines.map((l) => normRef(l.machine)).filter(Boolean));
    const types = new Map(); const depts = new Map(); let litres = 0;
    for (const f of fills) {
      if (planned.has(normRef(f.machine))) continue;
      const l = f.litres ?? 0; litres += l;
      const t = equipmentGroup(reg.get(normUnit(f.machine))?.category, f.machine);
      types.set(t, (types.get(t) ?? 0) + l);
      const d = deptName(dkey(f.department));
      depts.set(d, (depts.get(d) ?? 0) + l);
    }
    const top = (m) => [...m].sort((a, b) => b[1] - a[1]).map(([name, l]) => ({ name, litres: r1(l) }));
    standard.breakdown.unplanned = { litres: r1(litres), types: top(types), depts: top(depts) };
  }
  const points = pointFigures(fills);
  const plans = planFigures(o.ops, firstDay, lastDay);
  const standing = standingRefsOf(lines, o.ops?.register);
  const work = workFigures(lines, trackedRefs, kept, o.ops, { standing, fills: workFills });
  const tm = trackerFigures({ period, units: o.units ?? [], vehicles: o.vehicles, usage: o.usage, overspeeds: o.overspeeds, harsh: o.harsh, cam: o.cam, conduct: o.conduct, fuel: o.fuel, register: o.ops?.register, lines, kept, fills, review: o.review, tracked: trackedRefs, standing });
  return {
    v: 1,
    period: { key: period.key, label: period.label, complete: period.complete, firstDay, lastDay },
    /**
     * Whether this organisation fuels and plans in FactorySuite (operator,
     * 3 Dec 2026). Only Mufindi does. False means the pump vouchers, the work
     * plans and the kept shifts were never read, so the document LEAVES OUT
     * the sections built on them rather than printing empty headings — see
     * opsReportDoc, which renumbers the remaining sections.
     *
     * Taken from whether FactorySuite answered, not from the organisation's
     * code: a second factory would start working on its own.
     */
    factory: Boolean(o.ops),
    /**
     * The month's weighed loads, or null where the organisation has no scales or the user no
     * right to read them (operator, 3 Dec 2026: "for those that have weighbridges their data
     * should be included too"). The executive summary adds a tonnage figure when it is here.
     */
    weighbridge: weighbridgeFigures(o.weighbridge, firstDay, lastDay),
    fuel, standard, points, plans, work,
    // planned against actual output, where the month has an output log (user, 1 Jan 2027); null leaves the report as it was
    output: o.ops && o.outputLog?.length ? outputFigures(o.outputLog, (o.ops.outputLines ?? []).filter((l) => !isControlRoomDept(l.department)), firstDay, lastDay, o.outputCleared ?? []) : null,
    breaches: tm.breaches, operators: tm.operators, groups: tm.groups, fleet: tm.fleet, machinesFuel: tm.machinesFuel,
    seatbeltTop: seatbeltTop(o.conduct),
    field: o.ops?.field ?? null,
    places: o.ops?.places ?? [],
    roads: o.ops?.roads ?? [],
    capped: o.ops?.capped ?? [],
  };
}
