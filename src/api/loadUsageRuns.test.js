import { describe, it, expect, vi, beforeEach } from 'vitest';

// Each unit-day as the server sends it: columns from the fleet midnight. v1 drives across
// midnights all month; v2 sent nothing. Both the day route and the run-of-days route serve
// these same columns, so reading in runs must sum to exactly what reading day by day does.
const at = (s) => Date.parse(`${s}+03:00`);
const colsOf = (vehicleId, day) => {
  const from = Date.parse(`${day}T00:00:00+03:00`);
  const t = [], lat = [], lng = [], spd = [], eng = [];
  if (vehicleId === 'v1') {
    for (let m = 0; m < 24 * 60; m += 5) {
      const h = m / 60;
      const moving = h < 1 || h >= 23 || (h >= 9 && h < 11);
      t.push(m * 60); lat.push(-0.3 + m / 1e5); lng.push(36 + (moving ? m / 2e4 : 0)); spd.push(moving ? 60 : 0); eng.push(moving ? 1 : 0);
    }
  }
  return { vehicleId, day, from, t, lat, lng, spd, eng };
};

const runCalls = [];
const dayCalls = [];
let runRoute = true;          // false: the server answers 404 (no route yet)
const refuseRun = new Map();  // 'v|from' → statuses still to answer with

vi.mock('../lib/vehicleDay', async (orig) => {
  const real = await orig();
  return {
    ...real,
    readDayOnce: vi.fn(async (orgId, vehicleId, day) => {
      dayCalls.push(`${vehicleId}|${day}`);
      return { pings: real.decodeColumns(colsOf(vehicleId, day)), complete: true };
    }),
    readDayRun: vi.fn(async (orgId, vehicleId, fromDay, toDay) => {
      runCalls.push(`${vehicleId}|${fromDay}|${toDay}`);
      const left = refuseRun.get(`${vehicleId}|${fromDay}`);
      if (left?.length) { const e = new Error('refused'); e.status = left.shift(); throw e; }
      if (!runRoute) return null;
      const out = new Map();
      for (let d = Date.parse(`${fromDay}T00:00:00Z`); d <= Date.parse(`${toDay}T00:00:00Z`); d += 86_400_000) {
        const day = new Date(d).toISOString().slice(0, 10);
        out.set(day, colsOf(vehicleId, day));
      }
      return out;
    }),
  };
});

const { loadUsage, RUN_DAYS } = await import('./fleetReports');

const november = { from: at('2026-11-01T00:00:00'), to: at('2026-12-01T00:00:00') };
const vehicles = [{ vehicleId: 'v1' }, { vehicleId: 'v2' }];

beforeEach(() => { runCalls.length = 0; dayCalls.length = 0; runRoute = true; refuseRun.clear(); });

describe('a month read in runs of days', () => {
  it('sums to exactly what reading day by day does, in runs of ten days', async () => {
    const runs = await loadUsage({ orgId: 'o', vehicles, ...november, limit: 2 });
    expect(RUN_DAYS).toBe(10);
    expect(runCalls.filter((c) => c.startsWith('v1|'))).toEqual(['v1|2026-11-01|2026-11-10', 'v1|2026-11-11|2026-11-20', 'v1|2026-11-21|2026-11-30']);
    expect(dayCalls).toEqual([]);

    runRoute = false;
    const daily = await loadUsage({ orgId: 'o', vehicles, ...november, limit: 2 });
    expect(dayCalls.length).toBe(60);
    expect(runs.usage.get('v1')).toEqual(daily.usage.get('v1'));
    expect(runs.usage.get('v2')).toEqual(daily.usage.get('v2'));
    expect(runs.failed).toBe(0);
    // the drive across each midnight counts in that night's hours
    expect(runs.usage.get('v1').nights.find((n) => n.from === at('2026-11-10T22:00:00')).km).toBeGreaterThan(0);
  });

  it('asks again for a run refused for load, and reads a run that failed otherwise day by day', async () => {
    refuseRun.set('v1|2026-11-01', [503]);
    refuseRun.set('v1|2026-11-11', [500]);
    const { usage, failed } = await loadUsage({ orgId: 'o', vehicles: [vehicles[0]], ...november });
    expect(runCalls.filter((c) => c === 'v1|2026-11-01|2026-11-10').length).toBe(2);
    expect(dayCalls).toEqual(Array.from({ length: 10 }, (_, i) => `v1|2026-11-${String(11 + i).padStart(2, '0')}`));
    expect(failed).toBe(0);
    expect(Object.keys(usage.get('v1').days).length).toBe(30);
  }, 10_000);

  it('asks nothing for a tracker known to be silent', async () => {
    await loadUsage({ orgId: 'o', vehicles, ...november, quiet: new Set(['v2']) });
    expect(runCalls.some((c) => c.startsWith('v2|'))).toBe(false);
    expect(dayCalls).toEqual([]);
  });
});
