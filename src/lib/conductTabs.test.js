import { describe, it, expect } from 'vitest';
import { CONDUCT_TABS, casesInPeriod, entriesInPeriod, inGroup, ownCases, tabCounts, outsideWords } from './conductTabs';

describe('ownCases', () => {
  // As the server holds them: the unit key is the plate without spaces
  const sukari = { unitKey: 'KTCC920Q', day: '2026-12-20' };
  const nzoia = { unitKey: 'KDW643X', day: '2026-12-20' };
  const machine = { unitKey: 'FL01', day: '2026-12-20' };
  const vehicles = [
    { id: 'v1', regPlate: 'KTCC 920Q', name: 'KTCC 920Q' },
    { id: 'v2', regPlate: null, name: 'FL 01' },
  ];

  it('keeps cases on our own vehicles and drops another company\'s', () => {
    expect(ownCases([sukari, nzoia, machine], vehicles)).toEqual([sukari, machine]);
  });

  it('drops nothing while the vehicles are not loaded', () => {
    expect(ownCases([sukari, nzoia], [])).toEqual([sukari, nzoia]);
    expect(ownCases([sukari, nzoia], undefined)).toEqual([sukari, nzoia]);
  });
});

describe('inGroup', () => {
  const groups = [
    { name: 'Tankers', units: [['KCN 911F', 'Tanker', 1], ['KCK 999Z', 'Tanker', 1]] },
    { name: 'FG', units: [['KBY 012A', 'FG', 1]] },
  ];
  const vehicles = [
    { vehicleId: 'v1', id: 'CPO - Menengai - KCN 911F', regPlate: 'KCN 911F' },
    { vehicleId: 'v1b', id: 'CPO - Menengai - KCN 911F - FMB140', regPlate: 'KCN 911F' },
    { vehicleId: 'v2', id: 'KBY 012A', regPlate: 'KBY 012A' },
  ];
  const cases = [{ unitKey: 'KCN911F' }, { unitKey: 'KBY012A' }];
  const entries = [
    { id: 'a', vehicleId: 'v1', plate: 'KCN 911F' }, { id: 'b', vehicleId: 'v2', plate: 'KBY 012A' },
    { id: 'c', vehicleId: 'v1b', plate: 'x' }, { id: 'd', vehicleId: null, plate: 'kcn911f' },
    { id: 'e', vehicleId: null, plate: 'KCK 999Z' },
  ];
  const ids = (r) => r.entries.map((e) => e.id);

  it('keeps the cases and logged incidents of the group picked, whichever tracker or spelling', () => {
    const r = inGroup(cases, entries, vehicles, groups, 'Tankers');
    expect(r.cases).toEqual([cases[0]]);
    expect(ids(r)).toEqual(['a', 'c', 'd', 'e']);
    expect(ids(inGroup(cases, entries, vehicles, groups, 'FG'))).toEqual(['b']);
  });

  it('drops nothing with no group picked, no groups, or no vehicles loaded yet', () => {
    for (const r of [inGroup(cases, entries, vehicles, groups, null), inGroup(cases, entries, vehicles, null, 'Tankers'), inGroup(cases, entries, [], groups, 'Tankers')]) {
      expect(r).toEqual({ cases, entries });
    }
  });
});

const day = (d, at) => Date.parse(`2026-12-${d}T${at}+03:00`);
const kase = (d, status) => ({ id: `v|2026-12-${d}`, day: `2026-12-${d}`, status, plate: `P${d}` });
const entry = (d, at) => ({ id: `e${d}${at}`, at: day(d, at), plate: `P${d}` });
// 14 and 15 December, whole days, as the page states a two-day period
const period = { from: day('14', '00:00'), to: day('16', '00:00') };

describe('the Driver conduct tabs', () => {
  it('names the four tabs in order, the report first', () => {
    expect(CONDUCT_TABS.map((t) => t.key)).toEqual(['report', 'pending', 'done', 'logged']);
    expect(CONDUCT_TABS.map((t) => t.label)).toEqual(['Report', 'Pending', 'Action taken', 'Logged by operators']);
  });

  it('keeps the cases of the period’s own days and counts the rest', () => {
    const r = casesInPeriod([kase('13', 'pending'), kase('14', 'pending'), kase('15', 'done'), kase('16', 'pending')], period);
    expect(r.inside.map((c) => c.day)).toEqual(['2026-12-14', '2026-12-15']);
    expect(r.outside).toBe(2);
  });

  it('keeps a logged incident by the moment it happened, the period’s end exclusive', () => {
    const r = entriesInPeriod([entry('13', '23:59'), entry('14', '00:00'), entry('15', '23:59'), entry('16', '00:00')], period);
    expect(r.inside).toHaveLength(2);
    expect(r.outside).toBe(2);
  });

  it('counts each tab within the period, the report carrying none', () => {
    const counts = tabCounts(
      [kase('13', 'pending'), kase('14', 'pending'), kase('14', 'done'), kase('15', 'pending')],
      [entry('14', '08:00'), entry('20', '08:00')],
      period,
    );
    expect(counts).toEqual({ report: null, pending: 2, done: 1, logged: 1 });
  });

  it('shows everything when there is no period yet, rather than an empty page', () => {
    const cases = [kase('13', 'pending')];
    for (const p of [null, undefined, {}, { from: NaN, to: NaN }]) {
      expect(casesInPeriod(cases, p).inside).toHaveLength(1);
      expect(casesInPeriod(cases, p).outside).toBe(0);
      expect(entriesInPeriod([entry('13', '08:00')], p).inside).toHaveLength(1);
    }
  });

  it('says what is outside the period, and says nothing when nothing is', () => {
    expect(outsideWords(8, 'pending case')).toBe('8 pending cases are outside this period.');
    expect(outsideWords(1, 'pending case')).toBe('1 pending case is outside this period.');
    expect(outsideWords(0, 'pending case')).toBe('');
  });

  it('takes an empty list and a missing list alike', () => {
    expect(casesInPeriod(null, period)).toEqual({ inside: [], outside: 0 });
    expect(entriesInPeriod(undefined, period)).toEqual({ inside: [], outside: 0 });
    expect(tabCounts(null, null, period)).toEqual({ report: null, pending: 0, done: 0, logged: 0 });
  });
});
