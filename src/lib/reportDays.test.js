import { describe, it, expect } from 'vitest';
import { allHeld, heldAsOf, conductFromDays, overspeedFromDays, peakKey, heldRange } from './reportDays';
import { dayStart } from './fleetReports';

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
});
