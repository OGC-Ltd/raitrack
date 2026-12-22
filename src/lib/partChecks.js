// The Fuel probe, Engine-hours meter and Odometer rows on a unit's Faults tab.
//
// The probe and the meters send nothing by themselves: their readings come in
// with the tracker's messages. So when the tracker is not reporting, the value
// the unit holds is the last one it sent, however old (operator, 22 Dec 2026:
// MUFINDI - EX 24 read "Fuel probe · Reporting · 239 L" 24 days after its
// tracker went silent). Such a row says Not reporting and when its last
// reading was taken.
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
 */
export function partChecks(readings, { tracked = true, probeHold = false, now = Date.now() } = {}) {
  const silent = tracked && !readings.isReporting;
  const pct = readings.fuelPct != null ? ` · ${readings.fuelPct}%` : '';
  const engineWord = readings.engineOn == null ? null : readings.engineOn ? 'on' : 'off';

  const fuel = probeHold
    ? { name: 'Fuel probe', icon: 'ti-gas-station', state: 'Reported', tone: 'warn', sub: 'Awaiting repair · alerts still come' }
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
