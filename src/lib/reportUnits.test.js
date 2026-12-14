import { describe, it, expect } from 'vitest';
import {
  ALL, PRIME_MOVERS, groupCounts, groupOf, groupWords, groupsOf, rowsOfGroup,
  typeHeading, unitForRow, unitIndex, vehicleHeading, withGroups,
} from './reportUnits';
import { PRIME_MOVER_LISTS, primeMoverTest } from '../data/primeMovers';

const sukari = primeMoverTest('SUKARI');
const other = primeMoverTest('KABRAS');

const v = (over = {}) => ({ vehicleId: 'v1', id: 'KBU 715P', name: 'Faw Prime Mover CA4181', regPlate: 'KBU 715P', vehicleType: 'UNSPECIFIED', ...over });

describe('the prime mover list is the server\'s', () => {
  it('still holds Sukari\'s 47, so the copy has not drifted in size', () => {
    expect(PRIME_MOVER_LISTS.SUKARI).toHaveLength(47);
    expect(new Set(PRIME_MOVER_LISTS.SUKARI).size).toBe(47);
  });

  it('judges a unit with a registration by that alone, so a trailer named for its prime mover is not one', () => {
    expect(sukari({ plate: 'KDL 244X', name: 'anything' })).toBe(true);
    // Sukari's trailers carry the prime mover's plate in the NAME and have their own registration
    expect(sukari({ plate: 'ZH 1581', name: 'SUKARI-TRAILER 60m-ZH1581-KDL 244X' })).toBe(false);
  });

  it('falls back to the plate in the name only when the unit has no registration', () => {
    expect(sukari({ plate: '', name: 'Faw Prime Mover CA4181 KCX 788S' })).toBe(true);
    expect(sukari({ plate: '', name: 'Faw Prime Mover CA4181 KCX 796S' })).toBe(false); // named so, not on the list
  });

  it('goes by the name for an organisation with no list', () => {
    expect(other({ plate: 'KAA 111A', name: 'Scania Prime Mover' })).toBe(true);
    expect(other({ plate: 'KBU 715P', name: 'Tipper' })).toBe(false); // Sukari's plate, not Sukari
  });
});

describe('the grouping rule matches the server', () => {
  it('names each type as the reports head it', () => {
    expect(typeHeading('COMPANY_VEHICLE')).toBe('Company vehicles');
    expect(typeHeading('TRUCK')).toBe('Trucks');
    expect(typeHeading(null)).toBe('Other');
    expect(typeHeading('MONORAIL')).toBe('Monorail');
  });

  it('reads an untyped unit on a road plate as a truck', () => {
    expect(vehicleHeading({ type: 'UNSPECIFIED', plate: 'KBZ 123A', name: 'Fuso' })).toBe('Trucks');
  });

  it('does not read a named light vehicle as a truck, whatever its plate', () => {
    expect(vehicleHeading({ type: 'UNSPECIFIED', plate: 'KBZ 123A', name: 'Toyota Land Cruiser' })).toBe('Other');
  });

  it('reads an untyped KTC plate as a tractor', () => {
    expect(groupOf({ type: 'UNSPECIFIED', plate: 'KTC 450L', name: 'Massey' }, other)).toBe('Tractors');
  });

  it('puts a prime mover above its type', () => {
    expect(groupOf({ type: 'UNSPECIFIED', plate: 'KBU 715P', name: 'Faw' }, sukari)).toBe(PRIME_MOVERS);
  });
});

describe('matching a report row to its unit', () => {
  const index = unitIndex([v(), v({ vehicleId: 'v2', id: 'KTC 450L', regPlate: 'KTC 450L', name: 'Massey Tractor' })]);

  it('matches on vehicleId first', () => {
    expect(unitForRow({ vehicleId: 'v2' }, index).id).toBe('KTC 450L');
  });

  it('matches on a plate written any way', () => {
    expect(unitForRow({ plate: 'kbu715p' }, index).vehicleId).toBe('v1');
    expect(unitForRow({ registrationNumber: 'KBU 715P' }, index).vehicleId).toBe('v1');
  });

  it('matches a plate inside a longer name', () => {
    expect(unitForRow({ name: 'SUKARI - KTC 450L - TRACTOR' }, index).vehicleId).toBe('v2');
  });

  it('gives null for a unit the fleet no longer holds', () => {
    expect(unitForRow({ plate: 'KZZ 999Z' }, index)).toBe(null);
  });
});

describe('stamping the rows', () => {
  const vehicles = [
    v(),                                                                        // prime mover
    v({ vehicleId: 'v2', id: 'KTC 450L', regPlate: 'KTC 450L', name: 'Massey' }),  // tractor
    v({ vehicleId: 'v3', id: 'KBZ 123A', regPlate: 'KBZ 123A', name: 'Fuso', vehicleType: 'TRUCK' }),
  ];

  it('groups every row it can place', () => {
    const rows = withGroups([{ vehicleId: 'v1' }, { vehicleId: 'v2' }, { vehicleId: 'v3' }], vehicles, 'SUKARI');
    expect(rows.map((r) => r.group)).toEqual([PRIME_MOVERS, 'Tractors', 'Trucks']);
  });

  it('leaves a row the server already grouped exactly as it was', () => {
    const rows = withGroups([{ vehicleId: 'v1', group: 'Trucks' }], vehicles, 'SUKARI');
    expect(rows[0].group).toBe('Trucks');
  });

  it('leaves an unmatched row ungrouped rather than inventing a group', () => {
    const rows = withGroups([{ plate: 'KZZ 999Z' }], vehicles, 'SUKARI');
    expect(rows[0].group).toBeUndefined();
  });

  it('offers Prime Movers first and no group for the rows it could not place', () => {
    const rows = withGroups([{ vehicleId: 'v3' }, { vehicleId: 'v1' }, { plate: 'KZZ 999Z' }], vehicles, 'SUKARI');
    expect(groupsOf(rows)).toEqual([PRIME_MOVERS, 'Trucks']);
  });

  it('counts the rows of each group', () => {
    const rows = withGroups([{ vehicleId: 'v1' }, { vehicleId: 'v1' }, { vehicleId: 'v3' }], vehicles, 'SUKARI');
    expect(groupCounts(rows)).toEqual({ [PRIME_MOVERS]: 2, Trucks: 1 });
  });
});

describe('filtering', () => {
  const rows = [{ group: PRIME_MOVERS, n: 1 }, { group: 'Trucks', n: 2 }, { n: 3 }];

  it('keeps every row for All, the unmatched one included', () => {
    expect(rowsOfGroup(rows, ALL)).toHaveLength(3);
    expect(rowsOfGroup(rows, null)).toHaveLength(3);
  });

  it('keeps only the group picked', () => {
    expect(rowsOfGroup(rows, PRIME_MOVERS).map((r) => r.n)).toEqual([1]);
  });

  it('never claims an unmatched row for a group', () => {
    expect(rowsOfGroup(rows, 'Trucks').map((r) => r.n)).toEqual([2]);
  });

  it('says what it is showing, for the heading and the files', () => {
    expect(groupWords(ALL)).toBe('all units');
    expect(groupWords(PRIME_MOVERS)).toBe('prime movers');
  });
});
