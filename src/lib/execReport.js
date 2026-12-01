/**
 * Monthly report 2: the executive monthly report (operator, 30 Nov 2026: "the reports should be
 * executive, meant for high people", at least five pages). Every figure on its six pages, from
 * each report's own rows, by the map's fleet groups.
 *
 * Three policy breaches, each on its own (operator, 30 Nov 2026): overspeeding, night driving
 * and no seatbelt; no single "policy breaches" total, and no harsh driving. No seatbelt is the
 * dashcams' and counts from the day their alarms reach (11 Nov 2026 for November), said where
 * it shows. Fuel lost only as confirmed theft;
 * fuel against target, last month and the operations figures as blanks until their server
 * steps (a block with no whole month of data keeps its place and says why).
 *
 * Pure: no React, no network.
 */

import { fleetTypeLabel } from './vehicleMap';
import { overspeedRows, fleetDay } from './fleetReports';
import { sectionOf } from './offlineReport';
import { tripsOf } from './tankerTrips';
import { monthPeriod, monthWeeks, weekOf, monthUnits, unitFinder, unitFigures, per1000, drainKind, drainLitres, MOVED_KM } from './monthlyReport';

const sum = (list, f) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);

/** A fill counts unless the verifier refused it (lib/fuelFilledReport counts). */
const fillCounts = (f) => f?.verdict == null || f.verdict === 'REFILL' || f.verdict === 'PENDING';
/** Two rows of one fill within this of each other are one fill (lib/fuelFilledReport SAME_FILL_MS). */
const SAME_FILL_MS = 2 * 60_000;

/** Each unit's fuel filled over the month, litres: Wialon's figure per fill, a fill counted once. */
export function filledByUnit(fills, find, period) {
  const per = new Map();
  const byVehicle = new Map();
  for (const f of fills ?? []) {
    const at = Date.parse(f.filledAt);
    if (!fillCounts(f) || !(at >= period.from && at < period.to)) continue;
    if (!byVehicle.has(f.vehicleId)) byVehicle.set(f.vehicleId, []);
    byVehicle.get(f.vehicleId).push({ at, litres: (Number(f.filledMl) || 0) / 1000 });
  }
  for (const [vehicleId, list] of byVehicle) {
    const u = find({ vehicleId });
    if (!u) continue;
    list.sort((a, b) => a.at - b.at);
    let last = null;
    let litres = 0;
    for (const x of list) {
      if (last && x.at - last.at <= SAME_FILL_MS) { if (x.litres > last.litres) { litres += x.litres - last.litres; last.litres = x.litres; } continue; }
      litres += x.litres;
      last = { ...x };
    }
    per.set(u.key, (per.get(u.key) ?? 0) + litres);
  }
  return per;
}

/** The month's fuel filled by week (0–3), litres, a fill counted once as filledByUnit counts it. */
export function filledByWeek(fills, period) {
  const out = [0, 0, 0, 0];
  const byVehicle = new Map();
  for (const f of fills ?? []) {
    const at = Date.parse(f.filledAt);
    if (!fillCounts(f) || !(at >= period.from && at < period.to)) continue;
    if (!byVehicle.has(f.vehicleId)) byVehicle.set(f.vehicleId, []);
    byVehicle.get(f.vehicleId).push({ at, litres: (Number(f.filledMl) || 0) / 1000 });
  }
  for (const list of byVehicle.values()) {
    list.sort((a, b) => a.at - b.at);
    let last = null;
    for (const x of list) {
      if (last && x.at - last.at <= SAME_FILL_MS) { if (x.litres > last.litres) { out[weekOf(last.at)] += x.litres - last.litres; last.litres = x.litres; } continue; }
      out[weekOf(x.at)] += x.litres;
      last = { ...x };
    }
  }
  return out;
}

/** The last fleet day in the month the unit moved, or null. */
const lastMovedDay = (r) => Object.entries(r.kmDays).filter(([, km]) => km >= MOVED_KM).map(([d]) => d).sort().pop() ?? null;

/**
 * @param {object} o
 * @param {string} o.month  "YYYY-MM"
 * @param {object[]} o.vehicles  the organisation's live units (map shape)
 * @param {Map} o.usage  api/fleetReports loadUsage
 * @param {Map} o.overspeeds  loadOverspeeds byVehicle
 * @param {object[]} o.conduct  behaviourRows over the month
 * @param {{ from: number }|null} o.dashcam  from when the dashcams' alarms cover the month; null: no dashcams
 * @param {object[]} o.thefts  GET /fuel/thefts rows
 * @param {object[]|null} o.fills  GET /fuel/fillings rows, null where not read
 * @param {object[]} o.probes  probe-health rows (as they stand now)
 * @param {object[]|null} o.repairs  repair jobs, null where not read
 * @param {string|null} [o.tankerGroup]  the group whose trips depot → MORL count (Menengai's Tankers), from the usage's visits
 */
export function buildExecReport(o) {
  const period = monthPeriod(o.month, o.now);
  const weeks = monthWeeks(period);
  const { units, groups } = monthUnits(o.vehicles);
  const find = unitFinder(units);
  const conduct = o.conduct ?? [];
  // No seatbelt: the dashcams' alarms, from the day they reach in the month
  const beltFrom = o.dashcam && Number.isFinite(o.dashcam.from) && o.dashcam.from < period.to ? Math.max(period.from, o.dashcam.from) : null;
  const rows = unitFigures(period, units, { usage: o.usage, overspeeds: o.overspeeds, conduct, thefts: o.thefts, probes: o.probes });
  const filled = o.fills ? filledByUnit(o.fills, find, period) : null;
  const total = (f) => sum(rows, f);
  const inGroup = (kind) => rows.filter((r) => r.kind === kind);

  // ── Fleet use ────────────────────────────────────────────────────────────
  const km = total((r) => r.km);
  const worked = rows.filter((r) => r.moved);
  const unitDays = total((r) => r.movedDays);
  const asAt = period.to - 1;
  const silentRows = rows.filter((r) => r.lastAt == null || sectionOf(r.lastAt, asAt));
  const silentKeys = new Set(silentRows.map((r) => r.unit.key));
  const use = {
    units: rows.length, worked: worked.length, workedShare: rows.length ? worked.length / rows.length : null,
    km, kmPerWorkingDay: unitDays ? km / unitDays : null, workDays: unitDays, silent: silentRows.length,
    byGroup: groups.map((g) => {
      const mine = inGroup(g.kind);
      const k = sum(mine, (r) => r.km);
      const w = mine.filter((r) => r.moved);
      const ud = sum(mine, (r) => r.movedDays);
      return { kind: g.kind, label: g.label, units: mine.length, worked: w.length, share: mine.length ? w.length / mine.length : 0, km: k, kmPerWorkingDay: ud ? k / ud : null, workDays: ud, idle: mine.length - w.length };
    }),
    weeks: weeks.map((w, i) => ({ label: w.label, km: total((r) => r.kmWeek[i]), byGroup: Object.fromEntries(groups.map((g) => [g.kind, sum(inGroup(g.kind), (r) => r.kmWeek[i])])) })),
    // The fleet in three: worked, did not work with its tracker reporting, did not work with it silent
    glance: { worked: worked.length, idleReporting: rows.filter((r) => !r.moved && !silentKeys.has(r.unit.key)).length, idleSilent: rows.filter((r) => !r.moved && silentKeys.has(r.unit.key)).length },
    idle: rows.filter((r) => !r.moved)
      .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), lastMoved: lastMovedDay(r), silent: silentKeys.has(r.unit.key) }))
      .sort((a, b) => (a.lastMoved ?? '').localeCompare(b.lastMoved ?? '') || a.plate.localeCompare(b.plate, 'en', { numeric: true })),
    most: [...worked].sort((a, b) => b.km - a.km).slice(0, 5).map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), km: r.km })),
    least: [...worked].sort((a, b) => a.km - b.km).slice(0, 5).map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), km: r.km })),
  };

  // ── Safety ───────────────────────────────────────────────────────────────
  const over = total((r) => r.overspeed);
  const topRows = overspeedRows(units, o.overspeeds ?? new Map());
  const kindOf = new Map(rows.map((r) => [r.unit.key, r.kind]));
  const safety = {
    events: over, per1000: per1000(over, km), hours: total((r) => r.overSeconds) / 3600,
    units: rows.filter((r) => r.overspeed > 0).length,
    night: total((r) => r.night), nightUnits: rows.filter((r) => r.night > 0).length,
    seatbelt: beltFrom == null ? null : {
      total: total((r) => r.seatbelt), units: rows.filter((r) => r.seatbelt > 0).length,
      from: beltFrom, whole: beltFrom <= period.from,
      top: rows.filter((r) => r.seatbelt > 0).sort((a, b) => b.seatbelt - a.seatbelt).slice(0, 5)
        .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), alerts: r.seatbelt })),
    },
    byGroup: groups.map((g) => {
      const mine = inGroup(g.kind);
      const k = sum(mine, (r) => r.km);
      const e = sum(mine, (r) => r.overspeed);
      return { kind: g.kind, label: g.label, km: k, events: e, units: mine.filter((r) => r.overspeed > 0).length, hours: sum(mine, (r) => r.overSeconds) / 3600, per1000: per1000(e, k), night: sum(mine, (r) => r.night), seatbelt: beltFrom == null ? null : sum(mine, (r) => r.seatbelt) };
    }),
    weeks: weeks.map((w, i) => {
      const e = total((r) => r.overWeek[i]);
      return { label: w.label, events: e, per1000: per1000(e, total((r) => r.kmWeek[i])), night: total((r) => r.nightWeek[i]) };
    }),
    top: [...topRows].sort((a, b) => b.count - a.count || b.seconds - a.seconds).slice(0, 10).map((r) => ({
      plate: r.unit.plate, group: fleetTypeLabel(kindOf.get(r.unit.key)), driver: r.driver ?? null,
      events: r.count, hours: r.seconds / 3600, peakKmh: r.peakKmh, limitKmh: r.limitKmh,
    })),
  };

  // ── Fuel ─────────────────────────────────────────────────────────────────
  const cases = [];
  for (const t of o.thefts ?? []) {
    const at = Date.parse(t.beganAt);
    if (drainKind(t) !== 'confirmed' || !(at >= period.from && at < period.to)) continue;
    const u = find({ vehicleId: t.vehicleId, plate: t.vehicle?.registrationPlate ?? t.vehicle?.name });
    // The control room's own words on the case, and who confirmed it (FuelTheft.reviewNote, reviewedBy): the case's feedback
    const note = String(t.reviewNote ?? '').trim();
    const feedback = note ? `${t.reviewedBy?.fullName ? `Confirmed by ${t.reviewedBy.fullName}: ` : ''}${note}` : '';
    cases.push({ at, plate: u?.unit?.plate ?? u?.plate ?? t.vehicle?.registrationPlate ?? '', group: u ? fleetTypeLabel(kindOf.get(u.key)) : '', where: t.initialLocation ?? null, litres: drainLitres(t), feedback });
  }
  cases.sort((a, b) => a.at - b.at);
  const probeRows = rows.filter((r) => r.probe);
  const fuel = {
    theftL: sum(cases, (c) => c.litres), cases, theftUnits: rows.filter((r) => r.confirmedL > 0).length,
    theftByGroup: groups.map((g) => ({ kind: g.kind, label: g.label, value: sum(inGroup(g.kind), (r) => r.confirmedL) })),
    weeks: weeks.map((w, i) => ({ label: w.label, theftL: sum(cases.filter((c) => weekOf(c.at) === i), (c) => c.litres), filledL: o.fills ? filledByWeek(o.fills, period)[i] : null })),
    filled: filled ? { total: [...filled.values()].reduce((s, x) => s + x, 0), byGroup: groups.map((g) => ({ kind: g.kind, label: g.label, value: sum(inGroup(g.kind), (r) => filled.get(r.unit.key)) })) } : null,
    probes: {
      working: probeRows.filter((r) => r.probe === 'working').length,
      notReporting: probeRows.filter((r) => r.probe === 'notReporting').length,
      uncalibrated: probeRows.filter((r) => r.probe === 'uncalibrated').length,
      none: rows.length - probeRows.length,
    },
  };
  const fitted = probeRows.filter((r) => r.probe !== 'uncalibrated').length;
  fuel.probes.workingShare = fitted ? fuel.probes.working / fitted : null;

  // ── Monitoring health ────────────────────────────────────────────────────
  const repairs = o.repairs ? (() => {
    const inMonth = (iso) => { const t = Date.parse(iso); return t >= period.from && t < period.to; };
    return { raised: o.repairs.filter((r) => inMonth(r.createdAt)).length, closed: o.repairs.filter((r) => r.resolvedAt && inMonth(r.resolvedAt)).length };
  })() : null;
  const probeFaults = (o.probes ?? []).filter((p) => ['DIED', 'SILENT'].includes(p.fuelProbe?.state)).length;
  const monitoring = {
    reportingWeeks: weeks.map((w, i) => ({ label: w.label, share: rows.length ? rows.filter((r) => r.reportingWeek[i]).length / rows.length : null })),
    reportingAll: rows.length ? rows.filter((r) => r.reportingWeek.every(Boolean)).length / rows.length : null,
    silent: silentRows.map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), since: r.lastAt }))
      .sort((a, b) => (a.since ?? -Infinity) - (b.since ?? -Infinity)),
    probeFaults, repairs,
  };

  // The appendix: every unit on one line, by group (the filter's order), then plate
  const order = new Map(groups.map((g, i) => [g.kind, i]));
  const list = [...rows].sort((a, b) => order.get(a.kind) - order.get(b.kind) || a.unit.plate.localeCompare(b.unit.plate, 'en', { numeric: true }))
    .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), km: r.km, overspeed: r.overspeed, night: r.night, theftL: r.confirmedL, silent: silentKeys.has(r.unit.key) }));

  const rep = { period, weeks, groups, use, safety, fuel, monitoring, units: list, fillsRead: Boolean(filled) };
  rep.ops = o.tankerGroup ? tankerOps(units, o.usage, o.tankerGroup, period, weeks) : null;
  rep.machinery = o.plans ? machineryPlan(o.plans, rows, period, weeks) : null;
  rep.attention = attentionPoints(rep);
  rep.brief = briefPoints(rep);
  return rep;
}

// ── Month by month (operator, 30 Nov 2026: "a chart of line graphs showing if there is improvement";
// "we only start from 1st November") ──────────────────────────────────────────────────────────

/** The first month the trend reaches back to. */
export const TREND_FROM = '2026-11';
/** At most this many months on the trend, the latest last. */
export const TREND_MONTHS = 6;

/** A month's point on the trend, from its report as corrected. */
export function trendPoint(rep) {
  return {
    period: rep.period.key,
    label: rep.period.label.slice(0, 3),
    overspeeds: rep.safety.events,
    night: rep.safety.night,
    seatbelt: rep.safety.seatbelt?.total ?? null,
    theftL: rep.fuel.theftL,
  };
}

/**
 * The months for the trend: this report's month and the saved ones before it, from TREND_FROM,
 * one point a month (the newest draft of each), oldest first, at most TREND_MONTHS.
 */
export function trendMonths(current, saved) {
  const byMonth = new Map();
  for (const p of saved ?? []) if (p.period >= TREND_FROM && p.period < current.period && !byMonth.has(p.period)) byMonth.set(p.period, p);
  return [...[...byMonth.values()].sort((a, b) => a.period.localeCompare(b.period)), current].slice(-TREND_MONTHS);
}

// ── Tanker trips ────────────────────────────────────────────────────────────

/** The month's tanker trips, depot → MORL (lib/tankerTrips), from the visits the usage read kept. */
export function tankerOps(units, usage, group, period, weeks) {
  const tankers = units.filter((u) => fleetTypeLabel(u.kind) === group);
  const trips = [];
  for (const u of tankers) {
    const visits = u.vehicles.flatMap((v) => usage?.get(v.vehicleId)?.visits ?? []);
    for (const t of tripsOf(visits, period.from, period.to)) trips.push({ ...t, plate: u.plate });
  }
  trips.sort((a, b) => a.arrived - b.arrived);
  const avg = (list) => (list.length ? sum(list, (t) => t.hours) / list.length : null);
  const byWeek = weeks.map((w) => {
    const mine = trips.filter((t) => weekOf(t.arrived) === w.index);
    return { label: w.label, trips: mine.length, avgHours: avg(mine) };
  });
  const timed = byWeek.filter((w) => w.avgHours != null);
  return {
    kind: 'tankers', group, tankers: tankers.length, trips: trips.length,
    tankersWithTrip: new Set(trips.map((t) => t.plate)).size,
    avgHours: avg(trips), byWeek,
    fastest: timed.length ? timed.reduce((m, w) => (w.avgHours < m.avgHours ? w : m)) : null,
    slowest: timed.length ? timed.reduce((m, w) => (w.avgHours > m.avgHours ? w : m)) : null,
    longest: trips.length ? trips.reduce((m, t) => (t.hours > m.hours ? t : m)) : null,
  };
}

// ── Machinery against the work plan ─────────────────────────────────────────
// (operator, 1 Dec 2026: "on mufindi, we have the job plan, and fuel plan that we can use for machinery")

/** Plans whose lines never reached the field: left out, as the Supervisors scorecard leaves them. */
const PLAN_LEFT_OUT = new Set(['DRAFT', 'CANCELLED']);
/** A line the tracker could judge: its window ended with the tracker reporting (factory-supervisors). */
const judgedLine = (l) => l.state === 'ran' || l.state === 'not-run';
const deptOf = (l) => String(l.department ?? '').trim() || 'No department';
/** The litres a line planned: its fuel request (a full tank's included), else what it asked, else its need. */
const plannedLitres = (l) => Number(l.requestLitres ?? l.litresRequested ?? l.needLitres) || 0;

/**
 * The month's machinery against FactorySuite's work plans: each machine-shift a plan put a machine
 * on, the hours its tracker says it ran in that window (planner/factory-supervisors), and the fuel
 * the plan asked for against what the pump issued (planner/factory-fuel). By department and by
 * week, the machines planned that never ran, and the machines that worked on days with no plan
 * for them at all. Null when the month has no plan line. Pure.
 *
 * @param {{ fuel: object, sup: object }} plans  the two reads, for the month's days
 * @param {object[]} rows  the report's unit rows (unitFigures), for the days each unit worked
 */
export function machineryPlan(plans, rows, period, weeks) {
  const { fuel, sup } = plans ?? {};
  if (!fuel?.factory || !sup?.factory) return null;
  const first = fleetDay(period.from);
  const last = fleetDay(period.to - 1);
  const inMonth = (d) => d >= first && d <= last;
  const lines = (sup.supervisors ?? []).flatMap((s) => s.history ?? []).filter((l) => inMonth(l.day));
  if (!lines.length) return null;
  const fuelLines = (fuel.lines ?? []).filter((l) => inMonth(l.day) && !PLAN_LEFT_OUT.has(String(l.planStatus ?? '').toUpperCase()));
  const judged = lines.filter(judgedLine);
  const ran = (list) => list.filter((l) => l.state === 'ran').length;
  const machinesOf = (list) => new Set(list.map((l) => String(l.machine).toUpperCase())).size;

  const names = [...new Set([...lines, ...fuelLines].map(deptOf))];
  const byDept = names.map((label) => {
    const mine = lines.filter((l) => deptOf(l) === label);
    const j = mine.filter(judgedLine);
    const fl = fuelLines.filter((l) => deptOf(l) === label);
    const hoursPlanned = sum(j, (l) => l.plannedHours);
    const hoursRun = sum(j, (l) => l.runHours);
    return {
      label, machines: machinesOf(mine), shifts: mine.length, judged: j.length, ran: ran(j), notRun: j.length - ran(j),
      hoursPlanned, hoursRun, runShare: hoursPlanned ? hoursRun / hoursPlanned : null,
      fuelPlannedL: sum(fl, plannedLitres), fuelIssuedL: sum(fl, (l) => l.issuedLitres),
    };
  }).sort((a, b) => b.shifts - a.shifts || a.label.localeCompare(b.label));

  // Each machine's month: the shifts judged and how many it ran
  const byMachine = new Map();
  for (const l of lines) {
    const k = String(l.machine).toUpperCase();
    const m = byMachine.get(k) ?? { machine: l.machine, name: l.machineName ?? null, plate: l.plate ?? null, department: deptOf(l), judged: 0, ran: 0, silent: 0 };
    if (judgedLine(l)) m.judged += 1;
    if (l.state === 'ran') m.ran += 1;
    if (l.state === 'silent') m.silent += 1;
    byMachine.set(k, m);
  }
  const neverRan = [...byMachine.values()].filter((m) => m.judged > 0 && m.ran === 0)
    .sort((a, b) => b.judged - a.judged || a.machine.localeCompare(b.machine, 'en', { numeric: true }));

  // Worked with no plan: a register machine on one of our units that moved on days of the month
  // the plans cover, with no plan line all month. Vehicle requests (buses, hired vehicles) are
  // fuelled without a work plan, so they are not counted.
  const planFrom = lines.reduce((m, l) => (l.day < m ? l.day : m), last);
  const onRequest = new Set((fuel.vehicleRequests ?? []).map((r) => String(r.machine).toUpperCase()));
  const rowOf = new Map(rows.flatMap((r) => r.unit.vehicles.map((v) => [v.vehicleId, r])));
  const noPlan = [];
  for (const m of fuel.machines ?? []) {
    const k = String(m.reference).toUpperCase();
    if (!m.vehicleId || byMachine.has(k) || onRequest.has(k)) continue;
    const r = rowOf.get(m.vehicleId);
    const days = r ? Object.entries(r.kmDays ?? {}).filter(([d, km]) => d >= planFrom && km >= MOVED_KM).length : 0;
    if (days) noPlan.push({ machine: m.reference, plate: r.unit.plate, group: fleetTypeLabel(r.kind), days });
  }
  noPlan.sort((a, b) => b.days - a.days || a.machine.localeCompare(b.machine, 'en', { numeric: true }));

  const hoursPlanned = sum(byDept, (d) => d.hoursPlanned);
  const hoursRun = sum(byDept, (d) => d.hoursRun);
  return {
    planFrom, whole: planFrom <= first,
    shifts: lines.length, machines: byMachine.size, judged: judged.length, ran: ran(judged), notRun: judged.length - ran(judged),
    hoursPlanned, hoursRun, runShare: hoursPlanned ? hoursRun / hoursPlanned : null,
    fuelPlannedL: sum(byDept, (d) => d.fuelPlannedL), fuelIssuedL: sum(byDept, (d) => d.fuelIssuedL),
    pumpL: sum((fuel.issues ?? []).filter((x) => inMonth(x.day)), (x) => x.litres),
    byDept,
    weeks: weeks.map((w) => {
      const mine = judged.filter((l) => weekOf(l.day) === w.index);
      return { label: w.label, hoursPlanned: sum(mine, (l) => l.plannedHours), hoursRun: sum(mine, (l) => l.runHours) };
    }),
    neverRan: neverRan.slice(0, 8), neverRanCount: neverRan.length,
    noPlan: noPlan.slice(0, 8), noPlanCount: noPlan.length,
  };
}

// ── Words, from rules ───────────────────────────────────────────────────────

const n0 = (x) => Math.round(x).toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`;
/** "11 November": a fleet day in words. */
export const dayMonth = (ms) => new Date(ms + 3 * 3_600_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** For your attention: the points an executive acts on, each naming a group or unit, and its page. */
export function attentionPoints(rep) {
  const out = [];
  const byTheft = [...rep.fuel.theftByGroup].sort((a, b) => b.value - a.value)[0];
  if (byTheft?.value > 0) {
    const units = [...new Set(rep.fuel.cases.filter((c) => c.group === byTheft.label).map((c) => c.plate))];
    out.push(`${byTheft.label} lost ${n0(byTheft.value)} L to confirmed theft on ${plural(units.length, 'unit')} (${units.slice(0, 3).join(', ')}${units.length > 3 ? ', …' : ''}). p.2`);
  }
  const worst = [...rep.safety.byGroup].sort((a, b) => b.events - a.events)[0];
  if (worst?.events > 0) out.push(`${worst.label} had the most overspeeds: ${plural(worst.events, 'overspeed')} on ${plural(worst.units ?? 0, 'unit')}. p.3`);
  const belt = rep.safety.seatbelt ? [...rep.safety.byGroup].sort((a, b) => b.seatbelt - a.seatbelt)[0] : null;
  if (belt?.seatbelt > 0) out.push(`${plural(belt.seatbelt, 'no-seatbelt alert')} on ${belt.label}${rep.safety.seatbelt.whole ? '' : ` (from ${dayMonth(rep.safety.seatbelt.from)})`}. p.3`);
  const idle = [...rep.use.byGroup].sort((a, b) => b.idle - a.idle)[0];
  if (idle?.idle > 0) out.push(`${n0(idle.idle)} of ${n0(idle.units)} ${idle.label} units did not work all month. p.4`);
  const night = [...rep.safety.byGroup].sort((a, b) => b.night - a.night)[0];
  if (night?.night > 0) out.push(`${plural(night.night, 'night trip')} by ${night.label} (22:00–04:00). p.3`);
  const silent = rep.monitoring.silentCount ?? rep.monitoring.silent.length;
  if (silent) out.push(`${plural(silent, 'tracker')} silent at month end: their units cannot be seen. p.5`);
  return out.slice(0, 5);
}

/** The month in brief: three plain sentences. */
export function briefPoints(rep) {
  const out = [];
  out.push(`The fleet covered ${n0(rep.use.km)} km, with ${n0(rep.use.worked)} of ${n0(rep.use.units)} units working.`);
  // The weeks compared a day at a time (the last week is longer); the counts as they are
  const ws = rep.safety.weeks;
  const perDay = (i) => ws[i].events / rep.weeks[i].days;
  if (rep.safety.events > 0) {
    // "14 overspeeds this month, rising from 3 in the first week (1–7 Nov) to 7 in the last week (22–30 Nov)."
    const mon = rep.period.label.slice(0, 3);
    const first = `${n0(ws[0].events)} in the first week (${ws[0].label} ${mon})`;
    const last = `${n0(ws[3].events)} in the last week (${ws[3].label} ${mon})`;
    const how = perDay(3) > perDay(0) * 1.05 ? `rising from ${first} to ${last}`
      : perDay(3) < perDay(0) * 0.95 ? `falling from ${first} to ${last}`
        : `about the same in the first and last weeks (${n0(ws[0].events)} and ${n0(ws[3].events)})`;
    out.push(`${plural(rep.safety.events, 'overspeed')} this month, ${how}.`);
  } else out.push('No overspeeding was recorded this month.');
  out.push(rep.fuel.theftL > 0
    ? `Confirmed theft came to ${n0(rep.fuel.theftL)} L on ${plural(rep.fuel.theftUnits, 'unit')}.`
    : 'No fuel theft was confirmed this month.');
  return out;
}
