import { describe, it, expect } from 'vitest';
import { burnBand, dayUnits, departments, expectedFuel, plannedVsActual, probeGroups, readAmount, readClock, reportChoices, withSaved } from './dailyOutput';
import { matchOutput } from './opsOutput';
import { periodWords, plannedVsActualHtml, reportFileName } from './plannedVsActualDoc';

const DAY = '2026-12-30';
const line = (lineId, machine, o = {}) => ({
  lineId, day: DAY, machine, department: 'IRRIGATION', activity: 'Hauling', operator: 'A B', planned: 4, unit: 'Trips', plannedFuelL: 72, fullTank: false,
  planStart: '06:00', planEnd: '18:00', start: '06:00', end: '18:00', shiftHours: 12, changed: false, hours: 5, km: 40, issuedL: 10, addedL: 10, tankL: 60, usedL: 30, leftL: 40,
  shared: lineId, typed: false, actual: null, basis: 'HOUR', rate: 6, engineFrom: `${DAY}T04:00:00Z`, engineTo: `${DAY}T12:00:00Z`, ...o });
const up = (machine, actual, o = {}) => ({ day: DAY, machine, department: null, planned: 4, actual, unit: 'TRIPS', sheet: 'S', row: 9, ...o });
const WHOLE = { from: `${DAY}T00:00`, to: `${DAY}T23:59` };
const planned = (...ms) => ms.map((machine) => ({ machine, at: `${DAY}T06:00` }));

describe('what is typed', () => {
  it('reads figures and times as people write them, and nothing else', () => {
    expect(['', ' 12 ', '1,250.5', '0', '.5', '-1', '12t', '1e5'].map(readAmount)).toEqual([null, 12, 1250.5, 0, 0.5, undefined, undefined, undefined]);
    expect(['7', '730', '0730', '7:30', '23.59', '24:00', '7:75', ''].map(readClock)).toEqual(['07:00', '07:30', '07:30', '07:30', '23:59', null, null, null]);
  });
});

describe('the day’s units', () => {
  it('shows the uploaded figure against its unit, a typed one over it, and an emptied one as not filled in', () => {
    const data = { lines: [line('a', 'MTR-10'), line('b', 'MTR-11', { typed: true, actual: 0 }), line('c', 'MTR-12', { typed: true, actual: null }), line('d', 'MTR-13')],
      uploaded: [up('MTR 10', 3), up('MTR 11', 4), up('MTR 12', 4), up('MTR 99', 4)] };
    const { units, held } = dayUnits(data);
    expect(units.map((u) => [u.name, u.actual, u.source, u.state])).toEqual([['MTR 10', 3, 'excel', 'short'], ['MTR 11', 0, 'typed', 'none'], ['MTR 12', null, null, null], ['MTR 13', null, null, null]]);
    expect(held.map((h) => [h.machine, h.why])).toEqual([['MTR 99', 'no-plan']]);
    expect(departments(units)).toEqual([{ name: 'Irrigation', all: 4, filled: 2 }]);
  });
  it('drops an entry that was not placed once its unit is filled in on the page', () => {
    const wrong = up('MTR 10', 9, { unit: 'HA' });
    expect(dayUnits({ lines: [line('a', 'MTR-10')], uploaded: [wrong] }).held.map((h) => h.why)).toEqual(['unit']);
    expect(dayUnits({ lines: [line('a', 'MTR-10', { typed: true, actual: 4 })], uploaded: [wrong] }).held).toEqual([]);
  });
  it('keeps a typed figure far above its plan on the page, marked, and out of the reports', () => {
    const data = { lines: [line('a', 'MTR-10', { typed: true, actual: 400 })], uploaded: [] };
    expect(dayUnits(data).units[0]).toMatchObject({ actual: 400, high: true });
    expect(plannedVsActual(data, WHOLE)).toBeNull();
  });
});

describe('the monthly report’s matching', () => {
  const plan = (lineId, o = {}) => ({ lineId, day: DAY, machine: 'MTR-10', department: 'ROADS', unit: 'Trips', quantity: 4, ...o });
  it('leaves the other shift’s uploaded figure alone when one shift is typed', () => {
    const { kept, held } = matchOutput([up('MTR 10', 1), up('MTR 10', 2, { planned: 6 }), { lineId: 'a', day: DAY, machine: 'MTR-10', actual: 4, unit: 'Trips' }], [plan('a'), plan('b', { quantity: 6 })]);
    expect(kept.map((k) => [k.lineId, k.actual])).toEqual([['b', 2], ['a', 4]]);
    expect(held).toEqual([]);
  });
  it('does not bring back an uploaded figure emptied on the page, and names a typed one whose plan was withdrawn', () => {
    expect(matchOutput([up('MTR 10', 1)], [plan('a')], ['a'])).toEqual({ kept: [], held: [] });
    expect(matchOutput([{ lineId: 'x', day: DAY, machine: 'MTR-10', actual: 4 }], [plan('a')]).held.map((h) => h.why)).toEqual(['no-plan']);
  });
});

describe('the Planned vs actual report', () => {
  const typed = (id, m, actual, o) => line(id, m, { typed: true, actual, ...o });
  it('is the day’s units that worked and those that did not, with hours and fuel', () => {
    const r = plannedVsActual({ lines: [typed('a', 'MTR-10', 4), typed('b', 'MTR-11', 2), typed('c', 'WL-06', 0, { planned: 400, unit: 'Mtrs' })], uploaded: [], planned: planned('MTR10', 'MTR11', 'WL6', 'EX1') }, WHOLE);
    expect(r).toMatchObject({ reviewed: 3, onPlan: 4, units: 3, worked: 2, met: 1, missed: [{ unit: 'm', planned: 400 }] });
    expect(r.idle.map((u) => u.name)).toEqual(['WL 06']);
    expect(r.measures[0]).toMatchObject({ unit: 'trips', actual: 6, planned: 8 });
    expect(r.measures[0].rows[0]).toMatchObject({ hours: 5, span: 8, engineOff: 3, short: 4 });
    expect(r.fuel[0]).toMatchObject({ tank: 60, added: 10, used: 30, left: 40, average: 3.75, band: 'Low' });
    expect(r.fuelTotal).toMatchObject({ units: 2, used: 60, available: 140 });
  });
  it('lists a day’s two shifts apart, and adds a longer period’s together', () => {
    const two = [typed('a', 'MTR-03', 3), typed('b', 'MTR-03', 1, { planStart: '14:00' })];
    const one = plannedVsActual({ lines: two, uploaded: [] }, WHOLE);
    expect(one.measures[0].rows.map((x) => [x.name, x.actual])).toEqual([['MTR 03 · S1', 3], ['MTR 03 · S2', 1]]);
    expect(one).toMatchObject({ units: 1, worked: 1, met: 0 });
    const r = plannedVsActual({ lines: [...two, typed('c', 'MTR-03', 4, { day: '2026-12-31' })], uploaded: [] }, { from: WHOLE.from, to: '2026-12-31T23:59' });
    expect(r.measures[0].rows).toHaveLength(1);
    expect(r.measures[0].rows[0]).toMatchObject({ actual: 8, planned: 12, hours: 15, shiftHours: 36 });
    expect(r.fuel[0]).toMatchObject({ shifts: 3, tank: 60, added: 30, used: 90, left: 40 });
  });
  it('takes the shifts that start inside the hours picked', () => {
    const lines = [typed('a', 'MTR-03', 3), typed('b', 'MTR-04', 1, { planStart: '18:00' })];
    expect(plannedVsActual({ lines, uploaded: [] }, { from: `${DAY}T12:00`, to: `${DAY}T23:59` }).measures[0].rows.map((x) => x.name)).toEqual(['MTR 04']);
    expect(plannedVsActual({ lines, uploaded: [] }, { from: `${DAY}T20:00`, to: `${DAY}T23:59` })).toBeNull();
  });
  it('counts a stretch two plan lines share once', () => {
    const r = plannedVsActual({ lines: [typed('a', 'EX-03', 3, { shared: 's' }), typed('b', 'EX-03', 1, { shared: 's' })], uploaded: [] }, WHOLE);
    expect(r.measures[0].rows.map((x) => x.hours)).toEqual([5, null]);
    expect(r.fuel[0].used).toBe(30);
  });
  it('does not print a still counter as no work, and names one above its shift', () => {
    const r = plannedVsActual({ lines: [typed('a', 'MTR-10', 4, { hours: 0 }), typed('b', 'BH-02', 4, { hours: 109.5, usedL: null })], uploaded: [] }, WHOLE);
    expect(r.measures[0].rows.map((x) => [x.name, x.hours, x.engineOff])).toEqual([['BH 02', 109.5, null], ['MTR 10', null, null]]);
    expect(r.over).toEqual(['BH 02']);
    expect(r.fuel[1]).toEqual(expect.objectContaining({ name: 'BH 02', read: false }));
    const html = plannedVsActualHtml(r, { ogc: 'x.png' });
    for (const s of ['BH 02: engine hours are above the scheduled shift', 'N/A of 12h', 'No tank reading', '1 unit has no tank reading']) expect(html).toContain(s);
  });
  it('bands an average against the unit’s burn rate as the daily reports do', () => {
    expect([[8, 8], [3.72, 6], [16.45, 24], [5.98, 20], [8.22, 6], [37.99, 50], [17, 6]].map(([a, b]) => burnBand(a, b))).toEqual(['Within', 'Low', 'Very low', 'Extremely low', 'High', 'Extremely low', 'Extremely high']);
  });
  it('can be of some sections or one department, and says what it leaves out', () => {
    const plans = [['MTR10', true, 6, 'ROADS'], ['MTR11', true, 6, 'CIVIL'], ['T1', false, 7, 'ROADS'], ['DG19', false, null, 'CIVIL']]
      .map(([machine, probe, rate, department]) => ({ machine, at: `${DAY}T06:00`, probe, rate, department }));
    const data = { lines: [typed('a', 'MTR-10', 4, { probe: true, department: 'ROADS' }), typed('b', 'T-1', 4, { probe: false, department: 'ROADS' })], uploaded: [], planned: plans };
    const of = (o) => plannedVsActual(data, { ...WHOLE, ...o });
    const names = (r) => r.measures.flatMap((m) => m.rows.map((x) => x.name));
    expect(of({})).toMatchObject({ selection: null, onPlan: 4, worked: 2 });
    const r = of({ groups: ['probe-rate', 'probe-none'] });
    expect(names(r)).toEqual(['MTR 10']);
    expect(r).toMatchObject({ reviewed: 1, onPlan: 2, fuelTotal: { units: 1 } });
    const html = plannedVsActualHtml(r, { ogc: 'x.png' });
    for (const s of ['1 units out of 2 units on the plan in this selection', 'Included: <b>With fuel probe</b>', 'Left out: <b>Without fuel probe: 2 units</b>']) expect(html).toContain(s);
    expect(plannedVsActualHtml(of({ groups: ['probe-rate', 'bare-rate'] }), { ogc: 'x.png' })).toContain('Included: <b>With fuel probe (burn rate set) · Without fuel probe (burn rate set)</b></div><div>Left out: <b>Without fuel probe (no burn rate): 1 unit</b>');
    // leaving out a section no unit is in leaves nothing out
    expect(of({ groups: ['probe-rate', 'bare-rate', 'bare-none'] })).toMatchObject({ selection: null, onPlan: 4 });
    const roads = of({ department: 'Roads' });
    expect([names(roads), roads.onPlan]).toEqual([['MTR 10', 'T 1'], 2]);
    expect(plannedVsActualHtml(roads, { ogc: 'x.png' })).toContain('All units · Roads only</b></div><div>Left out: <b>Other departments');
    expect(of({ groups: ['bare-none'] })).toBeNull();
    expect(plannedVsActualHtml(of({}), { ogc: 'x.png' })).not.toMatch(/Included|selection/);
  });
  it('keeps a unit’s two shifts in one section', () => {
    const { units } = dayUnits({ lines: [line('a', 'MTR-10', { probe: true }), line('b', 'MTR-10', { probe: false, planStart: '18:00' })], uploaded: [] });
    expect(probeGroups(units).map((g) => g.units.length)).toEqual([2, 0, 0, 0]);
  });
  it('offers the sections and departments of the shifts in the period', () => {
    const lines = [line('a', 'MTR-10', { probe: true }), line('b', 'MTR-10', { probe: true, planStart: '18:00' }), line('c', 'DG-19', { probe: false, rate: null, department: 'CIVIL' })];
    expect(reportChoices({ lines }, WHOLE)).toEqual({ depts: ['Civil', 'Irrigation'], counts: { 'probe-rate': 1, 'probe-none': 0, 'bare-rate': 0, 'bare-none': 1 } });
    expect(reportChoices({ lines }, { from: `${DAY}T12:00`, to: WHOLE.to }).depts).toEqual(['Irrigation']);
    expect(reportChoices({ lines: lines.map(({ rate: _r, ...l }) => l) }, WHOLE).counts).toBeNull();
  });
  it('says the period, and names the file for it', () => {
    expect(periodWords(WHOLE)).toBe('Wednesday 30 December 2026');
    expect(periodWords({ from: '2026-12-27T00:00', to: '2026-12-30T23:59' })).toBe('27 to 30 December 2026');
    expect(periodWords({ from: '2026-12-27T00:00', to: '2027-01-02T23:59' })).toBe('27 December 2026 to 2 January 2027');
    expect(periodWords({ from: '2026-12-27T06:00', to: '2026-12-30T18:00' })).toBe('27 December 2026 06:00 to 30 December 2026 18:00');
    expect([reportFileName(WHOLE), reportFileName({ from: '2026-12-27T00:00', to: WHOLE.to })]).toEqual(['Planned_vs_Actual_30_Dec_2026.pdf', 'Planned_vs_Actual_27_Dec_2026_to_30_Dec_2026.pdf']);
  });
  it('runs a long period over several pages with every unit once, and escapes what was entered', () => {
    const lines = Array.from({ length: 90 }, (_, i) => typed(`l${i}`, `EX-${i + 100}`, 4, { department: '<b>X' }));
    const html = plannedVsActualHtml(plannedVsActual({ lines, uploaded: [], planned: [] }, WHOLE), { ogc: 'x.png' });
    expect(html.match(/class="page"/g)).toHaveLength(3);
    for (const i of [100, 145, 189]) expect(html.match(new RegExp(`<b>EX ${i}</b>`, 'g'))).toHaveLength(2);
    expect(html).not.toContain('<b>X');
  });
});

describe('expected fuel', () => {
  const of = (o) => expectedFuel(line('a', 'MTR-10', { engineFrom: undefined, engineTo: undefined, ...o }));
  it('is engine hours × L/h, or the distance ÷ km/L', () => {
    expect(of({ hours: 3 })).toEqual({ expected: 18, why: null });
    expect(of({ basis: 'KM_PER_LITRE', rate: 4, km: 40, hours: null }).expected).toBe(10);
    expect(of({ hours: 0, km: 1 }).expected).toBe(0);
    expect(dayUnits({ lines: [line('a', 'MTR-10', { usedL: 20 }), line('b', 'MTR-11', { usedL: null })], uploaded: [] }).units.map((u) => [u.usedL, u.expectedL, u.fuelGap])).toEqual([[20, 30, -10], [null, 30, null]]);
  });
  it('has no figure where the burn rate or usable hours are missing, and says which', () => {
    expect([{ rate: null }, { rate: 0 }, { hours: null }, { hours: 0, km: 103 }, { hours: 20 }, { basis: 'KM_PER_LITRE', km: null }, { rate: undefined }].map((o) => of(o)))
      .toEqual(['No burn rate', 'No burn rate', 'No engine hours', 'Engine hours not counted', 'Engine hours above the shift', 'No distance', null].map((why) => ({ expected: null, why })));
  });
  const typed = (id, m, o) => line(id, m, { typed: true, actual: 4, ...o });
  const html = (r) => plannedVsActualHtml(r, { ogc: 'x.png' });
  it('is in the report beside what was used, for the shifts that have both', () => {
    const r = plannedVsActual({ lines: [typed('a', 'MTR-10', { usedL: 20 }), typed('b', 'MTR-10', { usedL: 50, hours: 40, planStart: '07:00' }), typed('c', 'MTR-11', { tankL: null, usedL: null, leftL: null })], uploaded: [] }, WHOLE);
    expect(r.fuel).toMatchObject([{ name: 'MTR 10', used: 70, expected: 30, gap: -10, part: true }, { name: 'MTR 11', read: false, expected: 30 }]);
    expect(r.fuelTotal).toMatchObject({ units: 1, used: 70, expected: 30, gap: -10, part: true });
    for (const s of ['Where both are known, 30 L was expected, so 10 L less was used.', '<td>70.00</td><td>30.00</td><td>−10.00</td>', 'the difference is for the shifts that have both']) expect(html(r)).toContain(s);
    expect(html(plannedVsActual({ lines: [typed('a', 'MTR-10', { usedL: 35 })], uploaded: [] }, WHOLE))).toContain('with a tank reading. 30 L was expected, so 5 L more was used.');
  });
});

describe('a read that was out while something was saved', () => {
  it('keeps the save, takes the figures, and leaves a read asked for after it alone', () => {
    const data = { lines: [line('a', 'MTR-10', { hours: 5 }), line('b', 'MTR-11')] };
    const saved = new Map([['a', { at: 100, line: { lineId: 'a', typed: true, actual: 3 } }]]);
    expect(withSaved(data, saved, 50).lines[0]).toMatchObject({ actual: 3, typed: true, hours: 5 });
    expect(withSaved(data, saved, 50).lines[1]).toBe(data.lines[1]);
    expect(withSaved(data, saved, 101).lines[0].actual).toBeNull();
  });
});
