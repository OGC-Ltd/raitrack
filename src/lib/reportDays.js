// Report days: each report's last 7 fleet days and today, built ahead on the
// server (fleet-server modules/report-days) so a report opens on what is held
// (operator, 10 Dec 2026: "whenever a client opens a report we need it to have
// the data populated instead of waiting to run a report"). Each day holds what
// the page used to read for it, in the same shapes, and these turn the days
// back into what the page's loaders answer, so the report's own arithmetic
// makes it unchanged. Pure: no React, no requests.

import { toVssIncident } from '../api/vssAlarms';
import { daysCovering, dayStart, fleetDay } from './fleetReports';

const DAY_MS = 86_400_000;

/** The reports whose days are held. */
export const HELD_REPORTS = new Set(['behaviour', 'overspeed']);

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
