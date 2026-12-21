import { describe, it, expect } from 'vitest';
import { sortTickets, nextSort, SORT_COLUMNS } from './weighbridgeSort';

const t = (id, o) => ({ id, ...o });
const rows = [
  t('a', { vehicleNo: 'KDA 10A', netWeightKg: 21000, tokenAt: '2026-12-10T08:00:00Z', seq: 2, sincePreviousMs: 3_600_000, driverName: 'Otieno' }),
  t('b', { vehicleNo: 'KDA 9A', netWeightKg: 18000, tokenAt: '2026-12-10T06:00:00Z', seq: 1, sincePreviousMs: null, driverName: '' }),
  t('c', { vehicleNo: 'kcx 788s', netWeightKg: null, tokenAt: '2026-12-10T07:00:00Z', seq: 3, sincePreviousMs: 600_000, driverName: 'Akinyi' }),
];
const ids = (rs) => rs.map((r) => r.id);

describe('Weighbridge tickets sorted by a column', () => {
  it('sorts numbers either way, blanks last both ways', () => {
    expect(ids(sortTickets(rows, { key: 'net', dir: 'asc' }))).toEqual(['b', 'a', 'c']);
    expect(ids(sortTickets(rows, { key: 'net', dir: 'desc' }))).toEqual(['a', 'b', 'c']);
  });

  it('sorts plates as people read them, ignoring case, 9 before 10', () => {
    expect(ids(sortTickets(rows, { key: 'vehicle', dir: 'asc' }))).toEqual(['c', 'b', 'a']);
  });

  it('sorts times by the moment, not the text', () => {
    expect(ids(sortTickets(rows, { key: 'time', dir: 'desc' }))).toEqual(['a', 'c', 'b']);
  });

  it('puts a first ticket of the day (no previous) last for Since previous', () => {
    expect(ids(sortTickets(rows, { key: 'since', dir: 'asc' }))).toEqual(['c', 'a', 'b']);
    expect(ids(sortTickets(rows, { key: 'driver', dir: 'asc' }))).toEqual(['c', 'a', 'b']);
  });

  it('leaves the rows alone with no sort', () => {
    expect(sortTickets(rows, null)).toBe(rows);
  });

  it('starts a new column ascending and turns the same one round', () => {
    expect(nextSort(null, 'net')).toEqual({ key: 'net', dir: 'asc' });
    expect(nextSort({ key: 'net', dir: 'asc' }, 'net')).toEqual({ key: 'net', dir: 'desc' });
    expect(nextSort({ key: 'net', dir: 'desc' }, 'net')).toEqual({ key: 'net', dir: 'asc' });
    expect(nextSort({ key: 'net', dir: 'desc' }, 'time')).toEqual({ key: 'time', dir: 'asc' });
    expect(Object.keys(SORT_COLUMNS)).toHaveLength(15);   // Product added 21 Dec 2026
  });
});
