// The Monthly report for one fleet group (operator, 23 Dec 2026).
import { describe, it, expect } from 'vitest';
import { buildExecReport, reportGroups, groupVehicles, reportTitle, titleGroup, titleOfGroup, scopeReads, faultDetailRows } from './execReport';
import { execReport2Html } from './execReport2Doc';

const at = (s) => Date.parse(`${s}+03:00`);
const NOW = at('2026-11-27T12:00:00');
const FLEET = [
  { id: 'SUKARI - KCA 100A', name: 'SUKARI - KCA 100A', vehicleId: 't1', regPlate: 'KCA 100A', vehicleType: 'TRACTOR' },
  { id: 'SUKARI - KCB 200B', name: 'SUKARI - KCB 200B', vehicleId: 't2', regPlate: 'KCB 200B', vehicleType: 'TRACTOR' },
  { id: 'SUKARI - KDA 300C', name: 'SUKARI - KDA 300C', vehicleId: 'k1', regPlate: 'KDA 300C', vehicleType: 'TRUCK' },
];
const dayRec = (km, d) => ({ km, movingMin: km, idleMin: 10, engineOnMin: 60, readings: 100, fuelReadings: 50, dayShiftKm: km, lastAt: at(`2026-10-${d}T18:00:00`) });
const usageOf = (perDay) => ({ days: Object.fromEntries(Object.entries(perDay).map(([d, km]) => [`2026-10-${String(d).padStart(2, '0')}`, dayRec(km, String(d).padStart(2, '0'))])), nights: [] });
const usage = new Map([['t1', usageOf({ 1: 100 })], ['t2', usageOf({ 2: 200 })], ['k1', usageOf({ 3: 400 })]]);
const base = (o = {}) => ({
  month: '2026-10', now: NOW, vehicles: FLEET, usage, overspeeds: new Map(),
  conduct: [], dashcam: null, thefts: [], fills: null, probes: [], repairs: null, ...o,
});
const groups = reportGroups(FLEET);
const tractors = groups.find((g) => groupVehicles(FLEET, g.kind).some((v) => v.vehicleId === 't1'));
const docOf = (rep) => execReport2Html(rep, { companyName: 'Sukari Industries', orgCode: 'SUKARI', logos: { rai: '', ogc: '' }, now: NOW });

describe('one fleet group', () => {
  it('offers the map filter’s groups, and a group’s units alone', () => {
    expect(groups.length).toBe(2);
    expect(groupVehicles(FLEET, tractors.kind).map((v) => v.vehicleId).sort()).toEqual(['t1', 't2']);
    expect(groupVehicles(FLEET, null)).toHaveLength(3);
  });

  it('names the group after the month, and reads it back from a saved title', () => {
    expect(reportTitle('November 2026', { label: 'Tractors' })).toBe('November 2026 · Tractors');
    expect(reportTitle('November 2026', null)).toBe('November 2026');
    expect(titleGroup('November 2026 · Tractors')).toBe('Tractors');
    expect(titleGroup('November 2026')).toBeNull();
    expect(titleGroup('')).toBeNull();
  });

  it('keeps the organisation’s reads to what names one of the group’s units', () => {
    const only = groupVehicles(FLEET, tractors.kind);
    const r = scopeReads({
      thefts: [{ vehicleId: 't1' }, { vehicleId: 'k1' }, { vehicleId: 'x', vehicle: { registrationPlate: 'KCB 200B' } }],
      fills: [{ vehicleId: 't2' }, { vehicleId: 'k1' }],
      probes: [{ vehicleId: 't1' }, { vehicleId: 'k1' }],
      repairs: [{ vehicleId: 'k1' }, { vehicleId: 't2' }],
      jobCards: { cards: [{ vehicleId: 't1' }, { vehicleId: null }] },
      weighbridge: [
        { id: 'a', tokenAt: '2026-10-05T08:00:00Z', vehicleId: 't1', netWeightKg: 9000 },
        { id: 'b', tokenAt: '2026-10-05T09:00:00Z', vehicleId: 'k1', netWeightKg: 9000 },
        { id: 'c', tokenAt: '2026-10-05T10:00:00Z', vehicleId: null, vehicleRegistration: 'KZZ 999Z', netWeightKg: 9000 },
      ],
      plans: {
        fuel: { factory: true, machines: [{ reference: 'TR 01', vehicleId: 't1' }, { reference: 'TK 01', vehicleId: 'k1' }], lines: [{ lineId: 1, machine: 'TR 01' }, { lineId: 2, machine: 'TK 01' }] },
        kept: { shifts: [{ lineId: 1 }, { lineId: 2 }] },
      },
    }, only);
    expect(r.thefts).toHaveLength(2);
    expect(r.fills.map((f) => f.vehicleId)).toEqual(['t2']);
    expect(r.probes.map((p) => p.vehicleId)).toEqual(['t1']);
    expect(r.repairs.map((x) => x.vehicleId)).toEqual(['t2']);
    expect(r.jobCards.cards).toHaveLength(1);
    expect(r.weighbridge.map((t) => t.id)).toEqual(['a']);           // other groups and vehicles not on the platform left out
    expect(r.plans.fuel.machines.map((m) => m.reference)).toEqual(['TR 01']);
    expect(r.plans.fuel.lines.map((l) => l.lineId)).toEqual([1]);
    expect(r.plans.kept.shifts.map((k) => k.lineId)).toEqual([1]);
  });

  it('a group’s report covers its units alone, and says which group it is', () => {
    const only = groupVehicles(FLEET, tractors.kind);
    const rep = buildExecReport(base({ vehicles: only, group: { kind: tractors.kind, label: tractors.label } }));
    expect(rep.group).toEqual({ kind: tractors.kind, label: tractors.label });
    expect(rep.use.units).toBe(2);
    expect(rep.use.km).toBe(300);
    expect(buildExecReport(base()).group).toBeNull();
  });

  it('the document names the group and leaves out the by-group tables', () => {
    const only = groupVehicles(FLEET, tractors.kind);
    const whole = docOf(buildExecReport(base()));
    const one = docOf(buildExecReport(base({ vehicles: only, group: { kind: tractors.kind, label: 'Tractors' } })));
    expect(whole.html).toContain('By fleet group');
    expect(whole.html).toContain('Share of each group that worked');
    expect(one.html).not.toContain('By fleet group');
    expect(one.html).not.toContain('Share of each group that worked');
    expect(one.html).not.toContain('Units worked more than 25 days');
    expect(one.html).toContain('October 2026 · Tractors</h1>');
    expect(one.filename).toBe('Monthly-Report-2-SUKARI-Tractors-2026-10.pdf');
    expect(one.reportNo).toMatch(/^MR2-SUKARI-TRACTORS-\d{8}-\d{4}$/);
    expect(whole.filename).toBe('Monthly-Report-2-SUKARI-2026-10.pdf');
    expect(whole.reportNo).toMatch(/^MR2-SUKARI-\d{8}-\d{4}$/);
  });

  it('makes a group’s Wialon error types from its own cases, as the server words them', () => {
    expect(faultDetailRows([
      { kind: 'fuel_probe_battery', detail: 'Fuel probe battery: Needs Replacement (3.20 V)', vehicleId: 't1' },
      { kind: 'fuel_probe_battery', detail: 'Fuel probe battery: Needs Replacement (3.18 V)', vehicleId: 't2' },
      { kind: 'gnss_fault', detail: 'GPS: On without Fix', vehicleId: 't1' },
      { kind: 'gnss_fault', detail: 'GPS: On without Fix', vehicleId: 't1' },
    ])).toEqual([
      { kind: 'fuel_probe_battery', detail: 'Fuel probe battery: Needs Replacement', episodes: 2, units: 2 },
      { kind: 'gnss_fault', detail: 'GPS: On without Fix', episodes: 2, units: 1 },
    ]);
  });
});

describe('Trucks, Tractors and Others for Sukari, Kabras, Nzoia and West Kenya (user, 31 Dec 2026)', () => {
  const v = (vehicleId, name, vehicleType, regPlate = name.split(' - ').pop()) => ({ id: name, name, vehicleId, regPlate, vehicleType });
  const MIXED = [
    v('a', 'WKS - Kabras - KCS 658G', 'TRUCK'), v('b', 'SUKARI - PRIME MOVER - KBT 892Z', 'TRACTOR'), v('c', 'WKS - Naitiri - KTCC 271G', 'TRUCK'),
    v('d', 'WKS - Naitiri - KDJ 159G', 'SALOON'), v('e', 'WKS - Bike - KMGJ 333W', 'MOTORCYCLE'), v('f', 'WKS - Lake Agro - BACKHOE N3192768', 'TRUCK'),
    v('g', 'SUKARI - HYDRACRANE - KCA 001A', 'TRUCK'), v('h', 'SUKARI - GRADER - KHMA 002B', 'TRUCK'), v('i', 'SUKARI - HARVESTING BUS - KBV 714U', 'BUS'),
  ];
  const idsOf = (label) => groupVehicles(MIXED, `rc:${label}`, 'SUKARI').map((x) => x.vehicleId).sort().join('');

  it('offers the three in order, every unit in one of them, for those organisations only', () => {
    for (const org of ['SUKARI', 'KABRAS', 'NZOIA', 'WESTSUGAR', 'westsugar']) expect(reportGroups(MIXED, org).map((g) => g.label)).toEqual(['Trucks', 'Tractors', 'Others']);
    // a KTC plate is a tractor, a prime mover a truck; cranes and graders are not haulage trucks
    expect([idsOf('Trucks'), idsOf('Tractors'), idsOf('Others')]).toEqual(['ab', 'c', 'defghi']);
    // only the classes it has units in
    expect(reportGroups(MIXED.slice(0, 2), 'NZOIA').map((g) => g.label)).toEqual(['Trucks']);
    for (const org of [null, 'KASULU', 'MENENGAI', 'TIMSALES', 'AQUAMIST']) expect(reportGroups(MIXED, org)).toEqual(reportGroups(MIXED));
    expect(reportGroups(MIXED).map((g) => g.label)).toContain('Light Vehicle');
  });

  it('breaks the whole fleet’s report down by the three, adding up to the fleet', () => {
    const use = new Map(MIXED.map((x, i) => [x.vehicleId, usageOf({ 1: 100 * (i + 1) })]));
    const rep = buildExecReport(base({ vehicles: MIXED, usage: use, orgCode: 'WESTSUGAR' }));
    expect(rep.use.byGroup.map((g) => [g.label, g.units, g.km])).toEqual([['Trucks', 2, 300], ['Tractors', 1, 300], ['Others', 6, 3900]]);
    expect(rep.use.byGroup.reduce((t, g) => t + g.km, 0)).toBe(rep.use.km);
    expect(rep.units.map((u) => u.group)).toEqual(expect.arrayContaining(['Trucks', 'Tractors', 'Others']));
    const text = docOf(rep).html.replace(/<[^>]+>/g, ' ');
    expect(text).toContain('3 fleet groups');
    expect(text).not.toContain('Light Vehicle');
    expect(text).not.toContain('rc:');
  });

  it('one class’s report covers its units alone and names each by its own type', () => {
    const only = groupVehicles(MIXED, 'rc:Others', 'SUKARI');
    const rep = buildExecReport(base({ vehicles: only, usage: new Map(only.map((x) => [x.vehicleId, usageOf({ 1: 50 })])), orgCode: 'SUKARI', group: { kind: 'rc:Others', label: 'Others' } }));
    expect(rep.use.units).toBe(6);
    expect(rep.units.map((u) => u.group)).toEqual(expect.arrayContaining(['Backhoe', 'Light Vehicle', 'Motorbike', 'Bus']));
    const doc = docOf(rep);
    expect(doc.html).toContain('October 2026 · Others</h1>');
    expect(doc.filename).toBe('Monthly-Report-2-SUKARI-Others-2026-10.pdf');
  });

  it('lists reports saved as Truck and Tractor under Trucks and Tractors', () => {
    expect(titleOfGroup('November 2026 · Truck', 'Trucks')).toBe(true);
    expect(titleOfGroup('November 2026 · Tractor', 'Tractors')).toBe(true);
    expect(titleOfGroup('November 2026 · Others', 'Others')).toBe(true);
    expect(titleOfGroup('November 2026 · Truck', 'Truck')).toBe(true);
    expect(titleOfGroup('November 2026 · Truck', 'Tractors')).toBe(false);
    expect(titleOfGroup('November 2026 · Truck', null)).toBe(false);
    expect(titleOfGroup('November 2026', null)).toBe(true);
    expect(titleOfGroup('November 2026', 'Trucks')).toBe(false);
  });
});
