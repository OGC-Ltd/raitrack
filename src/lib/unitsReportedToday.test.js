import { describe, it, expect } from 'vitest';
import { startOfDay, lastFixMs, reportedToday } from './unitsReportedToday';

// 13 Dec 2026, 14:30 local.
const NOW = new Date(2026, 11, 13, 14, 30).getTime();
const at = (ms) => ({ capturedAtMs: ms });

describe('startOfDay', () => {
  it('is the local midnight that opens the day', () => {
    const d = new Date(startOfDay(NOW));
    expect(d.getDate()).toBe(13);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
  });
});

describe('lastFixMs', () => {
  it('prefers the millisecond field', () => {
    expect(lastFixMs({ capturedAtMs: NOW, capturedAt: 'nonsense' })).toBe(NOW);
  });
  it('parses the string when there is no millisecond field', () => {
    const iso = new Date(NOW).toISOString();
    expect(lastFixMs({ capturedAt: iso })).toBe(NOW);
  });
  it('is null for a unit that has never reported', () => {
    expect(lastFixMs({})).toBe(null);
    expect(lastFixMs({ capturedAt: null })).toBe(null);
    expect(lastFixMs({ capturedAt: 'not a date' })).toBe(null);
    expect(lastFixMs(undefined)).toBe(null);
  });
});

describe('reportedToday', () => {
  it('counts a fix from earlier today', () => {
    expect(reportedToday([at(NOW - 6 * 3600_000)], NOW)).toBe(1);
  });

  it('counts a fix exactly at midnight', () => {
    expect(reportedToday([at(startOfDay(NOW))], NOW)).toBe(1);
  });

  it('does not count a fix from one minute before midnight', () => {
    expect(reportedToday([at(startOfDay(NOW) - 60_000)], NOW)).toBe(0);
  });

  // A tracker clock running fast must not make the figure smaller than ONLINE.
  it('counts a fix dated in the future', () => {
    expect(reportedToday([at(NOW + 10 * 60_000)], NOW)).toBe(1);
  });

  it('ignores units that have never reported', () => {
    expect(reportedToday([{}, { capturedAt: null }, at(NOW)], NOW)).toBe(1);
  });

  it('is 0 for no fleet at all', () => {
    expect(reportedToday([], NOW)).toBe(0);
    expect(reportedToday(null, NOW)).toBe(0);
    expect(reportedToday(undefined, NOW)).toBe(0);
  });

  it('counts each unit once, over a mixed fleet', () => {
    const fleet = [
      at(NOW - 60_000),                 // minutes ago
      at(NOW - 13 * 3600_000),          // 01:30, still today
      at(startOfDay(NOW) + 1),          // just after midnight
      {},                               // never reported
      at(NOW - 40 * 86400_000),         // weeks ago
    ];
    expect(reportedToday(fleet, NOW)).toBe(3);
  });
});
