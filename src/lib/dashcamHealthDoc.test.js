import { describe, it, expect } from 'vitest';
import { camerasShown, cameraRows, cameraFigures, healthDoc, plateWords, HEAD } from './dashcamHealthDoc';

const cam = (plate, state, o = {}) => ({
  vehicleId: plate, plate, name: `SUKARI - ${plate}`, channels: 3, onlineNow: state === 'ONLINE',
  lastAlarmAt: '2026-12-08T10:00:00Z', daysSinceAlarm: 2, daysDriven: 0,
  state, working: state !== 'NOT_SEEN', ...o,
});
const list = [
  cam('KDA 001A', 'NOT_SEEN', { lastAlarmAt: null, daysSinceAlarm: null }),
  cam('KDA 002A', 'NOT_SEEN', { daysSinceAlarm: 45 }),
  cam('KDB 003B', 'QUIET', { daysDriven: 4 }),
  cam('KDB 004B', 'WORKING'),
  cam('KDC 005C', 'ONLINE'),
];

describe('Dashcam health: every fitted camera', () => {
  it('filters working, not working and nothing sent', () => {
    expect(camerasShown(list, 'working', '').map((c) => c.plate)).toEqual(['KDB 003B', 'KDB 004B', 'KDC 005C']);
    expect(camerasShown(list, 'faulty', '').map((c) => c.plate)).toEqual(['KDA 001A', 'KDA 002A']);
    expect(camerasShown(list, 'quiet', '').map((c) => c.plate)).toEqual(['KDB 003B']);
    expect(camerasShown(list, 'all', 'kdb 00')).toHaveLength(2);
  });

  it('counts from the same cameras', () => {
    expect(cameraFigures(list)).toEqual({ fitted: 5, working: 3, faulty: 2, online: 1, alarmed: 1, quiet: 1, neverSent: 1, over30: 1 });
  });

  it('writes a row per camera in the head’s order', () => {
    const rows = cameraRows(list);
    expect(rows[0]).toHaveLength(HEAD.length);
    expect(rows[0]).toEqual(['KDA 001A', 3, 'No', 'None on record', '', 0, 'Not working']);
    expect(rows[4][2]).toBe('Yes');
    expect(rows[2][6]).toBe('Nothing sent');
  });

  it('makes the PDF document, flagging the faults', () => {
    const doc = healthDoc({ list, company: 'Sukari', orgCode: 'SUKARI', showing: 'Every fitted camera', seenDays: 7, now: Date.UTC(2026, 11, 10) });
    expect(doc.reportNo).toMatch(/^DCH-SUKARI-/);
    const t = doc.blocks.find((b) => b.kind === 'table');
    expect(t.rows).toHaveLength(5);
    expect(t.rows[0][6]).toMatchObject({ text: 'Not working', tone: 'flag' });
    expect(doc.blocks[0].items.find((i) => i.label === 'Not working')).toMatchObject({ value: '2', flag: true });
  });

  it('writes every plate in one capitalised form', () => {
    expect(['kdl710e', 'KDL-710E', 'Kdl  710e', ' kdl 710E '].map(plateWords)).toEqual(Array(4).fill('KDL 710E'));
    expect(plateWords('ktcc332c')).toBe('KTCC 332C');
    expect(plateWords('kbz 000')).toBe('KBZ 000');
    expect(plateWords('dg 21')).toBe('DG 21');
    expect(plateWords('Mufindi: ft 13')).toBe('MUFINDI: FT 13');
    expect(cameraRows([cam('kda001a', 'ONLINE')])[0][0]).toBe('KDA 001A');
  });
});
