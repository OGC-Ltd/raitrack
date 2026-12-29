// The Movements report as a table the operator can edit before the PDF
// (operator, 2026-11-02). The server answers the report as data
// (reports/movements); the operator may change a row's location or direction,
// or leave a row out; the edited report goes back to the server, which draws
// the PDF from it (POST reports/movements.pdf).
//
// Edits are kept apart from the report, keyed by vehicleId, so Reset is just
// dropping them and the server's answer is never changed in place.
//
// Pure: no React, no network.

import { unitKey, vehicleKeys } from './fleetGroups';
import { dayStart, byPlate } from './fleetReports';

/** The Direction column's words, as the PDF prints them. */
/**
 * The Direction column's words, read against the report's site: MORL for
 * Menengai, the organisation's own elsewhere ("To Sukari"; operator, 2 Nov).
 */
export const directionWords = (site = 'MORL') => ({
  to: `To ${site}`, from: `From ${site}`, at: `At ${site}`, moving: '-', stopped: 'Stopped',
  // Menengai's silent units stand at RAIMDF, the others are not reporting
  // (operator, 2 Nov / 3 Nov: "remove no fix")
  'no-fix': site === 'MORL' ? 'At RAIMDF' : 'Not reporting',
  // Menengai's units at the Nairobi depot (lib/stoUnits)
  'sto-at': 'At STO',
});
export const DIRECTION = directionWords('MORL');
export const STATES = Object.keys(DIRECTION);
/**
 * The Direction dropdown's choices (operator, 3 Nov: "remove the no fix", "we
 * do not need the moving at all"): a silent unit's state, or a moving one's
 * with no direction ("-"), stays on its own row but is not offered on others.
 */
const UNOFFERED = new Set(['no-fix', 'moving']);
const STO_STATES = new Set(['sto-at']);
export const statesFor = (row) => STATES.filter((s) => (!UNOFFERED.has(s) || row.state === s)
  // Menengai's units may be set At STO
  && (!STO_STATES.has(s) || row.state === s || (row.stoSite && s === 'sto-at')));

/** Moving, as the server reads it: this fast or faster on a fix inside the window. */
export const MOVING_KMH = 5;

/**
 * Is the unit moving now? Its Location cell is filled green (operator, 2026-11-02).
 * Pass the row as edited: one the operator set to Stopped or not reporting is not
 * moving, whatever the last speed said. The server reads it the same way.
 */
// ── distance and fuel over the range (operator, 5 Nov 2026: "add a column for
// distance covered ... include the fuel consumed column"; "No probe" for a unit
// without a fuel sensor). Over the WHOLE range the report was run for, not each
// day of it (operator, 15 Dec 2026), so every day's sheet carries the same figure
// and a month's report says how far each unit went that month. `row.trip`, set by
// the page from each unit's readings (api/fleetReports loadDistances):
// { km, usedL, fuelSeen, fuelSensor, readings }.

/** "12.4 km" covered over the whole range; "-" when it was not read or sent nothing in it. */
export function distanceText(row) {
  const t = row?.trip;
  if (!t || !t.readings) return '-';
  return `${(t.km ?? 0).toFixed(1)} km`;
}

/** "3.2 L" used over the whole range; "No probe" for a unit without a fuel sensor; "-" when it cannot be told. */
export function fuelText(row) {
  const t = row?.trip;
  if (!t || !t.readings) return '-';
  if (!t.fuelSensor) return 'No probe';
  return t.fuelSeen ? `${(t.usedL ?? 0).toFixed(1)} L` : '-';
}

/**
 * Fuel consumption over the whole range, km per litre (operator, 5 Nov 2026: "can we be
 * able to calculate the fuel consumption?"; km/L). Only over at least
 * CONSUMPTION_MIN_KM with some fuel used: a van that moved 0.4 km on 0.3 L in an
 * hour has no consumption worth printing.
 */
export const CONSUMPTION_MIN_KM = 5;
/** The Consumption column, taken off for now (operator, 5 Nov 2026: "we temporarily remove the consumption column"): true puts it back. */
export const SHOW_CONSUMPTION = false;
export function consumptionText(row) {
  const t = row?.trip;
  if (!t || !t.readings) return '-';
  if (!t.fuelSensor) return 'No probe';
  if (!t.fuelSeen || !(t.usedL > 0) || !((t.km ?? 0) >= CONSUMPTION_MIN_KM)) return '-';
  return `${(t.km / t.usedL).toFixed(1)} km/L`;
}

/**
 * A range's days folded into ONE report, each unit on a single row (operator,
 * 15 Dec 2026: "why do we have same unit appearing twice in the sheet").
 *
 * The report is read a fleet day at a time, which is right for the reading and
 * wrong for the sheet: a month gave 31 sections of the same units, and once
 * Distance became the range's total those sections were identical. A range now
 * answers the questions a range can answer — where each unit was last seen, and
 * how far it went over the whole range — once per unit.
 *
 * A unit keeps the row carrying its NEWEST reading, so Last coordinates, Location,
 * Speed and Direction are where it was last seen in the range, not where it was on
 * the first day. A unit that went silent part way through therefore shows the last
 * position it did report, with the state it had then — Last coordinates carries that
 * moment, so a date weeks before the report's own says plainly what happened. A unit
 * that never reported at all keeps the last day's row.
 *
 * Groups keep the order they first appear in. One report in, the same report out.
 */
export function foldDays(reports) {
  const list = (reports ?? []).filter(Boolean);
  if (list.length < 2) return list[0] ?? null;
  const last = list[list.length - 1];
  const order = [];
  const byGroup = new Map();
  for (const report of list) {
    for (const g of report.groups ?? []) {
      if (!byGroup.has(g.name)) { byGroup.set(g.name, new Map()); order.push(g.name); }
      const rows = byGroup.get(g.name);
      for (const row of g.rows ?? []) {
        const seen = rows.get(row.vehicleId);
        // Later day wins; among readings, the later reading does
        if (!seen || (row.lastAt ?? -Infinity) >= (seen.lastAt ?? -Infinity)) rows.set(row.vehicleId, row);
      }
    }
  }
  return {
    ...last,
    from: list[0].from,
    to: last.to,
    hours: Math.round((last.to - list[0].from) / 3_600_000),
    groups: order.map((name) => ({
      ...(last.groups ?? []).find((g) => g.name === name) ?? { name },
      name,
      rows: [...byGroup.get(name).values()],
    })),
  };
}

/** Each unit's distance and fuel over the report's whole range, from loadDistances' answer (Map vehicleId → summary). */
export function withTrips(report, perVehicle) {
  return { ...report, groups: report.groups.map((g) => ({ ...g, rows: g.rows.map((r) => (perVehicle?.has(r.vehicleId) ? { ...r, trip: perVehicle.get(r.vehicleId) } : r)) })) };
}

/** The Fuel used column, taken off for now (operator, 5 Nov 2026: "let's remove the column for fuel consumption"): true puts it back. */
export const SHOW_FUEL_USED = false;

export function isMoving(row) {
  return row.lastAt != null && !row.stale && row.state !== 'stopped' && row.state !== 'no-fix'
    && (row.speedKmh ?? 0) >= MOVING_KMH;
}

/** The Mombasa loading point and its radius (operator, 2026-11-02), as the server has it. */
export const MOMBASA_LOADING = { lat: -4.04579, lng: 39.65165, radiusM: 1000 };

const rad = (d) => (d * Math.PI) / 180;
function metres(lat1, lng1, lat2, lng2) {
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/**
 * Is the unit loading in Mombasa? Its last fix, inside the window, is within
 * 1 km of the loading point: its Location cell is filled orange, ahead of green.
 */
export function isLoading(row) {
  return row.lastAt != null && !row.stale && row.lat != null && row.lng != null
    && metres(row.lat, row.lng, MOMBASA_LOADING.lat, MOMBASA_LOADING.lng) <= MOMBASA_LOADING.radiusM;
}

/** The PDF's tints for the rows heading somewhere or standing at MORL. */
export const TINT = { to: '#e3f1dc', from: '#fbe4d3', at: '#fdf3c9' };

const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Nairobi', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).formatToParts(ms).map((p) => [p.type, p.value]));

/** "18.06.2025 07:56:26", as the PDF and the operator's sheet write it. */
export function stamp(ms) {
  if (ms == null) return '-';
  const p = parts(ms);
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Place names swapped for the organisation's own, by organisation code
 * (operator, 11 Nov 2026: Aquamist's "locations named as mvita, liwaton to be
 * swapped with Aquamist Mombasa"). The whole location is replaced when any
 * pattern matches, so "Liwatoni, Mvita, Mombasa" reads "Aquamist Mombasa".
 */
export const PLACE_SWAPS = {
  AQUAMIST: [{ match: /\b(mvita|liwatoni?)\b/i, to: 'Aquamist Mombasa' }],
};

/** The location as the organisation names it: swapped when it matches PLACE_SWAPS, else as given. */
export function swapPlace(location, orgCode) {
  if (location == null) return location;
  const swaps = PLACE_SWAPS[String(orgCode ?? '').trim().toUpperCase()] ?? [];
  const hit = swaps.find((s) => s.match.test(String(location)));
  return hit ? hit.to : location;
}

/** The report with every row's location swapped as PLACE_SWAPS says for its organisation. */
export function withPlaceSwaps(report) {
  if (!report || !PLACE_SWAPS[String(report.orgCode ?? '').trim().toUpperCase()]) return report;
  return {
    ...report,
    groups: (report.groups ?? []).map((g) => ({ ...g, rows: (g.rows ?? []).map((r) => ({ ...r, location: swapPlace(r.location, report.orgCode) })) })),
  };
}

/** The events picked on the report (stops, overspeeding, …) with their places swapped the same way. */
export function withEventPlaceSwaps(events, orgCode) {
  if (!events || !PLACE_SWAPS[String(orgCode ?? '').trim().toUpperCase()]) return events;
  return events.map((e) => (e?.place == null ? e : { ...e, place: swapPlace(e.place, orgCode) }));
}

/** The row as it now reads: the server's row with the operator's edit over it. */
export function editedRow(row, edit) {
  if (!edit) return row;
  return {
    ...row,
    ...(edit.location !== undefined ? { location: edit.location.trim() || null } : {}),
    ...(edit.state !== undefined ? { state: edit.state } : {}),
  };
}

/** Does this typed location differ from the server's? Spaces at the ends do not count. */
export function locationChanged(row, typed) {
  return (String(typed ?? '').trim() || null) !== (row.location ?? null);
}

/** Has the operator changed anything on this row? */
export function isEdited(row, edit) {
  if (!edit) return false;
  return Boolean(edit.removed)
    || (edit.location !== undefined && locationChanged(row, edit.location))
    || (edit.state !== undefined && edit.state !== row.state);
}

/** The overview's figures from the rows kept, as the server counts them. */
export function countRows(groups) {
  const counts = { to: 0, from: 0, at: 0, moving: 0, stopped: 0, 'no-fix': 0, 'sto-at': 0, stale: 0, total: 0 };
  for (const g of groups) for (const r of g.rows) { counts[r.state] = (counts[r.state] ?? 0) + 1; counts.total += 1; if (r.stale) counts.stale += 1; }
  return counts;
}

/**
 * The report with the edits applied and the left-out rows gone: what the PDF
 * is drawn from. Groups left empty are dropped.
 * @param {object} report  the server's answer
 * @param {Record<string, {location?: string, state?: string, removed?: boolean}>} edits  by vehicleId
 */
export function applyEdits(report, edits) {
  const groups = report.groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => !edits[r.vehicleId]?.removed).map((r) => editedRow(r, edits[r.vehicleId])) }))
    .filter((g) => g.rows.length);
  return { ...report, groups, counts: countRows(groups) };
}

/** How many rows the operator changed (location or direction) and left out: printed on the PDF. */
export function editCounts(report, edits) {
  let changed = 0;
  let removed = 0;
  for (const g of report.groups) {
    for (const r of g.rows) {
      const e = edits[r.vehicleId];
      if (e?.removed) removed += 1;
      else if (isEdited(r, e)) changed += 1;
    }
  }
  return { changed, removed };
}

/** What the server needs to draw the edited PDF, and nothing it would ignore. */
export function pdfRequest(report, edits) {
  const { hours, from, to, morl, groups } = applyEdits(report, edits);
  return { hours, from, to, morl, site: report.site ?? 'MORL', groups, edits: editCounts(report, edits) };
}

/**
 * Outside Menengai the server groups the report by vehicle type, and each
 * type is a report of its own in the PDF (operator, 2 Nov: "split the report
 * into the various types of vehicles. So you should have 3 or 4 reports").
 * Menengai keeps one report a day, its groupings as sections.
 */
export const splitsByType = (report) => !/^MENENGAI$/i.test(String(report?.orgCode ?? ''));

/** The PDF's reports: a day each, or outside Menengai a type a day; only the types picked, none left empty. */
export function pdfRequests(reports, edits, picked) {
  return reports.flatMap((r, i) => {
    const kept = onlyTypes(r, picked);
    const whole = pdfRequest(kept, edits[i] ?? {});
    if (!splitsByType(r)) return [whole];
    const each = kept.groups
      .map((g) => pdfRequest(onlyTypes(r, [g.name]), edits[i] ?? {}))
      .filter((q) => q.groups.some((g) => g.rows.length));
    return each.length ? each : [whole];
  });
}

// ── windows and vehicle types (operator, 2026-11-02) ─────────────────────────

const HOUR = 3_600_000;
/**
 * The longest range the Movements report will run (operator, 15 Dec 2026:
 * "custom range where I can generate a report even for a month").
 *
 * It was 7 for as long as the Movements PDF posted the whole report back to a
 * route holding the default 1 MB body; a month of a large fleet does not fit
 * in that. The route takes the same 8 MB the Geofences, TAT and Speed reports
 * already have (fleet-server app.ts), so the limit is now what a run costs,
 * not what the body allows.
 *
 * A long range is SLOW and deliberately so: the report reads one request per
 * day, in order, plus a distance-and-fuel read per day, and the day cache
 * holds only the last 8 days. A month is around 60 requests, most of them
 * cold. The page says so before the run rather than appearing to hang.
 */
export const MAX_MOVEMENT_DAYS = 31;
/** Beyond this many days, the page warns that the run will take a while. */
export const SLOW_MOVEMENT_DAYS = 8;
/**
 * The Deliveries report keeps the old 7.
 *
 * It is a different shape of work: every day it also reads each tracker's
 * readings to place the stops, so a month of it is far more than a month of
 * Movements. Raising that is its own decision, with its own measurement.
 */
export const MAX_DELIVERY_DAYS = 7;
/** The last-hours windows, shortest first: the page opens on the first. */
export const LAST_HOURS = [1, 2, 4];

/**
 * The windows a choice covers, oldest first: the last `hours` up to now, or
 * the same hours on every day of a range ("07:00 to 08:00" each day; an end at
 * or before the start runs past midnight into the next day). A window still
 * running stops at now; one not yet begun is left out.
 * @param {{ mode: 'last', hours: number } | { mode: 'days', fromDay: string, toDay: string, start: number, end: number }} sel
 */
export function movementWindows(sel, now = Date.now(), maxDays = MAX_MOVEMENT_DAYS) {
  if (sel.mode === 'last') return [{ from: now - sel.hours * HOUR, to: now }];
  const out = [];
  for (let d = sel.fromDay; d <= sel.toDay && out.length < maxDays; d = nextDay(d)) {
    const from = dayStart(d) + sel.start * HOUR;
    const to = dayStart(d) + (sel.end > sel.start ? sel.end : sel.end + 24) * HOUR;
    if (from < now) out.push({ from, to: Math.min(to, now) });
  }
  return out;
}
const nextDay = (key) => new Date(Date.parse(`${key}T12:00:00Z`) + 24 * HOUR).toISOString().slice(0, 10);

/** Why a days-and-hours choice cannot run, or null. */
export function windowsProblem(sel, now = Date.now(), maxDays = MAX_MOVEMENT_DAYS) {
  if (sel.mode === 'last') return null;
  if (!sel.fromDay || !sel.toDay) return 'Pick the first and last day';
  if (sel.toDay < sel.fromDay) return 'The last day is before the first';
  const days = Math.round((dayStart(sel.toDay) - dayStart(sel.fromDay)) / (24 * HOUR)) + 1;
  if (days > maxDays) return `${maxDays} days at most`;
  if (sel.start === sel.end % 24 && !(sel.start === 0 && sel.end === 24)) return 'The hours start and end at the same time';
  if (!movementWindows(sel, now, maxDays).length) return 'These hours have not begun yet';
  return null;
}

/** The vehicle types the reports hold: their groupings ("CPO - Menengai"), CPO first. */
export function vehicleTypes(reports) {
  const names = new Set();
  for (const r of reports) for (const g of r.groups) names.add(g.name);
  // Groups from the fleet list keep its order (Tankers, Finished Goods, …), and
  // vehicle types the server's (the largest first, Other last)
  if (reports.some((r) => r.byList || splitsByType(r))) return [...names];
  return [...names].sort((a, b) => (/^CPO\b/i.test(a) ? 0 : 1) - (/^CPO\b/i.test(b) ? 0 : 1) || a.localeCompare(b));
}

/** The types picked when the page opens: the CPO groupings (Menengai's Tankers), or every one when there is none. */
export function defaultTypes(types) {
  const cpo = types.filter((t) => /^(CPO\b|Tankers$)/i.test(t));
  return cpo.length ? cpo : types;
}

export const NOT_ON_LIST = 'Not on the list';

/**
 * Groups whose units are listed by when they last reported, newest first
 * (operator, 29 Dec 2026: light vehicles that sent coordinates recently on
 * top). Units that reported in the same minute go A–Z by plate; a unit with
 * no position goes last. Every other group stays A–Z.
 */
const LATEST_FIRST = new Set(['Light Vehicles']);
const minuteOf = (r) => (r.lastAt != null ? Math.floor(r.lastAt / 60_000) : -Infinity);
export const latestFirst = (a, b) => minuteOf(b) - minuteOf(a) || byPlate(a.plate, b.plate);

/**
 * Menengai's report regrouped by the client's fleet list (data/fleetGroups,
 * MORL FLEET sheet: Tankers, Finished Goods, Van Sales, …; operator, 2 Nov:
 * "change the dropdown list items to the ones on the screenshot and use the
 * excel sheet to map the tankers and all other vehicle types"), in the list's
 * order. A unit matches by its plate or machine name, as the other reports
 * match it (lib/fleetGroups); one the list does not name goes last, under
 * NOT_ON_LIST, so none is dropped without a word.
 */
export function byFleetList(report, groups) {
  if (!groups?.length) return report;
  const groupOf = new Map();
  for (const g of groups) for (const [label] of g.units) if (!groupOf.has(unitKey(label))) groupOf.set(unitKey(label), g.name);
  const rows = report.groups.flatMap((g) => g.rows);
  const buckets = new Map([...groups.map((g) => [g.name, []]), [NOT_ON_LIST, []]]);
  for (const r of rows) {
    let name = NOT_ON_LIST;
    for (const k of vehicleKeys({ regPlate: r.plate, id: r.vehicleId, name: r.grouping })) {
      if (groupOf.has(k)) { name = groupOf.get(k); break; }
    }
    buckets.get(name).push(r);
  }
  const ordered = [...buckets.entries()].filter(([, list]) => list.length).map(([name, list]) => ({
    name,
    rows: [...list].sort(LATEST_FIRST.has(name) ? latestFirst : (a, b) => byPlate(a.plate, b.plate)),
  }));
  return { ...report, groups: ordered, byList: true };
}

/**
 * West Kenya's report regrouped by the kind on the client's Excel files when Naitiri is
 * picked (operator, 13 Nov 2026: a Trucks item in the types menu, not a "Naitiri trucks"
 * site), so the types menu lists Trucks, Tractors, Motorbikes, Light vehicles, Winches.
 * A row with no kind (another site picked beside Naitiri) keeps its own group, after them.
 * @param kindOf  row -> the kind, or null
 * @param order   the kinds in the order shown (lib/siteLists SITE_KINDS)
 */
export function bySiteKind(report, kindOf, order = []) {
  const buckets = new Map(order.map((k) => [k, []]));
  for (const g of report.groups) {
    for (const r of g.rows) {
      const name = kindOf(r) ?? g.name;
      if (!buckets.has(name)) buckets.set(name, []);
      buckets.get(name).push(r);
    }
  }
  const groups = [...buckets.entries()].filter(([, list]) => list.length)
    .map(([name, list]) => ({ name, rows: [...list].sort((a, b) => byPlate(a.plate, b.plate)) }));
  return { ...report, groups, counts: countRows(groups) };
}

/** The report with only the picked types, counted again. */
export function onlyTypes(report, types) {
  const keep = new Set(types);
  const groups = report.groups.filter((g) => keep.has(g.name));
  return { ...report, groups, counts: countRows(groups) };
}
