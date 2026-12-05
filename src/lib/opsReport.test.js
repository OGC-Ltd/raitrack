import { describe, it, expect } from 'vitest';
import { buildOpsReport, pumpDays, monthDays, fuelPoint, equipmentGroup, unitRef, isTestAccount, deptName } from './opsReport';
import { opsReportHtml } from './opsReportDoc';
import { workPlanMap } from './opsReportMap';
import { toFixedEven, pct, runBand, n1 } from './opsReportParts';
import { monthUnits } from './monthlyReport';
import { REPORT_NODES, reportKeysFor, hasOpsReport } from './reportNav';

const at = (s) => Date.parse(`${s}+03:00`);
const NOW = at('2026-12-02T09:00:00');
const LOGOS = { rai: 'https://example.test/rai.jpeg', ogc: 'https://example.test/ogc.png' };

// A small Mufindi month: an excavator on the plan with a tracker, a bowser fuelled at a pump
const VEHICLES = [
  { id: 'MUFINDI: EX 18', name: 'MUFINDI: EX 18', vehicleId: 'v1', regPlate: 'EX 18', vehicleType: 'TRUCK' },
  { id: 'MUFINDI: DB 02', name: 'MUFINDI: DB 02', vehicleId: 'v2', regPlate: 'DB 02', vehicleType: 'TRUCK' },
];

const fill = (x) => ({
  id: x.id, siv: x.id, day: '2026-11-15', machine: 'EX-18', department: 'LAND DEV', litres: 100, requestId: null, request: null,
  startedAt: `${x.day ?? '2026-11-15'}T07:10:00`, meter: 1200, sensorCheck: 'MATCH', sensorRiseL: 99, sensorRoomL: 400, flags: [],
  dispenser: 'DB04', guard: 'Juma Ali', confirmedBy: 'Control One', operatorConfirmed: 'face', photos: ['Meter'], ...x,
});

const OPS = {
  factory: 'MUFINDI', from: '2026-11-01', to: '2026-11-30', capped: [],
  fills: [
    fill({ id: 's1', litres: 200, request: { litres: 250, fullTank: false }, guard: 'Test Guard', confirmedBy: 'Dev Control' }),
    fill({ id: 's2', day: '2026-11-20', machine: 'DB 02', department: 'LOGISTICS', litres: 300, request: { litres: null, fullTank: true },
      flags: ['Sensor mismatch'], dispenser: 'Logisitics 1 pump', sensorCheck: 'MISMATCH', sensorRiseL: 250, sensorRoomL: 280 }),
    // the day before the month: not in it
    fill({ id: 's0', day: '2026-10-31', litres: 999 }),
  ],
  plans: [{ planCode: 'WP-261115-LD', department: 'LAND DEV', day: '2026-11-15', status: 'APPROVED', submittedAt: '2026-11-14T15:00:00', reviewedBy: 'Dev Admin' }],
  output: [{ department: 'LAND DEV', unit: 'HA', quantity: 12 }],
  onTime: { from: '2026-11-01', to: '2026-11-30', days: 30, departments: [{ department: 'LAND DEV', onTime: 10, late: 5, none: 15 }] },
  field: { audits: 0, auditsTest: 0, checks: 0, checksTest: 0, sightings: 0 },
  places: [], roads: [],
  register: [{ reference: 'EX-18', category: 'Excavator', basis: 'HOUR', rate: 20 }],
};
const FUEL = {
  lines: [
    { lineId: 'l1', day: '2026-11-15', planStatus: 'APPROVED', machine: 'EX-18', department: 'LAND DEV', plannedHours: 8,
      supervisor: 'Jane Roe', operator: 'Op One', operators: ['Op One'], workLocation: 'Zone 4' },
    // a plan still waiting for approval is not the month's work
    { lineId: 'l2', day: '2026-11-16', planStatus: 'SUBMITTED', machine: 'EX-18', department: 'LAND DEV', plannedHours: 8, supervisor: 'Jane Roe', operator: 'Op One', workLocation: 'Zone 4' },
  ],
  machines: [{ reference: 'EX-18', vehicleId: 'v1' }],
};
const KEPT = { shifts: [{ lineId: 'l1', machine: 'EX-18', day: '2026-11-15', windowStart: '2026-11-15T05:00:00Z', windowEnd: '2026-11-15T13:00:00Z', hours: 6, consumedL: 110 }] };

const report = (o = {}) => buildOpsReport({
  month: '2026-11', now: NOW, vehicles: VEHICLES, units: monthUnits(VEHICLES).units,
  usage: new Map([['v1', { days: { '2026-11-15': { km: 3, engineOnMin: 400, idleMin: 30, readings: 50 } } }]]),
  overspeeds: new Map(), harsh: { events: [] }, cam: { alarms: [], cameras: 0, reach: NaN }, conduct: [],
  fuel: FUEL, kept: KEPT, review: null, ops: OPS, ...o,
});

describe('the month and its pump days', () => {
  it('reads the review over the first and last day with a fill, the month only', () => {
    expect(pumpDays(OPS, '2026-11', NOW)).toEqual({ from: '2026-11-15', to: '2026-11-20' });
  });
  it('has no pump days for a month without a fill', () => {
    expect(pumpDays({ fills: [] }, '2026-11', NOW)).toBeNull();
    expect(pumpDays(null, '2026-11', NOW)).toBeNull();
  });
  it('counts the month running to date', () => {
    const { firstDay, lastDay, period } = monthDays('2026-12', NOW);
    expect([firstDay, lastDay, period.complete]).toEqual(['2026-12-01', '2026-12-02', false]);
    expect(monthDays('2026-11', NOW).lastDay).toBe('2026-11-30');
  });
});

describe('names as the report prints them', () => {
  it('names the fuel points as FactorySuite means them', () => {
    expect(fuelPoint('DB04')).toBe('DB-04');
    expect(fuelPoint('Logisitics 1 pump')).toBe('Logistics 1 pump');
    expect(fuelPoint('')).toBe('?');
  });
  it('sorts machines into the report’s types', () => {
    expect(equipmentGroup('Excavator', 'EX-18')).toBe('Excavators');
    expect(equipmentGroup(null, 'MUFINDI: DG 21')).toBe('Diesel generators');
    expect(equipmentGroup('CASE IH', 'CASE 3')).toBe('CASE tractors');
    expect(equipmentGroup(null, 'Something else')).toBe('Other equipment');
    // generators and Challengers as FactorySuite files them, the same rule as the Performance review
    expect(equipmentGroup('DIESEL GENERATORS', 'DG-12')).toBe('Diesel generators');
    expect(equipmentGroup('Diesel Generator', 'DG-18')).toBe('Other equipment');
    expect(equipmentGroup('SMALL DIESEL GENERATORS', 'KSPSDG-02')).toBe('Other equipment');
    expect(equipmentGroup('FES - Challenger', 'FES731')).toBe('Challenger tractors');
    expect(equipmentGroup('FES - Massey Ferguson', 'FES709')).toBe('Other tractors');
    expect(equipmentGroup('FES - Grader', 'FES130')).toBe('Graders');
    expect(equipmentGroup(null, 'FES 703')).toBe('Other equipment');
    expect(equipmentGroup('DIESEL BOWSER', 'DB-04')).toBe('Trucks');
  });
  it('reads a unit’s own reference and the test accounts', () => {
    expect(unitRef('MUFINDI: DB 02')).toBe('DB 02');
    expect(unitRef('MUFINDI - BH 01')).toBe('BH 01');
    expect([isTestAccount('Dev Admin'), isTestAccount('Test Guard'), isTestAccount('Devota Mushi')]).toEqual([true, true, false]);
    expect(deptName('LAND DEV')).toBe('Land Dev');
  });
  it('rounds an exact tie to the even digit, as the approved build printed', () => {
    expect(toFixedEven(18.5, 0)).toBe('18');
    expect(toFixedEven(19.5, 0)).toBe('20');
    expect(pct(0.185)).toBe('18%');
    expect(n1(0.25)).toBe('0.2');
    expect(runBand(0.46)[0]).toBe('adv');
    expect(runBand(0.745)[0]).toBe('att');
    expect(runBand(0.75)[0]).toBe('fav');
  });
});

describe('the report’s figures', () => {
  it('excludes Control Room departments and manually logged behaviour data', () => {
    const ops = {
      ...OPS,
      fills: [
        ...OPS.fills,
        fill({ id: 'room', litres: 900, department: 'CONTROL ROOM', confirmedBy: 'Room One' }),
      ],
      plans: [
        ...OPS.plans,
        { planCode: 'WP-ROOM', department: 'CONTROL ROOM', day: '2026-11-15', status: 'APPROVED', submittedAt: '2026-11-14T15:00:00', reviewedBy: 'Room One' },
      ],
      onTime: {
        ...OPS.onTime,
        departments: [
          ...OPS.onTime.departments,
          { department: 'CONTROL ROOM', onTime: 20, late: 0, none: 0 },
        ],
      },
    };
    const fuel = {
      ...FUEL,
      lines: [
        ...FUEL.lines,
        { lineId: 'room', day: '2026-11-15', planStatus: 'APPROVED', machine: 'ROOM-1', department: 'CONTROL ROOM', plannedHours: 8,
          supervisor: 'Room Supervisor', operator: 'Room Operator', operators: ['Room Operator'], workLocation: 'Control Room' },
      ],
    };
    const conduct = [{
      unit: { key: 'v1', plate: 'EX 18' },
      manual: { seatbelt: 3, phone: 2 },
      seatbelt: 3,
    }];
    const rep = report({ ops, fuel, conduct });
    expect(rep.fuel.fills).toBe(2);
    expect(rep.fuel.litres).toBe(500);
    expect(rep.fuel.byDept.every((d) => d.label !== 'Control Room')).toBe(true);
    expect(rep.work.lines).toBe(1);
    expect(rep.work.byDept['Control Room']).toBeUndefined();
    expect(rep.plans.headers).toEqual({ APPROVED: 1 });
    expect(rep.plans.onTime.every((d) => d.label !== 'Control Room')).toBe(true);
    expect(rep.breaches.total).toBe(0);
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).not.toContain('Fuel rounds confirmed by');
    expect(html).not.toContain('control room');
    expect(html).toContain('Planned machine-shifts against the trackers');
    expect(html).not.toContain('ROOM-1');
    expect(html).toContain('Planned Activities');
    expect(html).not.toContain('Breaches by department');
    expect(html).not.toContain('Finding: supervision');
  });

  it('counts the month’s fills only, by fuel point, with the voucher’s people', () => {
    const rep = report();
    expect(rep.fuel.fills).toBe(2);
    expect(rep.fuel.litres).toBe(500);
    expect([rep.fuel.from, rep.fuel.to]).toEqual(['2026-11-15', '2026-11-20']);
    expect(rep.points.rows.map((r) => r.label)).toEqual(['Logistics 1 pump', 'DB-04']);
    expect(rep.points.total.qtyFlagged).toBe(1);
    expect(rep.points.guards.map((g) => g.guard)).toEqual(['Test Guard', 'Juma Ali']);
    expect(rep.fuel.requested).toMatchObject({ reqL: 250, reqIssuedL: 200, fullTankL: 300 });
  });
  it('takes approved plan lines only, against the hours the tracker kept', () => {
    const rep = report();
    expect(rep.work.lines).toBe(1);
    expect(rep.work.plannedH).toBe(8);
    expect(rep.work.states.ran).toBe(1);
    expect([rep.work.trackedH, rep.work.runH]).toEqual([8, 6]);
    expect(rep.plans.headers).toEqual({ APPROVED: 1 });
    expect(rep.plans.approvedBy).toEqual({ 'Dev Admin': 1 });
  });
  it('counts a machine as tracked only when its tracker is one of the units monitored', () => {
    const live = report();
    expect([live.work.machinesTracked, live.work.states.untracked]).toEqual([1, 0]);
    // EX-18's register link points at a vehicle that is not among the month's units: a stale link
    const stale = report({ fuel: { ...FUEL, machines: [{ reference: 'EX-18', vehicleId: 'gone' }] } });
    expect([stale.work.machinesTracked, stale.work.states.untracked, stale.work.untrackedH, stale.work.trackedH]).toEqual([0, 1, 8, 0]);
    // the cover says how many planned machines are among the monitored units, and how many are not
    const machinesCard = (rep) => [...opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html
      .matchAll(/<div class="card-s">([^<]*)<\/div>/g)].map((m) => m[1])[1];
    expect(machinesCard(live)).toBe('1 of the 2 monitored units · 0 not monitored');
    expect(machinesCard(stale)).toBe('0 of the 2 monitored units · 1 not monitored');
  });
});

/** The document's text and drawings, without the page packer's own script. */
const printed = (html) => html.split('<script>')[0];

describe('the document', () => {
  it('lays out a sparse month without failing: cover, pages to pack, the PDF’s name', () => {
    const doc = opsReportHtml(report(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW });
    expect(doc.filename).toBe('Operations-Performance-Report-KASULU-2026-11.pdf');
    expect(doc.html).toContain('Test and improve the accuracy of the GPS sensors and accelerometers.');
    expect(doc.html).toContain('For DT-3, we have an existing calibration issue that has already been reported.');
    expect(doc.html).toContain('we have obtained a cost estimate for calibrating all bowsers and tanks.');
    expect(doc.html).toContain('<section class="page cover">');
    expect(doc.html).toContain('Reporting period: November 2026');
    expect(doc.html).toContain('id="tpl-page"');
    // the test accounts are named as such
    expect(doc.html).toContain('“Dev Admin”');
    // Zone 4 has no fence here, so the map places it at the estate drawing's label
    const rep = report();
    const { svg, facts } = workPlanMap(rep.work.byLocation, { places: rep.places, roads: rep.roads, drawing: null });
    expect(svg).toContain('<svg');
    expect([facts.placedH, facts.totalH]).toEqual([8, 8]);
    // under the map, the scope in a line: the cards' counts, the machines' kinds as the template names them
    const scope = (html) => /<p class="cm-scope">([^<]*)<\/p>/.exec(html)?.[1];
    expect(scope(doc.html)).toBe('Scope: 1 department · 1 asset (heavy machinery) · 2 fuel points · 2 fuel transactions · 1 operator or driver');
    expect(doc.html).not.toContain('<p class="cm-empty">');
    expect(printed(doc.html)).not.toMatch(/undefined|NaN|Infinity/);
    // the summary cards: one short line under each figure
    const lines = [...doc.html.matchAll(/<div class="card-s">([^<]*)<\/div>/g)].map((m) => m[1]).slice(4);
    expect(lines).toEqual([
      '2 fills from 15 Nov', 'no fuel could be judged', 'of tracked planned hours', 'of 1 tracked shift',
      'of planned hours: no tracker', 'by 16:00 the day before', 'of 2 fills · 1&nbsp;over&nbsp;tank&nbsp;room', '0 high-severity · 0 units',
    ]);
    // the report names no outside system, and its appendix is the definitions alone
    expect(printed(doc.html)).not.toMatch(/FactorySuite/i);
    expect(doc.html).not.toContain('Not measurable yet');
    expect(doc.html).toContain('<b>Fuel issued</b>');
    // a place nothing knows stays off the map, and the cover says so above the scope line
    const nowhere = report({ fuel: { ...FUEL, lines: FUEL.lines.map((l) => ({ ...l, workLocation: 'Workshop yard' })) } });
    const nowhereHtml = opsReportHtml(nowhere, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(nowhereHtml).toContain('<p class="cm-empty">No approved work-plan location could be placed on the map this month.</p>');
    expect(scope(nowhereHtml)).toMatch(/^Scope: 1 department · 1 asset /);
  });
  it('names the kinds of machine on the plans as the template did', () => {
    const kindsOf = (machines) => {
      const lines = machines.map(([ref], i) => ({ ...FUEL.lines[0], lineId: `k${i}`, machine: ref, operators: [`Op ${i}`], operator: `Op ${i}` }));
      const register = machines.map(([ref, category]) => ({ reference: ref, category, basis: 'HOUR', rate: 10 }));
      const rep = report({ fuel: { ...FUEL, lines }, ops: { ...OPS, register } });
      const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      return /\d+ assets? \(([^)]*)\)/.exec(/<p class="cm-scope">([^<]*)<\/p>/.exec(html)[1])?.[1];
    };
    expect(kindsOf([['EX-18', 'Excavator'], ['FTT 03', 'Truck'], ['DG 21', 'DIESEL GENERATORS'], ['LMV 12', 'LMV'], ['MC 4', 'Motor Cycle']]))
      .toBe('heavy machinery, trucks &amp; plant, light vehicles, other equipment');
    expect(kindsOf([['FTT 03', 'Truck']])).toBe('trucks');
    expect(kindsOf([['DG 21', 'DIESEL GENERATORS'], ['CASE 3', 'CASE PUMA']])).toBe('heavy machinery, plant');
  });
  it('says a month running is to date', () => {
    const rep = report({ month: '2026-12', ops: { ...OPS, fills: [fill({ id: 'd1', day: '2026-12-01' })] }, fuel: { ...FUEL, lines: [] }, kept: { shifts: [] } });
    const doc = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW });
    expect(doc.html).toContain('Reporting period: December 2026 (to date)');
    expect(doc.html).toContain('Scope: 0 departments · 0 assets · 1 fuel point · 1 fuel transaction · 0 operators and drivers');
    expect(printed(doc.html)).not.toMatch(/undefined|NaN|Infinity/);
  });
  it('gives the judged fuel’s figures without a verdict on the standards', () => {
    // November's case: 655 judged shifts burned 64% of their standard, which the report once called "too loose" and "too generous"
    const base = report();
    // the machine furthest above its standard, as November's review found it
    const top = { ref: 'DG-21', group: 'Diesel generators', dept: 'Factory', judgedOn: 'refills', rate: 5, basis: 'HOURS', work: 95, judgedL: 2030, standardL: null,
      excessL: 1555, ratio: 4.31, litres: 2133, shifts: 0, refills: 7, tracked: false };
    const judged = (consumedL) => {
      const rep = { ...base, standard: { ...base.standard, judgedL: 44271, excessL: 5185, consumedL, shiftStandardL: 54837, shifts: { ...base.standard.shifts, judged: 655 }, top: [top] } };
      const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      const lede = [...html.matchAll(/<p class="lede">([^<]*)<\/p>/g)].map((m) => m[1]).find((t) => t.includes('the pumps issued'));
      return { html, lede };
    };
    const loose = judged(35323);
    expect(loose.lede).toContain('could be judged against a machine’s standard, and there machines burned 64% of the register rate, yet 5,185 L still ran above standard.');
    // the summary point, the finding and the fleet note give the figures too
    expect(loose.html).toContain('<b>Judged shifts burned well under the register standard.</b> On 655 judged shifts machines burned 35,323 L against a standard of 54,837 L (64%).');
    expect(loose.html).toContain('Elsewhere machines burned well under their standard: 64% of it across 655 judged shifts, so a loss of a third would still read as “within standard”.');
    expect(loose.html).toContain('Judged shifts burned 64% of the register standard: confirm the rates with dip tests before using them to judge losses.');
    expect(printed(loose.html)).not.toMatch(/too loose|generous|too high|frugal/);
    // near the standard, the sentence says how much of the judged fuel ran above it
    const near = judged(52095);
    expect(near.lede).toContain('and there machines burned 95% of the register rate, 5,185 L of it above standard.');
    expect(near.html).toContain('<b>Judged shifts burned close to the register standard.</b>');
  });
});

describe('the Reports entry', () => {
  const all = () => true;
  const without = (right) => (r) => r !== right;
  it('is Mufindi’s alone, for those who read both the fuel records and the trackers', () => {
    expect(REPORT_NODES.find((n) => n.key === 'opsperf')?.label).toBe('Operations performance');
    expect(reportKeysFor(all, 'KASULU')).toContain('opsperf');
    expect(reportKeysFor(all, 'MENENGAI')).not.toContain('opsperf');
    expect(reportKeysFor(all, null)).not.toContain('opsperf');
    expect(hasOpsReport(without('fuel_filling:read'), 'KASULU')).toBe(false);
    expect(hasOpsReport(without('telemetry:read'), 'kasulu')).toBe(false);
    expect(hasOpsReport(all, 'kasulu')).toBe(true);
  });
});
