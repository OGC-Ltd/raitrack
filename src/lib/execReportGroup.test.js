// The Monthly report for one fleet group (operator, 23 Dec 2026).
import { describe, it, expect } from 'vitest';
import { buildExecReport, reportGroups, groupVehicles, reportTitle, titleGroup, scopeReads, faultDetailRows } from './execReport';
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
