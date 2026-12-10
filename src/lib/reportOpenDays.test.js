import { describe, it, expect } from 'vitest';
import { lastSevenDays, presetRange, dayStart } from './fleetReports';
import { REPORTS } from './reportTables';

// Every report opens on the last 7 days, today included (operator, 10 Dec 2026)
describe('reports open on the last 7 days', () => {
  const now = Date.parse('2026-12-10T09:30:00Z');   // 12:30 in Nairobi

  it('is the six days before today and today', () => {
    expect(lastSevenDays(now)).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(lastSevenDays(Date.parse('2026-12-01T22:00:00Z'))).toEqual({ from: '2026-11-26', to: '2026-12-02' });
  });

  it('gives every report with a range the week, and keeps the one-day report on today', () => {
    for (const def of Object.values(REPORTS)) {
      if ((def.maxDays ?? 1) >= 7) expect(def.preset, def.key).toBe('week');
      else expect(def.preset, def.key).toBe('today');
      expect(def.presetFor, def.key).toBeUndefined();
    }
    expect(presetRange('week', now)).toEqual({ from: dayStart('2026-12-04'), to: now });
  });
});
