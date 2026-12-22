// Geofence 2 (operator, 22 Dec 2026; West Kenya's weighbridges first): one day,
// one section a geofence, every unit's visit to it: Unit, Time in, Time out,
// Duration. Made beside the Geofences report until it is ready to take its place.
//
// The visits are lib/geofenceReport's (visitsOf): read from the units' own
// positions, cut at the day's edges, so a unit inside at midnight reads Time in
// 00:00 and one still inside when the day ends reads Time out 24:00, or "Still
// inside" while the day is today. A return within 10 minutes is the same
// visit; visits under 10 minutes are not listed; each geofence gives the
// average time inside its completed visits (operator, 22 Dec 2026).
//
// Pure: no React, no network.

import { pickedPeriod, endsNow } from './geofenceReport';

const OFFSET = 3 * 3600_000;
const DAY = 86_400_000;

export const COLUMNS = ['Unit', 'Time in', 'Time out', 'Duration'];

/** The geofences ticked the first time, where the organisation has them (West Kenya's weighbridges). */
export const FIRST_PICKS = ['Amuka', 'Khalaba', 'Magut'];

/** The picker's first pick: the remembered one where it still names geofences, else FIRST_PICKS, else every one (null). */
export function startingPicks(names, remembered = null) {
  const have = new Set(names);
  const kept = Array.isArray(remembered) ? remembered.filter((n) => have.has(n)) : [];
  if (kept.length) return kept;
  const first = names.filter((n) => FIRST_PICKS.some((f) => f.toLowerCase() === n.trim().toLowerCase()));
  return first.length ? first : null;
}

/** The day as a period: midnight to midnight, Nairobi time; `to` null while the day runs. */
export const dayPeriod = (day, now = Date.now()) => pickedPeriod({ fromDay: day, toDay: day, start: 0, end: 24 }, now);

/** "07:59", Nairobi time; the day's own end reads 24:00. */
export function clockWords(ms, dayFrom) {
  if (dayFrom != null && ms >= dayFrom + DAY) return '24:00';
  return new Date(ms + OFFSET).toISOString().slice(11, 16);
}

/** "2h 29m", "25m", "40s". */
export function durationWords(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** "Monday 22 December 2026". */
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dayWords(day) {
  const d = new Date(`${day}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** One visit's cells. `ctx`: { from, to } of the day as read. */
export function visitCells(r, { from, to }, now = Date.now()) {
  const still = r.open && endsNow(to, now);
  return [r.vehicle, clockWords(r.in, from), still ? 'Still inside' : clockWords(r.out, from), durationWords(r.out - r.in)];
}

/** A unit back inside within this long of leaving is the same visit (GPS drift at the fence's edge). */
export const MERGE_GAP_MS = 10 * 60_000;
/** Visits shorter than this are not listed (operator, 22 Dec 2026). */
export const MIN_VISIT_MS = 10 * 60_000;

/**
 * One unit's visits to one geofence, a return within MERGE_GAP_MS joined to the
 * visit before it (KTCB 686Z at Amuka: 11:04–11:23, 11:33–11:34, 11:38–11:39
 * and 11:44 on read as one visit from 11:04). `rows` by time in.
 */
export function mergeVisits(rows) {
  const out = [];
  for (const r of rows) {
    const prev = out[out.length - 1];
    if (prev && !prev.open && r.in - prev.out <= MERGE_GAP_MS) out[out.length - 1] = { ...prev, out: r.out, open: r.open };
    else out.push({ ...r });
  }
  return out;
}

/**
 * The average time inside: completed visits only, those that began and ended
 * within the day (not inside at midnight, not still inside). Null when none.
 */
export function averageInside(rows, { from }) {
  const done = rows.filter((r) => !r.open && r.in > from);
  return done.length ? done.reduce((n, r) => n + (r.out - r.in), 0) / done.length : null;
}

const natural = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });

/**
 * The visits under each geofence picked, in the picker's order (A–Z), each by
 * time in: returns within MERGE_GAP_MS joined, visits under MIN_VISIT_MS left
 * out. A geofence with none is kept, with no rows. `ctx`: the day as read.
 * @returns {Array<{ place: string, rows: object[], units: number, average: number | null }>}
 */
export function sectionsOf(rows, places, ctx) {
  return places.map((place) => {
    const byUnit = new Map();
    for (const r of rows.filter((x) => x.place === place)) {
      const k = r.vehicleId ?? r.vehicle;
      byUnit.set(k, [...(byUnit.get(k) ?? []), r]);
    }
    const mine = [...byUnit.values()].flatMap((list) => mergeVisits(list.sort((a, b) => a.in - b.in)))
      .filter((r) => r.out - r.in >= MIN_VISIT_MS)
      .sort((a, b) => a.in - b.in || natural(a.vehicle, b.vehicle));
    return { place, rows: mine, units: new Set(mine.map((r) => r.vehicleId ?? r.vehicle)).size, average: averageInside(mine, ctx) };
  });
}

/** "14 visits · 9 units · Average time inside 1h 05m". */
export const sectionWords = (s) => `${s.rows.length} visit${s.rows.length === 1 ? '' : 's'} · ${s.units} unit${s.units === 1 ? '' : 's'}`
  + ` · Average time inside ${s.average == null ? '-' : durationWords(s.average)}`;

export const NO_VISITS = 'No visits of 10 minutes or more on this day.';

/** The CSV: one table, the geofence first on each row. The Excel: a sheet a geofence. */
export function exportTables(sections, ctx, day, now = Date.now()) {
  const title = (place) => `Geofence Visits at ${place}`;
  return {
    head: ['Geofence', ...COLUMNS],
    body: sections.flatMap((s) => s.rows.map((r) => [s.place, ...visitCells(r, ctx, now)])),
    sheetName: 'All geofences',
    sheets: sections.map((s) => ({
      name: s.place,
      title: title(s.place),
      body: s.rows.length ? s.rows.map((r) => visitCells(r, ctx, now)) : [[NO_VISITS, '', '', '']],
      meta: [['Day', dayWords(day)], ['Geofence', s.place], ['Visits', sectionWords(s)]],
    })),
  };
}

/** The letterhead PDF: a section a geofence, the last one the main table. */
export function pdfSpec(sections, ctx, day, now = Date.now()) {
  const part = (s) => ({
    title: s.place,
    small: s.rows.length ? sectionWords(s) : NO_VISITS,
    head: COLUMNS,
    body: s.rows.map((r) => visitCells(r, ctx, now)),
  });
  const last = sections[sections.length - 1];
  const visits = sections.reduce((n, s) => n + s.rows.length, 0);
  return {
    reportTitle: 'Geofence Visits',
    filterNote: `${dayWords(day)}${endsNow(ctx.to, now) ? `, to ${clockWords(ctx.to, ctx.from)}` : ''}`,
    cards: [
      { label: 'Geofences', value: String(sections.length) },
      { label: 'Visits', value: String(visits) },
    ],
    before: sections.slice(0, -1).map(part),
    sectionTitle: last ? `${last.place} · ${last.rows.length ? sectionWords(last) : NO_VISITS}` : '',
    head: COLUMNS,
    body: last ? last.rows.map((r) => visitCells(r, ctx, now)) : [],
  };
}
