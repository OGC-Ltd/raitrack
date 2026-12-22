import { describe, expect, it } from 'vitest';
import { deriveStatus, fixIsRecent } from './vehicleMap';

// Menengai KBY 345B, 22 Dec 2026: its last fix read 87 km/h at 15:45, and none
// came after; the map showed it overspeeding for hours.
describe('speeding only on a recent fix', () => {
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
  const unit = (o) => ({ speedKmh: 87, engineOn: true, connectionOnline: true, speedLimitKmh: 80, movement: { state: 'moving' }, ...o });

  it('a fix a few minutes old over the limit is speeding', () => {
    expect(deriveStatus(unit({ capturedAt: ago(2) }))).toBe('speeding');
    expect(deriveStatus(unit({ capturedAt: ago(2), speedKmh: 40, flags: { overspeeding: true } }))).toBe('speeding');
  });
  it('a fix hours old is not, whatever its speed', () => {
    expect(deriveStatus(unit({ capturedAt: ago(165) }))).not.toBe('speeding');
    expect(deriveStatus(unit({ capturedAt: ago(165), flags: { overspeeding: true } }))).not.toBe('speeding');
  });
  it('a fix with no time is judged as before', () => {
    expect(deriveStatus(unit({}))).toBe('speeding');
  });
  it('recent means within 30 minutes', () => {
    const now = Date.parse('2026-12-22T15:00:00Z');
    expect(fixIsRecent({ capturedAtMs: now - 29 * 60_000 }, now)).toBe(true);
    expect(fixIsRecent({ capturedAtMs: now - 31 * 60_000 }, now)).toBe(false);
    expect(fixIsRecent({}, now)).toBe(true);
  });
});
