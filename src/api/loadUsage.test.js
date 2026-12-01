import { describe, it, expect, vi } from 'vitest';

const at = (s) => Date.parse(`${s}+03:00`);
// A unit driving 23:00–01:00 across midnight, at 60 km/h, a reading a minute
const drive = (from, to) => {
  const out = [];
  for (let t = from; t <= to; t += 60_000) out.push({ t, speedKmh: 60, lat: -0.3 + (t - from) / 3.6e8, lng: 36, ignition: true });
  return out;
};
const night = drive(at('2026-10-01T23:00:00'), at('2026-10-02T01:00:00'));
const reads = [];
const refuse = new Map();

vi.mock('../lib/vehicleDay', async (orig) => ({
  ...(await orig()),
  // A server without the run-of-days route: every day is read on its own (loadUsageRuns.test.js reads runs)
  readDayRun: vi.fn(async () => null),
  readDayOnce: vi.fn(async (orgId, vehicleId, day) => {
    // `refuse`: answers left for a unit-day before it is read (a status each, as apiFetch throws them)
    const left = refuse.get(`${vehicleId}|${day}`);
    if (left?.length) { const e = new Error('refused'); e.status = left.shift(); throw e; }
    reads.push(vehicleId === 'v1' ? day : `${vehicleId}|${day}`);
    const from = Date.parse(`${day}T00:00:00+03:00`);
    // Only v1 drives; the other units sent nothing
    return { pings: vehicleId === 'v1' ? night.filter((p) => p.t >= from && p.t < from + 86_400_000) : [], complete: true };
  }),
}));

const { loadUsage } = await import('./fleetReports');

describe('a long period, a unit-day at a time', () => {
  it('reads each day once, in order, and a night across midnight counts whole', async () => {
    const steps = [];
    const { usage, failed } = await loadUsage({
      orgId: 'o', vehicles: [{ vehicleId: 'v1' }], from: at('2026-10-01T00:00:00'), to: at('2026-10-04T00:00:00'),
      onProgress: (p) => steps.push(p),
    });
    expect(failed).toBe(0);
    expect(reads).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
    expect(steps.at(-1)).toEqual({ done: 3, total: 3 });
    const u = usage.get('v1');
    const nightOf = (s) => u.nights.find((n) => n.from === at(s));
    // the night of the 1st: 22:00–04:00, both days' readings
    expect(nightOf('2026-10-01T22:00:00').km).toBeGreaterThan(u.days['2026-10-01'].km);
    expect(nightOf('2026-10-01T22:00:00').km).toBeCloseTo(u.days['2026-10-01'].km + u.days['2026-10-02'].km, 0);
    expect(nightOf('2026-10-02T22:00:00').km).toBe(0);
    // the day shift (07:30–19:30) saw none of it
    expect(u.days['2026-10-01'].dayShiftKm).toBe(0);
    expect(u.days['2026-10-02'].lastAt).toBe(at('2026-10-02T01:00:00'));
    expect(u.days['2026-10-03'].readings).toBe(0);
  });

  it('sums a tracker known to be silent as empty days without asking for them', async () => {
    reads.length = 0;
    const period = { from: at('2026-10-01T00:00:00'), to: at('2026-10-03T00:00:00') };
    const { usage, failed } = await loadUsage({ orgId: 'o', vehicles: [{ vehicleId: 'v1' }, { vehicleId: 'v2' }], ...period, quiet: new Set(['v2']) });
    expect(failed).toBe(0);
    expect(reads).toEqual(['2026-10-01', '2026-10-02']);
    // the same record as two empty days read from the server
    const asked = await loadUsage({ orgId: 'o', vehicles: [{ vehicleId: 'v2' }], ...period });
    expect(usage.get('v2')).toEqual(asked.usage.get('v2'));
    expect(usage.get('v2').days['2026-10-01']).toMatchObject({ km: 0, readings: 0, lastAt: null });
  });

  it('asks again for a day refused for load, and counts a day refused outright as unread', async () => {
    reads.length = 0;
    refuse.set('v3|2026-10-01', [429, 503]);
    refuse.set('v4|2026-10-01', [403]);
    const { usage, failed } = await loadUsage({ orgId: 'o', vehicles: [{ vehicleId: 'v3' }, { vehicleId: 'v4' }], from: at('2026-10-01T00:00:00'), to: at('2026-10-02T00:00:00'), limit: 2 });
    expect(reads).toContain('v3|2026-10-01');
    expect(usage.get('v3').failedDays).toBe(0);
    expect(usage.get('v4').failedDays).toBe(1);
    expect(failed).toBe(1);
  }, 10_000);
});
