// The Fuel probe, Engine-hours meter and Odometer rows on a unit's Faults tab.
//
// The probe and the meters send nothing by themselves: their readings come in
// with the tracker's messages. So when the tracker is not reporting, the value
// the unit holds is the last one it sent, however old (operator, 22 Dec 2026:
// MUFINDI - EX 24 read "Fuel probe · Reporting · 239 L" 24 days after its
// tracker went silent). Such a row says Not reporting and when its last
// reading was taken.
//
// A probe the tracker reports faulty (an open Wialon probe case: "No Fuel
// Error", out of its range) sends an error instead of a level, read as 0 L
// (operator, 22 Dec 2026: MUFINDI: LMV 06 read "0 L in tank · Reporting").
// Its row says Fault and the last real level it sent before the fault began.
//
// Pure: no React, no network.

const DAY_MONTH = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });
const HHMM = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' });
const dayKey = (ms) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

/** When a last reading was taken: "07:45" today, "27 Nov" before. */
export function readingWhen(ms, now = Date.now()) {
  if (!Number.isFinite(ms)) return null;
  return dayKey(ms) === dayKey(now) ? HHMM.format(ms) : DAY_MONTH.format(ms);
}

/** "21 Dec, 21:30": a reading's day and time, Nairobi time. */
export const dayTime = (ms) => (Number.isFinite(ms) ? `${DAY_MONTH.format(ms)}, ${HHMM.format(ms)}` : null);

/**
 * The probe's last real level before `before`: the latest reading above 0 L
 * (a faulty probe reads 0). `pings`: lib/vehicleDay's, time-ordered.
 * @returns {{ litres: number, at: number } | null}
 */
export function lastLevelBefore(pings, before) {
  for (let i = (pings?.length ?? 0) - 1; i >= 0; i--) {
    const p = pings[i];
    if (!(p.t < before)) continue;
    if (Number.isFinite(p.fuelLevelMl) && p.fuelLevelMl > 0) return { litres: p.fuelLevelMl / 1000, at: p.t };
  }
  return null;
}

/** The earliest start of a unit's open probe cases (lib/incidents rows), or null. */
export function probeFaultSince(rows) {
  const starts = (rows ?? []).filter((r) => r?.recoveredAt == null).map((r) => Date.parse(r?.startedAt)).filter(Number.isFinite);
  return starts.length ? Math.min(...starts) : null;
}

const fmt = (n) => Number(n).toLocaleString('en-KE', { maximumFractionDigits: 0 });

/** A row whose value is the last one sent, the tracker silent since. */
const stale = (name, icon, value, readings, now) => {
  const when = readingWhen(readings.lastReportedAt, now);
  return { name, icon, state: 'Not reporting', tone: 'warn', sub: `Last reading ${value}${when ? `, ${when}` : ''}` };
};

/**
 * @param readings lib/vehicleReadings for the unit
 * @param o.tracked has the unit a tracker (it has reported, or the provider says so)
 * @param o.probeHold the probe is reported for repair
 * @param o.probeFault an open probe case: { since, last: { litres, at } | null }
 * @param o.tankL the tank's size, for the percentage
 */
export function partChecks(readings, { tracked = true, probeHold = false, probeFault = null, tankL = null, now = Date.now() } = {}) {
  const silent = tracked && !readings.isReporting;
  const pct = readings.fuelPct != null ? ` · ${readings.fuelPct}%` : '';
  const engineWord = readings.engineOn == null ? null : readings.engineOn ? 'on' : 'off';

  const fuel = probeHold
    ? { name: 'Fuel probe', icon: 'ti-gas-station', state: 'Reported', tone: 'warn', sub: 'Awaiting repair · alerts still come' }
    : probeFault
      ? { name: 'Fuel probe', icon: 'ti-gas-station', state: 'Fault', tone: 'warn',
          sub: probeFault.last
            ? `Last reading ${fmt(probeFault.last.litres)} L in tank${tankL > 0 ? ` · ${Math.round((probeFault.last.litres / tankL) * 100)}%` : ''}, ${dayTime(probeFault.last.at)}`
            : `No level since ${dayTime(probeFault.since)}` }
    : readings.fuelProbeFault
      ? { name: 'Fuel probe', icon: 'ti-gas-station', state: 'Fault', tone: 'alert', sub: 'Reporting a fault instead of a level' }
      : readings.fuelLitres == null
        ? { name: 'Fuel probe', icon: 'ti-gas-station', state: 'No reading', tone: 'none', sub: 'No calibrated probe' }
        : silent
          ? stale('Fuel probe', 'ti-gas-station', `${fmt(readings.fuelLitres)} L in tank${pct}`, readings, now)
          : { name: 'Fuel probe', icon: 'ti-gas-station', state: 'Reporting', tone: 'ok', sub: `${fmt(readings.fuelLitres)} L in tank${pct}` };

  const engine = readings.engineHours == null
    ? { name: 'Engine-hours meter', icon: 'ti-engine', state: 'No reading', tone: 'none' }
    : silent
      ? stale('Engine-hours meter', 'ti-engine', `${fmt(readings.engineHours)} h`, readings, now)
      : { name: 'Engine-hours meter', icon: 'ti-engine', state: `${fmt(readings.engineHours)} h`, tone: 'ok', sub: engineWord ? `Engine ${engineWord}` : 'Engine state unknown' };

  const odometer = readings.odometerKm == null
    ? { name: 'Odometer', icon: 'ti-road', state: 'No reading', tone: 'none' }
    : silent
      ? stale('Odometer', 'ti-road', `${fmt(readings.odometerKm)} km`, readings, now)
      : { name: 'Odometer', icon: 'ti-road', state: `${fmt(readings.odometerKm)} km`, tone: 'ok', sub: 'Total mileage' };

  return { fuel, engine, odometer };
}
