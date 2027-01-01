/**
 * Corrections to Monthly report 2 (operator, 30 Nov 2026: "when one changes something the
 * figures and charts should update accordingly", and "I should be able to correct any figure").
 *
 * The report read from the platform is the base and is never changed. A correction is a value
 * for one figure's key ("safety.g.mg:Tankers.events"); applyEdits lays them over the base and
 * works out again everything made from them, the way a sheet's formulas do:
 *
 *   a group's figure        → the fleet total, its share, the charts and the attention points
 *   a theft case's litres   → its group, its week and the total
 *   a total corrected itself  stands as typed; its parts stay as they are
 *
 * Words (the attention points, the month in brief) are written again from the corrected figures,
 * unless one was corrected itself (edits.texts).
 *
 * Pure.
 */

import { attentionPoints, briefPoints } from './execReport';
import { per1000, weekOf } from './monthlyReport';

const sum = (list, f) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);

/** What a key holds, for reading what was typed: a share, a time in hours, or a plain number. */
export function keyKind(key) {
  if (/(share|reportingAll|workingShare)$/i.test(key)) return 'share';
  if (/\.hours$|avgHours$/.test(key)) return 'hours';
  return 'number';
}

/**
 * What was typed, as the key's value: "1,234 km" → 1234; "96%" → 0.96; "2 h 15 min" → 2.25 hours,
 * "19 min" → 0.3167. Null when it is not a number.
 */
export function parseTyped(key, text) {
  const s = String(text ?? '').trim().toLowerCase().replace(/,/g, '');
  if (!s) return null;
  const kind = keyKind(key);
  if (kind === 'hours') {
    const h = s.match(/(\d+(?:\.\d+)?)\s*h/); const m = s.match(/(\d+(?:\.\d+)?)\s*min/);
    if (h || m) return (h ? Number(h[1]) : 0) + (m ? Number(m[1]) / 60 : 0);
  }
  const n = Number((s.match(/-?\d+(?:\.\d+)?/) ?? [])[0]);
  if (!Number.isFinite(n)) return null;
  if (kind === 'share') return s.includes('%') || n > 1 ? n / 100 : n;
  return n;
}

/**
 * The report with the corrections laid over it, everything made from them worked out again.
 * `edits`: { figures: { key: number }, texts: { key: string } }. The result carries `edited`,
 * the keys corrected, so the page can mark them.
 */
export function applyEdits(base, edits = {}) {
  const f = edits.figures ?? {};
  const t = edits.texts ?? {};
  const rep = structuredClone(base);
  const v = (key, x) => (Object.hasOwn(f, key) && f[key] != null && Number.isFinite(Number(f[key])) ? Number(f[key]) : x);

  // ── Fleet use: groups, then the fleet ─────────────────────────────────────
  const u = rep.use;
  for (const g of u.byGroup) {
    const k = `use.g.${g.kind}`;
    g.units = v(`${k}.units`, g.units);
    g.worked = v(`${k}.worked`, g.worked);
    g.km = v(`${k}.km`, g.km);
    g.idle = Math.max(0, g.units - g.worked);
    g.share = g.units ? g.worked / g.units : 0;
    g.kmPerWorkingDay = v(`${k}.kmPerWorkingDay`, g.workDays ? g.km / g.workDays : g.kmPerWorkingDay);
  }
  u.units = v('use.units', sum(u.byGroup, (g) => g.units));
  u.worked = v('use.worked', sum(u.byGroup, (g) => g.worked));
  u.km = v('use.km', sum(u.byGroup, (g) => g.km));
  u.workedShare = u.units ? u.worked / u.units : null;
  u.kmPerWorkingDay = v('use.kmPerWorkingDay', u.workDays ? u.km / u.workDays : u.kmPerWorkingDay);
  const applyDayBandEdits = (bands, prefix) => {
    if (!bands) return;
    for (const key of ['twentyFivePlus', 'twentyOnePlus', 'fifteenPlus']) bands[key] = v(`${prefix}.${key}`, bands[key]);
  };
  applyDayBandEdits(u.dayBands, 'use.bands');
  applyDayBandEdits(u.split?.dayBands?.machinery, 'use.split.dayBands.machinery');
  applyDayBandEdits(u.split?.dayBands?.vehicles, 'use.split.dayBands.vehicles');
  for (const g of u.dayGroups ?? []) {
    const key = `use.dayGroups.${g.kind}`;
    g.units = u.byGroup.find((x) => x.kind === g.kind)?.units ?? g.units;
    g.units25Plus = v(`${key}.units25Plus`, g.units25Plus);
    const of = g.reporting ?? g.units;
    g.share25Plus = v(`${key}.share25Plus`, of ? g.units25Plus / of : null);
    if (g.topUnit) {
      g.topUnit.days = v(`${key}.topUnit.days`, g.topUnit.days);
      g.topUnit.share = v(`${key}.topUnit.share`, g.topUnit.daysInPeriod ? g.topUnit.days / g.topUnit.daysInPeriod : null);
    }
  }
  u.silent = v('use.silent', u.silent);
  u.glance.worked = u.worked;
  u.glance.idleReporting = v('use.glance.idleReporting', u.glance.idleReporting);
  u.glance.idleSilent = v('use.glance.idleSilent', u.glance.idleSilent);
  u.weeks.forEach((w, i) => { w.km = v(`use.w.${i}.km`, w.km); });
  u.most.forEach((x, i) => { x.km = v(`use.most.${i}.km`, x.km); });
  u.least.forEach((x, i) => { x.km = v(`use.least.${i}.km`, x.km); });

  // ── Safety ───────────────────────────────────────────────────────────────
  const s = rep.safety;
  for (const g of s.byGroup) {
    const k = `safety.g.${g.kind}`;
    g.events = v(`${k}.events`, g.events);
    g.units = v(`${k}.units`, g.units);
    g.hours = v(`${k}.hours`, g.hours);
    g.night = v(`${k}.night`, g.night);
    if (g.seatbelt != null) g.seatbelt = v(`${k}.seatbelt`, g.seatbelt);
    g.km = u.byGroup.find((x) => x.kind === g.kind)?.km ?? g.km;
    g.per1000 = per1000(g.events, g.km);
  }
  s.events = v('safety.events', sum(s.byGroup, (g) => g.events));
  s.units = v('safety.units', sum(s.byGroup, (g) => g.units));
  s.hours = v('safety.hours', sum(s.byGroup, (g) => g.hours));
  s.night = v('safety.night', sum(s.byGroup, (g) => g.night));
  s.per1000 = per1000(s.events, u.km);
  if (s.seatbelt) {
    s.seatbelt.top.forEach((x, i) => { x.alerts = v(`safety.belt.${i}.alerts`, x.alerts); });
    s.seatbelt.total = v('safety.seatbelt', sum(s.byGroup, (g) => g.seatbelt));
    s.seatbelt.units = v('safety.seatbeltUnits', s.seatbelt.units);
  }
  s.weeks.forEach((w, i) => { w.events = v(`safety.w.${i}.events`, w.events); w.night = v(`safety.w.${i}.night`, w.night); });
  s.top.forEach((x, i) => { x.events = v(`safety.top.${i}.events`, x.events); x.hours = v(`safety.top.${i}.hours`, x.hours); });

  // ── Fuel: theft cases, then their groups and weeks, then the total ───────
  const fu = rep.fuel;
  fu.cases.forEach((c, i) => {
    c.litres = v(`fuel.case.${i}.litres`, c.litres);
    if (f[`fuel.case.${i}.hidden`]) c.hidden = true;
    // The feedback under each case: the control room's, or what was written here
    if (Object.hasOwn(t, `fuel.case.${i}.feedback`)) c.feedback = t[`fuel.case.${i}.feedback`] ?? '';
  });
  for (const g of fu.theftByGroup) {
    g.value = v(`fuel.g.${g.kind}.theft`, sum(fu.cases.filter((c) => c.group === g.label && !c.hidden), (c) => c.litres));
  }
  fu.theftL = v('fuel.theftL', sum(fu.theftByGroup, (g) => g.value));
  const theftUnitKeys = fu.cases.flatMap((c, i) => c.hidden ? [] : [c.vehicleId || c.plate || `case:${i}`]);
  fu.theftUnits = v('fuel.theftUnits', new Set(theftUnitKeys).size);
  fu.weeks.forEach((w, i) => {
    w.theftL = v(`fuel.w.${i}.theftL`, sum(fu.cases.filter((c) => weekOf(c.at) === i && !c.hidden), (c) => c.litres));
    if (w.filledL != null) w.filledL = v(`fuel.w.${i}.filledL`, w.filledL);
  });
  if (fu.filled) {
    for (const g of fu.filled.byGroup) g.value = v(`fuel.fill.${g.kind}`, g.value);
    fu.filled.total = v('fuel.filled', sum(fu.filled.byGroup, (g) => g.value));
  }
  const p = fu.probes;
  for (const k of ['working', 'notReporting', 'uncalibrated', 'none']) p[k] = v(`fuel.p.${k}`, p[k]);
  p.workingShare = v('fuel.p.workingShare', p.working + p.notReporting ? p.working / (p.working + p.notReporting) : null);

  // ── Monitoring and operations ────────────────────────────────────────────
  const m = rep.monitoring;
  m.reportingWeeks.forEach((w, i) => { w.share = v(`mon.w.${i}.share`, w.share); });
  m.reportingAll = v('mon.reportingAll', m.reportingAll);
  m.silentCount = v('mon.silentCount', m.silent.length);
  m.probeFaults = v('mon.probeFaults', m.probeFaults);
  if (m.repairs) { m.repairs.raised = v('mon.repairs.raised', m.repairs.raised); m.repairs.closed = v('mon.repairs.closed', m.repairs.closed); }
  if (rep.wialon) {
    const w = rep.wialon;
    w.insights.units = v('wialon.insights.units', w.insights.units);
    w.insights.episodes = v('wialon.insights.episodes', w.insights.episodes);
    w.insights.openNow = v('wialon.insights.openNow', w.insights.openNow);
    w.gnssEpisodes = v('wialon.gnssEpisodes', w.gnssEpisodes);
    w.gnssHours = v('wialon.gnssHours', w.gnssHours);
    w.probeEpisodes = v('wialon.probeEpisodes', w.probeEpisodes);
    w.probeUnits = v('wialon.probeUnits', w.probeUnits);
    w.resolvedEpisodes = v('wialon.resolvedEpisodes', w.resolvedEpisodes);
    w.unresolvedEpisodes = v('wialon.unresolvedEpisodes', w.unresolvedEpisodes);
  }
  if (rep.ops) {
    const o = rep.ops;
    o.byWeek.forEach((w, i) => { w.trips = v(`ops.w.${i}.trips`, w.trips); w.avgHours = v(`ops.w.${i}.avgHours`, w.avgHours); });
    o.trips = v('ops.trips', sum(o.byWeek, (w) => w.trips));
    o.avgHours = v('ops.avgHours', o.avgHours);
    o.tankersWithTrip = v('ops.tankersWithTrip', o.tankersWithTrip);
  }
  // Machinery against the work plan: each department's figures, then the totals and the share run
  if (rep.machinery) {
    const mc = rep.machinery;
    const FIELDS = ['shifts', 'notRun', 'hoursPlanned', 'hoursRun', 'fuelPlannedL', 'fuelIssuedL'];
    mc.byDept.forEach((d, i) => {
      for (const k of FIELDS) d[k] = v(`mach.d.${i}.${k}`, d[k]);
      // The share run is of the planned hours the trackers could judge (lib/execReport machineryPlan)
      d.runShare = d.hoursTracked ? Math.min(1, d.hoursRun / d.hoursTracked) : null;
    });
    for (const k of FIELDS) mc[k] = v(`mach.${k}`, sum(mc.byDept, (d) => d[k]));
    mc.hoursTracked = sum(mc.byDept, (d) => d.hoursTracked);
    mc.runShare = v('mach.runShare', mc.hoursTracked ? Math.min(1, mc.hoursRun / mc.hoursTracked) : null);
    mc.noPlanCount = v('mach.noPlanCount', mc.noPlanCount);
  }

  // ── Words, written again from the corrected figures ──────────────────────
  rep.attention = attentionPoints(rep).map((x, i) => t[`att.${i}`] ?? x);
  rep.brief = briefPoints(rep).map((x, i) => t[`brief.${i}`] ?? x);
  rep.edited = new Set([...Object.keys(f).filter((k) => f[k] != null), ...Object.keys(t).filter((k) => t[k] != null)]);
  return rep;
}
