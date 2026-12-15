import { describe, it, expect } from 'vitest';
import { allHeld, heldAsOf, conductFromDays, overspeedFromDays, peakKey, heldRange, dayWindows, distancesFromDays, wholeDays, rangeTrips } from './reportDays';
import { dayStart, nightWindows, NIGHT } from './fleetReports';

const d = (day, data, o = {}) => ({ day, builtAt: 1, through: 1, final: true, data, ...o });

describe('Report days held on the server', () => {
  const from = dayStart('2026-12-04');
  const to = dayStart('2026-12-10') + 10 * 3_600_000;

  it('asks for the fleet days the period covers', () => {
    expect(heldRange(from, to)).toMatchObject({ first: '2026-12-04', last: '2026-12-10' });
  });

  it('uses the held days only when every day of the period is held', () => {
    const days = ['04', '05', '06', '07', '08', '09', '10'].map((x) => d(`2026-12-${x}`, {}));
    expect(allHeld(days, from, to)).toHaveLength(7);
    expect(allHeld(days.filter((x) => x.day !== '2026-12-07'), from, to)).toBeNull();
    expect(allHeld([], from, to)).toBeNull();
  });

  it('says as of when today was built', () => {
    expect(heldAsOf([d('a', {}), d('b', {}, { final: false, builtAt: 500 })])).toBe(500);
  });

  it('gives Driver conduct the harsh events and dashcam alarms of the period, once each', () => {
    const t = dayStart('2026-12-09') + 3_600_000;
    const ev = { id: 'n1', ts: new Date(t).toISOString(), alertType: 'HARSH_BRAKING', vehicleId: 'v1' };
    const al = { id: 'a1', code: 116, occurredAt: new Date(t).toISOString(), vehicleId: 'v1' };
    const days = [d('2026-12-09', { harsh: [ev, ev], alarms: [al], untyped: 2, partial: false }),
      d('2026-12-10', { harsh: [], alarms: [], untyped: 0, partial: true })];
    const r = conductFromDays(days, { from, to, cameras: 3 });
    expect(r.harsh.events).toHaveLength(1);
    expect(r.cam.alarms.map((a) => a.id)).toEqual(['a1']);
    expect(r.cam).toMatchObject({ cameras: 3, untyped: 2, failedDays: 1, failed: false });
    expect(r.cam.read).toEqual([[dayStart('2026-12-09'), dayStart('2026-12-10')]]);
    expect(conductFromDays(days, { from, to, cameras: 0 }).cam.alarms).toEqual([]);
  });

  it('gives Overspeeding each vehicle’s overspeeds newest first, and when and where each peaked', () => {
    const a = dayStart('2026-12-08') + 3_600_000;
    const b = dayStart('2026-12-09') + 3_600_000;
    const days = [
      d('2026-12-08', { incidents: [{ id: 'i1', vehicleId: 'v1', startedAt: new Date(a).toISOString() }], peaks: { i1: { at: a + 5, kmh: 90 } }, places: { i1: 'Awendo' } }),
      d('2026-12-09', { incidents: [{ id: 'i2', vehicleId: 'v1', startedAt: new Date(b).toISOString() }], peaks: { i2: null }, places: {} }),
    ];
    const r = overspeedFromDays(days, { from, to });
    expect(r.byVehicle.get('v1').map((i) => i.id)).toEqual(['i2', 'i1']);
    expect(r.peaks.get(peakKey('v1', a))).toEqual({ at: a + 5, kmh: 90 });
    expect(r.places.get(peakKey('v1', a))).toBe('Awendo');
    expect(r.peaks.get(peakKey('v1', b))).toBeNull();
  });

  const sum = (km, o = {}) => ({ km, movingMin: 1, engineOnMin: 2, idleMin: 1, usedL: 0, fuelSeen: false, fuelSensor: false, readings: 5,
    firstMovingAt: null, latestMovingAt: null, nights: 1, movingNights: 1, ...o });
  const week = ['04', '05', '06', '07', '08', '09', '10'].map((x) => `2026-12-${x}`);
  const unitDays = week.map((day, i) => d(day, { v1: { day: sum(10 + i), morning: sum(1), night: sum(100 + i) } }));
  const vehicles = [{ vehicleId: 'v1' }, { vehicleId: 'v2' }];

  it('reads utilization a fleet day at a time, cut to the period', () => {
    const w = dayWindows(from, to);
    expect(w).toHaveLength(7);
    expect(w[0]).toEqual([from, dayStart('2026-12-05')]);
    expect(w[6]).toEqual([dayStart('2026-12-10'), to]);
  });

  it('adds up each vehicle’s held days for utilization, a vehicle not held as nothing', () => {
    const r = distancesFromDays(unitDays, { key: 'utilisation', vehicles, windows: dayWindows(from, to), from, to });
    expect(r.perVehicle.get('v1').km).toBe(10 + 11 + 12 + 13 + 14 + 15 + 16);
    expect(r.perVehicle.get('v1').nights).toBe(7);
    expect(r.perVehicle.get('v2')).toMatchObject({ km: 0, readings: 0, nights: 7 });
  });

  it('makes the nights from the first morning and each night that starts in the period', () => {
    const late = dayStart('2026-12-10') + 23 * 3_600_000;
    const w = nightWindows(from, late, NIGHT);
    const r = distancesFromDays(unitDays, { key: 'night', vehicles, windows: w, from, to: late });
    // morning of the 4th, then the nights of the 4th to the 10th
    expect(w).toHaveLength(8);
    expect(r.perVehicle.get('v1').km).toBe(1 + 100 + 101 + 102 + 103 + 104 + 105 + 106);
    expect(r.perVehicle.get('v1').nights).toBe(8);
  });

  it('reads live a night other than the one held, or a period not starting at midnight', () => {
    expect(distancesFromDays(unitDays, { key: 'night', vehicles, windows: nightWindows(from, to, { start: 20, end: 5 }), from, to, night: { start: 20, end: 5 } })).toBeNull();
    const off = from + 3_600_000;
    expect(distancesFromDays(unitDays, { key: 'utilisation', vehicles, windows: dayWindows(off, to), from: off, to })).toBeNull();
  });
});

describe('Movements from held days', () => {
  const d0 = dayStart('2026-12-09');
  const now = dayStart('2026-12-10') + 5 * 3_600_000;
  it('takes whole fleet days one after another, today’s up to now', () => {
    expect(wholeDays([{ from: d0, to: d0 + 86_400_000 }, { from: d0 + 86_400_000, to: now }], now)).toEqual(['2026-12-09', '2026-12-10']);
    expect(wholeDays([{ from: d0 + 3_600_000, to: d0 + 86_400_000 }], now)).toBeNull();
    expect(wholeDays([{ from: d0, to: d0 + 20 * 3_600_000 }], now)).toBeNull();
  });
  const heldDay = (km, usedL, readings) => ({ km, movingMin: 0, engineOnMin: 0, idleMin: 0, usedL, fuelSeen: true, fuelSensor: true, readings, firstMovingAt: null, latestMovingAt: null, nights: 1, movingNights: 1 });

  it('gives each unit the held day’s distance and fuel, a unit not held as nothing', () => {
    const m = rangeTrips([{ v1: { day: heldDay(12, 3, 9) } }], [{ vehicleId: 'v1' }, { vehicleId: 'v2' }]);
    expect(m.get('v1')).toMatchObject({ km: 12, usedL: 3, nights: 1 });
    expect(m.get('v2')).toMatchObject({ km: 0, readings: 0, nights: 1 });
  });

  it('adds every held day up, so a range gives the range’s total and not a day’s', () => {
    const m = rangeTrips(
      [{ v1: { day: heldDay(12, 3, 9) } }, { v1: { day: heldDay(30, 7, 11) } }, { v1: { day: heldDay(5, 1, 4) } }],
      [{ vehicleId: 'v1' }],
    );
    expect(m.get('v1')).toMatchObject({ km: 47, usedL: 11, readings: 24 });
  });

  it('counts a day the unit did not report as nothing, not as a gap', () => {
    const m = rangeTrips([{ v1: { day: heldDay(12, 3, 9) } }, {}], [{ vehicleId: 'v1' }]);
    expect(m.get('v1')).toMatchObject({ km: 12, readings: 9 });
  });
});
