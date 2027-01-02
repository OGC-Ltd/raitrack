// Follow-up on the Driver Conduct Report (operator, 1 Nov 2026): which
// vehicles need someone to act, and what was done.
//
// ## A case is one vehicle on one day
//
// Following up every alarm would bury the operators under hundreds of harsh
// events. A case gathers a vehicle's incidents for a fleet day, and opens when
// that day has any no-seatbelt, on-phone or camera-covered incident, or at
// least CASE_HARSH_MIN harsh events. A vehicle flagged "Check sensor" whose day
// is only harsh events opens none: that is the workshop's, not the driver's.
//
// ## Two states
//
//   pending        nobody has acted yet (overdue after OVERDUE_MS)
//   action taken   with what was done, a note, who and when
//
// A driver with ESCALATE_CASES or more cases in ESCALATE_DAYS is flagged for
// escalation: the phone call is not working.
//
// ## Kept on the server
//
// fleet-server reports/driver-conduct, since 2 Nov 2026 (api/driverConduct):
// the page works the cases out when it runs the report and sends them; the
// server folds them in and keeps what operators recorded. Before, each
// browser kept its own list, so the count beside Reports differed from
// machine to machine; loadCases reads what a browser still holds, once, to
// move it over (lib/conductMove).

import { behaviourRows, fleetDay, dayStart, daysCovering } from './fleetReports';
import { keyOf } from './fleetGroups';

/**
 * Alarms marked "False alarm" on the Dashcam Alarms page should not count
 * here, or on the Driver Conduct report's own table (operator, 18 Dec 2026).
 * Applied once, before anything is counted — the page that reads every
 * alarm unfiltered (so a marked one can still be found and un-marked) is a
 * different read entirely (api/vssAlarms fetchVssIncidents).
 */
export function excludeFakeAlarms(alarms, excludedIds) {
  if (!excludedIds || excludedIds.size === 0) return alarms ?? [];
  return (alarms ?? []).filter((a) => !excludedIds.has(a.id));
}

/**
 * What may be recorded as done about a case. "Supervisor informed" and "No
 * action needed" were dropped on 16 Dec 2026 (operator): neither is an action
 * on the driver, and together they were closing cases without anything having
 * been done. Cases already carrying them keep them — see actionOptions.
 */
export const ACTIONS = [
  'Driver called',
  'Verbal warning',
  'Written warning',
  'Referred for training',
  // Added 16 Dec 2026: many of these drivers work for a haulier, not the
  // customer, so telling their employer IS the action taken.
  'Reported to employer',
];

/**
 * The actions to offer on one case: the list, plus whatever that case already
 * holds if it is no longer on it. Without this, opening a case recorded as
 * "Supervisor informed" would show no action chosen, and saving would quietly
 * replace a true record of what was done.
 */
export function actionOptions(current = null) {
  return current && !ACTIONS.includes(current) ? [...ACTIONS, current] : ACTIONS;
}

export const CASE_HARSH_MIN = 5;
export const ESCALATE_CASES = 3;
export const ESCALATE_DAYS = 7;
export const OVERDUE_MS = 24 * 3600_000;
/** The most cases the server lists (fleet-server driver-conduct MAX_CASES): a list this long may be cut short. */
export const SERVER_CASES_MAX = 10_000;
const DAY = 24 * 3600_000;

export const caseId = (unitKey, day) => `${unitKey}|${day}`;

/** "2 on phone, 1 camera covered, 5 harsh". */
export function incidentWords(c) {
  const parts = [];
  if (c.phone) parts.push(`${c.phone} on phone`);
  if (c.seatbelt) parts.push(`${c.seatbelt} no seatbelt`);
  if (c.covered) parts.push(`${c.covered} camera covered`);
  const harsh = (c.accel ?? 0) + (c.brake ?? 0) + (c.corner ?? 0);
  if (harsh) parts.push(`${harsh} harsh`);
  return parts.join(', ') || 'No incidents';
}

/** Does this vehicle-day call for follow-up? */
export function opensCase(r) {
  // Any cornering, seatbelt, phone or camera-covered incident opens a case immediately.
  const seen = (r.seatbelt ?? 0) + (r.phone ?? 0) + (r.covered ?? 0) + (r.corner ?? 0);
  if (seen > 0) return true;
  if (r.suspect) return false;
  // Acceleration and braking need 5 or more to open a case.
  return (r.accel ?? 0) + (r.brake ?? 0) >= CASE_HARSH_MIN;
}

/**
 * Is [a, b) inside the stretches the dashcam alarms were fully read over?
 * `read` is a list of [from, to) windows; null means every day is known (a
 * fleet with no dashcams, or a caller that read them all at once).
 */
export function camKnown(read, a, b) {
  if (read == null) return true;
  let reach = a;
  for (const [x, y] of [...read].sort((p, q) => p[0] - q[0])) {
    if (x > reach) break;
    if (y > reach) reach = y;
    if (reach >= b) return true;
  }
  return reach >= b;
}

const SEEN = ['seatbelt', 'phone', 'covered'];

/**
 * The cases a report run finds: one per vehicle per fleet day in the period
 * that opens one, worked out a day at a time. The records are sorted into
 * their days first, so each day reads only its own (a month of Sukari was 31
 * passes over every record, with every unit's dispatch runs, and froze the
 * page for 25 s, 25 Nov 2026).
 *
 * A day whose dashcam alarms were not all read (`dashcamRead`: before the
 * dashcam's reach, a day that timed out or came back incomplete) still opens
 * its cases from the harsh driving and what operators logged, which do not
 * depend on the dashcam; its no seatbelt, on phone and camera covered are
 * never lowered below the case the server holds (`stored`), since the server
 * takes a run's counts as they are. Where a case of such a day is not among
 * `stored` and the list may be cut short (`storedAll` false), it is left out.
 */
export function casesFromRun(units, harsh, alarms, { from, to, dashcams, logged, runs, dashcamRead = null, stored = null, storedAll = true }) {
  const days = daysCovering(from, to);
  if (!days.length) return [];
  const first = dayStart(days[0]);
  const slot = (t) => (Number.isFinite(t) && t >= from && t < to ? Math.floor((t - first) / DAY) : -1);
  const byDay = days.map(() => ({ harsh: [], alarms: [], logged: [] }));
  for (const e of harsh ?? []) { const i = slot(Date.parse(e?.ts)); if (byDay[i]) byDay[i].harsh.push(e); }
  for (const a of alarms ?? []) { const i = slot(a?.occurredMs); if (byDay[i]) byDay[i].alarms.push(a); }
  for (const e of logged ?? []) { const i = slot(e?.at); if (byDay[i]) byDay[i].logged.push(e); }
  const held = stored instanceof Map ? stored : new Map((stored ?? []).map((c) => [c.id, c]));

  const out = [];
  days.forEach((day, i) => {
    const a = Math.max(from, dayStart(day));
    const b = Math.min(to, dayStart(day) + DAY);
    if (b <= a) return;
    const known = !dashcams || camKnown(dashcamRead, a, b);
    const recs = byDay[i];
    const rows = known
      ? behaviourRows(units, recs.harsh, recs.alarms, { from: a, to: b, dashcams, logged: recs.logged, runs })
      // Unknown camera counts: what operators logged stands for them, as on a fleet with none
      : behaviourRows(units, recs.harsh, [], { from: a, to: b, dashcams: false, logged: recs.logged, runs });
    for (const r of rows) {
      const id = caseId(r.unit.key, day);
      const old = held.get(id);
      const seen = Object.fromEntries(SEEN.map((k) => [k, known ? r[k] : Math.max(r[k] ?? 0, old?.[k] ?? 0)]));
      if (!opensCase({ ...r, ...seen })) continue;
      if (!known && !old && !storedAll) continue;
      out.push({
        id,
        day,
        unitKey: r.unit.key,
        plate: r.unit.plate,
        group: r.unit.group ?? null,
        driver: r.driver ?? '',
        accel: r.accel, brake: r.brake, corner: r.corner, ...seen,
        openedAt: r.firstAt ?? old?.openedAt ?? a,
      });
    }
  });
  return out;
}

/**
 * The pending cases a run shows were opened on false alarms alone: with the
 * alarms marked "False alarm" taken out, nothing is left that opens a case
 * (operator, 2 Jan 2027). The server closes them (api/driverConduct sendFound).
 *
 * A case is named only when this run saw everything it was opened on: the
 * day's dashcam alarms were all read, and with the false ones put back each
 * count is at least the case's own. A run that missed something (hours picked,
 * harsh driving that did not load, cornering over more than a day) closes none.
 *
 * `alarms`: the ones that count; `falseAlarms`: the ones marked false.
 * @returns {string[]} case ids
 */
export function falseAlarmCases(units, harsh, alarms, falseAlarms, { from, to, dashcams, logged, runs, dashcamRead = null, stored = [] }) {
  if (!dashcams || !falseAlarms?.length) return [];
  const byDay = new Map();
  for (const c of stored ?? []) {
    if (c.status !== 'pending') continue;
    const l = byDay.get(c.day);
    if (l) l.push(c); else byDay.set(c.day, [c]);
  }
  const out = [];
  for (const day of daysCovering(from, to)) {
    const start = dayStart(day);
    const a = Math.max(from, start);
    const b = Math.min(to, start + DAY);
    const cases = byDay.get(day);
    const on = (t) => t >= a && t < b;
    const marked = falseAlarms.filter((x) => on(x?.occurredMs));
    if (!cases || !marked.length || !camKnown(dashcamRead, a, b)) continue;
    const keys = new Set(cases.map((c) => c.unitKey));
    const mine = units.filter((u) => keys.has(u.key));
    const harshDay = (harsh ?? []).filter((e) => on(Date.parse(e?.ts)));
    const alarmsDay = (alarms ?? []).filter((x) => on(x?.occurredMs));
    const rowsOf = (list) => new Map(behaviourRows(mine, harshDay, list, { from: a, to: b, dashcams, logged, runs }).map((r) => [r.unit.key, r]));
    const all = rowsOf([...alarmsDay, ...marked]);
    const valid = rowsOf(alarmsDay);
    for (const c of cases) {
      const was = all.get(c.unitKey);
      if (!was || !opensCase(was)) continue;
      if (!['accel', 'brake', 'corner', ...SEEN].every((k) => (was[k] ?? 0) >= (c[k] ?? 0))) continue;
      const now = valid.get(c.unitKey);
      if (!now || !opensCase(now)) out.push(c.id);
    }
  }
  return out;
}

/**
 * The stored cases with a run's findings folded in: counts and driver are the
 * run's (it read the records), status and action stay what operators set.
 */
export function mergeCases(stored, found) {
  const byId = new Map(stored.map((c) => [c.id, c]));
  for (const f of found) {
    const old = byId.get(f.id);
    byId.set(f.id, old
      ? { ...old, ...f, status: old.status, action: old.action, note: old.note, by: old.by, actedAt: old.actedAt, openedAt: Math.min(old.openedAt ?? f.openedAt, f.openedAt) }
      : { ...f, status: 'pending', action: null, note: '', by: '', actedAt: null });
  }
  return [...byId.values()].sort((x, y) => x.openedAt - y.openedAt);
}

/** Record what was done; or, with action null, put the case back to pending. */
export function recordAction(list, id, { action, note = '', by = '', at = Date.now() }) {
  return list.map((c) => (c.id !== id ? c
    : action
      ? { ...c, status: 'done', action, note: String(note).slice(0, 1000), by, actedAt: at }
      : { ...c, status: 'pending', action: null, note: '', by: '', actedAt: null }));
}

export const isOverdue = (c, now = Date.now()) => c.status === 'pending' && now - c.openedAt > OVERDUE_MS;

const whoOf = (c) => (c.driver ? `d:${c.driver.toLowerCase()}` : `v:${c.unitKey}`);

/**
 * The ids of the cases whose driver (or, with none named, vehicle) has had
 * ESCALATE_CASES cases in ESCALATE_DAYS up to that one. Worked out once per
 * list: asked per row of the Follow-up table it was every case against every
 * case, a fifth of a second on each render of 1,000 (25 Nov 2026).
 */
export function escalations(all) {
  const by = new Map();
  for (const c of all ?? []) {
    const t = dayStart(c.day);
    if (!Number.isFinite(t)) continue;
    const k = whoOf(c);
    const l = by.get(k);
    if (l) l.push(t); else by.set(k, [t]);
  }
  for (const l of by.values()) l.sort((x, y) => x - y);
  // How many of a sorted list fall in [lo, hi)
  const lowest = (l, v) => { let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] < v) lo = m + 1; else hi = m; } return lo; };
  const out = new Set();
  for (const c of all ?? []) {
    const l = by.get(whoOf(c));
    if (!l) continue;
    const end = dayStart(c.day) + DAY;
    if (lowest(l, end) - lowest(l, end - ESCALATE_DAYS * DAY) >= ESCALATE_CASES) out.add(c.id);
  }
  return out;
}

/** The driver (or, with none named, the vehicle) has had ESCALATE_CASES cases in ESCALATE_DAYS up to this one. */
export const needsEscalation = (c, all) => escalations(all).has(c.id);

/** One word for a vehicle over a period: its worst open case, or how it stands. */
export function statusWord(cases) {
  if (!cases?.length) return 'No case';
  // Overdue removed (operator, 9 Nov 2026): all open cases show as Pending regardless of age.
  if (cases.some((c) => c.status === 'pending')) return 'Pending';
  return 'Action taken';
}

/** The cases of a period, for the report and its PDF. */
export function periodCases(all, { from, to }) {
  const first = fleetDay(from);
  const last = fleetDay(to - 1);
  return all.filter((c) => c.day >= first && c.day <= last);
}

// ── what a browser held before the server ───────────────────────────────────

const keyFor = (orgId) => `ft-followup-cases:${orgId}`;

export function loadCases(orgId) {
  if (!orgId) return [];
  try {
    const list = JSON.parse(localStorage.getItem(keyFor(orgId)) ?? '[]');
    return Array.isArray(list) ? list.filter((c) => c && c.id && c.day) : [];
  } catch { return []; }
}

/** Saves a list in this browser. Only the tests and the move use it now. */
export function saveCases(orgId, list) {
  try { localStorage.setItem(keyFor(orgId), JSON.stringify(list)); return true; } catch { return false; }
}

/** Forgets this browser's list, once the server holds it. */
export function forgetCases(orgId) {
  try { localStorage.removeItem(keyFor(orgId)); } catch { /* nothing kept */ }
}

export function exportCases(list, orgCode, typeOf = null) {
  // Each case's vehicle type, as on the tables (operator, 21 Dec 2026). Read
  // from the fleet's list when exported, never stored on the case: Import drops it.
  const cases = typeOf ? list.map((c) => ({ ...c, type: typeOf(c) })) : list;
  return JSON.stringify({ kind: 'followup-cases', org: orgCode ?? null, exportedAt: new Date().toISOString(), cases }, null, 1);
}

/**
 * What a case's Type column says. Where the fleet keeps groups (Menengai:
 * Tankers, Finished Goods, Van Sales …) it is the vehicle's group, named as
 * in the page's group picker (operator, 21 Dec 2026: "type should either be
 * FG, van sales etc, not the type of vehicle"); elsewhere it is the vehicle
 * type the Report shows. Units are the report's (fleetGroups scopeUnits),
 * matched by key, then by plate.
 * @returns {(c: object) => string}
 */
export function caseTypes(units) {
  const byKey = new Map();
  for (const u of units ?? []) {
    const label = u?.group || u?.type;
    if (!label) continue;
    for (const k of [u.key, keyOf(u.plate)]) if (k && !byKey.has(k)) byKey.set(k, label);
  }
  return (c) => byKey.get(c?.unitKey) ?? byKey.get(keyOf(c?.plate)) ?? '';
}

/** Merge an exported file: a case held already keeps whichever record was acted on last. */
export function importCases(list, text) {
  const data = JSON.parse(text);
  // `type` is the vehicle type an Export adds for the reader; it is not part of a case
  const incoming = (Array.isArray(data) ? data : data?.cases ?? []).filter((c) => c && c.id && c.day)
    .map((c) => { const { type, ...rest } = c; return type === undefined ? c : rest; }); // eslint-disable-line no-unused-vars
  const byId = new Map(list.map((c) => [c.id, c]));
  let added = 0;
  for (const c of incoming) {
    const old = byId.get(c.id);
    if (!old) { byId.set(c.id, c); added += 1; continue; }
    if ((c.actedAt ?? 0) > (old.actedAt ?? 0)) byId.set(c.id, { ...old, ...c });
  }
  return { list: [...byId.values()].sort((x, y) => x.openedAt - y.openedAt), added };
}

/**
 * The names the Record action dialog offers under "Feedback provided by"
 * (fleet-server reports/conduct-supervisors): the organisation's list merged
 * with the names already used on its cases, most-used first.
 *
 * `current` is what the case holds now. It is always among the options, even
 * when it is on neither list — a case recorded before the list existed, or by
 * someone whose name has since been taken off it, must still be able to be
 * saved unchanged. Without this the dialog would quietly replace that name
 * with whichever option happened to be first.
 */
export function feedbackOptions(people, current = '') {
  const list = (people ?? []).filter((p) => p && typeof p.name === 'string' && p.name.trim())
    .map((p) => ({ name: p.name.trim(), title: p.title ?? '', cases: p.cases ?? 0, onList: Boolean(p.onList) }));
  const name = (current ?? '').trim();
  if (name && !list.some((p) => p.name === name)) {
    list.unshift({ name, title: '', cases: 0, onList: false });
  }
  return list;
}
