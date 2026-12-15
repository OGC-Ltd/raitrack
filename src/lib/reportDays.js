// Report days: each report's last 7 fleet days and today, built ahead on the
// server (fleet-server modules/report-days) so a report opens on what is held
// (operator, 10 Dec 2026: "whenever a client opens a report we need it to have
// the data populated instead of waiting to run a report"). Each day holds what
// the page used to read for it, in the same shapes, and these turn the days
// back into what the page's loaders answer, so the report's own arithmetic
// makes it unchanged. Pure: no React, no requests.

import { toVssIncident } from '../api/vssAlarms';
import { daysCovering, dayStart, fleetDay, NIGHT } from './fleetReports';

const DAY_MS = 86_400_000;

/** The reports whose days are held, and what each is held as on the server. */
export const HELD_AS = { behaviour: 'behaviour', overspeed: 'overspeed', night: 'unitdays', utilisation: 'unitdays' };
export const HELD_REPORTS = new Set(Object.keys(HELD_AS));

/** The fleet days [from, to) covers, first and last: what to ask the server for. */
export function heldRange(from, to) {
  const days = daysCovering(from, to);
  return days.length ? { first: days[0], last: days[days.length - 1], days } : null;
}

/** Every day of the period held, or null: a period with one day missing is run live. */
export function allHeld(held, from, to) {
  const r = heldRange(from, to);
  if (!r || !Array.isArray(held)) return null;
  const byDay = new Map(held.map((d) => [d.day, d]));
  const days = r.days.map((d) => byDay.get(d));
  return days.every(Boolean) ? days : null;
}

/** When today's day was built: what "as of" the report says. */
export const heldAsOf = (days) => Math.min(...days.map((d) => (d.final ? Infinity : d.builtAt)).filter(Number.isFinite), Infinity);

/**
 * Driver conduct from held days, as api/fleetReports loadConductPeriod
 * answers: the harsh events and the dashcam alarms over [from, to), and which
 * parts of the period the alarms were read for. `cameras` is the
 * organisation's dashcam count (read live: one request).
 */
export function conductFromDays(days, { from, to, cameras }) {
  const seen = new Set();
  const events = [];
  for (const d of days) {
    for (const e of d.data?.harsh ?? []) {
      const t = Date.parse(e?.ts);
      if (!(t >= from && t < to) || seen.has(e.id)) continue;
      seen.add(e.id);
      events.push(e);
    }
  }
  const harsh = { events, failed: 0 };
  if (!cameras) return { harsh, cam: { alarms: [], cameras: 0, failed: false, failedDays: 0, untyped: 0, reach: from, window: null, read: [] } };

  const alarms = new Map();
  const read = [];
  let untyped = 0;
  let failedDays = 0;
  for (const d of days) {
    for (const a of (d.data?.alarms ?? []).map(toVssIncident)) {
      if (a.occurredMs >= from && a.occurredMs < to) alarms.set(a.id, a);
    }
    untyped += Number(d.data?.untyped) || 0;
    const a = Math.max(dayStart(d.day), from);
    const b = Math.min(dayStart(d.day) + DAY_MS, to);
    if (d.data?.partial) failedDays += 1;
    else if (b > a) read.push([a, b]);
  }
  const failed = failedDays === days.length;
  return {
    harsh,
    cam: {
      alarms: [...alarms.values()].sort((x, y) => (y.occurredMs ?? 0) - (x.occurredMs ?? 0)),
      cameras, failed, failedDays: failed ? 0 : failedDays, untyped,
      reach: from, window: { from, to }, read,
    },
  };
}

/**
 * Overspeeding from held days: each vehicle's overspeeds in [from, to], newest
 * first as GET /incidents/speeding pages them (api/fleetReports
 * loadOverspeeds), and when and where each peaked.
 */
export function overspeedFromDays(days, { from, to }) {
  const byVehicle = new Map();
  const peaks = new Map();
  const places = new Map();
  for (const d of [...days].sort((x, y) => y.day.localeCompare(x.day))) {
    for (const i of d.data?.incidents ?? []) {
      const t = Date.parse(i?.startedAt);
      if (!(t >= from && t <= to)) continue;
      if (!byVehicle.has(i.vehicleId)) byVehicle.set(i.vehicleId, []);
      byVehicle.get(i.vehicleId).push(i);
      const k = peakKey(i.vehicleId, t);
      peaks.set(k, d.data?.peaks?.[i.id] ?? null);
      if (d.data?.places?.[i.id]) places.set(k, d.data.places[i.id]);
    }
  }
  return { byVehicle, peaks, places };
}

/** An overspeed's key in the peaks and places: its vehicle and when it started (ms). */
export const peakKey = (vehicleId, startedAtMs) => `${vehicleId}|${startedAtMs}`;

/** The period the held days stand for: today's fleet day, and how far back. */
export const todayOf = (now = Date.now()) => fleetDay(now);

/**
 * Vehicle utilization reads each fleet day of the period on its own (as Night
 * driving reads each night), so a held day and a live run give the same: the
 * days the period covers, each cut to the period.
 */
export function dayWindows(from, to) {
  return daysCovering(from, to)
    .map((d) => [Math.max(dayStart(d), from), Math.min(dayStart(d) + DAY_MS, to)])
    .filter(([a, b]) => b > a);
}

const EMPTY = () => ({
  km: 0, movingMin: 0, engineOnMin: 0, idleMin: 0, usedL: 0, fuelSeen: false, fuelSensor: false, readings: 0,
  firstMovingAt: null, latestMovingAt: null, nights: 0, movingNights: 0,
});

/** Window sums added up, as summariseWindows adds its windows (lib/fleetReports). */
export function addSums(list, nights) {
  const out = EMPTY();
  for (const s of list) {
    if (!s) continue;
    out.km += s.km; out.movingMin += s.movingMin; out.engineOnMin += s.engineOnMin; out.idleMin += s.idleMin;
    out.usedL += s.usedL; out.readings += s.readings; out.movingNights += s.movingNights;
    out.fuelSeen ||= s.fuelSeen; out.fuelSensor ||= s.fuelSensor;
    if (s.firstMovingAt != null && (out.firstMovingAt == null || s.firstMovingAt < out.firstMovingAt)) out.firstMovingAt = s.firstMovingAt;
    if (s.latestMovingAt != null && (out.latestMovingAt == null || s.latestMovingAt > out.latestMovingAt)) out.latestMovingAt = s.latestMovingAt;
  }
  out.nights = nights;
  return out;
}

const HOUR = 3_600_000;

/**
 * Each window of the period as a held part: a whole day ('day'), a night that
 * starts on a day ('night'), or a day's first hours to the night's end
 * ('morning'). Null when a window is not one of them (another night, a period
 * that does not start at midnight): that report is read live.
 */
function partsOf(key, windows, from, to, night) {
  const parts = [];
  for (const [a, b] of windows) {
    const day = fleetDay(a);
    const d0 = dayStart(day);
    const last = b >= to;
    if (key === 'utilisation') {
      if (a !== d0 || (b !== d0 + DAY_MS && !last)) return null;
      parts.push([day, 'day']);
    } else if (a === d0 && a === from && b === Math.min(d0 + night.end * HOUR, to)) {
      parts.push([day, 'morning']);
    } else if (a === d0 + night.start * HOUR && (last || b === a + (((night.end - night.start + 24) % 24) || 24) * HOUR)) {
      parts.push([day, 'night']);
    } else return null;
  }
  return parts;
}

/**
 * Night driving and Vehicle utilization from held days: each vehicle's sums
 * over `windows`, as loadDistances answers ({ perVehicle, failed }), or null
 * when the windows cannot be made from the held parts.
 */
export function distancesFromDays(days, { key, vehicles, windows, from, to, night = NIGHT }) {
  if (key === 'night' && (night.start !== NIGHT.start || night.end !== NIGHT.end)) return null;
  const parts = partsOf(key, windows, from, to, night);
  if (!parts) return null;
  const byDay = new Map(days.map((d) => [d.day, d.data ?? {}]));
  if (parts.some(([day]) => !byDay.has(day))) return null;
  const perVehicle = new Map();
  for (const v of vehicles) {
    perVehicle.set(v.vehicleId, addSums(parts.map(([day, part]) => byDay.get(day)[v.vehicleId]?.[part]), windows.length));
  }
  return { perVehicle, failed: 0 };
}

/**
 * The fleet days of the Movements windows ({from, to}), when each is a whole
 * day (00:00 to 24:00, today's to now) one after another; else null.
 */
export function wholeDays(windows, now = Date.now()) {
  const days = [];
  for (const w of windows ?? []) {
    const day = fleetDay(w.from);
    const d0 = dayStart(day);
    if (w.from !== d0 || !(w.to === d0 + DAY_MS || (w.to <= now && w.to > now - 60_000 && now < d0 + DAY_MS))) return null;
    if (days.length && dayStart(days[days.length - 1]) + DAY_MS !== d0) return null;
    days.push(day);
  }
  return days.length ? days : null;
}

/**
 * A Movements run's distance and fuel per unit over the WHOLE range, from the held
 * unit days, as loadDistances answers over that range (operator, 15 Dec 2026: a
 * report run for a range shows the range's total, not each day's). `unitDays` is one
 * held day's units after another; a day missing from it simply adds nothing.
 */
export function rangeTrips(unitDays, vehicles) {
  const days = unitDays ?? [];
  return new Map(vehicles.map((v) => [v.vehicleId, addSums(days.map((d) => d?.[v.vehicleId]?.day), days.length || 1)]));
}
