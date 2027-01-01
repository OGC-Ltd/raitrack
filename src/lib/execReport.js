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
import { overspeedRows, overspeedEvents, fleetDay } from './fleetReports';
import { sectionOf } from './offlineReport';
import { tripsOf } from './tankerTrips';
import { ticketLoadForMonthReport } from './weighbridgeTonnage';
import { monthPeriod, monthWeeks, weekOf, monthUnits, unitFinder, unitFigures, isMachine, per1000, drainKind, drainLitres, MOVED_KM } from './monthlyReport';
import { refuelsOf } from './fuelFilledReport';
import { unreliableProbes } from './fuelProbeIssues';

const sum = (list, f) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);

/**
 * The month's refuels, counted as the Fuel Filled report counts them (lib/fuelFilledReport
 * refuelsOf), so the two give the same litres for the same month: rows the verifier refused left
 * out, and one refuel the ledger holds as several rows counted once. Joining only rows within two
 * minutes counted a long ramp Wialon split in two twice (Timsales, November 2026: 111,779 L here
 * against 110,598.2 L on Fuel Filled, which had joined 50 split rows).
 */
function monthRefuels(fills, period) {
  const inMonth = (fills ?? []).filter((f) => { const at = Date.parse(f.filledAt); return at >= period.from && at < period.to; });
  return refuelsOf(inMonth);
}

/** Each unit's fuel filled over the month, litres: Wialon's figure per refuel, as Fuel Filled has it. */
export function filledByUnit(fills, find, period) {
  const per = new Map();
  for (const r of monthRefuels(fills, period)) {
    const u = find({ vehicleId: r.vehicleId });
    if (u) per.set(u.key, (per.get(u.key) ?? 0) + r.filledL);
  }
  return per;
}

/** The month's fuel filled by week (0–3), litres, each refuel counted as filledByUnit counts it, in the week it began. */
export function filledByWeek(fills, period) {
  const out = [0, 0, 0, 0];
  for (const r of monthRefuels(fills, period)) out[weekOf(r.at)] += r.filledL;
  return out;
}

// ── One fleet group (operator, 23 Dec 2026: "generate the monthly report for the whole fleet or as
// per fleet group") ─────────────────────────────────────────────────────────────────────────────────
// A group's report is the same report over that group's units alone: its vehicles are the group's,
// and every organisation-wide read (drains, fills, probes, repairs, job cards, scales, work plans)
// keeps only what names one of them. Loads by vehicles not on the platform belong to no group and
// are left out.

/** The groups the report can be made for: the map filter's, or the organisation's three classes, as the report sorts its units. */
export const reportGroups = (vehicles, orgCode = null) => monthUnits(vehicles ?? [], orgCode).groups;

/** The group's units, as live vehicles (map shape): what its report is made over. */
export function groupVehicles(vehicles, kind, orgCode = null) {
  if (!kind) return vehicles ?? [];
  return monthUnits(vehicles ?? [], orgCode).units.filter((u) => u.kind === kind).flatMap((u) => u.vehicles);
}

/** "November 2026 · Tractors": a report's title, the group after the month. */
export const reportTitle = (periodLabel, group) => (group?.label ? `${periodLabel} · ${group.label}` : periodLabel);
/** The group a saved draft or report was made for, from its title: the label after " · ", or null. */
export const titleGroup = (title) => { const i = String(title ?? '').indexOf(' · '); return i < 0 ? null : String(title).slice(i + 3); };
/** Was the saved title made for this group? One made for "Truck" or "Tractor" is under today's Trucks and Tractors. */
export const titleOfGroup = (title, label) => { const g = titleGroup(title); return g === (label ?? null) || (g != null && ['Truck', 'Tractor'].includes(g) && `${g}s` === label); };

/**
 * The organisation-wide reads, kept to what names one of `vehicles` (the group's). Pure.
 * @param {object} reads  { thefts, fills, probes, repairs, jobCards, weighbridge, plans }
 */
export function scopeReads(reads, vehicles) {
  const find = unitFinder(monthUnits(vehicles).units);
  const ours = (it) => find(it) != null;
  const ids = new Set(vehicles.map((v) => v.vehicleId).filter(Boolean));
  const out = { ...reads };
  if (reads.thefts) out.thefts = reads.thefts.filter((t) => ours({ vehicleId: t.vehicleId, plate: t.vehicle?.registrationPlate ?? t.vehicle?.name }));
  if (reads.fills) out.fills = reads.fills.filter((f) => ids.has(f.vehicleId));
  if (reads.probes) out.probes = reads.probes.filter((p) => ours(p));
  if (reads.repairs) out.repairs = reads.repairs.filter((r) => ids.has(r.vehicleId));
  if (reads.jobCards?.cards) out.jobCards = { ...reads.jobCards, cards: reads.jobCards.cards.filter((c) => ids.has(c.vehicleId)) };
  if (reads.weighbridge) out.weighbridge = reads.weighbridge.filter((t) => { const l = ticketLoadForMonthReport(t); return l != null && ours({ vehicleId: l.vehicleId, plate: l.plate }); });
  if (reads.plans?.fuel) {
    // The group's machines on the plan, by the vehicle each is tracked as; a line is theirs by its machine
    const refs = new Set((reads.plans.fuel.machines ?? []).filter((m) => ids.has(m.vehicleId)).map((m) => String(m.reference).toUpperCase()));
    const lines = (reads.plans.fuel.lines ?? []).filter((l) => refs.has(String(l.machine).toUpperCase()));
    const lineIds = new Set(lines.map((l) => l.lineId));
    out.plans = {
      ...reads.plans,
      fuel: { ...reads.plans.fuel, machines: (reads.plans.fuel.machines ?? []).filter((m) => ids.has(m.vehicleId)), lines },
      kept: reads.plans.kept ? { ...reads.plans.kept, shifts: (reads.plans.kept.shifts ?? []).filter((k) => lineIds.has(k.lineId)) } : reads.plans.kept,
    };
  }
  return out;
}

/**
 * Error types with their counts from fault cases, as the server's error-type summary gives them
 * (incidents faults/details: the reading in volts taken off the message): for a group, whose
 * summary has to be made from its own units' cases. Most units first.
 * @returns {Array<{ kind: string, detail: string, episodes: number, units: number }>}
 */
export function faultDetailRows(cases) {
  const m = new Map();
  for (const c of cases ?? []) {
    const detail = String(c.detail ?? '').replace(/ \((supply )?[0-9.]+ ?V\)$/, '');
    const k = `${c.kind}|${detail}`;
    const e = m.get(k) ?? { kind: c.kind, detail, episodes: 0, who: new Set() };
    e.episodes += 1;
    e.who.add(c.vehicleId);
    m.set(k, e);
  }
  return [...m.values()].map(({ who, ...e }) => ({ ...e, units: who.size }))
    .sort((a, b) => b.units - a.units || b.episodes - a.episodes || a.detail.localeCompare(b.detail));
}

/**
 * The overspeeds without those an administrator dismissed on the Alerts page: an ambulance on a call,
 * an authorised run (user, 1 Jan 2027). One nobody has decided on, or escalated, still counts.
 */
export function standingOverspeeds(byVehicle) {
  return new Map([...(byVehicle ?? [])].map(([id, list]) => [id, (list ?? []).filter((e) => e?.reviewStatus !== 'DEESCALATED')]));
}

/**
 * The limit the month's overspeeds were judged against, where it is one figure for all but a few of
 * them (95%); null where the fleet has several. It is the limit set for the fleet, not the road sign.
 */
export function usualLimit(byVehicle) {
  const counts = new Map(); let all = 0;
  for (const e of overspeedEvents([...(byVehicle?.values() ?? [])].map((l) => l ?? []))) {
    if (e.limitKmh == null) continue;
    all += 1;
    counts.set(e.limitKmh, (counts.get(e.limitKmh) ?? 0) + 1);
  }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] / all >= 0.95 ? Math.round(top[0]) : null;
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
 * @param {object|null} [o.wialon]  Wialon fault summaries and currently open error types
 * @param {object[]|null} o.repairs  repair jobs, null where not read
 * @param {{ cards: object[] }|null} [o.jobCards]  FactorySuite's job cards over the month (Mufindi), null where not kept or read
 * @param {string|null} [o.tankerGroup]  the group whose trips depot → MORL count (Menengai's Tankers), from the usage's visits
 * @param {object[]|null} [o.weighbridge]  the month's weighbridge tickets (api/weighbridgeTonnage loadTickets); null without scales or rights
 * @param {string|null} [o.orgCode]  the organisation: some have three classes in place of the map's groups (monthlyReport hasReportClasses)
 * @param {{ kind: string, label: string }|null} [o.group]  the one fleet group it is made for (vehicles and reads already kept to it, scopeReads); null for the whole fleet
 */
export function buildExecReport(o) {
  const period = monthPeriod(o.month, o.now);
  const weeks = monthWeeks(period);
  // One class's report names each unit's own type ("Backhoe", not "Others")
  const { units, groups } = monthUnits(o.vehicles, o.group ? null : o.orgCode);
  const find = unitFinder(units);
  const conduct = o.conduct ?? [];
  // No seatbelt: the dashcams' alarms, from the day they reach in the month
  const beltFrom = o.dashcam && Number.isFinite(o.dashcam.from) && o.dashcam.from < period.to ? Math.max(period.from, o.dashcam.from) : null;
  // Machines work standing still (operator, 1 Dec 2026: "the machinery is all about hours not distance",
  // "how can generators do distance"): where machinery is kept on FactorySuite, a machine on its register,
  // and any tractor, excavator, loader, dozer, backhoe, roller or generator, worked when its engine ran;
  // every other unit when it moved. Elsewhere every unit worked when it moved, as before.
  const register = o.plans?.fuel?.factory ? new Set((o.plans.fuel.machines ?? []).filter((m) => m.vehicleId).map((m) => m.vehicleId)) : null;
  // And there a standing machine has no distance and no night trip: what its tracker adds up is drift
  // and the odd move on a lowbed (the November review: a generator's 776 km, 27 of its night trips)
  const overspeeds = standingOverspeeds(o.overspeeds);
  const measured = unitFigures(period, units, { usage: o.usage, overspeeds, conduct, thefts: o.thefts, probes: o.probes });
  const rows = register == null ? measured : measured.map((r) => (HOUR_KINDS.has(r.kind) ? withoutDistance(r) : r));
  // Probes that cannot be believed this month, left out of the fuel total (Monthly report 2 asks)
  const inMonth = (f) => { const at = Date.parse(f.filledAt); return at >= period.from && at < period.to; };
  const badProbes = o.fills && o.checkProbes ? unreliableProbes(o.fills.filter(inMonth), find) : new Map();
  const allFilled = o.fills ? filledByUnit(o.fills, find, period) : null;
  const filled = allFilled ? new Map([...allFilled].filter(([key]) => !badProbes.has(key))) : null;
  const goodFills = badProbes.size ? o.fills.filter((f) => !badProbes.has(find({ vehicleId: f.vehicleId })?.key)) : o.fills;
  const total = (f) => sum(rows, f);
  const inGroup = (kind) => rows.filter((r) => r.kind === kind);
  const byHours = (r) => register != null && (HOUR_KINDS.has(r.kind) || r.unit.vehicles.some((v) => register.has(v.vehicleId)));
  // Elsewhere a machine worked when its engine ran or it moved; every other unit when it moved
  const machine = (r) => register == null && r.unit.vehicles.some(isMachine);
  const didWork = (r) => (byHours(r) ? engineRan(r) : r.moved || (machine(r) && engineRan(r)));

  // ── Fleet use ────────────────────────────────────────────────────────────
  const km = total((r) => r.km);
  const worked = rows.filter(didWork);
  const moved = rows.filter((r) => r.moved);
  const unitDays = total((r) => r.movedDays);
  const ranOn = (r) => Object.entries(r.engineDays ?? {}).filter(([, min]) => min >= NOT_RUN_HOURS * 60).map(([d]) => d);
  const activeDaysOf = (r) => (byHours(r) ? ranOn(r).length
    : machine(r) ? new Set([...ranOn(r), ...Object.entries(r.kmDays).filter(([, k]) => k >= MOVED_KM).map(([d]) => d)]).size
      : r.movedDays);
  // A running month is judged on the days it has had: 27 of 27, not 27 of 31
  const daysSoFar = Math.min(period.days, Math.max(1, Math.ceil((period.to - period.from) / 86_400_000)));
  const dayGroups = groups.map((g) => {
    const mine = inGroup(g.kind);
    const units25Plus = mine.filter((r) => activeDaysOf(r) >= 25).length;
    // Of the units that sent data, as every share on the page: a silent one cannot be seen to work
    const reporting = mine.filter((r) => r.readings > 0).length;
    const top = mine.map((r) => ({ row: r, days: activeDaysOf(r) }))
      .filter((r) => r.days > 0)
      .sort((a, b) => b.days - a.days || b.row.km - a.row.km || a.row.unit.plate.localeCompare(b.row.unit.plate, 'en', { numeric: true }))[0];
    return {
      kind: g.kind, label: g.label, units: mine.length, reporting, units25Plus,
      share25Plus: reporting ? units25Plus / reporting : null,
      topUnit: top ? { plate: top.row.unit.plate, days: top.days, share: top.days / daysSoFar, daysInPeriod: daysSoFar } : null,
    };
  }).filter((g) => g.units > 0);
  const asAt = period.to - 1;
  const silentRows = rows.filter((r) => r.lastAt == null || sectionOf(r.lastAt, asAt));
  const silentKeys = new Set(silentRows.map((r) => r.unit.key));
  // A tracker that sent nothing all month says nothing of its unit: not data, not idle (the November
  // review: 28 such units were read as "did not work")
  const sentData = (r) => r.readings > 0;
  const noData = rows.filter((r) => !sentData(r)).length;
  const use = {
    units: rows.length, worked: worked.length, workedShare: rows.length ? worked.length / rows.length : null,
    noData, reporting: rows.length - noData,
    dayBands: register == null ? dayBands(rows, activeDaysOf) : movedDayBands(rows),
    dayGroups,
    km, kmPerWorkingDay: unitDays ? km / unitDays : null, workDays: unitDays, silent: silentRows.length,
    byGroup: groups.map((g) => {
      const mine = inGroup(g.kind);
      const k = sum(mine, (r) => r.km);
      const w = mine.filter(didWork);
      const ud = sum(mine, (r) => r.movedDays);
      // `reporting`: how many of the group's units sent any data, so a share can be taken on the
      // same footing as the fleet's (Monthly report 2, 3 Dec 2026). `share` is left as it was.
      return { kind: g.kind, label: g.label, units: mine.length, reporting: mine.filter(sentData).length, worked: w.length, share: mine.length ? w.length / mine.length : 0, km: k, kmPerWorkingDay: ud ? k / ud : null, workDays: ud, idle: mine.length - w.length, noDistance: mine.length > 0 && mine.every((r) => r.noDistance) };
    }),
    // `moved`: how many units moved in that week, for the week-by-week page of Monthly report 2
    // (3 Dec 2026). A machine judged by its engine has no distance, so it is not counted here.
    weeks: weeks.map((w, i) => ({ label: w.label, km: total((r) => r.kmWeek[i]), moved: rows.filter((r) => Object.entries(r.kmDays).some(([d, k]) => weekOf(d) === w.index && k >= MOVED_KM)).length,
      // Units moving on an average day, for a fair comparison of weeks of different lengths
      movedPerDay: weekDays(w, period) ? sum(rows, (r) => Object.entries(r.kmDays).filter(([d, k]) => weekOf(d) === w.index && k >= MOVED_KM).length) / weekDays(w, period) : null,
      byGroup: Object.fromEntries(groups.map((g) => [g.kind, sum(inGroup(g.kind), (r) => r.kmWeek[i])])) })),
    // The fleet in three: worked, did not work (its tracker sent data), no data all month
    glance: { worked: worked.length, idleReporting: rows.filter((r) => !didWork(r) && sentData(r)).length, idleSilent: noData },
    idle: rows.filter((r) => !didWork(r))
      .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), lastMoved: lastMovedDay(r), silent: silentKeys.has(r.unit.key), noData: !sentData(r) }))
      .sort((a, b) => (a.lastMoved ?? '').localeCompare(b.lastMoved ?? '') || a.plate.localeCompare(b.plate, 'en', { numeric: true })),
    most: [...moved].sort((a, b) => b.km - a.km).slice(0, 5).map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), km: r.km })),
    least: [...moved].sort((a, b) => a.km - b.km).slice(0, 5).map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), km: r.km })),
  };

  // ── Safety ───────────────────────────────────────────────────────────────
  const over = total((r) => r.overspeed);
  const topRows = overspeedRows(units, overspeeds);
  const driverOf = new Map(topRows.filter((r) => r.driver).map((r) => [r.unit.key, r.driver]));
  const kindOf = new Map(rows.map((r) => [r.unit.key, r.kind]));
  const safety = {
    limitKmh: usualLimit(overspeeds),
    events: over, per1000: per1000(over, km), hours: total((r) => r.overSeconds) / 3600,
    units: rows.filter((r) => r.overspeed > 0).length,
    night: total((r) => r.night), nightUnits: rows.filter((r) => r.night > 0).length,
    seatbelt: beltFrom == null ? null : {
      total: total((r) => r.seatbelt), units: rows.filter((r) => r.seatbelt > 0).length,
      from: beltFrom, whole: beltFrom <= period.from,
      // When the cameras stopped sending this alarm, null where they did not, and when it
      // came back, null where it did not (lib/fleetReports seatbeltGap)
      stoppedAt: o.dashcam?.beltStop ?? null, resumedAt: o.dashcam?.beltResumed ?? null,
      top: rows.filter((r) => r.seatbelt > 0).sort((a, b) => b.seatbelt - a.seatbelt).slice(0, 5)
        .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), alerts: r.seatbelt })),
    },
    // Phone use at the wheel, from the same dashcam alarms as the seatbelt figure and on the same
    // footing: null where no alarm could be read at all (operator, 3 Dec 2026)
    phone: beltFrom == null ? null : {
      total: total((r) => r.phone), units: rows.filter((r) => r.phone > 0).length,
      from: beltFrom, whole: beltFrom <= period.from,
    },
    byGroup: groups.map((g) => {
      const mine = inGroup(g.kind);
      const k = sum(mine, (r) => r.km);
      const e = sum(mine, (r) => r.overspeed);
      return { kind: g.kind, label: g.label, km: k, events: e, units: mine.filter((r) => r.overspeed > 0).length, hours: sum(mine, (r) => r.overSeconds) / 3600, per1000: per1000(e, k), night: sum(mine, (r) => r.night), seatbelt: beltFrom == null ? null : sum(mine, (r) => r.seatbelt), phone: beltFrom == null ? null : sum(mine, (r) => r.phone), camera: beltFrom == null ? null : mine.some((r) => r.dashcam > 0), noDistance: mine.length > 0 && mine.every((r) => r.noDistance) };
    }),
    /**
     * The units with most against them over the month, counted across every policy breach the
     * report carries. The page gives each a line for the action taken (operator, 3 Dec 2026).
     */
    offenders: [...rows]
      .map((r) => ({
        plate: r.unit.plate, group: fleetTypeLabel(r.kind),
        // The driver who was at the wheel for its overspeeds where the trips say so; failing that
        // the one the unit is assigned to now. Named as such on the page: it is who to speak to,
        // not proof of who was driving at each incident (operator, 3 Dec 2026).
        driver: driverOf.get(r.unit.key) ?? r.unit.vehicles.map((v) => (v.driver && v.driver !== 'Unassigned' ? v.driver : null)).find(Boolean) ?? null,
        overspeed: r.overspeed, night: r.night,
        seatbelt: beltFrom == null ? null : r.seatbelt, phone: beltFrom == null ? null : r.phone,
        hours: r.overSeconds / 3600,
        total: r.overspeed + r.night + (beltFrom == null ? 0 : r.seatbelt + r.phone),
      }))
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total || b.overspeed - a.overspeed || a.plate.localeCompare(b.plate, 'en', { numeric: true }))
      .slice(0, 10),
    weeks: weeks.map((w, i) => {
      const e = total((r) => r.overWeek[i]);
      // `seatbelt` is null where no dashcam alarm could be read at all, so a week with none is not
      // drawn as a good week (Monthly report 2's trend analysis, 3 Dec 2026)
      // Null, not zero, for a week the dashcams had not reached: a week nothing could be seen in is
      // not a week without breaches (Monthly report 2's trend analysis, 3 Dec 2026)
      return { label: w.label, events: e, per1000: per1000(e, total((r) => r.kmWeek[i])), night: total((r) => r.nightWeek[i]),
        seatbelt: beltFrom == null || w.to <= beltFrom ? null : total((r) => r.beltWeek?.[i] ?? 0),
        phone: beltFrom == null || w.to <= beltFrom ? null : total((r) => r.phoneWeek?.[i] ?? 0) };
    }),
    top: [...topRows].sort((a, b) => b.count - a.count || b.seconds - a.seconds).slice(0, 10).map((r) => ({
      plate: r.unit.plate, group: fleetTypeLabel(kindOf.get(r.unit.key)), driver: r.driver ?? null,
      events: r.count, hours: r.seconds / 3600, peakKmh: r.peakKmh, limitKmh: r.limitKmh,
    })),
  };

  // ── Fuel ─────────────────────────────────────────────────────────────────
  const cases = [];
  // The drops nobody has reviewed yet: said beside the confirmed theft, which covers only reviewed
  // ones. Counted, never in litres: most are put down to the engine's own burn (1 Jan 2027).
  let unreviewedDrops = 0; const unreviewedUnits = new Set();
  for (const t of o.thefts ?? []) {
    const at = Date.parse(t.beganAt);
    if (!(at >= period.from && at < period.to)) continue;
    const u = find({ vehicleId: t.vehicleId, plate: t.vehicle?.registrationPlate ?? t.vehicle?.name });
    const drain = drainKind(t);
    if (drain && !t.reviewStatus && u) { unreviewedDrops += 1; unreviewedUnits.add(u.key); }
    if (drain !== 'confirmed') continue;
    // The control room's own words on the case, and who confirmed it (FuelTheft.reviewNote, reviewedBy): the case's feedback
    const note = String(t.reviewNote ?? '').trim();
    // `feedback` is the line the live Monthly report prints, with who confirmed the case in front
    // of it. `note` is the control room's own words alone, which Monthly report 2 prints instead
    // (operator, 3 Dec 2026: the grey "Confirmed by ..." is not wanted there).
    const feedback = note ? `${t.reviewedBy?.fullName ? `Confirmed by ${t.reviewedBy.fullName}: ` : ''}${note}` : '';
    const driver = t.driver?.fullName ?? t.driverName ?? t.vehicle?.driver?.fullName ?? null;
    cases.push({ at, vehicleId: t.vehicleId, plate: u?.unit?.plate ?? u?.plate ?? t.vehicle?.registrationPlate ?? '', group: u ? fleetTypeLabel(kindOf.get(u.key)) : '', where: t.initialLocation ?? null, litres: drainLitres(t), feedback, note, driver });
  }
  cases.sort((a, b) => a.at - b.at);
  const probeRows = rows.filter((r) => r.probe);
  const filledWeeks = o.fills ? filledByWeek(goodFills, period) : null;
  const fuel = {
    unreviewed: { drops: unreviewedDrops, units: unreviewedUnits.size },
    theftL: sum(cases, (c) => c.litres), cases, theftUnits: rows.filter((r) => r.confirmedL > 0).length,
    theftByGroup: groups.map((g) => ({ kind: g.kind, label: g.label, value: sum(inGroup(g.kind), (r) => r.confirmedL) })),
    weeks: weeks.map((w, i) => ({ label: w.label, theftL: sum(cases.filter((c) => weekOf(c.at) === i), (c) => c.litres), filledL: filledWeeks ? filledWeeks[i] : null })),
    filled: filled ? { total: [...filled.values()].reduce((s, x) => s + x, 0), units: [...filled.values()].filter((x) => x > 0).length, byGroup: groups.map((g) => ({ kind: g.kind, label: g.label, value: sum(inGroup(g.kind), (r) => filled.get(r.unit.key)) })) } : null,
    // The units left out of `filled`, the most litres first, with what their probes read
    leftOut: rows.filter((r) => badProbes.has(r.unit.key))
      .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), litres: allFilled.get(r.unit.key) ?? 0, ...badProbes.get(r.unit.key) }))
      .sort((a, b) => b.litres - a.litres),
    probes: {
      working: probeRows.filter((r) => r.probe === 'working').length,
      notReporting: probeRows.filter((r) => r.probe === 'notReporting').length,
      uncalibrated: probeRows.filter((r) => r.probe === 'uncalibrated').length,
      none: rows.length - probeRows.length,
    },
  };
  // Working over every probe fitted, uncalibrated ones too: one share on every page (the November
  // review found 83%, 48% and 43% for the same probes)
  fuel.probes.fitted = probeRows.length;
  fuel.probes.workingShare = probeRows.length ? fuel.probes.working / probeRows.length : null;

  // ── Monitoring health ────────────────────────────────────────────────────
  const repairs = o.jobCards?.cards ? workshopMonth(o.jobCards.cards, period) : o.repairs ? (() => {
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
    .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), km: r.noDistance ? null : r.km, overspeed: r.overspeed, night: r.noDistance ? null : r.night, theftL: r.confirmedL, silent: silentKeys.has(r.unit.key) }));

  const faultKinds = o.wialon?.insights?.byKind ?? [];
  const gnss = faultKinds.find((row) => row.kind === 'gnss_fault');
  const probeKinds = faultKinds.filter((row) => row.kind.startsWith('fuel_probe'));
  const wialon = o.wialon ? {
    ...o.wialon,
    gnssEpisodes: gnss?.episodes ?? 0,
    gnssHours: Math.round((gnss?.seconds ?? 0) / 3600),
    probeEpisodes: probeKinds.reduce((total, row) => total + row.episodes, 0),
    resolvedEpisodes: (o.wialon.resolvedDetails ?? []).reduce((total, row) => total + row.episodes, 0),
    unresolvedEpisodes: (o.wialon.openDetails ?? []).reduce((total, row) => total + row.episodes, 0),
  } : null;
  // `group`: the one fleet group the report is made for ({ kind, label }), null for the whole fleet
  const rep = { period, weeks, groups, group: o.group ?? null, use, safety, fuel, monitoring, wialon, units: list, fillsRead: Boolean(filled) };
  rep.ops = o.tankerGroup ? tankerOps(units, o.usage, o.tankerGroup, period, weeks) : null;
  rep.weighbridge = weighbridgeMonth(o.weighbridge, find, groups, period, weeks);
  rep.machinery = o.plans ? machineryPlan(o.plans, rows, period, weeks) : null;
  rep.fuel.split = rep.machinery ? fuelSplit(o.plans.fuel, rows, o.fills, period, weeks, groups) : null;
  rep.use.split = rep.machinery ? utilizationSplit(o.plans.fuel, rows, period, weeks, groups, silentKeys) : null;
  // Where each source starts in the month: a figure from a source that starts late covers less of it
  const firstDay = fleetDay(period.from);
  const pumpFrom = rep.machinery ? (rep.fuel.split?.machinery.firstDay ?? null) : null;
  rep.coverage = {
    units: rows.length, reporting: use.reporting,
    plansFrom: rep.machinery && !rep.machinery.whole ? rep.machinery.planFrom : null,
    pumpFrom: pumpFrom && pumpFrom > firstDay ? pumpFrom : null,
    beltFrom: safety.seatbelt && !safety.seatbelt.whole ? safety.seatbelt.from : null,
  };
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

// ── Weighbridge ─────────────────────────────────────────────────────────────

/** The weighing points at a factory, where cane arrives for good; every other point is an outstation. */
const AT_FACTORY = /factory|mill|naitiri/i;

/**
 * Cane received and cane sent on, each on its own (operator, 31 Dec 2026): a transfer is cane
 * already weighed into the yard, so adding the two counted it twice (West Kenya, December 2026:
 * 151,913 t received and 97,969 t transferred read as 249,882 t). Null where the tickets do not
 * say which they are.
 */
function caneFlow(loads) {
  if (!loads.length || loads.some((l) => l.transfer == null)) return null;
  const add = (list) => ({ loads: list.length, tonnes: sum(list, (l) => l.kg) / 1000 });
  const received = loads.filter((l) => !l.transfer);
  if (!received.length) return null;
  const isFactory = (l) => AT_FACTORY.test(String(l.where ?? ''));
  const points = [...new Set(loads.map((l) => l.where ?? 'Not recorded'))].map((label) => {
    const mine = loads.filter((l) => (l.where ?? 'Not recorded') === label);
    return { label, atFactory: isFactory(mine[0]), received: add(mine.filter((l) => !l.transfer)), transferred: add(mine.filter((l) => l.transfer)) };
  }).sort((a, b) => b.received.tonnes - a.received.tonnes);
  return {
    received: add(received), transferred: add(loads.filter((l) => l.transfer)),
    outstations: add(received.filter((l) => !isFactory(l))),
    points,
    factories: points.filter((p) => p.atFactory && p.received.tonnes > 0),
    busiest: points.find((p) => !p.atFactory && p.received.tonnes > 0) ?? null,
  };
}

/**
 * The month's weighed loads, for the organisations that have scales (operator, 3 Dec 2026: "can we
 * add weighbridge data for the organizations that do have"). Null where there are none, or where the
 * reader has no weighbridge right, so the report simply carries no tonnage rather than carrying nil.
 *
 * The tickets are the ones the Weighbridges page reads (api/weighbridgeTonnage loadTickets).
 * Match its figures exactly: every ticket is counted, netWeightKg is summed when present, and
 * tokenAt decides which fleet day and report week the ticket belongs to.
 *
 * Tonnage is credited to a fleet group through the same unit finder the rest of this report uses, so
 * a ticket's plate lines up with the unit on the map. Loads weighed for a lorry that is not on the
 * platform — a contractor's or a farmer's — still count in the totals, under "Not on the platform",
 * because the scale weighed them.
 */
export function weighbridgeMonth(tickets, find, groups, period, weeks) {
  const loads = [];
  for (const t of tickets ?? []) {
    const l = ticketLoadForMonthReport(t);
    if (!l) continue;
    if (!(l.at >= period.from && l.at < period.to)) continue;
    const unit = find({ vehicleId: l.vehicleId, plate: l.plate });
    loads.push({ ...l, week: weekOf(l.at), day: fleetDay(l.at), kind: unit ? unit.kind : null, unitPlate: unit?.plate ?? l.plate });
  }
  if (!loads.length) return null;
  const t1 = (kg) => Math.round((kg / 1000) * 10) / 10;
  const tally = (list) => ({ loads: list.length, tonnes: t1(sum(list, (x) => x.kg)) });
  const bucket = (keyOf, labelOf, from = loads) => {
    const m = new Map();
    for (const l of from) {
      const k = keyOf(l);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(l);
    }
    return [...m].map(([k, list]) => ({ key: k, label: labelOf(k), units: new Set(list.map((l) => l.unitPlate).filter(Boolean)).size, ...tally(list) })).sort((a, b) => b.tonnes - a.tonnes);
  };
  const days = new Set(loads.map((l) => l.day));
  const groupLabel = new Map(groups.map((g) => [g.kind, g.label]));
  const flow = caneFlow(loads);
  if (flow) {
    // The same breakdowns for cane received and cane sent on, each on its own
    const received = loads.filter((l) => !l.transfer);
    const groupsOf = (list) => bucket((l) => l.kind ?? '', (k) => (k ? groupLabel.get(k) ?? fleetTypeLabel(k) : 'Other vehicles'), list);
    flow.byWeek = weeks.map((w) => ({ label: w.label, ...tally(received.filter((l) => l.week === w.index)) }));
    flow.busiestWeek = flow.byWeek.reduce((b, w) => (w.tonnes > b.tonnes ? w : b));
    flow.days = new Set(received.map((l) => l.day)).size;
    flow.byGroup = groupsOf(received);
    flow.transferredByGroup = groupsOf(loads.filter((l) => l.transfer));
  }
  return {
    ...tally(loads),
    flow,
    avgTonnes: Math.round((sum(loads, (l) => l.kg) / 1000 / loads.length) * 10) / 10,
    units: new Set(loads.map((l) => l.unitPlate).filter(Boolean)).size,
    // Weighed at the mill itself rather than only at an outstation
    toMill: loads.filter((l) => l.toMill).length,
    days: days.size,
    firstDay: [...days].sort()[0],
    lastDay: [...days].sort().pop(),
    byWeek: weeks.map((w) => ({ label: w.label, ...tally(loads.filter((l) => l.week === w.index)) })),
    byCentre: bucket((l) => l.where ?? 'Not recorded', (k) => k),
    byGroup: bucket((l) => l.kind ?? '', (k) => (k ? groupLabel.get(k) ?? fleetTypeLabel(k) : 'Not on the platform')),
    top: bucket((l) => l.unitPlate ?? 'Not recorded', (k) => k).slice(0, 8),
    busiestWeek: weeks.map((w) => ({ label: w.label, ...tally(loads.filter((l) => l.week === w.index)) }))
      .reduce((b, w) => (w.tonnes > b.tonnes ? w : b)),
  };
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

/**
 * Only approved plans count, as FactorySuite counts them: a DRAFT or CANCELLED plan never reached
 * the field, and a MISSED one is a plan whose day passed before anyone decided it (Mufindi,
 * November 2026: 125 lines, 1,337 h, counted as planned until 1 Dec).
 */
const PLAN_COUNTS = new Set(['APPROVED']);
/** Run hours below this mean the machine did not work its shift (factory-supervisors NOT_RUN_HOURS). */
export const NOT_RUN_HOURS = 0.25;
const deptOf = (l) => String(l.department ?? '').trim() || 'No department';
/** The litres a line planned: its fuel request (a full tank's included), else what it asked, else its need. */
const plannedLitres = (l) => Number(l.requestLitres ?? l.litresRequested ?? l.needLitres) || 0;

/**
 * The month's machinery against FactorySuite's work plans: each machine-shift a plan put a machine
 * on (planner/factory-fuel), the hours its tracker ran in that shift as the server kept them once
 * the day settled (planner/factory-fuel/kept), and the fuel each plan asked for against what the
 * pump issued. By department and by week, the machines planned that never ran, and the machines
 * that worked with no plan all month. Null when the month has no plan line. Pure.
 *
 * A shift is judged when its machine is one of our units and its day was kept: it ran when the
 * tracker gave NOT_RUN_HOURS or more. Lines that overlap on one machine share one kept window,
 * so its hours are counted once, against the window's length.
 *
 * @param {{ fuel: object, kept: { shifts: object[] } }} plans  the two reads, for the month's days
 * @param {object[]} rows  the report's unit rows (unitFigures), for the days each unit worked
 */
export function machineryPlan(plans, rows, period, weeks) {
  const { fuel, kept } = plans ?? {};
  if (!fuel?.factory) return null;
  const first = fleetDay(period.from);
  const last = fleetDay(period.to - 1);
  const inMonth = (d) => d >= first && d <= last;
  const lines = (fuel.lines ?? []).filter((l) => inMonth(l.day) && PLAN_COUNTS.has(String(l.planStatus ?? '').toUpperCase()));
  if (!lines.length) return null;
  const tracked = new Set((fuel.machines ?? []).filter((m) => m.vehicleId).map((m) => String(m.reference).toUpperCase()));
  const keptOf = new Map((kept?.shifts ?? []).map((k) => [k.lineId, k]));

  // Each line's state, and each kept window once with the line that stands for it
  const stateOf = new Map();
  const st = (l) => stateOf.get(l);
  const windows = new Map();
  const judged = [];
  for (const l of lines) {
    const k = keptOf.get(l.lineId);
    const mk = String(l.machine).toUpperCase();
    stateOf.set(l, !(l.plannedHours > 0) ? 'no-hours' : !tracked.has(mk) ? 'untracked' : !k?.windowStart ? 'open' : k.hours == null ? 'silent' : k.hours >= NOT_RUN_HOURS ? 'ran' : 'not-run');
    if (st(l) !== 'ran' && st(l) !== 'not-run') continue;
    judged.push(l);
    const wk = `${mk}|${k.windowStart}|${k.windowEnd}`;
    if (!windows.has(wk)) {
      const length = (Date.parse(k.windowEnd) - Date.parse(k.windowStart)) / 3_600_000;
      windows.set(wk, { line: l, planned: length, run: Math.min(Math.max(k.hours, 0), length) });
    }
  }
  const ranOf = (list) => list.filter((l) => st(l) === 'ran').length;
  // Hours planned are FactorySuite's own: every approved line's planned hours. Hours run are what the
  // trackers measured in the shifts they could judge, and the run share is taken over those shifts'
  // own planned windows, so a machine with no tracker does not count as not run.
  const hoursOf = (pick) => {
    const ws = [...windows.values()].filter((w) => pick(w.line));
    const tracked = sum(ws, (w) => w.planned);
    const run = sum(ws, (w) => w.run);
    return { hoursPlanned: sum(lines.filter(pick), (l) => l.plannedHours), hoursTracked: tracked, hoursRun: run, runShare: tracked ? run / tracked : null };
  };

  // Fuel issued is every fuelling at the pump in the month, by the department FactorySuite gives it
  // (its Consumption report: Mufindi, November 2026, 88,588.9 L), not only the fuel against plan lines
  const issues = (fuel.issues ?? []).filter((x) => inMonth(x.day));
  const deptKey = (name) => String(name ?? '').trim().toUpperCase();
  const issuedBy = new Map();
  for (const x of issues) {
    const k = deptKey(x.department) || 'NO DEPARTMENT';
    const had = issuedBy.get(k) ?? { label: String(x.department ?? '').trim() || 'No department', litres: 0, fuellings: 0 };
    had.litres += Number(x.litres) || 0;
    had.fuellings += 1;
    issuedBy.set(k, had);
  }
  const names = [...new Set(lines.map(deptOf))];
  const planned = names.map((label) => {
    const mine = lines.filter((l) => deptOf(l) === label);
    const j = mine.filter((l) => st(l) === 'ran' || st(l) === 'not-run');
    const h = hoursOf((l) => deptOf(l) === label);
    const pump = issuedBy.get(deptKey(label));
    return {
      label, machines: new Set(mine.map((l) => String(l.machine).toUpperCase())).size, shifts: mine.length, judged: j.length, ran: ranOf(j), notRun: j.length - ranOf(j),
      ...h, fuelPlannedL: sum(mine, plannedLitres), fuelIssuedL: pump?.litres ?? 0, fuellings: pump?.fuellings ?? 0,
    };
  });
  // Departments the pump fuelled with no plan (Transport's buses, Security, the workshop)
  const unplanned = [...issuedBy.entries()].filter(([k]) => !names.some((n) => deptKey(n) === k)).map(([, x]) => ({
    label: x.label, machines: 0, shifts: 0, judged: 0, ran: 0, notRun: 0, hoursPlanned: 0, hoursTracked: 0, hoursRun: 0, runShare: null,
    fuelPlannedL: 0, fuelIssuedL: x.litres, fuellings: x.fuellings, noPlan: true,
  }));
  const byDept = [...planned.sort((a, b) => b.hoursPlanned - a.hoursPlanned || a.label.localeCompare(b.label)),
    ...unplanned.sort((a, b) => b.fuelIssuedL - a.fuelIssuedL)];

  // Each machine's month: the shifts judged and how many it ran
  const byMachine = new Map();
  for (const l of lines) {
    const k = String(l.machine).toUpperCase();
    const m = byMachine.get(k) ?? { machine: l.machine, department: deptOf(l), judged: 0, ran: 0 };
    if (st(l) === 'ran' || st(l) === 'not-run') m.judged += 1;
    if (st(l) === 'ran') m.ran += 1;
    byMachine.set(k, m);
  }
  const neverRan = [...byMachine.values()].filter((m) => m.judged > 0 && m.ran === 0)
    .sort((a, b) => b.judged - a.judged || a.machine.localeCompare(b.machine, 'en', { numeric: true }));

  // Worked with no plan: a register machine on one of our units whose engine ran (NOT_RUN_HOURS or
  // more a day; machinery is judged on hours, not distance) on days the plans cover, with no plan
  // line all month. Vehicle requests (buses, hired vehicles) are
  // fuelled without a work plan, so they are not counted.
  const planFrom = lines.reduce((m, l) => (l.day < m ? l.day : m), last);
  const onRequest = new Set((fuel.vehicleRequests ?? []).map((r) => String(r.machine).toUpperCase()));
  const rowOf = new Map(rows.flatMap((r) => r.unit.vehicles.map((v) => [v.vehicleId, r])));
  const noPlan = [];
  for (const m of fuel.machines ?? []) {
    const k = String(m.reference).toUpperCase();
    if (!m.vehicleId || byMachine.has(k) || onRequest.has(k)) continue;
    const r = rowOf.get(m.vehicleId);
    const ran = r ? Object.entries(r.engineDays ?? {}).filter(([d, min]) => d >= planFrom && min >= NOT_RUN_HOURS * 60) : [];
    if (ran.length) noPlan.push({ machine: m.reference, plate: r.unit.plate, group: fleetTypeLabel(r.kind), days: ran.length, hours: sum(ran, ([, min]) => min) / 60 });
  }
  noPlan.sort((a, b) => b.hours - a.hours || a.machine.localeCompare(b.machine, 'en', { numeric: true }));

  const all = hoursOf(() => true);
  return {
    planFrom, whole: planFrom <= first,
    // A shift can hold two operations (operator, 1 Dec 2026): lines are operations, on fewer machine-shifts
    shifts: lines.length, machineShifts: new Set(lines.map((l) => `${String(l.machine).toUpperCase()}|${l.day}|${l.shiftNo ?? 1}`)).size, machines: byMachine.size, judged: judged.length, ran: ranOf(judged), notRun: judged.length - ranOf(judged),
    ...all,
    fuelPlannedL: sum(byDept, (d) => d.fuelPlannedL), fuelIssuedL: sum(issues, (x) => x.litres), fuellings: issues.length,
    byDept,
    weeks: weeks.map((w) => {
      const h = hoursOf((l) => weekOf(l.day) === w.index);
      return { label: w.label, hoursPlanned: h.hoursPlanned, hoursTracked: h.hoursTracked, hoursRun: h.hoursRun };
    }),
    neverRan: neverRan.slice(0, 8), neverRanCount: neverRan.length,
    noPlan: noPlan.slice(0, 8), noPlanCount: noPlan.length,
  };
}

// ── Fuel: machinery and the other units apart ───────────────────────────────
// (operator, 1 Dec 2026: "cover the machinery and no-machinery separately ... for machinery we use
// our factorysuite data but for the other unit we can use the probe data")

/**
 * Machinery's fuel is what FactorySuite's pump issued in the month (every fuelling, by department, as
 * its Consumption report adds it up); the other units' is what their probes saw filled. A unit is
 * machinery when it is on FactorySuite's machine register. Pure.
 */
export function fuelSplit(fuel, rows, fills, period, weeks, groups) {
  const first = fleetDay(period.from);
  const last = fleetDay(period.to - 1);
  const issues = (fuel?.issues ?? []).filter((x) => x.day >= first && x.day <= last);
  const depts = new Map();
  for (const x of issues) {
    const label = String(x.department ?? '').trim() || 'No department';
    const k = label.toUpperCase();
    const d = depts.get(k) ?? { label, value: 0, fuellings: 0, flagged: 0 };
    d.value += Number(x.litres) || 0;
    d.fuellings += 1;
    if (x.flags?.length) d.flagged += 1;
    depts.set(k, d);
  }
  const onRegister = new Set((fuel?.machines ?? []).filter((m) => m.vehicleId).map((m) => m.vehicleId));
  const isMachine = (r) => r.unit.vehicles.some((v) => onRegister.has(v.vehicleId));
  const others = rows.filter((r) => !isMachine(r));
  const otherIds = new Set(others.flatMap((r) => r.unit.vehicles.map((v) => v.vehicleId)));
  const otherFills = fills ? fills.filter((f) => otherIds.has(f.vehicleId)) : null;
  const filled = otherFills ? filledByUnit(otherFills, unitFinder(others.map((r) => r.unit)), period) : null;
  const probed = others.filter((r) => r.probe);
  return {
    machinery: {
      litres: sum(issues, (x) => x.litres), fuellings: issues.length, flagged: issues.filter((x) => x.flags?.length).length,
      firstDay: issues.reduce((m, x) => (m == null || x.day < m ? x.day : m), null),
      machines: new Set(issues.map((x) => String(x.machine).toUpperCase())).size,
      byDept: [...depts.values()].sort((a, b) => b.value - a.value),
      weeks: weeks.map((w) => ({ label: w.label, litres: sum(issues.filter((x) => weekOf(x.day) === w.index), (x) => x.litres) })),
    },
    others: {
      units: others.length,
      filled: filled ? [...filled.values()].reduce((s, x) => s + x, 0) : null,
      byGroup: filled ? groups.map((g) => ({ kind: g.kind, label: g.label, value: sum(others.filter((r) => r.kind === g.kind), (r) => filled.get(r.unit.key)) })).filter((g) => g.value > 0).sort((a, b) => b.value - a.value) : [],
      weeks: otherFills ? filledByWeek(otherFills, period) : null,
      probes: {
        working: probed.filter((r) => r.probe === 'working').length,
        notReporting: probed.filter((r) => r.probe === 'notReporting').length,
        uncalibrated: probed.filter((r) => r.probe === 'uncalibrated').length,
        none: others.length - probed.length,
        fitted: probed.length,
        workingShare: probed.length ? probed.filter((r) => r.probe === 'working').length / probed.length : null,
      },
    },
  };
}

// ── Fleet utilization: machinery in hours, the other units in km ────────────
// (operator, 1 Dec 2026: "fleet utilization we need to cover both machinery which its data is coming
// from factorysuite but also ... the rest of the units"; "the machinery is all about hours not distance")

/**
 * The groups judged on engine hours wherever they are, on FactorySuite's register or not: they work
 * standing still, so the distance their trackers add up is drift and the odd move between sites
 * (operator, 1 Dec 2026: "how can generators do distance", of the excavators, dozers and compactors
 * that were counted by distance). Tractor, excavator, wheel loader, dozer, backhoe, compactor, generator.
 */
export const HOUR_KINDS = new Set(['mtr', 'ex', 'wl', 'dz', 'bh', 'comp', 'gen']);
/**
 * A standing machine's row with no distance (its tracker's km kept as gpsKm): no km, no move, no night
 * trip and no night trip among its breaches. Where machinery is kept on FactorySuite only.
 */
function withoutDistance(r) {
  return {
    ...r, gpsKm: r.km, km: 0, kmWeek: r.kmWeek.map(() => 0), kmDays: {}, movedDays: 0, moved: false, dayShiftKm: 0, nightShiftKm: 0,
    night: 0, nightKm: 0, nightWeek: r.nightWeek.map(() => 0), breaches: r.breaches - r.night,
    breachWeek: r.breachWeek.map((b, i) => b - (r.nightWeek[i] ?? 0)), noDistance: true,
  };
}
/** The days of a week the period has reached: seven, more in the last, fewer in a running month. */
export const weekDays = (w, period) => Math.max(0, Math.ceil((Math.min(w.to, period.to) - w.from) / 86_400_000));

/** The engine ran NOT_RUN_HOURS or more on at least one day of the month. */
const engineRan = (r) => Object.values(r.engineDays ?? {}).some((min) => min >= NOT_RUN_HOURS * 60);
const dayBands = (list, daysFor) => {
  const bands = { twentyFivePlus: 0, twentyOnePlus: 0, fifteenPlus: 0 };
  for (const row of list) {
    const days = Math.max(0, Number(daysFor(row)) || 0);
    if (days >= 25) bands.twentyFivePlus += 1;
    if (days >= 21) bands.twentyOnePlus += 1;
    if (days >= 15) bands.fifteenPlus += 1;
  }
  return bands;
};
const movedDayBands = (list) => dayBands(list, (r) => r.movedDays);
const engineDayBands = (list) => dayBands(list, (r) => Object.values(r.engineDays ?? {}).filter((min) => min >= NOT_RUN_HOURS * 60).length);
const addDayBands = (...bands) => Object.fromEntries(
  ['twentyFivePlus', 'twentyOnePlus', 'fifteenPlus'].map((key) => [key, bands.reduce((total, item) => total + item[key], 0)]),
);
/** The last day of the month the engine was on at all, or null. */
const lastEngineDay = (r) => Object.entries(r.engineDays ?? {}).filter(([, min]) => min > 0).map(([d]) => d).sort().pop() ?? null;

/**
 * Three parts. Machinery (units on FactorySuite's machine register) by engine hours against
 * FactorySuite's planned hours; the machines not on the register (HOUR_KINDS) by engine hours, with
 * no plan to hold them to; every other unit by distance, as the page always counted them. A machine
 * worked when its engine ran NOT_RUN_HOURS or more on a day. Pure.
 */
export function utilizationSplit(fuel, rows, period, weeks, groups, silentKeys = new Set()) {
  const first = fleetDay(period.from);
  const last = fleetDay(period.to - 1);
  const refsOf = new Map();
  for (const m of fuel?.machines ?? []) if (m.vehicleId) refsOf.set(m.vehicleId, [...(refsOf.get(m.vehicleId) ?? []), String(m.reference).toUpperCase()]);
  const plannedOf = new Map();
  for (const l of fuel?.lines ?? []) {
    if (!(l.day >= first && l.day <= last) || !PLAN_COUNTS.has(String(l.planStatus ?? '').toUpperCase())) continue;
    const k = String(l.machine).toUpperCase();
    plannedOf.set(k, (plannedOf.get(k) ?? 0) + (Number(l.plannedHours) || 0));
  }
  // Engine hours are held to planned hours over the same days: the plans' days (Mufindi's start on
  // 14 November), not the whole month (the November review: 22,992 h of the month against 13,213 h
  // planned on half of it read as 174% of plan)
  let planFrom = null;
  for (const l of fuel?.lines ?? []) {
    if (l.day >= first && l.day <= last && PLAN_COUNTS.has(String(l.planStatus ?? '').toUpperCase()) && (planFrom == null || l.day < planFrom)) planFrom = l.day;
  }
  const refs = (r) => r.unit.vehicles.flatMap((v) => refsOf.get(v.vehicleId) ?? []);
  const machines = rows.filter((r) => refs(r).length);
  const rest = rows.filter((r) => !refs(r).length);
  const offRegister = rest.filter((r) => HOUR_KINDS.has(r.kind));
  const others = rest.filter((r) => !HOUR_KINDS.has(r.kind));
  const ranDays = (r) => Object.entries(r.engineDays ?? {}).filter(([, min]) => min >= NOT_RUN_HOURS * 60);
  const engineH = (r) => (r.engineOnMin || 0) / 60;
  const plannedH = (r) => sum(refs(r), (k) => plannedOf.get(k));
  const hoursFrom = (r, from) => sum(Object.entries(r.engineDays ?? {}).filter(([d]) => d >= from), ([, min]) => min) / 60;
  // Ran and did not run over the month; engine hours and the hours a working day from `from`
  const mach = (list, from = first) => {
    const worked = list.filter(engineRan);
    const days = sum(list, (r) => ranDays(r).filter(([d]) => d >= from).length);
    const h = sum(list, (r) => hoursFrom(r, from));
    return { units: list.length, worked: worked.length, share: list.length ? worked.length / list.length : null, engineH: h, plannedH: sum(list, plannedH), perDay: days ? h / days : null, idle: list.length - worked.length };
  };
  const dist = (list) => {
    const worked = list.filter((r) => r.moved);
    const days = sum(list, (r) => r.movedDays);
    const km = sum(list, (r) => r.km);
    return { units: list.length, worked: worked.length, share: list.length ? worked.length / list.length : null, km, perDay: days ? km / days : null, idle: list.length - worked.length };
  };
  const byGroup = (list, f) => groups.map((g) => ({ kind: g.kind, label: g.label, ...f(list.filter((r) => r.kind === g.kind)) })).filter((g) => g.units > 0);
  // `last`: a machine's last day with its engine on, a vehicle's last day it moved
  const idleOf = (list, worked, lastDay) => list.filter((r) => !worked(r))
    .map((r) => ({ plate: r.unit.plate, group: fleetTypeLabel(r.kind), last: lastDay(r), silent: silentKeys.has(r.unit.key) }))
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '') || a.plate.localeCompare(b.plate, 'en', { numeric: true }));
  const movedOthers = others.filter((r) => r.moved);
  const machineryBands = engineDayBands(machines);
  const offRegisterBands = engineDayBands(offRegister);
  const othersBands = movedDayBands(others);
  return {
    machinery: {
      ...mach(machines, planFrom ?? first), byGroup: byGroup(machines, (list) => mach(list, planFrom ?? first)),
      planFrom, whole: planFrom == null || planFrom <= first, engineMonthH: sum(machines, (r) => hoursFrom(r, first)),
      dayBands: machineryBands,
      weeks: weeks.map((w) => ({ label: w.label, engineH: sum(machines, (r) => sum(Object.entries(r.engineDays ?? {}).filter(([d]) => weekOf(d) === w.index), ([, min]) => min)) / 60 })),
      idle: idleOf(machines, engineRan, lastEngineDay),
      most: [...machines].sort((a, b) => engineH(b) - engineH(a)).slice(0, 5).map((r) => ({ plate: r.unit.plate, hours: engineH(r) })),
    },
    offRegister: { ...mach(offRegister), byGroup: byGroup(offRegister, mach), idle: idleOf(offRegister, engineRan, lastEngineDay), dayBands: offRegisterBands },
    others: {
      ...dist(others), byGroup: byGroup(others, dist),
      dayBands: othersBands,
      weeks: weeks.map((w, i) => ({ label: w.label, km: sum(others, (r) => r.kmWeek[i]) })),
      idle: idleOf(others, (r) => r.moved, lastMovedDay),
      most: [...movedOthers].sort((a, b) => b.km - a.km).slice(0, 5).map((r) => ({ plate: r.unit.plate, km: r.km })),
    },
    dayBands: {
      machinery: addDayBands(machineryBands, offRegisterBands),
      vehicles: othersBands,
    },
  };
}

// ── Repairs from FactorySuite's job cards ───────────────────────────────────
// (operator, 1 Dec 2026: "repair this month should reflect what is from factory suite")

const CATEGORY = { MINOR: 'Minor', MAJOR: 'Major', OTHER: 'Other' };
const SOURCE = { WORKSHOP_RAISED: 'Workshop', DEPARTMENT_REPORT: 'Department report', SUPERVISOR_REPORT: 'Supervisor report', SCHEDULED_SERVICE: 'Scheduled service' };

/**
 * The month in FactorySuite's Auto Workshop: job cards opened (checked in) in the month, released in
 * it, work done but not yet released and still being worked on at the month's end; by category and
 * by who raised them; the median time from check-in to release; the machines in most often.
 * Cancelled cards are left out. Pure.
 */
export function workshopMonth(cards, period) {
  const t = (iso) => (iso ? Date.parse(iso) : NaN);
  const inMonth = (iso) => { const x = t(iso); return x >= period.from && x < period.to; };
  const live = (cards ?? []).filter((c) => String(c.status ?? '').toUpperCase() !== 'CANCELLED');
  const opened = live.filter((c) => inMonth(c.checkedInAt));
  const released = live.filter((c) => inMonth(c.releasedAt));
  // In at the month's end: checked in before it ended and not released by then
  const end = period.to;
  const inAtEnd = live.filter((c) => t(c.checkedInAt) < end && !(t(c.releasedAt) < end));
  const doneWaiting = inAtEnd.filter((c) => t(c.workCompletedAt) < end).length;
  const count = (list, f, names) => {
    const m = new Map();
    for (const c of list) { const k = String(f(c) ?? '').toUpperCase(); m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].map(([k, n]) => ({ label: names[k] ?? (k ? k.charAt(0) + k.slice(1).toLowerCase().replace(/_/g, ' ') : 'Not given'), value: n })).sort((a, b) => b.value - a.value);
  };
  const hours = released.filter((c) => Number.isFinite(t(c.checkedInAt))).map((c) => (t(c.releasedAt) - t(c.checkedInAt)) / 3_600_000).sort((a, b) => a - b);
  const byMachine = new Map();
  for (const c of opened) {
    const k = String(c.machine ?? '').toUpperCase();
    const m = byMachine.get(k) ?? { machine: c.machine ?? '–', cards: 0, major: 0 };
    m.cards += 1;
    if (String(c.category).toUpperCase() === 'MAJOR') m.major += 1;
    byMachine.set(k, m);
  }
  return {
    source: 'factorysuite',
    raised: opened.length, closed: released.length, inAtEnd: inAtEnd.length, doneWaiting, stillIn: inAtEnd.length - doneWaiting,
    major: opened.filter((c) => String(c.category).toUpperCase() === 'MAJOR').length,
    medianHours: hours.length ? hours[Math.floor(hours.length / 2)] : null,
    byCategory: count(opened, (c) => c.category, CATEGORY),
    bySource: count(opened, (c) => c.source, SOURCE),
    weeks: monthWeeks(period).map((w) => ({ label: w.label, opened: opened.filter((c) => weekOf(t(c.checkedInAt)) === w.index).length, released: released.filter((c) => weekOf(t(c.releasedAt)) === w.index).length })),
    top: [...byMachine.values()].sort((a, b) => b.cards - a.cards || a.machine.localeCompare(b.machine, 'en', { numeric: true })).slice(0, 8),
  };
}

// ── Words, from rules ───────────────────────────────────────────────────────

const n0 = (x) => Math.round(x).toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`;
/** "11 November": a fleet day in words. */
export const dayMonth = (ms) => new Date(ms + 3 * 3_600_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

const pctOf = (x) => `${Math.round(x * 100)}%`;

/**
 * For your attention: the points an executive acts on, each naming a department, group or unit, and its
 * page; the weightiest first (the November review: a 20 L theft led the list while a department left a
 * third of its planned work unrun and half the pump's fuellings were flagged). A small theft (under 1% of
 * the fuel measured) still shows, lower down.
 */
export function attentionPoints(rep) {
  const pts = [];
  const add = (rank, text) => pts.push({ rank, text });
  const pg = { fuel: 2, safety: 3, use: 4, mach: 5, ops: rep.machinery ? 6 : 5 };

  // The work plan: the department that left the most of its tracked operations unrun
  const m = rep.machinery;
  if (m?.judged > 0) {
    const worst = m.byDept.filter((d) => d.judged >= 10).sort((a, b) => b.notRun / b.judged - a.notRun / a.judged || b.notRun - a.notRun)[0];
    if (worst && worst.notRun / worst.judged >= 0.15) add(10, `${worst.label} did not run ${n0(worst.notRun)} of its ${n0(worst.judged)} tracked planned operations${worst.runShare != null ? ` (${pctOf(worst.runShare)} of their hours run)` : ''}. p.${pg.mach}`);
    else if (m.runShare != null && m.runShare < 0.8) add(10, `${pctOf(m.runShare)} of tracked planned hours were run. p.${pg.mach}`);
  }
  // The pump's flags, when they are common enough to mean something about how fuel is issued
  const pump = rep.fuel.split?.machinery;
  if (pump?.fuellings > 0 && pump.flagged / pump.fuellings >= 0.2) {
    const most = [...pump.byDept].sort((a, b) => b.flagged - a.flagged)[0];
    add(20, `${n0(pump.flagged)} of ${n0(pump.fuellings)} pump fuellings were flagged (${pctOf(pump.flagged / pump.fuellings)})${most?.flagged ? `, the most in ${most.label} (${n0(most.flagged)})` : ''}. p.${pg.fuel}`);
  }
  const byTheft = [...rep.fuel.theftByGroup].sort((a, b) => b.value - a.value)[0];
  if (byTheft?.value > 0) {
    const units = [...new Set(rep.fuel.cases.filter((c) => c.group === byTheft.label && !c.hidden).map((c) => c.plate))];
    const measured = pump?.litres ?? rep.fuel.filled?.total ?? null;
    const small = measured > 0 && rep.fuel.theftL / measured < 0.01;
    add(small ? 70 : 15, `${byTheft.label} lost ${n0(byTheft.value)} L to confirmed theft on ${plural(units.length, 'unit')} (${units.slice(0, 3).join(', ')}${units.length > 3 ? ', …' : ''}). p.2`);
  }
  // What cannot be seen: trackers that sent nothing all month, probes that gave no reading
  const noData = rep.use.noData ?? 0;
  const probesOff = rep.fuel.probes.notReporting ?? 0;
  if (noData > 0 || probesOff > 0) {
    const parts = [];
    if (noData > 0) parts.push(`${plural(noData, 'tracker')} sent no data all month (${pctOf(noData / rep.use.units)} of the fleet)`);
    if (probesOff > 0) parts.push(`${plural(probesOff, 'fuel probe')} gave no reading in the last week`);
    add(30, `${parts.join(', and ')}: those units cannot be judged. p.${noData > 0 ? pg.ops : pg.fuel}`);
  }
  const belt = rep.safety.seatbelt ? [...rep.safety.byGroup].sort((a, b) => b.seatbelt - a.seatbelt)[0] : null;
  if (belt?.seatbelt > 0) add(40, `${plural(belt.seatbelt, 'no-seatbelt alert')} on ${belt.label}${rep.safety.seatbelt.whole ? '' : ` (from ${dayMonth(rep.safety.seatbelt.from)})`}. p.3`);
  const worst = [...rep.safety.byGroup].sort((a, b) => b.events - a.events)[0];
  if (worst?.events > 0) add(45, `${worst.label} had the most overspeeds: ${plural(worst.events, 'overspeed')} on ${plural(worst.units ?? 0, 'unit')}. p.3`);
  // The same machine back in the workshop again and again
  const [first, second] = rep.monitoring.repairs?.top ?? [];
  if (first?.cards >= 6) add(50, `${first.machine} was booked into the workshop ${n0(first.cards)} times${second?.cards >= 6 ? ` (${second.machine} ${n0(second.cards)})` : ''}: repeat repairs. p.${pg.ops}`);
  const idle = [...rep.use.byGroup].sort((a, b) => b.idle - a.idle)[0];
  if (idle?.idle > 0) add(60, `${n0(idle.idle)} of ${n0(idle.units)} ${idle.label} units did not work all month. p.4`);
  const night = [...rep.safety.byGroup].sort((a, b) => b.night - a.night)[0];
  if (night?.night > 0) add(65, `${plural(night.night, 'night trip')} by ${night.label} (22:00–04:00). p.3`);
  const silent = rep.monitoring.silentCount ?? rep.monitoring.silent.length;
  if (silent && !noData) add(80, `${plural(silent, 'tracker')} silent at month end: their units cannot be seen. p.${pg.ops}`);
  return pts.sort((a, b) => a.rank - b.rank).slice(0, 5).map((x) => x.text);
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
