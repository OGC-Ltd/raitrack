import { describe, it, expect } from 'vitest';
import { REPORTS, isFigure, movingRange, noDispatchDriver, csvTable, shownColumns, conductMatch, vehicleOrDriver } from './reportTables';

const at = (s) => Date.parse(`${s}+03:00`);

describe('night report: Moving between', () => {
  it('reads as clock times over one night, across midnight', () => {
    expect(movingRange({ firstMovingAt: at('2026-10-31T23:30:00'), latestMovingAt: at('2026-11-01T02:10:00'), nights: 1, movingNights: 1 }))
      .toBe('23:30 – 02:10 Hrs');
  });

  it('gives one time when it moved at one reading only, and a dash when never', () => {
    const t = at('2026-10-31T22:47:00');
    expect(movingRange({ firstMovingAt: t, latestMovingAt: t, nights: 1, movingNights: 1 })).toBe('22:47 Hrs');
    expect(movingRange({ firstMovingAt: null, latestMovingAt: null, nights: 1 })).toBe('-');
  });

  it('dates the times over several nights, so a range never reads backwards', () => {
    expect(movingRange({ firstMovingAt: at('2026-10-31T23:30:00'), latestMovingAt: at('2026-11-02T22:10:00'), nights: 3, movingNights: 2 }))
      .toBe('31 Oct 23:30 – 2 Nov 22:10 Hrs, 2 nights');
    // Several nights in the period, movement in one: dated, no count
    expect(movingRange({ firstMovingAt: at('2026-11-01T01:00:00'), latestMovingAt: at('2026-11-01T01:40:00'), nights: 3, movingNights: 1 }))
      .toBe('1 Nov 01:00 – 1 Nov 01:40 Hrs');
  });

  it('is text, left-aligned; the figures before it stay right-aligned', () => {
    const def = REPORTS.night;
    const heads = def.columns();
    expect(heads.map((h, i) => isFigure(def, heads, i))).toEqual([false, false, true, true, false]);
  });
});

describe('driver conduct: incidents with no driver on record', () => {
  const def = REPORTS.behaviour;
  const driverAt = def.columns().indexOf('Driver');
  const row = (driver, total = 3) => ({ unit: { key: 'KDX 131Y', plate: 'KDX 131Y', type: 'Truck' }, driver,
    accel: total, brake: 0, corner: 0, seatbelt: 0, phone: 0, covered: 0, total, dashcam: true });

  it('a row per vehicle per day: a Day column, that day\'s case, and vehicles counted once', () => {
    const ctx = { perDay: true, followUp: new Map([['KDX 131Y|2026-12-21', [{ id: 'KDX 131Y|2026-12-21', status: 'pending' }]]]) };
    const heads = def.columns(ctx);
    expect(heads.slice(0, 4)).toEqual(['Vehicle', 'Day', 'Type', 'Driver']);
    // Day and Driver read as words, the counts as figures
    expect(isFigure(def, heads, heads.indexOf('Day'))).toBe(false);
    expect(isFigure(def, heads, heads.indexOf('Driver'))).toBe(false);
    expect(isFigure(def, heads, heads.indexOf('Harsh braking'))).toBe(true);
    const r20 = { ...row('Osero'), day: '2026-12-20' };
    const r21 = { ...row('Osero'), day: '2026-12-21' };
    expect(def.cells(r21, ctx)[1]).toBe('Mon 21 Dec');
    expect(def.cells(r21, ctx).at(-1)).toBe('Pending');
    expect(def.cells(r20, ctx).at(-1)).toBe('No case');
    expect(def.countWords([r20, r21])).toBe('1 vehicle');
    expect(def.kpis([r20, r21]).find((k) => k.label === 'Vehicles').value).toBe('1');
  });

  it('leaves the Driver cell blank: the reason is in the key, not on every row', () => {
    expect(def.cells(row(null))[driverAt]).toBe('');
    expect(def.cells(row(''))[driverAt]).toBe('');
    expect(def.cells(row('Osero'))[driverAt]).toBe('Osero');
  });

  it('keeps the Driver column when every vehicle with incidents has no driver', () => {
    expect(shownColumns(def, [row(null)], {}).map((i) => def.columns()[i])).toContain('Driver');
    // No incidents and no driver: nothing to shade, so the empty column goes as before
    expect(shownColumns(def, [row(null, 0)], {}).map((i) => def.columns()[i])).not.toContain('Driver');
  });

  it('marks only rows that have incidents and no driver', () => {
    expect(noDispatchDriver(row(null))).toBe(true);
    expect(noDispatchDriver(row('Unknown'))).toBe(true);
    expect(noDispatchDriver(row('Osero'))).toBe(false);
    // An operator entry that is not counted leaves a row with no incidents: not marked
    expect(noDispatchDriver(row(null, 0))).toBe(false);
  });

  it('leaves the cell empty in the CSV too, keeping the Driver column', () => {
    const t = csvTable(def, [{ name: null, rows: [row(null), row('Osero')] }], {});
    const at = t.head.indexOf('Driver');
    expect(at).toBeGreaterThan(-1);
    expect(t.body.map((b) => b[at])).toEqual(['', 'Osero']);
  });
});

describe('driver conduct: search by vehicle or driver (operator, 25 Nov 2026)', () => {
  const rows = [
    { unit: { plate: 'KBV 715U', name: 'Pickup 3' }, driver: 'ISMAEL OTIENO ODERO' },
    { unit: { plate: 'KCW 318E' }, driver: 'KENNEDY ODHIAMBO OMBALO' },
    { unit: { plate: 'KDX 131Y' }, driver: null },
  ];
  const plates = (q) => conductMatch(rows, q).map((r) => r.unit.plate);

  it('a plate with spaces and case ignored, or the unit’s name', () => {
    expect(plates('kbv715')).toEqual(['KBV 715U']);
    expect(plates('KDX 131')).toEqual(['KDX 131Y']);
    expect(plates('pickup')).toEqual(['KBV 715U']);
  });

  it('a driver by any of their names, in any order', () => {
    expect(plates('otieno')).toEqual(['KBV 715U']);
    expect(plates('ombalo kennedy')).toEqual(['KCW 318E']);
    expect(plates('otieno kennedy')).toEqual([]);
  });

  it('a blank search keeps every row, and the same test serves the cases', () => {
    expect(conductMatch(rows, '  ')).toBe(rows);
    expect(vehicleOrDriver('')).toBeNull();
    expect(vehicleOrDriver('odero')('KBV 715U', 'Ismael Otieno Odero')).toBe(true);
    expect(vehicleOrDriver('kcw')('KCW 318E', null)).toBe(true);
  });
});
