import { describe, it, expect } from 'vitest';
import { applyEdits, pdfRequest, pdfRequests, splitsByType, byFleetList, NOT_ON_LIST, directionWords, statesFor, isEdited, editedRow, countRows, stamp, isMoving, editCounts, locationChanged, isLoading, movementWindows, windowsProblem, MAX_DELIVERY_DAYS, vehicleTypes, defaultTypes, onlyTypes, bySiteKind, foldDays } from './movementReport';
import { SITE_KINDS, siteKind } from './siteLists';

const row = (vehicleId, state, extra = {}) => ({
  vehicleId, plate: vehicleId, grouping: `CPO - Menengai - ${vehicleId}`, lastAt: 1_762_000_000_000,
  lat: -1, lng: 37, location: 'Mombasa Road', speedKmh: 50, state, kmToMorl: 10, closerKm: 2, stale: false, ...extra,
});
const report = {
  organisation: 'Menengai Oil Refineries Ltd', orgCode: 'MENENGAI', hours: 2, from: 1, to: 2, morl: 'MORL',
  groups: [
    { name: 'CPO - Menengai', rows: [row('A', 'to'), row('B', 'from'), row('C', 'stopped', { stale: true })] },
    { name: 'FG - Menengai', rows: [row('D', 'moving')] },
  ],
};

describe('editing the Movements report before the PDF', () => {
  it('leaves the report as the server sent it when nothing is edited', () => {
    const out = applyEdits(report, {});
    expect(out.groups).toEqual(report.groups);
    expect(out.counts).toMatchObject({ total: 4, to: 1, from: 1, stopped: 1, moving: 1, stale: 1 });
  });

  it('applies a new location and direction, and counts again', () => {
    const out = applyEdits(report, { C: { state: 'to', location: '  Naivasha weighbridge ' } });
    const c = out.groups[0].rows[2];
    expect(c).toMatchObject({ state: 'to', location: 'Naivasha weighbridge' });
    expect(out.counts).toMatchObject({ to: 2, stopped: 0 });
    expect(report.groups[0].rows[2].state).toBe('stopped');
  });

  it('drops the rows left out, and a group with none left', () => {
    const out = applyEdits(report, { D: { removed: true }, B: { removed: true } });
    expect(out.groups.map((g) => g.name)).toEqual(['CPO - Menengai']);
    expect(out.groups[0].rows.map((r) => r.vehicleId)).toEqual(['A', 'C']);
    expect(out.counts.total).toBe(2);
  });

  it('treats a cleared location as none, so the PDF shows a dash', () => {
    expect(editedRow(row('A', 'to'), { location: '   ' }).location).toBeNull();
  });

  it('does not count spaces at the ends of a location as a change, on the table or in the count', () => {
    const a = row('A', 'to');
    expect(locationChanged(a, 'Mombasa Road  ')).toBe(false);
    expect(isEdited(a, { location: ' Mombasa Road ' })).toBe(false);
    expect(locationChanged(a, 'Mombasa Rd')).toBe(true);
    expect(locationChanged(row('A', 'to', { location: null }), '   ')).toBe(false);
  });

  it('knows an edit that changes nothing is not an edit', () => {
    const a = row('A', 'to');
    expect(isEdited(a, { location: 'Mombasa Road', state: 'to' })).toBe(false);
    expect(isEdited(a, { state: 'from' })).toBe(true);
    expect(isEdited(a, { removed: true })).toBe(true);
    expect(isEdited(a, undefined)).toBe(false);
  });

  it('sends the server only what it draws from, and how much was edited', () => {
    expect(Object.keys(pdfRequest(report, {})).sort()).toEqual(['edits', 'from', 'groups', 'hours', 'morl', 'site', 'to']);
    expect(pdfRequest(report, {}).edits).toEqual({ changed: 0, removed: 0 });
  });

  it('counts a row left out once, as left out, even if it was changed first', () => {
    const edits = { A: { location: 'Somewhere else' }, B: { state: 'from' }, C: { state: 'to', removed: true }, D: { removed: true } };
    expect(editCounts(report, edits)).toEqual({ changed: 1, removed: 2 });
  });

  it('counts as the server does', () => {
    expect(countRows([])).toMatchObject({ total: 0 });
  });

  it('writes the time as the sheet does, in Nairobi time', () => {
    expect(stamp(Date.UTC(2025, 5, 18, 4, 56, 26))).toBe('18.06.2025 07:56:26');
    expect(stamp(null)).toBe('-');
    expect(directionWords('MORL')['no-fix']).toBe('At RAIMDF');
    expect(directionWords('Sukari')['no-fix']).toBe('Not reporting');
  });

  it('offers neither Moving nor No fix in the dropdown, except on a row already in it', () => {
    expect(statesFor(row('A', 'to'))).toEqual(['to', 'from', 'at', 'stopped']);
    expect(statesFor(row('A', 'moving'))).toContain('moving');
    expect(directionWords('MORL').moving).toBe('-');
  });

  it('reads a unit as moving at 5 km/h or more on a fix inside the window, so its location shows green', () => {
    expect(isMoving(row('A', 'to', { speedKmh: 5 }))).toBe(true);
    expect(isMoving(row('A', 'stopped', { speedKmh: 4 }))).toBe(false);
    expect(isMoving(row('A', 'to', { speedKmh: 60, stale: true }))).toBe(false);
    expect(isMoving(row('A', 'no-fix', { speedKmh: null, lastAt: null }))).toBe(false);
  });

  it('reads a unit within 1 km of the Mombasa loading point as loading, so its location shows orange', () => {
    expect(isLoading(row('A', 'stopped', { lat: -4.04579, lng: 39.65165 }))).toBe(true);
    expect(isLoading(row('A', 'stopped', { lat: -4.0535, lng: 39.65165 }))).toBe(true);   // ~860 m south
    expect(isLoading(row('A', 'stopped', { lat: -4.0558, lng: 39.65165 }))).toBe(false);  // ~1.1 km south
    expect(isLoading(row('A', 'stopped', { lat: -4.04579, lng: 39.65165, stale: true }))).toBe(false);
    expect(isLoading(row('A', 'no-fix', { lat: null, lng: null, lastAt: null }))).toBe(false);
  });

  it('follows a corrected direction: a unit set to Stopped is not green', () => {
    expect(isMoving(row('A', 'stopped', { speedKmh: 60 }))).toBe(false);
    expect(isMoving(row('A', 'moving', { speedKmh: 60 }))).toBe(true);
  });
});

describe('the windows and vehicle types of the Movements report', () => {
  const at = (iso) => Date.parse(`${iso}+03:00`);
  const now = at('2026-11-02T10:30:00');

  it('opens on the last hour up to now', () => {
    expect(movementWindows({ mode: 'last', hours: 1 }, now)).toEqual([{ from: now - 3_600_000, to: now }]);
  });

  it('runs the same hours on every day of a range, stopping at now, leaving out what has not begun', () => {
    const w = movementWindows({ mode: 'days', fromDay: '2026-10-31', toDay: '2026-11-02', start: 7, end: 20 }, now);
    expect(w).toEqual([
      { from: at('2026-10-31T07:00:00'), to: at('2026-10-31T20:00:00') },
      { from: at('2026-11-01T07:00:00'), to: at('2026-11-01T20:00:00') },
      { from: at('2026-11-02T07:00:00'), to: now },
    ]);
    expect(movementWindows({ mode: 'days', fromDay: '2026-11-02', toDay: '2026-11-02', start: 11, end: 12 }, now)).toEqual([]);
  });

  it('runs past midnight when the hours end at or before they start', () => {
    expect(movementWindows({ mode: 'days', fromDay: '2026-10-31', toDay: '2026-10-31', start: 20, end: 6 }, now))
      .toEqual([{ from: at('2026-10-31T20:00:00'), to: at('2026-11-01T06:00:00') }]);
  });

  it('says why a choice cannot run', () => {
    const sel = { mode: 'days', fromDay: '2026-10-25', toDay: '2026-11-02', start: 7, end: 8 };
    // Nine days: allowed since 15 Dec 2026, when the Movements report was
    // raised from a week to a month.
    expect(windowsProblem(sel, now)).toBeNull();
    expect(windowsProblem({ ...sel, fromDay: '2026-10-01', toDay: '2026-11-02' }, now)).toBe('31 days at most');
    expect(windowsProblem({ ...sel, fromDay: '2026-11-03', toDay: '2026-11-02' }, now)).toBe('The last day is before the first');
    expect(windowsProblem({ ...sel, fromDay: '2026-11-01', start: 7, end: 7 }, now)).toBe('The hours start and end at the same time');
    expect(windowsProblem({ ...sel, fromDay: '2026-11-01', start: 0, end: 24 }, now)).toBeNull();
    expect(windowsProblem({ ...sel, fromDay: '2026-11-02', start: 11, end: 12 }, now)).toBe('These hours have not begun yet');
  });

  it('runs a month, a day at a time', () => {
    const sel = { mode: 'days', fromDay: '2026-10-03', toDay: '2026-11-02', start: 0, end: 24 };
    expect(windowsProblem(sel, now)).toBeNull();
    expect(movementWindows(sel, now)).toHaveLength(31);
  });

  it('keeps the Deliveries report at a week, which is its own cost', () => {
    // Deliveries also reads each tracker's readings to place the stops, so a
    // month of it is far more work than a month of Movements. Its cap is
    // passed in rather than shared.
    const nine = { mode: 'days', fromDay: '2026-10-25', toDay: '2026-11-02', start: 7, end: 8 };
    expect(windowsProblem(nine, now, MAX_DELIVERY_DAYS)).toBe('7 days at most');
    expect(movementWindows(nine, now, MAX_DELIVERY_DAYS)).toHaveLength(7);
  });

  it('lists the vehicle types CPO first, opens on CPO, and keeps only the picked ones', () => {
    const r = { ...report, groups: [{ name: 'FG - Menengai', rows: [row('F', 'to')] }, ...report.groups] };
    const types = vehicleTypes([r]);
    expect(types).toEqual(['CPO - Menengai', 'FG - Menengai']);
    expect(defaultTypes(types)).toEqual(['CPO - Menengai']);
    expect(defaultTypes(['FG - Menengai'])).toEqual(['FG - Menengai']);
    const cpo = onlyTypes(r, ['CPO - Menengai']);
    expect(cpo.groups.map((g) => g.name)).toEqual(['CPO - Menengai']);
    expect(cpo.counts.total).toBe(3);
  });
});

describe('the PDF outside Menengai: a report a vehicle type', () => {
  const row = (id) => ({ vehicleId: id, plate: id, grouping: id, lastAt: 1, lat: -1, lng: 36, location: 'Road', speedKmh: 0, state: 'stopped', kmToMorl: null, closerKm: null, stale: false });
  const day = (orgCode) => ({
    orgCode, hours: 1, from: 0, to: 3_600_000, morl: null,
    groups: [{ name: 'Trucks', rows: [row('T1'), row('T2')] }, { name: 'Tractors', rows: [row('R1')] }, { name: 'Other', rows: [row('O1')] }],
  });

  it('splits by type for every organisation but Menengai', () => {
    expect(splitsByType(day('SUKARI'))).toBe(true);
    expect(splitsByType(day('MENENGAI'))).toBe(false);
    expect(pdfRequests([day('MENENGAI')], [{}], ['Trucks', 'Tractors', 'Other'])).toHaveLength(1);
    const each = pdfRequests([day('SUKARI')], [{}], ['Trucks', 'Tractors', 'Other']);
    expect(each.map((q) => q.groups.map((g) => g.name))).toEqual([['Trucks'], ['Tractors'], ['Other']]);
  });

  it('takes only the types picked, a type a day, and none emptied by leaving its units out', () => {
    const each = pdfRequests([day('SUKARI'), day('SUKARI')], [{ R1: { removed: true } }, {}], ['Trucks', 'Tractors']);
    expect(each.map((q) => q.groups[0].name)).toEqual(['Trucks', 'Trucks', 'Tractors']);
  });
});

describe('Menengai by its fleet list', () => {
  const r = (plate, state = 'stopped', name = `CPO - Menengai - ${plate}`) => ({ vehicleId: plate.replace(/\s/g, ''), plate, grouping: name, lastAt: 1, lat: -1, lng: 36, location: 'x', speedKmh: 0, state, kmToMorl: null, closerKm: null, stale: false });
  const list = [
    { name: 'Tankers', units: [['KCK 345G', 'Tanker', 1], ['KCH 012A', 'Tanker', 1]] },
    { name: 'Finished Goods', units: [['KBT 114R', 'FG', 1]] },
    { name: 'RAI MDF Equipment', units: [['FL 01', 'Forklift', 0]] },
  ];
  const report = { orgCode: 'MENENGAI', site: 'MORL', groups: [
    { name: 'CPO - Menengai', rows: [r('KCK 345G', 'at'), r('KCH 012A', 'to')] },
    { name: 'FG - Menengai', rows: [r('KBT 114R'), r('KXX 999Z')] },
    { name: 'RAIMDF', rows: [r('RAIMDF - FL 01', 'stopped', 'RAIMDF - FL 01')] },
  ] };

  it('groups the units as the list does, in its order, the rest last', () => {
    const out = byFleetList(report, list);
    expect(out.groups.map((g) => g.name)).toEqual(['Tankers', 'Finished Goods', 'RAI MDF Equipment', NOT_ON_LIST]);
    expect(out.groups[0].rows.map((x) => x.plate)).toEqual(['KCH 012A', 'KCK 345G']);   // heading to MORL first
    expect(out.groups[3].rows.map((x) => x.plate)).toEqual(['KXX 999Z']);
    expect(vehicleTypes([out])).toEqual(['Tankers', 'Finished Goods', 'RAI MDF Equipment', NOT_ON_LIST]);
    expect(defaultTypes(vehicleTypes([out]))).toEqual(['Tankers']);
  });

  it('lists light vehicles by when they last reported, newest first; other groups stay A-Z', () => {
    const at = (h, m) => Date.UTC(2026, 11, 29, h, m, 20);
    const lv = { name: 'Light Vehicles', units: [['KCH 123T', 'LV', 1], ['KCG 638N', 'LV', 1], ['KCX 740D', 'LV', 1], ['KCF 073Q', 'LV', 1], ['KBZ 043V', 'LV', 1]] };
    const row = (plate, lastAt) => ({ ...r(plate, 'stopped', plate), lastAt });
    const rep = { orgCode: 'MENENGAI', site: 'MORL', groups: [
      { name: 'Other', rows: [row('KCF 073Q', null), row('KBZ 043V', at(11, 55)), row('KCX 740D', at(12, 5)), row('KCG 638N', at(12, 5) + 15_000), row('KCH 123T', at(12, 14))] },
      { name: 'CPO - Menengai', rows: [{ ...r('KCK 345G'), lastAt: at(12, 0) }, { ...r('KCH 012A'), lastAt: at(9, 0) }] },
    ] };
    const out = byFleetList(rep, [...list, lv]);
    const plates = (name) => out.groups.find((g) => g.name === name).rows.map((x) => x.plate);
    // Same minute (12:05) A-Z; no position last
    expect(plates('Light Vehicles')).toEqual(['KCH 123T', 'KCG 638N', 'KCX 740D', 'KBZ 043V', 'KCF 073Q']);
    expect(plates('Tankers')).toEqual(['KCH 012A', 'KCK 345G']);
  });

  it('reads directions against the site of the report', () => {
    expect(directionWords('Sukari')).toMatchObject({ to: 'To Sukari', at: 'At Sukari' });
    expect(pdfRequest({ ...report, groups: [] }, {}).site).toBe('MORL');
  });
});

describe('Movements: distance and fuel used in the window', async () => {
  const { distanceText, fuelText, withTrips, consumptionText } = await import('./movementReport');
  it('reads km and litres, No probe without a fuel sensor, - when nothing was read', async () => {
    expect(distanceText({ trip: { km: 12.44, readings: 30 } })).toBe('12.4 km');
    expect(distanceText({ trip: { km: 0, readings: 30 } })).toBe('0.0 km');
    expect(distanceText({})).toBe('-');
    expect(distanceText({ trip: { km: 0, readings: 0 } })).toBe('-');
    expect(fuelText({ trip: { readings: 30, fuelSensor: false } })).toBe('No probe');
    expect(fuelText({ trip: { readings: 30, fuelSensor: true, fuelSeen: true, usedL: 3.25 } })).toBe('3.3 L');
    expect(fuelText({ trip: { readings: 30, fuelSensor: true, fuelSeen: false } })).toBe('-');
    expect(fuelText({ trip: { readings: 0 } })).toBe('-');
    expect(consumptionText({ trip: { readings: 30, fuelSensor: true, fuelSeen: true, km: 41.3, usedL: 6.2 } })).toBe('6.7 km/L');
    expect(consumptionText({ trip: { readings: 30, fuelSensor: true, fuelSeen: true, km: 0.4, usedL: 0.3 } })).toBe('-');
    expect(consumptionText({ trip: { readings: 30, fuelSensor: true, fuelSeen: true, km: 20, usedL: 0 } })).toBe('-');
    expect(consumptionText({ trip: { readings: 30, fuelSensor: false, km: 20 } })).toBe('No probe');
    expect(consumptionText({})).toBe('-');
    const r = withTrips({ groups: [{ name: 'Van Sales', rows: [{ vehicleId: 'a' }, { vehicleId: 'b' }] }] }, new Map([['a', { km: 5, readings: 3 }]]));
    expect(r.groups[0].rows.map((x) => distanceText(x))).toEqual(['5.0 km', '-']);
  });
});

describe('Aquamist place names (operator, 11 Nov 2026)', () => {
  it('Mvita and Liwatoni read "Aquamist Mombasa", for Aquamist only', async () => {
    const { swapPlace, withPlaceSwaps } = await import('./movementReport');
    expect(swapPlace('Liwatoni, Mvita, Mombasa, Kenya', 'AQUAMIST')).toBe('Aquamist Mombasa');
    expect(swapPlace('Mvita', 'aquamist')).toBe('Aquamist Mombasa');
    expect(swapPlace('Liwaton Road', 'AQUAMIST')).toBe('Aquamist Mombasa');
    expect(swapPlace('Changamwe, Mombasa', 'AQUAMIST')).toBe('Changamwe, Mombasa');
    expect(swapPlace('Mvita, Mombasa', 'MENENGAI')).toBe('Mvita, Mombasa');
    expect(swapPlace(null, 'AQUAMIST')).toBeNull();
    const rep = { orgCode: 'AQUAMIST', groups: [{ name: 'Trucks', rows: [{ vehicleId: 'A', location: 'Mvita, Mombasa' }, { vehicleId: 'B', location: 'Limuru' }] }] };
    expect(withPlaceSwaps(rep).groups[0].rows.map((r) => r.location)).toEqual(['Aquamist Mombasa', 'Limuru']);
    const other = { orgCode: 'SUKARI', groups: [] };
    expect(withPlaceSwaps(other)).toBe(other);
  });
  it('the events on the report read the same: a stop at Mvita is at Aquamist Mombasa', async () => {
    const { withEventPlaceSwaps } = await import('./movementReport');
    const ev = [{ kind: 'stop', place: 'Mvita, Mombasa' }, { kind: 'stop', place: 'Voi' }, { kind: 'overspeed', place: null }];
    expect(withEventPlaceSwaps(ev, 'AQUAMIST').map((e) => e.place)).toEqual(['Aquamist Mombasa', 'Voi', null]);
    expect(withEventPlaceSwaps(ev, 'SUKARI')).toBe(ev);
  });
});

describe('bySiteKind: Naitiri grouped by the Excel kinds (operator, 13 Nov 2026)', () => {
  const r = (plate) => ({ vehicleId: plate, plate, grouping: `WKS - Naitiri - ${plate}`, state: 'at' });
  const kindOf = (row) => siteKind(['NAITIRI'], row.plate);
  const report = { orgCode: 'WESTSUGAR', groups: [
    { name: 'Other', rows: [r('KTCC 573E'), r('KDW 548J')] },
    { name: 'Saloons', rows: [r('KCY 523U'), r('KXX 111A')] },
  ] };
  const out = bySiteKind(report, kindOf, SITE_KINDS);
  it('Trucks first, in the kinds order; a row with no kind keeps its own group, after them', () => {
    expect(out.groups.map((g) => g.name)).toEqual(['Trucks', 'Tractors', 'Saloons']);
    expect(out.groups[0].rows.map((x) => x.plate)).toEqual(['KCY 523U', 'KDW 548J']);
    expect(out.groups[2].rows.map((x) => x.plate)).toEqual(['KXX 111A']);
  });
  it('the types menu reads the kinds, and Trucks alone is the trucks', () => {
    expect(vehicleTypes([out])).toEqual(['Trucks', 'Tractors', 'Saloons']);
    expect(onlyTypes(out, ['Trucks']).counts.total).toBe(2);
  });
  it('counts the rows again', () => expect(out.counts.total).toBe(4));
});

describe('a range folded into one sheet', () => {
  const row = (plate, lastAt, extra = {}) => ({ vehicleId: plate, plate, grouping: `WKS - ${plate}`, lastAt, state: 'stopped', ...extra });
  const sheet = (from, to, groups) => ({ from, to, hours: 24, orgCode: 'WESTSUGAR', site: 'West Kenya', groups });
  const D = 86_400_000;
  const t0 = Date.parse('2026-11-14T00:00:00+03:00');

  it('leaves a single day exactly as it was', () => {
    const one = sheet(t0, t0 + D, [{ name: 'Other', rows: [row('KCY 596T', t0 + 1000)] }]);
    expect(foldDays([one])).toBe(one);
    expect(foldDays([])).toBeNull();
  });

  it('puts each unit on one row, however many days it was read over', () => {
    const folded = foldDays([
      sheet(t0, t0 + D, [{ name: 'Other', rows: [row('KCY 596T', t0 + 1000), row('KDE 314Q', t0 + 2000)] }]),
      sheet(t0 + D, t0 + 2 * D, [{ name: 'Other', rows: [row('KCY 596T', t0 + D + 1000), row('KDE 314Q', t0 + D + 2000)] }]),
      sheet(t0 + 2 * D, t0 + 3 * D, [{ name: 'Other', rows: [row('KCY 596T', t0 + 2 * D + 1000)] }]),
    ]);
    expect(folded.groups).toHaveLength(1);
    expect(folded.groups[0].rows.map((r) => r.plate)).toEqual(['KCY 596T', 'KDE 314Q']);
  });

  it('keeps the latest row of each unit, not the first day’s', () => {
    const folded = foldDays([
      sheet(t0, t0 + D, [{ name: 'Other', rows: [row('KCY 596T', t0 + 1000, { location: 'Kabras' })] }]),
      sheet(t0 + D, t0 + 2 * D, [{ name: 'Other', rows: [row('KCY 596T', t0 + D + 1000, { location: 'Webuye' })] }]),
    ]);
    expect(folded.groups[0].rows[0].location).toBe('Webuye');
  });

  it('shows where a unit that went silent was last seen, not a blank row', () => {
    const folded = foldDays([
      sheet(t0, t0 + D, [{ name: 'Other', rows: [row('KCY 596T', t0 + 1000, { location: 'Kabras' })] }]),
      sheet(t0 + D, t0 + 2 * D, [{ name: 'Other', rows: [row('KCY 596T', null, { stale: true, location: null })] }]),
    ]);
    expect(folded.groups[0].rows).toHaveLength(1);
    expect(folded.groups[0].rows[0].location).toBe('Kabras');
    expect(folded.groups[0].rows[0].lastAt).toBe(t0 + 1000);
  });

  it('keeps the last day\u2019s row for a unit that never reported in the range', () => {
    const folded = foldDays([
      sheet(t0, t0 + D, [{ name: 'Other', rows: [row('KCY 596T', null, { stale: true, state: 'no-fix' })] }]),
      sheet(t0 + D, t0 + 2 * D, [{ name: 'Other', rows: [row('KCY 596T', null, { stale: true, state: 'stopped' })] }]),
    ]);
    expect(folded.groups[0].rows[0].state).toBe('stopped');
  });

  it('spans the whole range and keeps every group, in the order they appear', () => {
    const folded = foldDays([
      sheet(t0, t0 + D, [{ name: 'Saloons', rows: [row('KAV 138S', t0 + 1000)] }]),
      sheet(t0 + D, t0 + 2 * D, [{ name: 'Plant', rows: [row('KDL 098X', t0 + D + 1000)] }]),
    ]);
    expect(folded.from).toBe(t0);
    expect(folded.to).toBe(t0 + 2 * D);
    expect(folded.hours).toBe(48);
    expect(folded.groups.map((g) => g.name)).toEqual(['Saloons', 'Plant']);
  });

  it('keeps what the report is: its organisation, site and grouping', () => {
    const folded = foldDays([
      sheet(t0, t0 + D, [{ name: 'Other', rows: [row('KCY 596T', t0 + 1000)] }]),
      sheet(t0 + D, t0 + 2 * D, [{ name: 'Other', rows: [row('KCY 596T', t0 + D + 1000)] }]),
    ]);
    expect(folded.orgCode).toBe('WESTSUGAR');
    expect(folded.site).toBe('West Kenya');
  });
});
