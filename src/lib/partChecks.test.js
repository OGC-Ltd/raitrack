import { describe, expect, it } from 'vitest';
import { partChecks, readingWhen } from './partChecks';

const NOW = Date.parse('2026-12-22T11:30:00Z');                 // 14:30 Nairobi
const LAST = Date.parse('2026-11-28T04:45:00Z');                // 28 Nov 07:45 Nairobi
const readings = (o = {}) => ({ fuelLitres: 239, fuelPct: 60, engineHours: 2256, odometerKm: 742, engineOn: true, lastReportedAt: NOW - 60_000, isReporting: true, ...o });

describe('a unit whose tracker reports', () => {
  it('reads its probe and meters as now', () => {
    const p = partChecks(readings(), { now: NOW });
    expect(p.fuel).toMatchObject({ state: 'Reporting', tone: 'ok', sub: '239 L in tank · 60%' });
    expect(p.engine).toMatchObject({ state: '2,256 h', tone: 'ok', sub: 'Engine on' });
    expect(p.odometer).toMatchObject({ state: '742 km', tone: 'ok', sub: 'Total mileage' });
  });
});

describe('a unit whose tracker is silent (MUFINDI - EX 24)', () => {
  const p = partChecks(readings({ lastReportedAt: LAST, isReporting: false }), { now: NOW });
  it('says Not reporting, with the last reading and its day', () => {
    expect(p.fuel).toMatchObject({ state: 'Not reporting', tone: 'warn', sub: 'Last reading 239 L in tank · 60%, 28 Nov' });
    expect(p.engine).toMatchObject({ state: 'Not reporting', tone: 'warn', sub: 'Last reading 2,256 h, 28 Nov' });
    expect(p.odometer).toMatchObject({ state: 'Not reporting', tone: 'warn', sub: 'Last reading 742 km, 28 Nov' });
  });
  it('gives the time when the last reading was today', () => {
    expect(readingWhen(Date.parse('2026-12-22T04:45:00Z'), NOW)).toBe('07:45');
    expect(readingWhen(LAST, NOW)).toBe('28 Nov');
  });
  it('keeps a probe reported for repair, a probe fault and no probe as they were', () => {
    const silent = { lastReportedAt: LAST, isReporting: false };
    expect(partChecks(readings(silent), { probeHold: true, now: NOW }).fuel.state).toBe('Reported');
    expect(partChecks(readings({ ...silent, fuelProbeFault: true }), { now: NOW }).fuel.state).toBe('Fault');
    expect(partChecks(readings({ ...silent, fuelLitres: null }), { now: NOW }).fuel.state).toBe('No reading');
    expect(partChecks(readings({ ...silent, odometerKm: null }), { now: NOW }).odometer.state).toBe('No reading');
  });
});
