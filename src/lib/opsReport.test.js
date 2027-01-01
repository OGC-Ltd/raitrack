import { describe, it, expect } from 'vitest';
import { buildOpsReport, pumpDays, monthDays, fuelPoint, tankPoint, equipmentGroup, unitRef, isTestAccount, deptName, outputUnit, outputChecks, refreshedUse, breakdownFigures, tankBalances } from './opsReport';
import { opsReportHtml } from './opsReportDoc';
import { workPlanMap } from './opsReportMap';
import { toFixedEven, pct, runBand, n1, groupedBars } from './opsReportParts';
import { monthUnits } from './monthlyReport';
import { REPORT_NODES, reportKeysFor, hasOpsReport } from './reportNav';

const at = (s) => Date.parse(`${s}+03:00`);
const NOW = at('2026-12-02T09:00:00');
const LOGOS = { rai: 'https://example.test/rai.jpeg', ogc: 'https://example.test/ogc.png' };
// no breakdown page: the full-size litres per hour chart then prints (29 Dec 2026)
const noBd = (r) => ({ ...r, standard: { ...r.standard, breakdown: null } });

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
  // each fill's location, as the Fuel page's read carries it
  issues: [{ id: 's1', pump: 'Zone 4' }, { id: 's2', pump: 'Logistics Centre 2' }],
};
const KEPT ={ shifts: [{ lineId: 'l1', machine: 'EX-18', day: '2026-11-15', windowStart: '2026-11-15T05:00:00Z', windowEnd: '2026-11-15T13:00:00Z', hours: 6, consumedL: 110 }] };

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

describe('the department chart’s names', () => {
  it('puts a name wider than its group on two lines, and leaves short names on one (user, 28 Dec 2026)', () => {
    const cats = ['Irrigation', 'FES', 'Factory', 'Electrical', 'Transport', 'Land Dev', 'Agriculture', 'Roads', 'No department', 'Civil', 'Workshop', 'Fuel Operations', 'Security'];
    const narrow = groupedBars(cats, [{ name: 'a', values: cats.map(() => 1) }], { w: 680 });
    expect(narrow).toContain('>No</text>');
    expect(narrow).toContain('>department</text>');
    expect(narrow).toContain('>Roads</text>');
    const wide = groupedBars(['Roads', 'No department'], [{ name: 'a', values: [1, 1] }], { w: 1000 });
    expect(wide).toContain('>No department</text>');
  });
});

describe('the report’s figures', () => {
  it('gives each hour-rated planned machine its shifts, hours worked, fuel on and off the work plan, and L/h against its rate', () => {
    // user, 18 Dec 2026, sketch: Machine · Shifts · Work hrs · Issued · Consumed (Work, Idle) · L/h · Std · Above std; no L/km
    const rep = report({ ops: { ...OPS, register: [...OPS.register, { reference: 'DB 02', category: 'DIESEL BOWSER', basis: 'KM', rate: 3 }] },
      fuel: { ...FUEL, lines: [...FUEL.lines, { lineId: 'l3', day: '2026-11-20', planStatus: 'APPROVED', machine: 'DB 02', department: 'LOGISTICS', plannedHours: 8 }] } });
    // 200 L issued; 6 h worked of the tracker's 400 engine minutes (6.67 h), so a tenth idle, 20 L; 200 L over 6 h = 33.3 L/h against 20
    expect(rep.machinesFuel.rows).toEqual([expect.objectContaining({ machine: 'EX-18', shifts: 1, plannedH: 8, workedH: 6, issuedL: 200, workL: 180, idleL: 20, engineH: 6.7, std: 20 })]);
    expect(rep.machinesFuel.rows[0].lph).toBeCloseTo(33.33, 2);
    expect(rep.machinesFuel.kmRated).toBe(1);
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    // the issued, on-plan and off-plan table is no longer printed (user, 30 Dec 2026): the figures stay
    expect(html).not.toContain('<span>Consumed</span>');
    expect(html).not.toContain('Fuel by machine: issued');
    expect(html).not.toContain('Fuel by machine type');
  });
  it('ends on Section 6: no Recommendations page and no Definitions appendix (user, 30 Dec 2026)', () => {
    const rep = report();
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).toContain('How breaches are counted');
    expect(html).not.toContain('Recommendations and 30-day action plan');
    expect(html).not.toContain('30-day action plan');
    expect(html).not.toContain('>Definitions<');
    // the held-back option still brings them back
    const all = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true }).html;
    expect(all).toContain('30-day action plan');
  });
  it('wording round (user, 30 Dec 2026): Section 3 is its opening and chart, Section 4 has no output box, hours are worked', () => {
    const rep = report();
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).toMatch(/Tracked machines worked \d+% of their planned hours(, with [^.]+ the lowest)?\./);
    expect(html).not.toContain('Where a shift could be checked');
    expect(html).toContain('Planned hours worked, by machine type');
    expect(html).not.toContain('Use and burn rate against standard');
    expect(html).not.toContain('Reading the fleet picture');
    expect(html).not.toContain('Data gap: output');
    expect(html).not.toContain('Ran: the tracker logged');
    expect(html).not.toMatch(/>Run h<|>Run %<|>Hours run<|Planned hours run/);
    const held = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, heldBack: true }).html;
    expect(held).toContain('Use and burn rate against standard');
    expect(held).toContain('Data gap: output');
  });
  it('takes the L/h off the hour meter where the tracker logged under a quarter of the planned hours (DG-12, 28 Dec 2026)', () => {
    const meterFills = [15, 16, 17, 18, 19, 20].map((d, i) => fill({ id: `m${i}`, machine: 'EX-18', day: `2026-11-${d}`, litres: 100, meter: 1000 + 10 * i, startedAt: `2026-11-${d}T08:00:00` }));
    const silent = report({ ops: { ...OPS, fills: meterFills }, fuel: { ...FUEL, lines: FUEL.lines.map((l) => ({ ...l, plannedHours: 100 })) } });
    // 6 of 100 h on the tracker; the meter 1,000 → 1,050 h, against the 500 L after the first fill: 10 L/h
    expect(silent.machinesFuel.rows[0]).toEqual(expect.objectContaining({ workedH: 6, hoursFrom: 'meter', meterH: 50, lph: 10, workL: null, idleL: null }));
    // too few readings: no L/h
    const few = report({ ops: { ...OPS, fills: meterFills.slice(0, 4) }, fuel: { ...FUEL, lines: FUEL.lines.map((l) => ({ ...l, plannedHours: 100 })) } });
    expect(few.machinesFuel.rows[0]).toEqual(expect.objectContaining({ hoursFrom: 'none', lph: null }));
  });
  it('shows no L/h for a machine issued no fuel, and leaves it out of the total L/h (user, 18 Dec 2026)', () => {
    const rep = report({ ops: { ...OPS, fills: [] } });
    expect(rep.machinesFuel.rows).toEqual([expect.objectContaining({ machine: 'EX-18', workedH: 6, issuedL: 0, lph: null, diff: null })]);

  });
  it('keeps Control Room fuel totals while excluding its work-plan and manually logged behaviour data', () => {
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
      issues: [...FUEL.issues, { id: 'room', pump: 'Zone 4' }],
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
    expect(rep.fuel.fills).toBe(3);
    expect(rep.fuel.litres).toBe(1400);
    expect(rep.fuel.byLocation['Zone 4']).toEqual({ litres: 1100, fills: 2 });
    expect(rep.fuel.byDept.find((d) => d.label === 'Control Room').litres).toBe(900);
    expect(rep.work.lines).toBe(1);
    expect(rep.work.byDept['Control Room']).toBeUndefined();
    expect(rep.plans.headers).toEqual({ APPROVED: 1 });
    expect(rep.plans.onTime.every((d) => d.label !== 'Control Room')).toBe(true);
    expect(rep.breaches.total).toBe(0);
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).toContain('<h1>MONTHLY FLEET REPORT</h1>');
    expect(html).not.toContain('Fleet, Fuel &amp; Work-Plan');
    expect(html).not.toContain('Operations performance report · Executive management');
    expect(html).not.toContain('Fuel rounds confirmed by');
    expect(html).toContain('Of the 1,400 L: Zone 4 1,100 L and Logistics Centre 2 300 L.');
    expect(html).toContain('Planned machine-shifts against the trackers');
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
    // the full tank of unknown size is told apart, not requested (user, 18 Dec 2026)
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
    // page 2 splits the planned machines by a thin bar into those with trackers and those without (user, 29 Dec 2026)
    const machinesCard = (rep) => {
      const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      const at = html.slice(html.indexOf('<div class="card-l">Machines on approved plans</div>'));
      const key = /<div class="card-key">(.*?)<\/div><\/div>/.exec(at)[1];
      return [...key.matchAll(/<\/i>([^<]*)<\/span>/g)].map((m) => m[1]);
    };
    expect(machinesCard(live)).toEqual(['1 with trackers', '0 without']);
    expect(machinesCard(stale)).toEqual(['0 with trackers', '1 without']);
  });
});

/** The document's text and drawings, without the page packer's own script. */
const printed = (html) => html.split('<script>')[0];

describe('fuel consumed by location (user, 4 Dec 2026, showing FactorySuite’s Consumption by location: "these are the actual consumption by location")', () => {
  // The month's fills, each with the location the Fuel page's read gives it (the issue's `pump`), matched on its id
  const located = (fills, where) => report({ ops: { ...OPS, fills }, fuel: { ...FUEL, issues: Object.entries(where).map(([id, pump]) => ({ id, pump })) } });
  const cover = (rep) => printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
  const heading = (html) => /<div class="cm-h"><b>Fuel mapped by location<\/b><span>([^<]*)<\/span>/.exec(html)?.[1];
  const tallyOf = (html) => /<p class="note mid">([^<]*)<\/p>/.exec(html)?.[1];

  it('puts each fill’s litres on the location it records, and counts a fill with none apart', () => {
    const rep = located([
      fill({ id: 'a', litres: 100.4 }), fill({ id: 'b', litres: 50 }), fill({ id: 'c', machine: 'DB 02', litres: 300 }),
      fill({ id: 'd', litres: 25.2 }),
      // a location on the fill itself wins over the Fuel page's
      fill({ id: 'e', litres: 60, location: 'Nursery A' }),
    ], { a: 'Zone 4', b: 'Zone 4', c: 'Logistics Centre 1', d: '', e: 'Zone 4' });
    expect(rep.fuel.byLocation).toEqual({ 'Zone 4': { litres: 150.4, fills: 2 }, 'Logistics Centre 1': { litres: 300, fills: 1 }, 'Nursery A': { litres: 60, fills: 1 } });
    expect(rep.fuel.noLocation).toEqual({ litres: 25.2, fills: 1 });
    // together they are the litres issued
    expect(rep.fuel.litres).toBe(535.6);
  });

  it('draws the litres issued at each location, and a line whose parts add up to the summary’s litres issued', () => {
    // Zone 4 is on the drawing's labels; the Workshop yard is nowhere, so the map has no outline for it
    const rep = located([fill({ id: 'a', litres: 100.4 }), fill({ id: 'b', litres: 25.4 }), fill({ id: 'c', litres: 40.4 })], { a: 'Zone 4', b: 'Workshop yard', c: null });
    const html = cover(rep);
    expect(heading(html)).toBe('166 L issued at the pumps on 3 fills, 15–15 Nov');
    const tally = tallyOf(html);
    // every location by its own name, largest first, the fill with none as "Not recorded" (user, 4 Dec 2026:
    // "don't use the text smaller places or other places use the exact names"). 100.4 + 40.4 + 25.4 = 166.2:
    // rounded alone they come to 165, rounded together to 166
    expect(tally).toBe('Of the 166 L: Zone 4 101 L, Not recorded 40 L and Workshop yard 25 L.');
    expect(tally).not.toMatch(/smaller place|unnamed|no outline|other place/);
    const [total, ...parts] = [...tally.matchAll(/(\d[\d,]*) L/g)].map((m) => Number(m[1].replace(/,/g, '')));
    expect(parts.reduce((s, v) => s + v, 0)).toBe(total);
    // the same total as the summary's Fuel issued card
    expect(html).toContain('<div class="card-l">Fuel issued: 166 L · across');
    // the figure on the map is the one in the tally, under its own key
    expect(html).toContain('>101 L</text>');
    expect(html).toContain('>Litres issued</text>');
    // the tally line sits under the location chart, not the cover map (user, 18 Dec 2026)
    expect(html).not.toContain('cm-tally');
  });

  it('opens page 2 with the cover map’s litres as bars, the same figures largest first (user, 15 Dec 2026)', () => {
    const rep = located([fill({ id: 'a', litres: 100.4 }), fill({ id: 'b', litres: 25.4 }), fill({ id: 'c', litres: 40.4 })], { a: 'Zone 4', b: 'Workshop yard', c: null });
    const html = cover(rep);
    const at = html.indexOf('<h2>Litres issued by location</h2>');
    expect(at).toBeGreaterThan(-1);
    // on page 2 after the cover's cards and map, which open that page (user, 28 Dec 2026), and ahead of the summary
    const src = html.slice(html.lastIndexOf('<div class="src"', at), at);
    expect(src).toContain('data-sec="loc"');
    expect(src).toContain('data-brk="0"');
    expect(html.lastIndexOf('Fuel mapped by location', at)).toBeGreaterThan(html.indexOf('<div id="flow">'));
    expect(at).toBeLessThan(html.indexOf('<h1>Fuel consumption against expected use, work plans and how they were carried out</h1>'));
    const chart = html.slice(at, html.indexOf('</svg>', at));
    // the tally's figures, rounded together: 101 + 40 + 25 = 166, with each place's share and fills
    expect(chart).toContain('>101 L · 61% · 1 fill</text>');
    expect(chart).toContain('>40 L · 24% · 1 fill</text>');
    expect(chart).toContain('>25 L · 15% · 1 fill</text>');
    expect(chart.indexOf('>Zone 4<')).toBeLessThan(chart.indexOf('>Not recorded<'));
    expect(chart.indexOf('>Not recorded<')).toBeLessThan(chart.indexOf('>Workshop yard<'));
    // the same tally in words under the chart, centred (user, 18 Dec 2026)
    expect(html.slice(at)).toContain('</svg>\n<p class="note mid">Of the 166 L: Zone 4 101 L, Not recorded 40 L and Workshop yard 25 L.</p>');
  });

  it('prints whole litres and allocates remainders so the location parts add to the total', () => {
    // 50.9 L at Zone 4 and 50.9 L unrecorded: drop the total's fractional litre, then allocate one remainder.
    const rep = located([fill({ id: 'a', litres: 50.9 }), fill({ id: 'b', litres: 50.9 })], { a: 'Zone 4', b: '' });
    const html = cover(rep);
    expect(html).toContain('<div class="card-l">Fuel issued: 101 L · across');
    expect(heading(html)).toBe('101 L issued at the pumps on 2 fills, 15–15 Nov');
    const [total, ...parts] = [...tallyOf(html).matchAll(/(\d[\d,]*) L/g)].map((m) => Number(m[1].replace(/,/g, '')));
    expect([total, parts.length, parts.reduce((s, v) => s + v, 0)]).toEqual([101, 2, 101]);
    expect(tallyOf(html)).toBe('Of the 101 L: Zone 4 51 L and Not recorded 50 L.');
  });

  it('names every bubble on the map, the least too, where its name fits', () => {
    // 5 L beside 1,000 L: well under the 1.5% the map once left unnamed
    const rep = located([fill({ id: 'a', litres: 1000 }), fill({ id: 'b', litres: 5 })], { a: 'Zone 4', b: 'Intake 1' });
    const html = cover(rep);
    expect(html).toContain('>Intake 1</text>');
    expect(html).toContain('>5 L</text>');
    expect(tallyOf(html)).toBe('Of the 1,005 L: Zone 4 1,000 L and Intake 1 5 L.');
  });
});

describe('the document', () => {
  it('lays out a sparse month without failing: cover, pages to pack, the PDF’s name', () => {
    const doc = opsReportHtml(report(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true });
    expect(doc.filename).toBe('Operations-Performance-Report-KASULU-2026-11.pdf');
    expect(doc.html).toContain('Test and improve the accuracy of the GPS sensors and accelerometers.');
    // the November caution box is gone: the fuel points are FactorySuite's tanks (user, 30 Dec 2026)
    expect(doc.html).not.toContain('Caution: fuel point data');
    expect(doc.html).not.toContain('calibrating all bowsers and tanks');
    expect(doc.html).toContain('<th class="">By</th>');
    expect(doc.html).not.toContain('<th class="">Owner</th>');
    expect(doc.html).not.toContain('<th class="">Why</th><th class="">By</th>');
    expect(doc.html).toContain('Fleet Monitoring');
    expect(doc.html).not.toContain('Fleet Monitoring (OGC)');
    expect(doc.html).not.toContain('Owners and dates are proposed');
    expect(doc.html).not.toContain('Proposed owners are for confirmation');
    expect(doc.html).toContain('<section class="page cover">');
    expect(doc.html).not.toContain('Remove test accounts from live use');
    // the period by its first and last day (user, 4 Dec 2026: "1st November to 30th November")
    expect(doc.html).toContain('Reporting period: 1–30 November 2026');
    expect(doc.html).toContain('id="tpl-page"');
    // the test accounts are named as such, in the guards table (the fuel point finding that also named “Dev Admin” is gone:
    // user, 30 Dec 2026, "remove this part")
    expect(doc.html).toMatch(/<b>Test Guard<\/b> <span class="tag">TEST ACCOUNT<\/span>/);
    // Zone 4 has no fence here, so the map places it at the estate drawing's label
    const rep = report();
    const { svg, facts } = workPlanMap(rep.work.byLocation, { places: rep.places, roads: rep.roads, drawing: null });
    expect(svg).toContain('<svg');
    expect([facts.placed, facts.total]).toEqual([8, 8]);
    // the cover's map is the litres the pumps issued at each location, as the fills record it: s1's 200 L at
    // Zone 4, in its own key (s2's Logistics Centre 2 has no outline here)
    expect(doc.html).toContain('Fuel mapped by location');
    expect(doc.html).toContain('>200 L</text>');
    expect(doc.html).toContain('>Litres issued</text>');
    expect(doc.html).not.toContain('>Planned hours</text>');
    // the scope in a line: the cards' counts, the machines' kinds as the template names them. It closes the executive
    // summary, pinned to the foot of its page, and is no longer on the cover (user, 3 Dec 2026)
    const scope = (html) => /<p class="scope-line">([^<]*)<\/p>/.exec(html)?.[1];
    const cover = doc.html.slice(doc.html.indexOf('<section class="page cover">'), doc.html.indexOf('</section>', doc.html.indexOf('<section class="page cover">')));
    expect(cover).not.toContain('Scope:');
    expect(doc.html).toMatch(/<div class="src" data-sec="sum" data-kind="html" data-kwn="0" data-brk="0" data-pin="1"[^>]*><p class="scope-line">Scope: /);
    expect(scope(doc.html)).toBe('Scope: 1 department · 1 asset (heavy machinery) · 2 fuel points · 2 fuel transactions · 1 operator or driver');
    expect(doc.html).not.toContain('<p class="cm-empty">');
    expect(printed(doc.html)).not.toMatch(/undefined|NaN|Infinity/);
    // the summary cards: one figure on each line (user, 29 Dec 2026, Sample 2), the planned hours on one card whose bar
    // splits them into parts that add up to them
    // page 2's machines card has a bar, no line, so three of its four cards have one
    // up to Section 2, whose cards are checked with its pages
    const lines = [...doc.html.slice(0, doc.html.indexOf('<div class="kick">Section 2')).matchAll(/<div class="card-s">([^<]*)<\/div>/g)].map((m) => m[1]).slice(3);
    expect(lines).toEqual([
      // the discrepancies card names the fuel point with the most, by count (user, 29 Dec 2026)
      'no fuel could be checked', 'Most cases recorded at Logistics 1 pump: 1',
      'Machines with trackers worked 75% of their planned hours.', 'no cases recorded', '0 high-severity',
      // Section 1's cards (user, 29 Dec 2026)
      'Issued 20% below the quantity requested.', '0 fills',
    ]);
    // the fuel issued and the planned hours each one card whose bar adds up to its total; no plans-on-time card
    // (user, 29 Dec 2026)
    expect(doc.html).toMatch(/<div class="card-l">Fuel issued: [\d,]+ L · across 2 fills<\/div>/);
    expect(doc.html).toContain('<div class="card-l">Planned hours: 8</div>');
    expect(doc.html).not.toContain('<div class="card-l">Plans submitted on time</div>');
    expect([...doc.html.matchAll(/<span><i style="background:[^"]+"><\/i>([^<]*)<\/span>/g)].map((m) => m[1]).slice(2, 8))
      .toEqual(['Against requests 200 L', 'Full tank, size not recorded 300 L', 'No request 0 L', 'Worked 6 h', 'Not worked 2 h', 'Not monitored 0 h']);
    // the opening: the shifts and hours, then the fuel (user, 28 Dec 2026); where each record starts is a note at the
    // foot of the page by the Scope line, those starting the same day together
    const sum = doc.html.slice(doc.html.indexOf('data-sec="sum"'));
    expect(/<p class="lede">([^<]*)<\/p>/.exec(sum)?.[1]).toBe('Of the 1 planned shift that could be monitored through trackers, 0 did not start, and machines with trackers worked 75% of their planned hours.');
    expect(sum).toContain('<p class="note">Tracker records cover the whole month; work plan and fuel records start on 15 November.</p>');
    // the report names no outside system, and its appendix is the definitions alone
    expect(printed(doc.html)).not.toMatch(/FactorySuite/i);
    expect(doc.html).not.toContain('Not measurable yet');
    expect(doc.html).toContain('<b>Fuel issued</b>');
    // the definitions say what the summary's unverifiable hours and fuel exceptions count
    expect(doc.html).toContain('<b>Planned hours: not monitored</b>');
    // the fills card says what its flags are (user, 4 Dec 2026), and over tank room is Section 2's
    expect(doc.html).toContain('<div class="card-l">Fills with quantity discrepancies</div>');
    expect(doc.html).not.toContain('Fuel exceptions');
    expect(doc.html).toContain('Fills over the tank’s room are in Section 2, not here');
    // a place nothing knows stays off the map, and the cover says so
    const nowhere = report({ fuel: { ...FUEL, lines: FUEL.lines.map((l) => ({ ...l, workLocation: 'Workshop yard' })), issues: FUEL.issues.map((i) => ({ ...i, pump: 'Workshop yard' })) } });
    const nowhereHtml = opsReportHtml(nowhere, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true }).html;
    expect(nowhereHtml).toContain('<p class="cm-empty">No location of this month’s plans or fills could be placed on the map.</p>');
    expect(scope(nowhereHtml)).toMatch(/^Scope: 1 department · 1 asset /);
    // held back by default for now (29 Dec 2026): Key findings then close the summary
    expect(opsReportHtml(report(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html).not.toContain('scope-line">');
  });
  it('names the kinds of machine on the plans as the template did', () => {
    const kindsOf = (machines) => {
      const lines = machines.map(([ref], i) => ({ ...FUEL.lines[0], lineId: `k${i}`, machine: ref, operators: [`Op ${i}`], operator: `Op ${i}` }));
      const register = machines.map(([ref, category]) => ({ reference: ref, category, basis: 'HOUR', rate: 10 }));
      const rep = report({ fuel: { ...FUEL, lines }, ops: { ...OPS, register } });
      const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true }).html;
      return /\d+ assets? \(([^)]*)\)/.exec(/<p class="scope-line">([^<]*)<\/p>/.exec(html)[1])?.[1];
    };
    expect(kindsOf([['EX-18', 'Excavator'], ['FTT 03', 'Truck'], ['DG 21', 'DIESEL GENERATORS'], ['LMV 12', 'LMV'], ['MC 4', 'Motor Cycle']]))
      .toBe('heavy machinery, trucks &amp; plant, light vehicles, other equipment');
    expect(kindsOf([['FTT 03', 'Truck']])).toBe('trucks');
    expect(kindsOf([['DG 21', 'DIESEL GENERATORS'], ['CASE 3', 'CASE PUMA']])).toBe('heavy machinery, plant');
  });
  it('says a month running is to date', () => {
    const rep = report({ month: '2026-12', ops: { ...OPS, fills: [fill({ id: 'd1', day: '2026-12-01' })] }, fuel: { ...FUEL, lines: [] }, kept: { shifts: [] } });
    const doc = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true });
    expect(doc.html).toContain('Reporting period: 1–2 December 2026 (to date)');
    // no approved plans and the first fill on the first day: the trackers and the pumps cover the days so far
    expect(doc.html).toContain('<p class="note">Tracker and fuel records cover the month to date.</p>');
    expect(doc.html).toContain('Scope: 0 departments · 0 assets · 1 fuel point · 1 fuel transaction · 0 operators and drivers');
    expect(printed(doc.html)).not.toMatch(/undefined|NaN|Infinity/);
  });
  it('gives the judged fuel’s figures without a verdict on the standards', () => {
    // November's case: 655 judged shifts burned 64% of their standard, which the report once called "too loose" and "too generous"
    const base = report();
    // the machine furthest above its standard, as November's review found it
    const top = { ref: 'DG-21', group: 'Diesel generators', dept: 'Factory', judgedOn: 'refills', rate: 5, basis: 'HOURS', work: 95, judgedL: 2030, standardL: null,
      excessL: 1555, ratio: 4.31, litres: 2133, shifts: 0, refills: 7, fills: 8, tracked: false };
    const judged = (consumedL, refills = { units: 6, judgedL: 8948, groups: ['Diesel generators'] }) => {
      const rep = { ...base, standard: { ...base.standard, judgedL: 44271, excessL: 5185, consumedL, shiftStandardL: 54837, shifts: { ...base.standard.shifts, judged: 655 }, top: [top], refills } };
      return opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true, oldFindings: true }).html;
    };
    const loose = judged(35323);
    // the summary point gives the fleet's figures and no type's average rating, which read as one machine's burn
    // (user, 4 Dec 2026: "where did you get the burn rate of 43L/H?", "WE CAN JUST REMOVE THAT FROM REPORT"), and adds
    // the refills' litres to the shifts' burn so its litres add up to the Fuel above standard card's: 35,323 + 8,948 =
    // 44,271 (user, 4 Dec 2026: "the burn 44.3kl wont match the Judged shifts burned … machines burned 35,323 L")
    // tank readings only: the refills' litres stay on the Fuel above standard card (user, 28 Dec 2026: "keep only the tank readings")
    expect(loose).toContain('<li><b>Machines used 64% of the fuel expected on monitored shifts.</b> Over 655 shifts they used 35,323 L, against 54,837 L expected.</li>');
    expect(printed(loose)).not.toMatch(/refilled into|measured in total/);
    // the overuse card: how many units went over and the one with the most (user, 29 Dec 2026)
    expect(loose).toContain('<div class="card-s">1 unit consumed above standard · highest DG-21 (1,555 L, 30%)</div>');
    // the finding and the fleet note give the figures too
    expect(loose).toContain('Elsewhere machines burned well under their standard: 64% of it across 655 checked shifts, so a loss of a third would still read as “within standard”.');
    expect(loose).toContain('Checked shifts burned 64% of the register standard: confirm the rates with dip tests before using them to measure losses.');
    expect(printed(loose)).not.toMatch(/too loose|generous|too high|frugal|rated about/);
    // near the standard, the point says so in its figure
    expect(judged(52095)).toContain('<li><b>Machines used 95% of the fuel expected on monitored shifts.</b>');
  });
  it('counts the machines judged on their refills and their litres, which the judged-shifts point adds to the burn', () => {
    const review = { totals: { judgedL: 120, consumedL: 70 }, units: [
      { id: 'u1', ref: 'DG-21', group: 'Diesel generators', judgedOn: 'refills', judgedL: 30, litres: 33 },
      { id: 'u2', ref: 'DG-22', group: 'Diesel generators', judgedOn: 'refills', judgedL: 20.04, litres: 25 },
      { id: 'u3', ref: 'EX-18', group: 'Excavators', judgedOn: 'shifts', judgedL: 70, consumedL: 70, litres: 80 },
      { id: 'u4', ref: 'KCX 100A', group: 'Trucks', judgedOn: null, litres: 50 },
    ] };
    expect(report({ review }).standard.refills).toEqual({ units: 2, judgedL: 50, groups: ['Diesel generators'] });
    // each type's machines with a standard rate on record, by the review's own rule (a rate and its basis)
    const rated = { ...review, groups: [{ group: 'Trucks' }, { group: 'Diesel generators' }], units: [
      ...review.units.slice(0, 2).map((u) => ({ ...u, rate: 5, basis: 'HOURS' })),
      { id: 'u4', ref: 'KCX 100A', group: 'Trucks', judgedOn: null, litres: 50, rate: 4, basis: null },
    ] };
    expect(report({ review: rated }).standard.groups.map((x) => [x.group, x.withRate])).toEqual([['Trucks', 0], ['Diesel generators', 2]]);
    expect(report().standard.refills).toEqual({ units: 0, judgedL: 0, groups: [] });
  });
  it('opens with the fuel issued split into machines that can and cannot be judged, adding up to the litres and machines', () => {
    // November: 47,817.8 L to 76 machines that can be judged and 40,771 L to 116 that cannot, of 88,588.9 L issued to 192
    const base = report();
    const rep = { ...base, fuel: { ...base.fuel, litres: 88588.9, machines: 192 },
      standard: { ...base.standard, litres: 88588.9, judgedUnitsL: 47817.8, notJudgedL: 40771, judgedFuelled: 76, notJudgedFuelled: 116 } };
    const opening = (r) => {
      const html = opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      return { html, lede: /<p class="lede">([^<]*)<\/p>/.exec(html.slice(html.indexOf('data-sec="sum"')))?.[1] };
    };
    const { html, lede } = opening(rep);
    // 47,817 + 40,771 = 88,588 whole litres issued; 76 + 116 = 192, the machines on the Fuel issued card
    expect(lede).toContain('Of the 88,588 L of fuel issued, 47,817 L went to machines with a standard burn rate, against which their consumption can be checked; on these machines, no fuel was used above standard. The remaining 40,771 L went to machines without a standard burn rate, so their consumption cannot yet be checked against standard.');
    expect(html).toContain('88,588 L issued at the pumps on');
    expect(html).toContain('<div class="card-l">Fuel issued: 88,588 L · across 2 fills</div>');
    // the share above standard is out of the litres judged against register rates, not the litres issued to those
    // machines, and says so in one short line (user, 4 Dec 2026: the line naming both parts "looks vague and hard to
    // intepreate"). November: 5,185.4 of 44,271.15 L
    // titled for individual units, so it isn't read as a fleet-wide figure (user, 29 Dec 2026)
    const card2 = /<div class="card-l">Overuse by individual units<\/div><div class="card-v">[^<]*<\/div><div class="card-s">([^<]*)<\/div>/
      .exec(opening({ ...rep, standard: { ...rep.standard, judgedL: 44271.15, excessL: 5185.4, excessShare: 5185.4 / 44271.15, consumedL: 35323.15,
        top: [{ ref: 'DG-21', excessL: 1555 }, { ref: 'EX-18', excessL: 336.6 }] } }).html)?.[1];
    expect(card2).toBe('2 units consumed above standard · highest DG-21 (1,555 L, 30%)');
    // shifts not started: the department with the most, never a supervisor's name (user, 29 Dec 2026)
    const dw = (o) => ({ lines: 0, plannedH: 0, ran: 0, notRun: 0, untracked: 0, untrackedH: 0, other: 0, trackedH: 0, runH: 0, ...o });
    const startLine = /<div class="card-l">Shifts not started<\/div><div class="card-v">[^<]*<\/div><div class="card-s">([^<]*)<\/div>/
      .exec(opening({ ...rep, work: { ...rep.work, byDept: { Factory: dw({ ran: 10, notRun: 7, trackedH: 10 }), 'Land Dev': dw({ ran: 30, notRun: 12, trackedH: 30 }) } } }).html)?.[1];
    expect(startLine).toBe('Most cases recorded in Land Dev: 12');
    // the fuel above standard is on the machines whose use can be measured, as on the card
    expect(opening({ ...rep, standard: { ...rep.standard, excessL: 5185.4 } }).lede).toContain('; on these machines, 5,185 L was used above standard.');
    // the review's litres not the litres issued: no split
    expect(opening({ ...rep, standard: { ...rep.standard, litres: 80000 } }).lede).not.toContain('L of fuel issued');
  });
  it('heads the summary with the hours run in words, and gives the hours run and unverifiable out of hours that add up', () => {
    // November: 20,465.5 planned h, 11,671.5 in tracked windows (5,411.3 run), 7,253 on machines with no tracker
    const base = report();
    const sum = (work) => {
      const html = opsReportHtml({ ...base, work: { ...base.work, ...work } }, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      const at = html.slice(html.indexOf('data-sec="sum"'));
      const bar = /<div class="card card-w">(?:(?!card card-w).)*?<div class="card-l">(Planned hours[^<]*)<\/div><div class="card-bar">.*?<\/div><div class="card-key">(.*?)<\/div><div class="card-s">([^<]*)<\/div>/.exec(html);
      const parts = bar ? [...bar[2].matchAll(/<\/i>([^<]*)<\/span>/g)].map((m) => m[1]) : null;
      const onBar = /<div class="card-l">Planned hours[^<]*<\/div><div class="card-bar">(.*?)<\/div><div class="card-key">/.exec(html)?.[1] ?? '';
      const zones = [...onBar.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
      return { title: /<h1>([^<]*)<\/h1>/.exec(at)?.[1], lede: /<p class="lede">([^<]*)<\/p>/.exec(at)?.[1], hours: bar && [bar[1], ...parts, bar[3]], zones };
    };
    const nov = sum({ plannedH: 20465.5, trackedH: 11671.5, runH: 5411.3, untrackedH: 7253 });
    // the heading says what the page covers; the opening gives the hours worked, "only" short of the 75% band (user, 28 Dec 2026)
    expect(nov.title).toBe('Fuel consumption against expected use, work plans and how they were carried out');
    expect(nov.lede).toContain('machines with trackers worked only 46% of their planned hours.');
    // one bar card: 5,411 worked + 6,261 not worked (11,672 tracked) + 8,794 not monitored = 20,466 planned
    expect(nov.hours).toEqual(['Planned hours: 20,466', 'Worked 5,411 h', 'Not worked 6,261 h', 'Not monitored 8,794 h', 'Machines with trackers worked 46% of their planned hours.']);
    // the shifts written on the bar, each over the parts it names (user, 29 Dec 2026, option B)
    const states = { ran: 1808, 'not-run': 261, untracked: 900, open: 150, silent: 71, 'no-hours': 5 };
    expect(sum({ plannedH: 20465.5, trackedH: 11671.5, runH: 5411.3, states }).zones).toEqual(['Monitored shifts (2,069)', 'Not monitored shifts (1,121)']);
    // a zone under a fifth of the bar has no words
    expect(sum({ plannedH: 20465.5, trackedH: 19000, runH: 5411.3, states }).zones).toEqual(['Monitored shifts (2,069)']);
    expect(sum({ trackedH: 100, runH: 72 }).lede).toContain('worked only 72% of their planned hours.');
    expect(sum({ trackedH: 100, runH: 80 }).lede).toContain('worked 80% of their planned hours.');
  });
  it('gives the high-severity alarms in full sentences, “alarms” throughout (user, 28 Dec 2026)', () => {
    const base = report();
    const point = (byGroup, seatbeltTop) => {
      const html = printed(opsReportHtml({ ...base, seatbeltTop,
        breaches: { ...base.breaches, high: 411, byType: [['No seat belt', 289], ['Phone use', 122]], byGroup } },
      { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, oldFindings: true }).html);
      return /<li><b>[^<]*high-severity alarms[^]*?<\/li>/i.exec(html)?.[0] ?? '';
    };
    expect(point([{ label: 'Trucks', high: 263 }, { label: 'Light vehicles', high: 148 }], [{ plate: 'DB 02', alerts: 52 }, { plate: 'DB 03', alerts: 41 }]))
      .toBe('<li><b>Trucks raised 64% of all high-severity alarms (263).</b> Across the fleet there were 289 no-seatbelt alarms and 122 phone-use alarms. DB 02 and DB 03 recorded the most no-seatbelt alarms, with 52 and 41.</li>');
    // no type with half of them, and one unit only
    expect(point([{ label: 'Trucks', high: 200 }, { label: 'Light vehicles', high: 211 }].map((g) => ({ ...g, high: g.high / 2 })), [{ plate: 'DB 02', alerts: 52 }]))
      .toBe('<li><b>High-severity alarms were spread across the fleet.</b> Across the fleet there were 289 no-seatbelt alarms and 122 phone-use alarms.</li>');
  });
  it('names the department and machine types that worked the smallest share of their planned hours, trackers only', () => {
    const base = report();
    const ty = (group, plannedH, trackedH, runH) => ({ group, plannedH, trackedH, runH, runShare: runH / trackedH });
    const point = (byDept) => {
      const html = printed(opsReportHtml({ ...base, work: { ...base.work, byDept },
        groups: [ty('CASE tractors', 900, 800, 208), ty('Bulldozers', 700, 600, 168), ty('Excavators', 800, 700, 420), ty('Trucks', 90, 80, 10)] },
      { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, oldFindings: true }).html);
      return /<li><b>Land Dev machines[^]*?<\/li>/.exec(html)?.[0] ?? '';
    };
    // December's point in plain words (user, 28 Dec 2026); trucks, under 100 tracked hours, are not named
    expect(point({ 'Land Dev': { trackedH: 1000, runH: 310, notRun: 0 }, Factory: { trackedH: 500, runH: 400, notRun: 0 } }))
      .toBe('<li><b>Land Dev machines worked 31% of their planned hours, the lowest of any department.</b> By machine type, CASE tractors (26%) and bulldozers (28%) worked the smallest share of their planned hours. These figures cover machines with trackers only.</li>');
    // a department under 100 tracked hours that did worse: Land Dev is not "the lowest"
    expect(point({ 'Land Dev': { trackedH: 1000, runH: 310, notRun: 0 }, Roads: { trackedH: 50, runH: 5, notRun: 0 } }))
      .toMatch(/^<li><b>Land Dev machines worked 31% of their planned hours\.<\/b> By machine type/);
  });
  it('works each machine’s × std from its printed Judged and Standard (user, 3 Dec 2026: DG-21 printed its refills’ median, 4.31×)', () => {
    const base = report();
    // November's DG-21, judged on refills: the review's ratio is the median of its seven refills
    const dg = { ref: 'DG-21', group: 'Diesel generators', dept: 'Factory', judgedOn: 'refills', rate: 5, basis: 'HOUR', work: 95, judgedL: 2030, standardL: null,
      excessL: 1555, ratio: 4.312080536912767, litres: 2133, shifts: 0, refills: 7, fills: 8, tracked: false };
    // EX 18 on one shift: 508.6 L against 172.3 L prints as 509 and 172, so its × std is 509 ÷ 172
    const ex = { ref: 'EX 18', group: 'Excavators', dept: 'Irrigation', judgedOn: 'shifts', rate: 30, basis: 'HOUR', work: 5.8, judgedL: 508.6, standardL: 172.3,
      excessL: 336.6, ratio: 508.6 / 172.3, litres: 493, shifts: 1, refills: 0, tracked: true };
    const rep = { ...base, standard: { ...base.standard, judgedL: 44271, excessL: 5185, top: [dg, ex] } };
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true, oldFindings: true }).html);
    const at = html.indexOf('<h2>Machines using the most fuel above standard');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').trim()));
    // in the order the reader works it out (user, 30 Dec 2026): the labels over the columns, the headings, then the rows
    expect(rows[0]).toEqual(['', 'What should have been used', 'What was actually used']);
    expect(rows[1]).toEqual(['Machine', 'Type', 'Department', 'Work done', 'Standardrate', 'Expectedconsumption (L)', 'Actualconsumption (L)',
      'Above standardconsumption (L)', 'Actual vsexpected']);
    expect(rows.slice(2).map((r) => r.slice(3))).toEqual([
      ['95.0 h', '5 L/h', '475', '2,030', '1,555', '4.27×'],
      ['5.8 h', '30 L/h', '172', '509', '337', '2.96×'],
    ]);
    expect(html).toContain('<div class="sub">Expected consumption is the standard burn rate × the work done. Actual consumption is the fuel measured by tank sensors on monitored shifts or, where shifts cannot be measured, the fuel issued over the month.</div>');
    expect(t).not.toContain('4.31×');
    // the summary point gives all its fills, then the 7 its meter measures; the first has no fill before it to measure
    // from (user, 4 Dec 2026: "dg-21 has 8 refills, why do you have 7?")
    // in plain words (user, 28 Dec 2026): "measured refuels", "hours of work", "L an hour"
    expect(html).toContain('<b>DG-21 used the most fuel above standard, 30% of the fleet’s total.</b> It was issued 2,030 L over 7 fills while its hour meter recorded 95 hours of work, an average of 21.4 L an hour against its standard of 5 L an hour.');
    // and so do Section 1's finding and the action plan
    expect(html).toContain('has no tracker; its hour meter recorded 95 h in the month, for which its 5 L/h rating allows 475 L. It was issued 2,030 L over 7 fills: either the rating is wrong or fuel is leaving the tank.');
    expect(html).toContain('reconcile its 8 fills to its hour meter');
    // no Checked by column (user, 30 Dec 2026)
    expect(t).not.toContain('Checked by');
  });
  it('sets a km/L machine’s standard at km ÷ its km/L, as the review names that basis DISTANCE (user, 18 Dec 2026)', () => {
    const base = report();
    // 600 km between fills at 4 km/L allows 150 L; it took 300 L
    const tk = { ref: 'KDA 100A', group: 'Trucks', dept: 'Transport', judgedOn: 'refills', rate: 4, basis: 'DISTANCE', work: 600, judgedL: 300, standardL: null,
      excessL: 150, ratio: 2, litres: 300, shifts: 0, refills: 5, fills: 5, tracked: true };
    const rep = { ...base, standard: { ...base.standard, judgedL: 300, excessL: 150, top: [tk] } };
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, oldFindings: true }).html);
    const at = html.indexOf('<h2>Machines using the most fuel above standard');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    expect(t).toContain('<td class="r">600 km</td><td class="r">4 km/L</td><td class="r">150</td><td class="r">300</td><td class="r"><b>150</b></td><td class="r">2.00×</td>');
    expect(html).toContain('<b>KDA 100A used the most fuel above standard, 100% of the fleet’s total.</b> It was issued 300 L over 5 fills while its odometer recorded 600 km, an average of 2.0 km per litre against its standard of 4 km per litre.');
  });
  it('gives Key findings as operational insights, each from its card’s figures (user, 29 Dec 2026)', () => {
    const html = opsReportHtml(report(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    const says = /<h2>Key findings<\/h2><ul class="says">(.*?)<\/ul>/s.exec(html)[1].split('</li>').filter(Boolean).map((x) => x.replace('<li>', ''));
    expect(says).toEqual([
      '<b>Logistics vehicles and machines are not put on work plans.</b> Most of the fuel issued on days with no planned shift went to machines with no plan all month, mainly trucks, so their fuel cannot be checked against work.',
      '<b>300 L was issued on full-tank requests with no tank size recorded: Logistics 300 L.</b> These fills cannot be checked against what was requested.',
      '<b>Logistics 1 pump recorded the most fills with quantity discrepancies: 1 of 1.</b> It is recommended as the first fuel point to review.',
    ]);
    // the figures are the cards' own
    expect(html).toContain('Full tank, size not recorded 300 L');
    expect(html).toContain('Most cases recorded at Logistics 1 pump: 1');
    // the old points are held back
    expect(html).not.toMatch(/could not be assessed|of the fuel expected on monitored shifts|Test accounts are signing|high-severity alarms \(|Plans are sent late|used the most fuel above standard|of their planned hours, the lowest/);
  });
  it('names the machine types none of which was assessed, and no partly assessed type', () => {
    // November's point: the "18 of 37 other tractors were not" tail did not make sense (user, 2 Dec 2026)
    const base = report();
    const g = (group, units, assessed, litres, withRate) => ({ group, units, assessed, litres, withRate });
    const doc = (groups) => printed(opsReportHtml({ ...base, standard: { ...base.standard, notJudgedL: 40771, issuedL: 88589, groups } },
      { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, oldFindings: true }).html);
    const pointOf = (html) => /<b>Fuel use by [^<]*<\/b>[^<]*/.exec(html)?.[0] ?? '';
    // the types by name, their litres in parts that add up to the total given; none has a rate, so the reason is given
    const html = doc([g('Trucks', 20, 0, 11100, 0), g('Challenger tractors', 11, 0, 3900, 0), g('Light vehicles', 9, 0, 3700, 0), g('Other tractors', 37, 19, 9000, 30)]);
    expect(pointOf(html)).toBe('<b>Fuel use by machines classified as trucks, Challenger tractors and light vehicles could not be assessed, as they have no standard burn rate on record.</b> Together they were issued 18,700 L in the period: trucks 11,100 L, Challenger tractors 3,900 L and light vehicles 3,700 L.');
    expect(html).not.toMatch(/of 37 other tractors were not/);
    // the reason only for the types it is true of (user, 28 Dec 2026: option B): trucks with rates on record get none
    expect(pointOf(doc([g('Trucks', 20, 0, 11100, 12), g('Challenger tractors', 11, 0, 3900, 0), g('Light vehicles', 9, 0, 3700, 0)])))
      .toBe('<b>Fuel use by machines classified as trucks, Challenger tractors and light vehicles could not be assessed.</b> Together they were issued 18,700 L in the period: trucks 11,100 L, Challenger tractors 3,900 L and light vehicles 3,700 L. Challenger tractors and light vehicles have no standard burn rate on record.');
    // no rate counts (a report made before them): no reason
    expect(pointOf(doc([g('Trucks', 20, 0, 11100), g('Light vehicles', 9, 0, 3700)])))
      .toBe('<b>Fuel use by machines classified as trucks and light vehicles could not be assessed.</b> Together they were issued 14,800 L in the period: trucks 11,100 L and light vehicles 3,700 L.');
    // the Challengers alone, as December's report has them (user, 28 Dec 2026: "tractors classified as Challenger")
    expect(pointOf(doc([g('Challenger tractors', 11, 0, 12537, 0), g('Other tractors', 37, 19, 9000, 30)])))
      .toBe('<b>Fuel use by tractors classified as Challenger could not be assessed, as they have no standard burn rate on record.</b> They were issued 12,537 L in the period.');
    expect(pointOf(doc([g('Challenger tractors', 11, 0, 12537, 4)])))
      .toBe('<b>Fuel use by tractors classified as Challenger could not be assessed.</b> They were issued 12,537 L in the period.');
    // the actions box is held back for now (29 Dec 2026)
    expect(html).not.toContain('<b class="h">Recommended actions</b>');
    expect(html).not.toMatch(/Decisions requested/);
  });
});

describe('Section 1’s department chart', () => {
  it('sets each department’s actual burn, as the probes measured it on the planned shifts, beside its requested and issued litres', () => {
    // user, 4 Dec 2026: "on the fuel by department remove the Expected burn and add the actual burn computed"
    const line = (id, day, dept, machine = 'EX-18') => ({ ...FUEL.lines[0], lineId: id, day, department: dept, machine, needLitres: 999 });
    const shift = (lineId, day, machine, start, consumedL) => ({ lineId, machine, day, windowStart: `${day}T${start}:00Z`, windowEnd: `${day}T23:00:00Z`, hours: 6, consumedL });
    const rep = report({
      fuel: { ...FUEL, lines: [
        line('e1', '2026-11-15', 'LAND DEV'), line('e2', '2026-11-16', 'Land Dev'),
        line('e2b', '2026-11-16', 'LAND DEV'), // a second line on the same machine and window: counted once
        line('e3', '2026-11-14', 'LAND DEV'), // before the first pump record: not beside the issued litres
        line('e4', '2026-11-17', 'LAND DEV', 'DZ-02'), // no probe reading
        line('e5', '2026-11-17', 'LOGISTICS', 'DZ-02'),
        { ...line('e6', '2026-11-18', 'LOGISTICS'), planStatus: 'SUBMITTED' }, // not approved
      ] },
      kept: { shifts: [
        shift('e1', '2026-11-15', 'EX-18', '05:00', 160), shift('e2', '2026-11-16', 'EX-18', '05:00', 40.5), shift('e2b', '2026-11-16', 'EX 18', '05:00', 40.5),
        shift('e3', '2026-11-14', 'EX-18', '05:00', 999), shift('e4', '2026-11-17', 'DZ-02', '05:00', null),
        shift('e5', '2026-11-17', 'DZ-02', '14:00', 75), shift('e6', '2026-11-18', 'EX-18', '05:00', 999),
      ] },
    });
    const at = (k) => rep.fuel.byDept.find((d) => d.key === k)?.burnedL;
    expect([at('LAND DEV'), at('LOGISTICS')]).toEqual([200.5, 75]);
    expect(rep.fuel.burned).toEqual({ litres: 275.5, shifts: 3, unmeasured: 1, from: '2026-11-15', refreshed: [] });
    // lines with no window are each their own shift, not one per machine (28 Dec 2026)
    const open = (id) => ({ lineId: id, machine: 'DZ-02', day: '2026-11-17', windowStart: null, windowEnd: null, hours: null, consumedL: null });
    const rep2 = report({
      fuel: { ...FUEL, lines: [line('w1', '2026-11-17', 'LOGISTICS', 'DZ-02'), line('w2', '2026-11-17', 'LOGISTICS', 'DZ-02')] },
      kept: { shifts: [open('w1'), open('w2')] },
    });
    expect(rep2.fuel.burned.unmeasured).toBe(2);
    expect(rep.fuel.byDept.some((d) => 'expectedL' in d)).toBe(false);
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(html).toContain('Fuel by department: used, requested and issued');
    // the bars lying down: what the tank sensors measured, the requested, and the issued on requests, so they compare
    // what the % compares (user, 29 Dec 2026)
    for (const t of ['Fuel used \\(tank sensors\\)', 'Requested', 'Issued on requests']) expect(html).toMatch(new RegExp(`>${t}</`));
    expect(html).not.toMatch(/Expected burn|rated consumption/);
    expect(html).not.toMatch(/Issued, all fills|Issued against those requests|litres on the request\)/);
    // the note in plain words (user, 3 Dec 2026: the first one was "very confusing")
    expect(html).toContain('<div class="sub">Fuel used is the fuel the tank sensors measured on planned shifts. Requested and issued are requests with a known quantity only; the percentage compares the fuel issued on them with the quantity requested.</div>');
    // and no note under the table (user, 3 Dec 2026: the Others list and the judged source taken out)
    expect(html).not.toMatch(/Others: |Checked and above standard:/);
  });
});

describe('a shift’s fuel used with its fills as the pumps record them now', () => {
  // GR-04, 2 Dec 2026: its 12:15 fill kept at 10,010 L when the shift settled, corrected in FactorySuite to 100 L
  // (user, 28 Dec 2026: Roads' Fuel used read above its issued)
  const k = (machine, start, end, issuedL, consumedL, lineId = `${machine}${start}`) => ({ lineId, machine, day: start.slice(0, 10), windowStart: start, windowEnd: end, hours: 5, issuedL, consumedL });
  const f = (machine, startedAt, litres) => ({ id: `${machine}${startedAt}`, machine, day: startedAt.slice(0, 10), startedAt, litres });
  it('takes a corrected fill at its corrected litres', () => {
    const out = refreshedUse([k('GR-04', '2026-12-02T03:00:00.000Z', '2026-12-02T11:00:00.000Z', 10010, 9934.1)],
      [f('GR-04', '2026-12-02T12:15:19.484', 100)], '2026-12-01', '2026-12-31');
    expect([...out]).toEqual([['GR04|2026-12-02T03:00:00.000Z|2026-12-02T11:00:00.000Z', 24.1]]);
  });
  it('places a fill after the window in the day’s last started window, and leaves an unchanged shift out', () => {
    // 15:00 EAT, after the 06:00–14:00 window: the day's last started, as the server places it
    expect(refreshedUse([k('GR-04', '2026-12-02T03:00:00.000Z', '2026-12-02T11:00:00.000Z', 100, 50)],
      [f('GR-04', '2026-12-02T15:00:00', 100)], '2026-12-01', '2026-12-31').size).toBe(0);
  });
  it('leaves a window that overlaps another, or a day with a fill of no start time, as kept', () => {
    // MTR-12, 21–22 Dec 2026: the 22nd's window starts at the 21st's start
    const over = [k('MTR-12', '2026-12-21T12:00:00.000Z', '2026-12-22T12:00:00.000Z', 19, 28.7), k('MTR-12', '2026-12-21T12:00:00.000Z', '2026-12-23T00:00:00.000Z', 67, 80.2)];
    expect(refreshedUse(over, [f('MTR-12', '2026-12-22T10:00:00', 48)], '2026-12-01', '2026-12-31').size).toBe(0);
    expect(refreshedUse([k('GR-04', '2026-12-02T03:00:00.000Z', '2026-12-02T11:00:00.000Z', 10010, 9934.1)],
      [f('GR-04', '2026-12-02T12:15:19', 100), { ...f('GR-04', '2026-12-02T13:00:00', 5), startedAt: null }], '2026-12-01', '2026-12-31').size).toBe(0);
  });
  it('leaves out of a shift’s fuel used what went in after its end reading, as the server does (CTR-03, 31 Dec 2026)', () => {
    const kept = (fuellings) => ({ ...k('CTR-03', '2026-12-01T03:00:00.000Z', '2026-12-01T11:00:00.000Z', 400, 116.1), fuellings });
    const late = { ...f('CTR-03', '2026-12-01T15:05:00', 400), id: 'a' };
    const run = (fuellings, fills) => [...refreshedUse([kept(fuellings)], fills, '2026-12-01', '2026-12-31').values()];
    // unchanged, or corrected: still no part of it
    expect(run([{ issueId: 'a', litres: 400, counted: false }], [late])).toEqual([]);
    expect(run([{ issueId: 'a', litres: 400, counted: false }], [{ ...late, litres: 100 }])).toEqual([]);
    // a fill keyed in since counts when it went in during the shift, and not after it
    const during = { ...f('CTR-03', '2026-12-01T10:00:00', 50), id: 'b' };
    expect(run([{ issueId: 'a', litres: 400, counted: false }], [late, during])).toEqual([166.1]);
    expect(run([{ issueId: 'a', litres: 400, counted: false }], [late, { ...during, startedAt: '2026-12-01T16:00:00' }])).toEqual([]);
    // a shift kept before the marks counted every fill
    expect(run([{ issueId: 'a', litres: 400 }], [{ ...late, litres: 390 }])).toEqual([106.1]);
  });
  it('counts the corrected litres in the department’s Fuel used', () => {
    const line = { ...FUEL.lines[0], lineId: 'g1', day: '2026-11-16', department: 'ROADS', machine: 'GR-04' };
    const rep = report({
      fuel: { ...FUEL, lines: [line] },
      kept: { shifts: [k('GR-04', '2026-11-16T03:00:00.000Z', '2026-11-16T11:00:00.000Z', 10010, 9934.1, 'g1')] },
      ops: { ...OPS, fills: [...OPS.fills, fill({ id: 'g', machine: 'GR-04', department: 'ROADS', day: '2026-11-16', litres: 100, startedAt: '2026-11-16T12:15:19' })] },
    });
    expect(rep.fuel.byDept.find((d) => d.key === 'ROADS')?.burnedL).toBe(24.1);
    expect(rep.fuel.burned.refreshed).toEqual([{ machine: 'GR-04', day: '2026-11-16', keptL: 9934.1, usedL: 24.1 }]);
  });
  it('counts the shifts with both tank readings once per machine and window, the cumulative chart’s 1,738', () => {
    const rep = report({
      kept: { shifts: [
        k('GR-04', '2026-11-16T03:00:00.000Z', '2026-11-16T11:00:00.000Z', 10010, 50, 'a'),
        k('GR-04', '2026-11-16T03:00:00.000Z', '2026-11-16T11:00:00.000Z', 10010, 50, 'b'),
        k('GR-04', '2026-11-17T03:00:00.000Z', '2026-11-17T11:00:00.000Z', 10010, null, 'c'),
        { ...k('EX-01', '2026-11-16T03:00:00.000Z', '2026-11-16T11:00:00.000Z', 0, 20, 'd'), windowStart: null, windowEnd: null },
      ] },
    });
    expect(rep.standard.measuredShifts).toBe(2);
  });
});

describe('Section 1’s opening', () => {
  /** The department table's cells, header and total row included, as printed. */
  const deptRows = (html) => {
    const at = html.indexOf('<h2>Fuel by department</h2>');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    return [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').trim()));
  };

  /** Section 1's cards as printed: each card's words, the opening line, the notes (user, 29 Dec 2026). */
  const s1 = (html) => {
    const at = html.indexOf('<h1>Fuel control: requested, issued and checked against standard</h1>');
    const part = html.slice(at, html.indexOf('<h2>Fuel by department</h2>', at));
    const cards = part.slice(part.indexOf('<div class="cards">'), part.indexOf('<h2>'));
    return {
      lede: /<p class="lede">([^<]*)<\/p>/.exec(part)?.[1] ?? null,
      cards: cards.split(/<div class="card(?: card-w)?">/).slice(1).map((c) => c.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()),
      notes: [...part.matchAll(/<div class="notes">([\s\S]*?)<\/div>/g)].flatMap((m) => [...m[1].matchAll(/<p>([\s\S]*?)<\/p>/g)].map((p) => p[1].replace(/<[^>]+>/g, ''))),
    };
  };

  it('says what the requests came to, in parts that add up (user, 2 Dec 2026: "the numbers here are not adding up")', () => {
    const fills = [
      fill({ id: 'a', litres: 200.4, request: { litres: 250, fullTank: false } }),
      fill({ id: 'b', litres: 100.4, request: { litres: 150, fullTank: false } }),
      fill({ id: 'c', litres: 300.4, request: { litres: null, fullTank: true } }),
      fill({ id: 'd', litres: 50.4, request: null }),
    ];
    const rep = report({ ops: { ...OPS, fills } });
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // the opening as three cards (user, 29 Dec 2026): 301 + 300 = 601 against requests, and 50 without; 651 in all
    expect(s1(html)).toEqual({
      lede: 'Pump records in the month start on 15 Nov.',
      cards: [
        'Requested against issued, where the quantity is known Requested 400 L Issued 301 L Issued 25% below the quantity requested.',
        'Issued against fuel requests 601 L Quantity known 301 L Full tank, size not recorded 300 L',
        'Issued without a request 50 L 1 fill',
      ],
      notes: [
        'Every department drew less than it requested. Across the site, 25% less fuel was issued than requested.',
        // a department under 1,000 L issued is not charted, so no department's gap is named; the coverage and
        // full-tank notes are hidden for now (user, 29 Dec 2026)
      ],
    });
  });

  it('names the largest gap and the department whose fuel cannot be compared, the bars lying down beside the notes', () => {
    const fills = [
      fill({ id: 'i1', department: 'IRRIGATION', litres: 1500, request: { litres: 3000, fullTank: false } }),
      fill({ id: 'f1', department: 'FES', machine: 'FES 731', litres: 2000, request: { litres: null, fullTank: true } }),
      fill({ id: 'f2', department: 'FES', litres: 500, request: { litres: 600, fullTank: false } }),
    ];
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // 2,000 of 3,600 requested issued: 44% less; Irrigation 1,500 of 3,000 (−50%); FES 500 of its 2,500 compared
    expect(s1(html).notes).toEqual([
      'Every department drew less than it requested. Across the site, 44% less fuel was issued than requested.',
      'Irrigation has the largest gap. It requested 3,000 L and was issued 1,500 L (−50%). Its requests are set well above what it draws.',
      'Most of FES’s fuel cannot be compared. Of the 2,500 L it was issued, only 500 L was on requests with a known quantity; the rest was on full-tank requests for machines with no recorded tank size.',
    ]);
    // the chart's rows, largest request first, each with its %
    const chart = html.slice(html.indexOf('<div class="s1-grid">'), html.indexOf('<div class="notes">'));
    expect([...chart.matchAll(/font-size="12.5">([^<]*)<\/text>/g)].map((m) => m[1])).toEqual(['Irrigation', 'FES']);
    expect([...chart.matchAll(/font-weight="700"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1])).toEqual(['−50%', '−17%']);
    // the table on a page of its own
    expect(html).toMatch(/<div class="src" data-sec="s1" data-kind="table" data-kwn="0" data-brk="1"[^>]*><div class="pre"><h2>Fuel by department<\/h2>/);
  });

  it('rounds the department rows together, so each litre column adds up to its total (user, 3 Dec 2026: "not adding up to 88589")', () => {
    const fills = ['IRRIGATION', 'ROADS', 'CIVIL'].map((department, i) => fill({ id: `f${i}`, department, litres: 1000.4, request: { litres: 1200.4, fullTank: false } }));
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // 1,000.4 L each rounds to 1,000, three of them to 3,000, but the total is 3,001: the largest remainder takes the litre
    expect(deptRows(html).map((r) => r.slice(0, 9))).toEqual([
      // in the order the reader follows the fuel (feedback, 30 Dec 2026); issued with no requested quantity next to
      // issued against one, the two adding up to Total issued (user, 30 Dec 2026)
      ['Department', 'Machines', 'Fills', 'Fuel requested (L)', 'Issued against requested quantity (L)', 'Issued with no requested quantity (L)', 'Total issued (L)', 'Used (L)', 'Issued vs requested'],
      ['Irrigation', '1', '1', '1,201', '1,001', '–', '1,001', '–', '−17%'],
      ['Roads', '1', '1', '1,200', '1,000', '–', '1,000', '–', '−17%'],
      ['Civil', '1', '1', '1,200', '1,000', '–', '1,000', '–', '−17%'],
      ['Total', '3', '3', '3,601', '3,001', '0', '3,001', '0', '−17%'],
    ]);
    // Machines adds up its rows (one machine fuelled for three departments), and the note says how many in all
    expect(html).toContain('In Machines, a machine fuelled for more than one department is counted under each, so the column adds to 3; 1 machine was fuelled in all.</div>');
    expect(html).not.toContain('Fuel checked<br>against standard');
    // Variance left out for now (user, 30 Dec 2026)
    expect(deptRows(html)[0].at(-1)).toBe('Issued vs requested');
    expect(html).not.toContain('Variance (L)');
  });

  it('names the departments the left-out litres belong to, largest first; fuel with no department and no request says so (user, 29 Dec 2026)', () => {
    const fills = [
      fill({ id: 'a', department: 'ROADS', litres: 800, request: { litres: 1000, fullTank: false } }),
      fill({ id: 'b', department: 'ROADS', litres: 300, request: { litres: null, fullTank: true } }),
      fill({ id: 'c', department: 'CIVIL', litres: 500, request: { litres: null, fullTank: true } }),
      fill({ id: 'd', department: '', litres: 100, request: null }),
    ];
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(html).toContain('Issued with no requested quantity covers 800 L issued on full-tank requests where the tank capacity is unknown (Civil 500 L, Roads 300 L), and 100 L from one fill without a request, none of them with a department.');
  });

  it('leaves a full tank of unknown size and a fill with no request out of the %, worked from the printed columns (user, 3 Dec 2026: "the % does not add up"; 18 Dec 2026)', () => {
    const fills = [
      fill({ id: 'a', department: 'ROADS', litres: 800, request: { litres: 1000, fullTank: false } }),
      // a full tank on a machine with no known tank size asked for no amount: not compared
      fill({ id: 'b', department: 'ROADS', machine: 'FES 731', litres: 700, request: { litres: null, fullTank: true } }),
      // a fill with no request: not compared
      fill({ id: 'c', department: 'ROADS', litres: 100, request: null }),
    ];
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const rows = deptRows(html);
    expect(rows[0]).not.toContain('Issued on them (L)');
    expect(rows[0]).not.toContain('No litres asked (L)');
    // 800 ÷ 1,000 − 1 = −20%: Issued against requests over Requested as printed, the opening's 80%
    expect(rows.slice(1).map((r) => r.slice(0, 9))).toEqual([
      ['Roads', '2', '3', '1,000', '800', '800', '1,600', '–', '−20%'],
      ['Total', '2', '3', '1,000', '800', '800', '1,600', '0', '−20%'],
    ]);
    // the note in the user's words (user, 18 Dec 2026), its figures from the month
    expect(html).toContain('<b>Note:</b> Issued vs requested compares the amount of fuel given to the amount requested. Issued with no requested quantity covers 700 L issued on full-tank requests where the tank capacity is unknown (Roads 700 L), and 100 L from one fill without a request (Roads 100 L).</div>');
    expect(s1(html).cards).toEqual([
      'Requested against issued, where the quantity is known Requested 1,000 L Issued 800 L Issued 20% below the quantity requested.',
      'Issued against fuel requests 1,500 L Quantity known 800 L Full tank, size not recorded 700 L',
      'Issued without a request 100 L 1 fill',
    ]);
  });
});

/** Section 1's cards' words as printed (user, 29 Dec 2026: the opening as cards). */
const s1Cards = (html) => {
  const at = html.indexOf('<h1>Fuel control: requested, issued and checked against standard</h1>');
  const cards = html.slice(html.indexOf('<div class="cards">', at), html.indexOf('<h2>', at));
  return cards.split(/<div class="card(?: card-w)?">/).slice(1).map((c) => c.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
};

describe('full-tank requests at the tank’s size (user, 3 Dec 2026: "we can pick the tank capacity from wialon")', () => {
  const fills = [
    fill({ id: 'a', litres: 200, request: { litres: 250, fullTank: false } }),
    // the register's tank first
    fill({ id: 'b', litres: 300, request: { litres: null, fullTank: true } }),
    // no register size: the Wialon unit's, by the unit's name
    fill({ id: 'c', machine: 'DB-02', department: 'LOGISTICS', litres: 350, request: { litres: null, fullTank: true } }),
    // neither known: not requested, told apart
    fill({ id: 'd', machine: 'FES 731', department: 'FES', litres: 400, request: { litres: null, fullTank: true } }),
  ];
  const vehicles = [{ ...VEHICLES[0], tankCapacityL: 999 }, { ...VEHICLES[1], tankCapacityL: 500 }];
  const rep = report({ vehicles, ops: { ...OPS, fills }, fuel: { ...FUEL, machines: [{ reference: 'EX-18', vehicleId: 'v1', tankLitres: 450 }] } });

  it('counts a full tank as the tank’s size: the register’s, else Wialon’s, else not as requested', () => {
    expect(rep.fuel.requested).toMatchObject({ reqL: 1200, reqIssuedL: 850, reqFills: 3, tankL: 950, tankFills: 2, fullTankL: 400, fullTankFills: 1 });
  });

  it('says which requests were taken at the tank’s size, and which full tanks were not compared', () => {
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // 850 L on requests of known quantity, the full tanks at the tank's size among them; FES's 400 L apart
    expect(s1Cards(html)).toEqual([
      'Requested against issued, where the quantity is known Requested 1,200 L Issued 850 L Issued 29% below the quantity requested.',
      'Issued against fuel requests 1,250 L Quantity known 850 L Full tank, size not recorded 400 L',
      'Issued without a request 0 L 0 fills',
    ]);
    expect(html).not.toContain('Full tank, size unknown (L)');
  });

  it('counts a full tank FactorySuite gave the tank’s size among those taken at the tank’s size', () => {
    const own = report({ ops: { ...OPS, fills: [
      fill({ id: 'a', litres: 200, request: { litres: 250, fullTank: false } }),
      fill({ id: 'b', litres: 60, request: { litres: 320, fullTank: true } }),
    ] } });
    expect(own.fuel.requested).toMatchObject({ reqL: 570, reqIssuedL: 260, reqFills: 2, tankL: 320, tankFills: 1, fullTankFills: 0 });
    const html = printed(opsReportHtml(own, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(s1Cards(html)[0]).toBe('Requested against issued, where the quantity is known Requested 570 L Issued 260 L Issued 54% below the quantity requested.');
  });
});

describe('Section 2’s fuel point table', () => {
  const docOf = (fills) => printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
  const pointRows = (html) => {
    const at = html.indexOf('<h2>Fills and flags by fuel point');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    return [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
  };
  // what stands out under the table, a point each, read as one run of text
  const says = (html) => { const at = html.indexOf('<h2>Fills and flags by fuel point'); const m = /<ul class="says">([\s\S]*?)<\/ul>/.exec(html.slice(at)); return m ? [...m[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => x[1].replace(/<[^>]+>/g, '')).join(' ') : undefined; };
  const pt = (id, dispenser, x = {}) => fill({ id, dispenser, machine: `M-${id}`, ...x });
  // DT-03 flags 9 fills of 10; DB-03 gives out the most and flags 1 of 13; two fills go past the tank's room, one with
  // no rise on its probe; EX-07 draws at two points, 9 hours apart
  const month = [
    ...Array.from({ length: 10 }, (_, i) => pt(`t${i}`, 'DT03', i < 9 ? { flags: ['Sensor mismatch'], sensorCheck: 'MISMATCH' } : {})),
    ...Array.from({ length: 12 }, (_, i) => pt(`b${i}`, 'DB-03', { litres: 150, ...(i === 0 ? { flags: ['Bowser meter gap'] } : {}), ...(i < 4 ? { startedAt: '2026-11-16T19:30:00' } : {}) })),
    pt('r1', 'Logisitics 1 pump', { machine: 'MTR-10', litres: 300, sensorRoomL: 7.8, sensorRiseL: -1.7 }),
    pt('r2', 'Logisitics 1 pump', { machine: 'WL-07', litres: 120, sensorRoomL: 100, sensorRiseL: 118 }),
    pt('e1', 'DB-03', { machine: 'EX-07', startedAt: '2026-11-17T07:00:00' }),
    pt('e2', 'Logisitics 1 pump', { machine: 'EX 07', startedAt: '2026-11-17T16:00:00' }),
  ];

  it('floors the total litres and allocates remainders so the rows and chart add up to All', () => {
    const html = docOf([pt('a', 'DB-02', { litres: 100.9 }), pt('b', 'DB-03', { litres: 200.9 })]);
    // The total is 301.8 L, floored to 301; the remainder goes to the first point with the largest fraction.
    expect(pointRows(html).map((r) => [r[0], r[3]])).toEqual([['Fuel point', 'Litres'], ['DB-03', '201'], ['DB-02', '100'], ['All fuel points', '301']]);
    expect(html).toContain('100 L · 1 fill · 1 machine');
  });

  it('works the figures the note needs: the closest refill, machines at more than one point, fills past the room with no rise', () => {
    const rep = report({ ops: { ...OPS, fills: month } });
    expect(rep.points.refill6h).toBe(0);
    expect(rep.points.closestRefill).toEqual({ machine: 'EX 07', hours: 9 });
    expect(rep.points.multiPoint).toBe(1);
    expect(rep.points.overRoom).toMatchObject({ fills: 2, of: 26, excessL: 312.2, noRise: [{ machine: 'MTR-10', litres: 300, roomL: 7.8, riseL: -1.7 }] });
    // "EX-07" and "EX 07" are one machine: 3 hours apart is a refill within 6 hours
    const twice = [pt('q1', 'DB-03', { machine: 'EX-07', startedAt: '2026-11-17T07:00:00' }), pt('q2', 'DB-03', { machine: 'EX 07', startedAt: '2026-11-17T10:00:00' })];
    expect(report({ ops: { ...OPS, fills: twice } }).points.refills6h).toEqual([{ machine: 'EX 07', hours: 3 }]);
    // the refill point is gone from the page (user, 30 Dec 2026)
    expect(says(docOf(twice))).not.toMatch(/within 6 hours|refuelled/);
  });

  it('says what the table shows, then what its harder columns mean (user, 3 Dec 2026, of the old note: "it does not make sense or give insight")', () => {
    const html = docOf(month);
    // a short point each, its lead in bold (user, 30 Dec 2026: "natural and self explanatory")
    expect(says(html)).toBe('DT-03 recorded the highest share of flagged fills: 9 of 10 (90%), all where the tank sensor reading did not match the quantity issued. DB-03 recorded the lowest, at 8%.'
      + ' 2 fills exceeded the available tank capacity, by 312 L in total.'
      + ' On one of these the tank sensor showed no rise in level, which points to either a sensor fault or fuel not reaching the tank: MTR-10 (300 L).'
      + ' 4 fills (15%) took place during night hours (18:00–06:00), all at DB-03.');
    expect(html).not.toContain('Caution: fuel point data');
    expect(html).not.toContain('All counts each machine once.');
    expect(html).not.toContain('the dispenser’s own meter');
    expect(html).not.toContain('where the probe gave it');
  });
});

describe('Section 3 against FactorySuite (user, 3 Dec 2026: "lets validate this data across factorysuite")', () => {
  const V = [
    ...VEHICLES,
    ...['DZ 01', 'DZ 02', 'DZ 03'].map((p, i) => ({ id: `MUFINDI: ${p}`, name: `MUFINDI: ${p}`, vehicleId: `v${i + 3}`, regPlate: p, vehicleType: 'TRUCK' })),
  ];
  const line = (lineId, machine, day, plannedHours) => ({ ...FUEL.lines[0], lineId, machine, day, plannedHours });
  const shift = (lineId, machine, day, start, end, hours) => ({ lineId, machine, day, windowStart: start, windowEnd: end, hours, consumedL: null });
  const lines = [
    FUEL.lines[0], // EX-18 ran 6 h of its 8 h window
    line('l3', 'EX-18', '2026-11-15', 2), // shares l1's window
    line('l4', 'EX-18', '2026-11-17', 8), // the tracker sent nothing
    line('l5', 'EX-18', '2026-11-18', 8), // no window kept
    line('d1', 'DZ-01', '2026-11-15', 120), // not used: no fuel, half an hour on the tracker
    line('d2', 'DZ-02', '2026-11-15', 120), // drew 600 L while its tracker logged nothing
    line('d3', 'DZ-03', '2026-11-16', 120), // planned after FactorySuite marked it down
    line('c1', 'CTR-05', '2026-11-15', 30), line('h1', 'CH-01', '2026-11-15', 600), line('v9', 'LMV-01', '2026-11-15', 20), // no tracker
  ];
  const kept = { shifts: [
    KEPT.shifts[0],
    shift('l3', 'EX-18', '2026-11-15', '2026-11-15T05:00:00Z', '2026-11-15T13:00:00Z', 6),
    shift('l4', 'EX-18', '2026-11-17', '2026-11-17T05:00:00Z', '2026-11-17T13:00:00Z', null),
    ...['d1', 'd2'].map((id, i) => shift(id, `DZ-0${i + 1}`, '2026-11-15', '2026-11-15T00:00:00Z', '2026-11-20T00:00:00Z', 0)),
    shift('d3', 'DZ-03', '2026-11-16', '2026-11-16T00:00:00Z', '2026-11-21T00:00:00Z', 0),
  ] };
  const bulldozer = (reference, x = {}) => ({ reference, category: 'Bull Dozer', basis: 'HOUR', rate: 50, status: 'AVAILABLE', downSince: null, downReason: null, ...x });
  const rep = () => report({
    vehicles: V, units: monthUnits(V).units,
    usage: new Map([['v1', { days: { '2026-11-15': { km: 3, engineOnMin: 400, idleMin: 30, readings: 50 } } }],
      ['v3', { days: { '2026-11-15': { km: 0, engineOnMin: 30, idleMin: 0, readings: 9 } } }], ['v4', { days: { '2026-11-15': { km: 0, engineOnMin: 0, idleMin: 0, readings: 9 } } }],
      ['v5', { days: { '2026-11-16': { km: 0, engineOnMin: 0, idleMin: 0, readings: 9 } } }]]),
    fuel: { ...FUEL, lines, machines: [...FUEL.machines, { reference: 'DZ-01', vehicleId: 'v3' }, { reference: 'DZ-02', vehicleId: 'v4' }, { reference: 'DZ-03', vehicleId: 'v5' }] },
    kept,
    ops: { ...OPS, fills: [...OPS.fills, fill({ id: 'z1', machine: 'DZ-02', litres: 600 })],
      register: [...OPS.register, bulldozer('DZ-01'), bulldozer('DZ-02'), bulldozer('DZ-03', { status: 'BROKEN_DOWN', downSince: '2026-11-10', downReason: 'Engine problem' }),
        { reference: 'CTR-05', category: 'CASE PUMA', basis: 'HOUR', rate: 45 }, { reference: 'CH-01', category: 'CHALLENGER', basis: 'HOUR', rate: 40 }, { reference: 'LMV-01', category: 'LMV', basis: 'KM_PER_LITRE', rate: 8 }] },
  });
  const html = () => printed(opsReportHtml(rep(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true }).html);

  it('says under the type table where the planned hours its columns do not place went', () => {
    const w = rep().work;
    expect([w.plannedH, w.untrackedH, w.trackedH, w.silentH, w.openH, w.sharedH]).toEqual([1036, 650, 368, 8, 8, 2]);
    expect(html()).toContain('<div class="note">Planned h is 18 h more than No tracker h and Tracked h together: 8 h on 1 shift when the tracker sent no engine hours,'
      + ' 8 h on 1 shift with no shift window and 2 h on plan lines that share a window with another line (Tracked h counts each window once).</div>');
  });

  it('names every untracked type, so the hours add up to the total', () => {
    expect(html()).toContain('650 planned hours are on machines with no tracker (Challenger tractors 600 h, and 50 h on CASE tractors and light vehicles), so neither their hours nor their fuel can be checked.');
  });

  it('prints no standard or actual L/h per type, only vs std (user, 4 Dec 2026: "Remove them too", after the summary’s CASE 43 L/h)', () => {
    const h = html();
    expect(h).toMatch(/<th[^>]*>Run %<\/th><th[^>]*>vs std<\/th><th[^>]*>Above std \(L\)<\/th><\/tr>/);
    expect(h).not.toMatch(/Std L\/h|Actual L\/h|Standard and actual L\/h/);
    expect(h).toContain('The vs std column compares litres burned on the checked shifts with the standard, each machine’s register rate × its engine hours; above std as in Section 1.');
  });

  it('says which of the least-run machines were not used, which stayed on the plans while down, and which tracker to check', () => {
    const dz = rep().groups.find((g) => g.group === 'Bulldozers');
    expect(dz).toMatchObject({ machinesPlanned: 3, idle: { machines: 1, plannedH: 120, names: ['DZ-01'] },
      downPlanned: [{ machine: 'DZ-03', since: '2026-11-10', plannedH: 120 }], trackerGap: [{ machine: 'DZ-02', litres: 600 }] });
    expect(html()).toContain('Bulldozers ran least. One of the 3 bulldozers drew no fuel and ran under 2 engine hours: 120 planned hours on machines that were not used.'
      + ' DZ-03 (down since 10 Nov) stayed on the plans for 120 h. DZ-02 drew 600 L while its tracker logged under an hour: that tracker needs checking.'
      + ' Put unused machines to work, or take them off the plans, before adding more.');
    expect(html()).not.toContain('hire or ownership cost');
  });

  it('keeps the general advice when FactorySuite gives no status and the trackers no days', () => {
    const r = rep();
    for (const g of r.groups) Object.assign(g, { idle: { machines: 0, plannedH: 0, names: [] }, downPlanned: [], trackerGap: [] });
    expect(printed(opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true }).html))
      .toContain('Low run shares on bulldozers are hire or ownership cost with no output: check breakdown and standby before adding machines.');
  });
});

describe('Section 4 against FactorySuite (user, 3 Dec 2026: "Make all five Section 4 fixes")', () => {
  // A tractor whose engine-hour counter never moves, a generator that drifts, an idle tractor, a loader the register
  // has down, a crane that drew fuel: each tracked, each with one shift of no counter hours
  const M = [['MTR-10', 'MTR 10', 'v6', 'Mahindra Tractor'], ['DG-09', 'DG 09', 'v7', 'DIESEL GENERATORS'], ['CTR-08', 'CTR 08', 'v8', 'CASE STEIGER'],
    ['WL-01', 'WL 01', 'v9', 'Wheel Loader'], ['HYD-01', 'HYD 01', 'v10', 'Hydra Crane']];
  const V = [...VEHICLES, ...M.map(([, p, vehicleId]) => ({ id: `MUFINDI: ${p}`, name: `MUFINDI: ${p}`, vehicleId, regPlate: p, vehicleType: 'TRUCK' }))];
  const day = (r) => (r === 'WL-01' ? '2026-11-24' : '2026-11-20');
  const lines = [FUEL.lines[0], ...M.map(([r]) => ({ ...FUEL.lines[0], lineId: `x-${r}`, machine: r, day: day(r), plannedHours: 8 }))];
  const km = { 'MTR-10': 56, 'DG-09': 4, 'CTR-08': 0, 'WL-01': 0, 'HYD-01': 0.5 };
  const kept = { shifts: [KEPT.shifts[0], ...M.map(([r]) => ({ lineId: `x-${r}`, machine: r, day: day(r), windowStart: `${day(r)}T03:00:00Z`, windowEnd: `${day(r)}T11:00:00Z`, hours: 0, km: km[r], consumedL: null }))] };
  const register = [...OPS.register, ...M.map(([reference, , , category]) => ({ reference, category, basis: 'HOUR', rate: 10,
    status: reference === 'WL-01' ? 'BROKEN_DOWN' : 'AVAILABLE', downSince: reference === 'WL-01' ? '2026-11-23' : null, downReason: null }))];
  const rep = (ops = {}) => report({
    vehicles: V, units: monthUnits(V).units,
    fuel: { ...FUEL, lines, machines: [...FUEL.machines, ...M.map(([reference, , vehicleId]) => ({ reference, vehicleId }))] },
    kept, ops: { ...OPS, register, fills: [...OPS.fills, fill({ id: 'h1', machine: 'HYD-01', litres: 25 })], ...ops },
  });
  const html = (r) => printed(opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true }).html);

  it('counts a shift as started when a machine that travels to work moved 1 km, whatever its engine-hour counter says', () => {
    const w = rep().work;
    expect([w.states.ran, w.states['not-run']]).toEqual([2, 4]);
    // the generator's 4 km is drift: it works standing still
    expect(w.neverRan.map((m) => m.machine).sort()).toEqual(['CTR-08', 'DG-09', 'HYD-01', 'WL-01']);
    // The line above the department table is gone (user, 30 Dec 2026: "the line above the table we can remove it")
    expect(html(rep())).not.toContain('Ran: the tracker logged');
  });

  it('says beside each never-started machine what the register and the pumps record of it', () => {
    const by = Object.fromEntries(rep().work.neverRan.map((m) => [m.machine, m]));
    expect(by['WL-01']).toMatchObject({ downSince: '2026-11-23', litres: 0 });
    expect(by['HYD-01']).toMatchObject({ downSince: null, litres: 25 });
    const h = html(rep());
    expect(h).toContain('<th class="">Register and pump</th>');
    for (const s of ['Down since 23 Nov', 'Drew 25 L', 'No fuel drawn']) expect(h).toContain(s);
  });

  it('scores every supervisor with 10 tracked shifts or more, and names in one line those it cannot score (user, 30 Dec 2026)', () => {
    const r = rep();
    const sup = (lines, plannedH, ran, notRun, trackedH, runH) => ({ lines, plannedH, ran, notRun, untracked: 0, untrackedH: 0, other: 0, trackedH, runH, machines: 1 });
    r.work.bySupervisor = Object.fromEntries([
      ...Array.from({ length: 18 }, (_, i) => [`Sup ${String(i + 1).padStart(2, '0')}`, sup(12, 100, 10, 2, 100, 10 + i * 4)]),
      ['ALEC KENT', sup(429, 5655.4, 0, 0, 0, 0)], ['tendai ngolima', sup(96, 1992, 0, 0, 0, 0)], ['Few Shifts', sup(9, 80, 5, 4, 80, 40)],
    ]);
    r.work.supervisorDept = { 'ALEC KENT': 'FES', 'tendai ngolima': 'FES', 'Few Shifts': 'Civil' };
    const h = html(r);
    const card = h.slice(h.indexOf('<h2>Supervisor scorecard'));
    // all 18 scorable rows, past the old 16-row limit
    expect(card).toContain('Sup 18');
    expect(card).toContain('Not in the table: 3 supervisors whose machines have no tracker or fewer than 10 tracked shifts, with 534 shifts and 7,727 planned hours: Alec Kent (FES, 5,655 h), Tendai Ngolima (FES, 1,992 h) and Few Shifts (Civil, 80 h).');
  });

  it('says plainly when no field audits or checks were recorded (user, 30 Dec 2026)', () => {
    const r = rep();
    r.field = { ...(r.field ?? {}), audits: 0, checks: 0, auditsTest: 0, checksTest: 0 };
    const h = html(r);
    expect(h).toContain('no field audits or field checks were recorded this month.');
    expect(h).not.toContain('are the only records of the kind');
  });

  it('gives both the fuel drawn and the breakdown of a never-started machine that is down (user, 30 Dec 2026: FT-12)', () => {
    const r = rep();
    r.work.neverRan = r.work.neverRan.map((m) => (m.machine === 'WL-01' ? { ...m, litres: 344 } : m));
    const h = html(r);
    expect(h).toContain('Drew 344 L; down since 23 Nov');
    expect(h).not.toContain('>Down since 23 Nov<');
  });

  it('reads square metres apart from cubic metres, and kilometres as km', () => {
    expect(['m²', 'M²', 'Square Metres', 'm2', 'm³', 'Cubic Meters', 'm3', 'Kilometres', 'Km', 'Mtrs'].map(outputUnit))
      .toEqual(['m²', 'm²', 'm²', 'm²', 'm³', 'm³', 'm³', 'km', 'km', 'm']);
  });

  it('prints every unit a department planned output in', () => {
    const output = [['Km', 2400000], ['m³', 18853], ['Cubic Meters', 7979], ['m²', 4820], ['Square Metres', 200], ['Loads', 1532], ['Mtrs', 600], ['Trips', 171], ['Kilometres', 150]]
      .map(([unit, quantity]) => ({ department: 'ROADS', unit, quantity }));
    expect(html(rep({ output }))).toContain('2,400,150&nbsp;km · 26,832&nbsp;m³ · 5,020&nbsp;m² · 1,532&nbsp;loads · 600&nbsp;m · 171&nbsp;trips');
  });

  it('judges planned quantities line by line: km no machine could cover, a line ten times its activity, a unit used for two things', () => {
    const ol = (department, machine, activity, unit, quantity, plannedHours) => ({ department, day: '2026-11-20', machine, activity, unit, quantity, plannedHours, plannedKm: null });
    const outputLines = [
      ol('ROADS', 'WB-03', 'Spraying Water', 'Km', 80000, 8), ol('ROADS', 'WB-03', 'Spraying Water', 'Km', 80000, 8), ol('ROADS', 'WB-03', 'Spraying Water', 'Km', 800000, 8),
      ol('ROADS', 'T955ENG', 'Transport', 'Kilometres', 150, 8),
      ...['WP-01', 'WP-02', 'WP-03', 'DWP-02', 'DWP NO4'].map((m) => ol('IRRIGATION', m, 'Dewatering', 'L', 5280000, 22)),
      ol('IRRIGATION', 'DWP.No 7', 'Dewatering', 'L', 24000000, 10),
      ...['CTR-02', 'MTR-15', 'WL-06', 'EX-22'].map((m) => ol('IRRIGATION', m, 'PVC Pipe Hauling', 'L', 4, 22)),
    ];
    expect(outputChecks(outputLines)).toEqual([
      { kind: 'distance', dept: 'Roads', activity: 'Spraying Water', unit: 'km', lines: 3, least: 80000, quantity: 960000 },
      { kind: 'line', dept: 'Irrigation', activity: 'Dewatering', unit: 'L', machine: 'DWP.No 7', quantity: 24000000, hours: 10, times: 10 },
      { kind: 'unit', dept: 'Irrigation', unit: 'L', activities: ['PVC Pipe Hauling'], lines: 4, typical: 4, beside: ['Dewatering'] },
    ]);
    const h = html(rep({ outputLines }));
    expect(h).toContain('Some planned quantities need checking at plan entry: 3 Roads “Spraying Water” lines enter 80,000 km or more for one shift (960,000 km in all);'
      + ' DWP.No 7 (Irrigation) enters 24,000,000 L in 10 h, 10 times the rate of the other “Dewatering” lines;'
      + ' and Irrigation enters “L” for “Dewatering” and also on 4 “PVC Pipe Hauling” lines, about 4 a shift.');
    expect(h).not.toContain('not credible as entered');
  });

  it('keeps the department-total reading for a report made before the server sent the lines', () => {
    expect(html(rep({ output: [{ department: 'ROADS', unit: 'Km', quantity: 2400000 }] }))).toContain('Some planned quantities are not credible as entered (Roads: 2,400,000 km), so the units need checking at plan entry.');
  });
});

describe('Section 5 against FactorySuite (user, 3 Dec 2026: "Make all four")', () => {
  const html = (r) => printed(opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true }).html);

  it('renders the 16:00 chart without a note about plans added after the cut-off', () => {
    const onTime = { from: '2026-11-11', to: '2026-11-30', days: 20, departments: [
      { department: 'FACTORY', onTime: 2, late: 13, lateAdded: 8, none: 5 },
      { department: 'LAND DEV', onTime: 5, late: 7, lateAdded: 4, none: 8 },
    ] };
    const r = report({ ops: { ...OPS, onTime } });
    expect([r.plans.lateTotal, r.plans.lateAdded]).toEqual([20, 12]);
    const printedHtml = html(r);
    expect((printedHtml.match(/<h2>Plans sent by the 16:00 cut-off<\/h2>/g) ?? []).length).toBe(1);
    expect(printedHtml).not.toContain('a plan added later was not');
    const chartStart = printedHtml.indexOf('<h2>Plans sent by the 16:00 cut-off</h2>');
    const chartEnd = printedHtml.indexOf('</svg>', chartStart);
    const chart = printedHtml.slice(chartStart, chartEnd + '</svg>'.length);
    expect(chart).toContain('viewBox="0 0 695');
    expect(chart).toContain('font-size="12.5"');
    // a server that does not say has no line
    expect(report().plans.lateAdded).toBeNull();
    expect(html(report())).not.toContain('a plan added later was not');
    expect(html(report())).toContain('A plan left undecided past its day still counts as sent; a plan added after the cut-off makes the day late.');
  });

  it('groups the supervisors with no tracked machine by department, with the kind of machine they run', () => {
    const many = (sup, department, machine, plannedHours) => Array.from({ length: 10 }, (_, i) => ({
      ...FUEL.lines[0], lineId: `${machine}-${i}`, day: `2026-11-${String(11 + i).padStart(2, '0')}`, supervisor: sup, department, machine, plannedHours,
    }));
    const lines = [...FUEL.lines, ...many('ALEC KENT', 'FES', 'FES282', 12), ...many('THOKO', 'FES', 'FES727', 8), ...many('ISSA AMANI', 'FACTORY', 'DG-03', 10)];
    const register = [...OPS.register, { reference: 'FES282', category: 'FES - Massey Ferguson' }, { reference: 'FES727', category: 'FES - Challenger' },
      { reference: 'DG-03', category: 'DIESEL GENERATORS' }];
    const r = report({ fuel: { ...FUEL, lines }, ops: { ...OPS, register } });
    expect(r.work.supervisorGroups['ALEC KENT']).toEqual([['Other tractors', 10]]);
    expect(r.work.supervisorGroups['ISSA AMANI']).toEqual([['Diesel generators', 10]]);
    expect(html(r)).not.toContain('supervisors planned only machines with no tracker');
    expect(html(r)).not.toContain('Finding: supervision');
    expect(html(r)).not.toContain('Breaches by department');
  });

  it('says what supervisors’ sightings show: when, by how many people, where, and how far outside the planned area', () => {
    const sightingRows = [
      { seenAt: '2026-11-17T10:59:19.739', department: 'IRRIGATION', supervisor: 'Sarah Mbago', machine: 'CTR-02', inside: false, metresOutside: 5872 },
      { seenAt: '2026-11-17T11:01:16.035', department: 'IRRIGATION', supervisor: 'Almachius Delisdedith', machine: 'EX-03', inside: null, metresOutside: null },
      { seenAt: '2026-11-17T11:26:26.042', department: 'IRRIGATION', supervisor: 'Jacob Marco', machine: 'EX-30', inside: false, metresOutside: 5875 },
      { seenAt: '2026-11-17T11:29:08.926', department: 'IRRIGATION', supervisor: 'sarah mbago', machine: 'EX-21', inside: false, metresOutside: 5881 },
    ];
    const field = { audits: 127, auditsTest: 127, checks: 50, checksTest: 50, sightings: 4, sightingRows };
    expect(html(report({ ops: { ...OPS, field } }))).not.toContain('Finding: supervision');
    expect(html(report({ ops: { ...OPS, field } }))).not.toContain('Apart from test entries, supervisors’ only field records');
    // no record of any kind
    expect(html(report({ ops: { ...OPS, field: { audits: 0, auditsTest: 0, checks: 0, checksTest: 0, sightings: 0, sightingRows: [] } } })))
      .not.toContain('Finding: supervision');
    // a server that sends only the count keeps the old sentence
    expect(html(report())).not.toContain('Finding: supervision');
  });

  it('says under the breach chart which units it leaves out for having no department', () => {
    const V = [...VEHICLES, { id: 'MUFINDI: LMV 10', name: 'MUFINDI: LMV 10', vehicleId: 'v3', regPlate: 'LMV 10', vehicleType: 'CAR' },
      { id: 'MUFINDI: DZ 13', name: 'MUFINDI: DZ 13', vehicleId: 'v4', regPlate: 'DZ 13', vehicleType: 'TRUCK' }];
    const usage = new Map([
      ['v1', { days: { '2026-11-15': { km: 3, engineOnMin: 400, idleMin: 30, readings: 50 } } }],
      ['v3', { days: { '2026-11-15': { km: 80, engineOnMin: 600, idleMin: 30, readings: 50 } } }],
      ['v4', { days: { '2026-11-15': { km: 1, engineOnMin: 300, idleMin: 30, readings: 50 } } }],
    ]);
    const overspeeds = new Map([['v3', ['08', '09', '10'].map((h) => ({ startedAt: `2026-11-15T${h}:00:00Z` }))]]);
    const r = report({ vehicles: V, units: monthUnits(V).units, usage, overspeeds });
    expect(r.breaches.noDeptGroups).toEqual([{ group: 'Light vehicles', units: 1, total: 3 }, { group: 'Bulldozers', units: 1, total: 0 }]);
    expect(html(r)).not.toContain('Breaches by department');
    expect(html(r)).not.toContain('have no department this month');
  });
});

describe('policy breaches', () => {
  it('does not count eyes-closing alarms as breaches, and names them among the alarms not counted (user, 4 Dec 2026)', () => {
    const t = at('2026-11-20T10:00:00');
    const alarm = (code, label) => ({ vehicleId: 'v2', code, label, occurredMs: t });
    const rep = report({ cam: { cameras: 1, reach: at('2026-11-18T00:00:00'),
      alarms: [alarm(125, 'No seat belt'), alarm(116, 'Phone call'), alarm(121, 'Eyes closing'), alarm(121, 'Eyes closing'), alarm(4, 'Lane departure')] } });
    expect([rep.breaches.total, rep.breaches.high, rep.breaches.eyesClosing]).toEqual([2, 2, 2]);
    expect(rep.breaches.byType.map(([typ]) => typ).sort()).toEqual(['No seat belt', 'Phone use']);
    expect(rep.breaches.notCounted).toEqual([['Lane departure', 1]]);
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true }).html;
    expect(html).toContain('lane-departure and collision warnings (1) and eyes-closing alarms (2) are not counted.');
    expect(html).toContain('2 were high-severity (no seatbelt, phone use)');
    expect(html).toContain('High severity: seatbelt, phone.');
    expect(html).not.toMatch(/>Eyes closing<|eyes closing [0-9]/);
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

describe('landscape pages (operator, 28 Dec 2026: an option to have the report in landscape)', () => {
  const make = (landscape) => opsReportHtml(report(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, landscape });
  const widths = (html) => [...printed(html).matchAll(/<svg viewBox="0 0 (\d+) \d+" width="100%"/g)].map((m) => Number(m[1]));

  it('sets A4 landscape pages, 271 mm of body, and a shorter cover band', () => {
    const { html } = make(true);
    expect(html).toContain('@page { size: A4 landscape; margin: 0 }');
    expect(html).toContain('.page { width: 297mm; height: 210mm }');
    expect(html).toContain('#flow, #flow .src { width: 271mm }');
  });

  it('keeps the cover to the title alone, in both orientations: its cards and map open page 2 (user, 28 Dec 2026)', () => {
    for (const landscape of [false, true]) {
      const { html } = make(landscape);
      const start = html.indexOf('<section class="page cover">');
      const cover = html.slice(start, html.indexOf('</section>', start));
      expect(cover).toContain('MONTHLY FLEET REPORT');
      // dark to every edge, its footer too
      expect(html).toContain('.page.cover { background: #212121 }');
      expect(cover).not.toContain('class="cards"');
      expect(cover).not.toContain('Fuel mapped by location');
      const flow = html.slice(html.indexOf('<div id="flow">'));
      expect(/^<div id="flow"><div class="src" data-sec="loc" data-kind="html" data-kwn="0" data-brk="1"[^>]*><div class="cards">/.test(flow)).toBe(true);
      expect(flow).toContain('Fuel mapped by location');
    }
  });

  it('draws every chart and the map to the landscape body, so the type stays true to size', () => {
    const w = widths(make(true).html);
    expect(w.length).toBeGreaterThan(2);
    // Section 1's chart to its column beside the notes (user, 29 Dec 2026), the rest to the body
    // and Section 2's charts to their half of the page (user, 30 Dec 2026)
    expect(w.every((x) => x === 1024 || x === 609 || x === 499)).toBe(true);
    expect(w).toContain(609);
  });

  it('leaves portrait without the landscape rules, charts and the map at 695', () => {
    const { html, filename } = make(false);
    expect(html).not.toContain('A4 landscape');
    const w = widths(html);
    expect(w.every((x) => x === 695 || x === 409)).toBe(true);
    expect(filename).toBe(make(true).filename);
    expect(printed(make(true).html)).not.toMatch(/undefined|NaN|Infinity/);
  });
});

describe('the checked shifts’ cumulative chart (user, 28 Dec 2026: burned fuel, expected consumption and issued fuel)', () => {
  it('adds each checked shift’s litres issued during it, day by day, beside its burn and expected consumption', () => {
    const review = { totals: { shifts: { judged: 2 } }, units: [{ id: 'u1', ref: 'EX-18', basis: 'HOURS', rate: 20, judgedOn: 'shifts', group: 'Excavators', litres: 200 }] };
    const kept = { shifts: [
      { lineId: 'l1', machine: 'EX-18', day: '2026-11-15', windowStart: '2026-11-15T05:00:00Z', hours: 6, consumedL: 110, issuedL: 80 },
      { lineId: 'l1', machine: 'EX-18', day: '2026-11-20', windowStart: '2026-11-20T05:00:00Z', hours: 5, consumedL: 90 },
    ] };
    const rep = report({ review, kept });
    const days = rep.standard.shiftDays.filter((d) => d.shifts);
    expect(days.map((d) => [d.day, d.consumedL, d.standardL, d.issuedL])).toEqual([['2026-11-15', 110, 120, 80], ['2026-11-20', 90, 100, 0]]);
  });

  it('draws a second chart for machines rated in km per litre: burn against km ÷ km/L, same rules (user, 29 Dec 2026)', () => {
    const review = { totals: { shifts: { judged: 0 } }, units: [
      { id: 't1', ref: 'TR-05', basis: 'DISTANCE', rate: 2.5, judgedOn: 'refills', group: 'Trucks', litres: 400 },
      { id: 'e1', ref: 'EX-18', basis: 'HOURS', rate: 20, judgedOn: 'shifts', group: 'Excavators', litres: 200 },
    ] };
    const kept = { shifts: [
      // 100 km at 2.5 km/L: 40 L expected, 36 L used
      { lineId: 'a', machine: 'TR-05', day: '2026-11-15', windowStart: '2026-11-15T05:00:00Z', windowEnd: '2026-11-15T13:00:00Z', km: 100, consumedL: 36, issuedL: 50 },
      // the same window again: once
      { lineId: 'b', machine: 'TR 05', day: '2026-11-15', windowStart: '2026-11-15T05:00:00Z', windowEnd: '2026-11-15T13:00:00Z', km: 100, consumedL: 36 },
      // 50 km: 20 L expected, 30 L used
      { lineId: 'c', machine: 'TR-05', day: '2026-11-16', windowStart: '2026-11-16T05:00:00Z', windowEnd: '2026-11-16T13:00:00Z', km: 50, consumedL: 30, issuedL: 0 },
      // did not move, a reading 10x standard, no tank reading: left out
      { lineId: 'd', machine: 'TR-05', day: '2026-11-17', windowStart: '2026-11-17T05:00:00Z', windowEnd: '2026-11-17T13:00:00Z', km: 0, consumedL: 10 },
      { lineId: 'e', machine: 'TR-05', day: '2026-11-18', windowStart: '2026-11-18T05:00:00Z', windowEnd: '2026-11-18T13:00:00Z', km: 10, consumedL: 40 },
      { lineId: 'f', machine: 'TR-05', day: '2026-11-19', windowStart: '2026-11-19T05:00:00Z', windowEnd: '2026-11-19T13:00:00Z', km: 30, consumedL: null },
      // an hour-rated machine stays out of it
      { lineId: 'g', machine: 'EX-18', day: '2026-11-15', windowStart: '2026-11-15T05:00:00Z', hours: 6, km: 3, consumedL: 110 },
    ] };
    const rep = report({ review, kept });
    expect(rep.standard.kmShifts).toBe(2);
    expect(rep.standard.kmShiftKm).toBe(150);
    expect(rep.standard.kmShiftDays.filter((d) => d.shifts).map((d) => [d.day, d.consumedL, d.standardL, d.issuedL])).toEqual([['2026-11-15', 36, 40, 50], ['2026-11-16', 30, 20, 0]]);
    const html = opsReportHtml(noBd(rep), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).toContain('<h2>Fuel consumption against expectation on monitored shifts, machines rated in km per litre (cumulative)</h2>');
    expect(html).toContain('2 shifts were on machines rated in km per litre that travelled during the shift, 150 km in all, with tank levels measured at the start and end.');
    // 60 L expected against 66 L used
    expect(html).toContain('6 L more than expected');
    expect(html).toContain('>Used 66 L</text>');
    expect(html).toContain('this chart’s figures are not part of the fuel above standard on the other pages.');
    // none: no chart
    const none = opsReportHtml(report({ review, kept: { shifts: [] } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(none).not.toContain('machines rated in km per litre (cumulative)');
  });

  it('splits every litre issued: in the charts, no plan that day, planned shifts not measured, no standard or too few fills (user, 29 Dec 2026)', () => {
    const fills = [
      // EX-18, checked on shifts: 100 L for a charted shift, 40 L on a planned day not charted, 30 L on a day with no plan
      { machine: 'EX-18', day: '2026-11-15', litres: 100 }, { machine: 'EX-18', day: '2026-11-16', litres: 40 }, { machine: 'EX 18', day: '2026-11-17', litres: 30 },
      // CH-01, no rate: all its fuel in the last line, whatever its plans
      { machine: 'CH-01', day: '2026-11-15', litres: 50 }, { machine: 'CH-01', day: '2026-11-18', litres: 20 },
      // TR-05, a rate but not checked (too few fills): with the machines that have a rate, on a planned day
      { machine: 'TR-05', day: '2026-11-15', litres: 60 },
    ];
    const lines = [{ machine: 'EX-18', day: '2026-11-15' }, { machine: 'EX-18', day: '2026-11-16' }, { machine: 'CH-01', day: '2026-11-15' }, { machine: 'TR-05', day: '2026-11-15' }];
    const review = { units: [{ ref: 'EX-18', rate: 20, basis: 'HOURS', judgedOn: 'shifts' }, { ref: 'CH-01', rate: null, judgedOn: null }, { ref: 'TR-05', rate: 2.5, basis: 'DISTANCE', judgedOn: null }] };
    const b = breakdownFigures(fills, lines, review, new Map([['EX18', 100]]));
    expect(b).toMatchObject({ total: 300, charted: 100, noPlan: 30, notMeasured: 100, noStd: 70, noPlanAll: 50, noPlanMonth: 0, ok: true });
    expect(b.charted + b.noPlan + b.notMeasured + b.noStd).toBe(b.total);
    // a machine with no plan line in the month: its no-plan litres counted as such
    expect(breakdownFigures([{ machine: 'GN-01', day: '2026-11-15', litres: 25 }], [], { units: [{ ref: 'GN-01', rate: 5, basis: 'HOURS', judgedOn: 'refills' }] }, new Map()))
      .toMatchObject({ noPlan: 25, noPlanAll: 25, noPlanMonth: 25, notMeasured: 0, ok: true });
    // a chart's shifts drew more than the machine's fills: the last line takes it up, still ok while it stays above nothing
    expect(breakdownFigures([{ machine: 'EX-18', day: '2026-11-15', litres: 50 }, { machine: 'CH-01', day: '2026-11-15', litres: 10 }], lines, review, new Map([['EX18', 55]])))
      .toMatchObject({ overL: 5, notMeasured: -5, ok: false });
    expect(breakdownFigures([{ machine: 'EX-18', day: '2026-11-15', litres: 50 }, { machine: 'EX-18', day: '2026-11-16', litres: 40 }, { machine: 'GN-01', day: '2026-11-15', litres: 10 }], lines, review, new Map([['EX18', 55], ['GN01', 12]])))
      .toMatchObject({ overL: 2, ok: true });
  });

  it('prints the breakdown before the charts, its lines adding up to the fuel issued', () => {
    const base = report();
    const shiftDays = [
      { day: '2026-11-15', consumedL: 100, standardL: 150, issuedL: 120, shifts: 2 },
      { day: '2026-11-16', consumedL: 50, standardL: 60, issuedL: 40, shifts: 1 },
    ];
    const breakdown = { total: 500, charted: 160, noPlan: 90, notMeasured: 150, noStd: 100, noPlanAll: 120, noPlanMonth: 30, ok: true };
    const rep = { ...base, fuel: { ...base.fuel, litres: 500, fills: 9 }, standard: { ...base.standard, shifts: { ...base.standard.shifts, judged: 3 }, measuredShifts: 5, shiftDays, breakdown,
      top: [{ ref: 'EX 18', group: 'Excavators', dept: 'Irrigation', judgedOn: 'shifts', rate: 30, basis: 'HOUR', work: 5.8, judgedL: 508.6, standardL: 172.3, excessL: 336.6, ratio: 508.6 / 172.3, litres: 493, shifts: 1, refills: 0, tracked: true }],
      machineShifts: { lh: { rows: [{ machine: 'EX 18', group: 'Excavators', rate: 30, planned: 2, shifts: 1, work: 5.8, consumedL: 508.6, standardL: 172.3 }] }, km: { rows: [] } } } };
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    const at = html.indexOf('<h2>Where the fuel issued went</h2>');
    expect(at).toBeGreaterThan(-1);
    // machines above standard first, then where the fuel issued went and its charts, then Fuel by machine (user, 30 Dec 2026)
    const top = html.indexOf('<h2>Machines using the most fuel above standard');
    const ms = html.indexOf('<h2>Fuel by machine: whole month, and monitored shifts against standard');
    expect(top).toBeGreaterThan(-1);
    expect(top).toBeLessThan(at);
    expect(at).toBeLessThan(ms);
    // the full-size litres per hour page is left out: the chart is here, small (29 Dec 2026)
    expect(html).not.toContain('machines rated in litres per hour (cumulative)</h2>');
    const page = html.slice(at, html.indexOf('</table>', at));
    expect(page).toContain('Fuel issued: <b>500 L</b> · across 9 fills');
    const cells = [...page.matchAll(/<td(?: class="i")?>(?:<i[^>]*><\/i>)?([^<]+)<\/td><td class="r">([\d,]+)<\/td><td class="r">(\d+)%<\/td>/g)].map((m) => [m[1], m[2], m[3]]);
    expect(cells).toEqual([
      ['In the charts: checked shift by shift', '160', '32'],
      ['Issued for the shifts in the litres per hour chart', '160', '32'],
      ['Not in the charts', '340', '68'],
      ['Fuelled with no planned shifts that day', '90', '18'],
      ['Planned shifts with no usable reading (no tank reading, or no hours or km)', '150', '30'],
      ['Machines with no standard rate on record', '100', '20'],
      ['Total', '500', '100'],
    ]);
    // option A notes under the table, the small chart beside it (29 Dec 2026)
    const whole = html.slice(at, html.indexOf('<div class="src"', at + 1));
    expect(whole).toContain('Of the 500 L issued in the month, 160 L (32%) is shown in the charts.');
    expect(whole).toContain('The remaining 340 L (68%) is not in the charts.');
    expect(whole).toContain('a usable tank reading with hours, or a standard burn rate.');
    expect(whole).toContain('Litres per hour chart (cumulative, L)');
    expect(whole).not.toContain('Km per litre chart');
    expect(whole).not.toContain('In all, 120 L was fuelled');
    // not ok: no page
    const bad = opsReportHtml({ ...rep, standard: { ...rep.standard, breakdown: { ...breakdown, ok: false } } }, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(bad).not.toContain('Where the fuel issued went');
    expect(bad).toContain('machines rated in litres per hour (cumulative)</h2>');
  });

  it('gives Fuel by machine from the monitored shifts, a table for each rating with cards over it; every machine and shift the charts show, so the totals are the charts’ (user, 30 Dec 2026)', () => {
    const review = { totals: { shifts: { judged: 4 } }, units: [
      { id: 'a', ref: 'MTR 12', basis: 'HOURS', rate: 6 }, { id: 'b', ref: 'EX 18', basis: 'HOURS', rate: 20 }, { id: 'c', ref: 'CTR 03', basis: 'HOURS', rate: 60 },
      { id: 'd', ref: 'FT 01', basis: 'DISTANCE', rate: 3 }, { id: 'e', ref: 'FT 09', basis: 'DISTANCE', rate: 3 },
    ] };
    const w = (machine, day, h0, extra) => ({ lineId: `${machine}${day}${h0}`, machine, day, windowStart: `${day}T0${h0}:00:00Z`, windowEnd: `${day}T${h0 + 10}:00:00Z`, ...extra });
    const kept = { shifts: [
      w('MTR-12', '2026-11-20', 6, { hours: 5, consumedL: 36 }), w('MTR-12', '2026-11-21', 6, { hours: 6, consumedL: 30 }),
      // planned, no tank reading: counted in "of planned" only
      w('MTR-12', '2026-11-22', 6, { hours: 6, consumedL: null }),
      w('EX-18', '2026-11-20', 7, { hours: 4, consumedL: 120 }),
      // 400 L on its shifts against 300 L issued all month: still in, as it is in the chart
      w('CTR-03', '2026-11-20', 6, { hours: 5, consumedL: 400 }),
      w('FT-01', '2026-11-20', 6, { km: 100, consumedL: 50 }), w('FT-01', '2026-11-21', 6, { km: 100, consumedL: 50 }), w('FT-01', '2026-11-22', 6, { km: 100, consumedL: 50 }),
      w('FT-09', '2026-11-20', 6, { km: 90, consumedL: 30 }),
    ] };
    const fills = [['MTR-12', 100, 'FES'], ['EX-18', 200, 'LAND DEV'], ['CTR-03', 300, 'IRRIGATION'], ['FT-01', 500, 'FES'], ['FT-09', 100, 'LAND DEV']]
      .map(([machine, litres, department], i) => fill({ id: `x${i}`, machine, litres, department }));
    const rep = report({ review, kept, ops: { ...OPS, fills } });
    const ms = rep.standard.machineShifts;
    expect(ms.lh.rows.map((r) => [r.machine, r.planned, r.shifts, r.work, r.consumedL, r.standardL])).toEqual([['CTR 03', 1, 1, 5, 400, 300], ['EX 18', 1, 1, 4, 120, 80], ['MTR 12', 3, 2, 11, 66, 66]]);
    expect(ms.km.rows.map((r) => [r.machine, r.shifts, r.work, r.consumedL, r.standardL])).toEqual([['FT 01', 3, 300, 150, 100], ['FT 09', 1, 90, 30, 30]]);
    // each machine's department: where most of its pump litres went, as in Machines using the most fuel above standard
    expect(ms.lh.rows.map((r) => r.dept)).toEqual(['Irrigation', 'Land Dev', 'FES']);
    // the totals are the charts': the shift days add up to the same litres
    const sumDays = (d) => d.reduce((t, x) => [t[0] + x.consumedL, t[1] + x.standardL], [0, 0]);
    expect(sumDays(rep.standard.shiftDays).map(Math.round)).toEqual([586, 446]);
    expect(sumDays(rep.standard.kmShiftDays).map(Math.round)).toEqual([180, 130]);
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const part = (h) => html.slice(html.indexOf(`<h2>${h}`), html.indexOf('</table>', html.indexOf(`<h2>${h}`)) + 400);
    const lh = part('Fuel by machine: whole month, and monitored shifts against standard (litres per hour)');
    // Option H (user, 30 Dec 2026): litres over expected of the machines above standard, by department; MTR 12 is normal
    expect(lh.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('Most fuel above standard Irrigation 100 L on 1 machine CTR 03 100 L Second Land Dev 40 L on 1 machine EX 18 40 L Departments with no machine above standard 1 of 3 FES');
    expect(lh).toContain('<td class="">EX 18</td><td class="r sh">–</td><td class="r sh">200</td><td class="r sh"><b>–</b></td><td class="r sh">–</td><td class="r gap">1 of 1</td><td class="r">4.0</td><td class="r">20.0</td><td class="r">80</td><td class="r"><b>120</b></td><td class="r">–</td><td class="r">30.0</td><td class="r"><b>40 L more</b></td>');
    expect(lh).toContain('<th class="r">Against<br>expected</th>');
    expect(lh).toContain('<td class="r">normal</td>');
    expect(lh).not.toContain('sensor fault');
    const km = part('Fuel by machine: whole month, and monitored shifts against standard (km per litre)');
    expect(km).toContain('<td class="">FT 01</td><td class="r sh">–</td><td class="r sh">500</td><td class="r sh"><b>–</b></td><td class="r sh">–</td><td class="r gap">3 of 3</td><td class="r">300</td><td class="r">3.0</td><td class="r">100</td><td class="r"><b>150</b></td><td class="r">–</td><td class="r">2.0</td><td class="r"><b>50 L more</b></td>');
    expect(km).not.toContain('km/L below');
    expect(km.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain('Department with the most fuel above standard FES 50 L on 1 machine FT 01 50 L Machine with the most fuel above standard FT 01 50 L above standard · FES 2.0 km/L against 3.0 Distance covered 390 km by 2 machines');
    expect(km).toContain('<td class="">FT 09</td><td class="r sh">–</td><td class="r sh">100</td><td class="r sh"><b>–</b></td><td class="r sh">–</td><td class="r gap">1 of 1</td>');
    expect(km).toContain('138%<br>of expected');
    // Section 2 starts a new page (user, 30 Dec 2026)
    expect(html).toMatch(/data-brk="1"[^>]*><div class="kick">Section 2<\/div>/);
    // the km per litre table starts a page, the litres per hour table does not
    expect(html).toMatch(/data-brk="1"[^>]*><div class="pre"><h2>Fuel by machine: whole month, and monitored shifts against standard \(km per litre\)/);
    expect(html).toMatch(/data-brk="0"[^>]*><div class="pre"><h2>Fuel by machine: whole month, and monitored shifts against standard \(litres per hour\)/);
  });

  it('gives each machine’s opening and closing tank balance by its tracker’s sensor (user, 31 Dec 2026)', () => {
    const machines = [{ reference: 'EX-18', vehicleId: 'v1' }, { reference: 'CTR-03', vehicleId: 'v3' }, { reference: 'MTR-12', vehicleId: 'v4' }, { reference: 'BH-02', vehicleId: null }];
    const opening = new Map([['v1', { currentMl: 212_400, initialMl: 90_000 }], ['v3', { currentMl: 400 }]]);
    const closing = new Map([['v1', { currentMl: 98_600 }], ['v3', { currentMl: null, initialMl: 310_000 }], ['v4', { currentMl: 55_000 }]]);
    const running = tankBalances({ opening, closing, running: true }, machines);
    expect(running('EX 18')).toEqual({ openingL: 212.4, closingL: 98.6 });
    // a dead sensor is not an empty tank; nothing yet today, so the tank as yesterday left it
    expect(running('CTR 03')).toEqual({ openingL: null, closingL: 310 });
    expect(running('MTR 12')).toEqual({ openingL: null, closingL: 55 });
    // a finished month's last day with no reading stays blank
    expect(tankBalances({ opening, closing, running: false }, machines)('CTR 03').closingL).toBeNull();
    // no tracker, not on the register, or the tanks not read
    for (const x of [running('BH 02'), running('ZZ 99'), tankBalances(null, machines)('EX 18')]) expect(x).toEqual({ openingL: null, closingL: null });
    // on both tables: opening + issued in the month − closing = total used, from the printed litres
    const review = { totals: { shifts: { judged: 1 } }, units: [{ id: 'a', ref: 'EX 18', basis: 'HOURS', rate: 20 }, { id: 'b', ref: 'FT 01', basis: 'DISTANCE', rate: 3 }] };
    const w = (machine, extra) => ({ lineId: machine, machine, day: '2026-11-20', windowStart: '2026-11-20T06:00:00Z', windowEnd: '2026-11-20T16:00:00Z', ...extra });
    const rep = report({ review, kept: { shifts: [w('EX-18', { hours: 4, consumedL: 120 }), w('FT-01', { km: 100, consumedL: 50 })] },
      ops: { ...OPS, fills: [fill({ id: 'a' }), fill({ id: 'a2', litres: 150.4 }), fill({ id: 'a0', day: '2026-10-31', litres: 999 }), fill({ id: 'b', machine: 'FT-01' })] },
      fuel: { ...FUEL, machines: [...machines, { reference: 'FT-01', vehicleId: 'v4' }] }, tanks: { opening, closing, running: false } });
    for (const landscape of [false, true]) {
      const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, landscape }).html);
      expect(html).toContain('<td class="">EX 18</td><td class="r sh">212</td><td class="r sh">250</td><td class="r sh"><b>363</b></td><td class="r sh">99</td><td class="r gap">1 of 1</td>');
      expect(html).toContain('<td class="">FT 01</td><td class="r sh">–</td><td class="r sh">100</td><td class="r sh"><b>–</b></td><td class="r sh">55</td><td class="r gap">1 of 1</td>');
      expect(html.split('WHOLE MONTH<small>all fuel in and out of the tank</small>').length - 1).toBe(2);
      expect(html.split('MONITORED SHIFTS ONLY<small>compared with the standard</small>').length - 1).toBe(2);
      // the machine column no wider than its share: no gap after short names
      const lh = html.slice(html.indexOf('against standard (litres per hour)'));
      const cols = [...lh.slice(0, lh.indexOf('</table>')).matchAll(/<col[^>]*width:\s*([\d.]+)%/g)].map((m) => Number(m[1]));
      expect(cols).toHaveLength(13);
      expect(cols[0]).toBeLessThan(12);
      expect(cols.reduce((a, b) => a + b, 0)).toBeLessThan(100.2);
      expect(html.split('Used in the month = opening balance + fuel issued − closing balance.').length - 1).toBe(2);
      expect(html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')).toMatch(/\|Total\|–\|250\|–\|–\|1\|? ?of 1\|/);
    }
  });

  it('names the departments with no machine above standard, five at most and then "and N others" (user, 30 Dec 2026)', () => {
    const base = report();
    const row = (machine, dept, consumedL) => ({ machine, group: 'Tractors', dept, rate: 10, planned: 1, shifts: 1, work: 10, consumedL, standardL: 100 });
    const rows = [row('A', 'Workshop', 200), ...['Transport', 'FES', 'No department', 'Land Dev', 'Admin/Finance', 'Irrigation', 'Security', 'Stores'].map((d, i) => row(`M${i}`, d, 100))];
    const rep = { ...base, standard: { ...base.standard, machineShifts: { lh: { rows }, km: { rows: [] } } } };
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    // machines with no department on their fills are not a department: out of the count and the names
    // every machine above standard named, most litres first
    const rep3 = { ...base, standard: { ...base.standard, machineShifts: { lh: { rows: [row('P', 'Civil', 150), row('Q', 'Civil', 190), row('R', 'Civil', 120), row('S', 'Civil', 170), row('T', 'Civil', 130)] }, km: { rows: [] } } } };
    expect(printed(opsReportHtml(rep3, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))
      .toContain('Most fuel above standard Civil 260 L on 5 machines Q 90 L · S 70 L · P 50 L · T 30 L · R 20 L');
    expect(text).toContain('Departments with no machine above standard 7 of 8 Admin/Finance, FES, Irrigation, Land Dev, Security and 2 others');
    // and when they used the most fuel above standard, the card says so rather than naming a department
    const rep2 = { ...base, standard: { ...base.standard, machineShifts: { lh: { rows: [row('B', 'No department', 300), row('A', 'Workshop', 200), row('C', 'FES', 100)] }, km: { rows: [] } } } };
    const text2 = printed(opsReportHtml(rep2, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text2).toContain('Most fuel above standard Fuel with no department 200 L on 1 machine B 200 L Second Workshop 100 L on 1 machine A 100 L Departments with no machine above standard 1 of 2 FES');
  });

  it('names each fuel point by the tank FactorySuite says the fill came from, drums included (user, 30 Dec 2026)', () => {
    expect(tankPoint('Log 2 Filling Station Tank 3')).toBe('Logistics 2 pump');
    expect(tankPoint('Log 2 Filling Station Tank 4')).toBe('Logistics 2 pump');
    expect(tankPoint('Log 1 Filling Station Tank 1')).toBe('Logistics 1 pump');
    expect(tankPoint('DB - 02')).toBe('DB-02');
    expect(tankPoint('DT-03')).toBe('DT-03');
    expect(tankPoint('Fuel Drums')).toBe('Fuel drums');
    // no tank recorded: the dispenser on the fill record
    expect(tankPoint(null, 'DB01')).toBe('DB-01');
    const fills = [fill({ id: 'a', litres: 100, dispenser: 'DB01' }), fill({ id: 'b', litres: 50, dispenser: 'DB02' }), fill({ id: 'c', litres: 300, dispenser: 'Logisitics 2 pump' }), fill({ id: 'd', litres: 60, dispenser: 'DB03' })];
    const issues = [{ id: 'a', tank: 'Fuel Drums' }, { id: 'b', tank: 'DB - 02' }, { id: 'c', tank: 'Log 2 Filling Station Tank 4' }];
    const rep = report({ ops: { ...OPS, fills }, fuel: { ...FUEL, issues } });
    expect(rep.points.rows.map((r) => [r.label, r.fills, r.litres])).toEqual([['Logistics 2 pump', 1, 300], ['Fuel drums', 1, 100], ['DB-03', 1, 60], ['DB-02', 1, 50]]);
    expect(rep.points.bowserL).toBe(110);
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // full litres and the share, no judgement; drums in the legend
    expect(html).toContain('4 fills to 1 machine from 4 fuel points. The bowsers and the tanker gave out 110 L, 22% of all fuel issued.');
    expect(html).toContain('Bowsers, tanker and drums');
  });

  it('lays Section 2 out as approved: cards, plain headings, and in landscape the chart beside what stands out (user, 30 Dec 2026)', () => {
    const rep = report();
    const port = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const land = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, landscape: true }).html);
    for (const h of [port, land]) {
      expect(h).toContain('<h1>Fuel points: where fuel was issued and how each fill was checked</h1>');
      expect(h).toContain('<div class="card-l">Fills with a quantity flag</div>');
      expect(h).toContain('<h2>Flags raised on the fills</h2>');
      expect(h).toContain('<h2>Who witnessed the fills</h2>');
      expect(h).toContain('Night fills<br>(18:00–06:00)');
      expect(h).not.toContain('Fuel pumps, bowsers and the pump’s own checks');
      expect(h).not.toContain('Flags FactorySuite raised');
      // the guard cards add up to all fills, the test account's inside them (user, 30 Dec 2026: "that card is contradicting")
      const val = (l) => { const m = new RegExp(`<div class="card-l">${l}</div><div class="card-v">([^<]*)</div><div class="card-s">([\\s\\S]*?)</div></div>(?=<div class="card"|</div>)`).exec(h); return m && [m[1], m[2].replace(/<[^>]*>/g, '')]; };
      const [p, pS] = val('Guard posted at the fuel point');
      const [, nS] = val('Guard not posted at the fuel point');
      const [g] = val('No guard recorded');
      const [t, tS] = val('Signed by the test account');
      const all = Number(/of ([\d,]+) fills/.exec(pS)[1].replace(/,/g, ''));
      const num = (x) => Number(/[\d,]+/.exec(x)[0].replace(/,/g, ''));
      expect(num(p) + num(nS) + num(g)).toBe(all);
      expect(num(t)).toBe(1);
      expect(tS).toContain('L under “Test Guard”; counted in the cards above');
      expect(h).not.toContain('Witnessed by a guard');
      expect(h).not.toContain('Guard not posted there');
      expect(h).not.toContain('fills the probe could read');
      expect(h).not.toContain('Finding: controls at the fuel points');
      expect(h).toContain('Guard assigned at fuel point');
      expect(h).toContain('Percentage<br>absent');
      expect(h).not.toContain('Guard who witnessed the fill');
    }
    expect(port).toContain('<div class="card-l">Operator identified by face</div>');
    expect(land).toMatch(/<div class="cols"><div><h2>Litres issued by fuel point<\/h2>[\s\S]*<h2>What stands out<\/h2>/);
    // in landscape the table starts its own page
    expect(land).toMatch(/data-brk="1"[^>]*data-title="Fills and flags by fuel point"/);
    expect(port).toMatch(/data-brk="0"[^>]*data-title="Fills and flags by fuel point"/);
  });

  it('takes Section 3’s vs std and Above std from the monitored shifts, as Section 1’s machine tables (user, 30 Dec 2026)', () => {
    const rep = report();
    const g = rep.groups.find((x) => x.plannedH > 0);
    // the review's refill excess and its own ratio are not what the table prints
    rep.groups = rep.groups.map((x) => ({ ...x, vsStd: 0.5, excessL: 9999 }));
    rep.standard.machineShifts = { km: { rows: [] }, lh: { rows: [
      { machine: 'EX 07', group: g.group, dept: 'Irrigation', rate: 20, planned: 2, shifts: 2, work: 10, consumedL: 330, standardL: 200 },
      { machine: 'EX 08', group: g.group, dept: 'Irrigation', rate: 20, planned: 1, shifts: 1, work: 10, consumedL: 150, standardL: 200 },
    ] } };
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW, actions: true, heldBack: true }).html);
    const s3 = html.slice(html.indexOf('<h2>Use and burn rate against standard'));
    const row = (label) => [...new RegExp(`<tr[^>]*>(?:(?!</tr>)[\\s\\S])*${label}(?:(?!</tr>)[\\s\\S])*</tr>`).exec(s3)[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
    // 480 L against 400 L: +20%; EX 07 is above standard by 130 L, EX 08 below (not counted)
    expect(row(g.group).slice(-2)).toEqual(['+20%', '130']);
    expect(row('All types').slice(-2)).toEqual(['+20%', '130']);
    expect(s3).not.toContain('9,999');
    expect(s3).not.toContain('+50%');
  });

  it('groups the fills with no probe rise by machine, and gives every probe check a row, a pending one too (user, 30 Dec 2026)', () => {
    const fills = [fill({ id: 'a', machine: 'WL-05', litres: 500, sensorRiseL: 0 }), fill({ id: 'b', machine: 'WL-05', litres: 480, sensorRiseL: 0 }),
      fill({ id: 'c', machine: 'DZ-04', litres: 600, sensorRiseL: 0 }), fill({ id: 'd', machine: 'EX-18', litres: 100, sensorCheck: 'PENDING' }),
      fill({ id: 'e', machine: 'EX-07', litres: 500, sensorRiseL: 490 })];
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(text).toContain('On 3 of these the tank sensor showed no rise in level, which points to either a sensor fault or fuel not reaching the tank: WL-05 (980 L, 2 fills) and DZ-04 (600 L).');
    expect(text).toContain('Did the probe sensor confirm the fuel issued reached the tank?');
    // the fixture's fills carry the check MATCH unless told otherwise; an empty answer is left off the bar
    expect(text).toContain('Yes: the tank rose by the litres issued 4 (80%)');
    expect(text).not.toContain('No: the rise did not match 0');
    expect(text).toContain('Could not be checked 1 (20%)');
    expect(text).toContain('Could not be checked: pending 1.');
    expect(text).not.toContain('The tank probe’s check');
  });

  it('counts two windows that share a start as two shifts, as the review does (MTR-12, 21 and 22 Dec 2026)', () => {
    // December: the 22 Dec window began at the 21 Dec window's start; the chart kept one, the review both, and the
    // chart read 33,020 L under against the summary's 32,976 L
    const review = { totals: { shifts: { judged: 2 }, consumedL: 108.9, shiftStandardL: 70.5 },
      units: [{ id: 'u1', ref: 'MTR 12', basis: 'HOURS', rate: 6, judgedOn: 'shifts', group: 'Other tractors', litres: 200 }] };
    const kept = { shifts: [
      { lineId: 'a', machine: 'MTR-12', day: '2026-11-21', windowStart: '2026-11-21T12:00:00Z', windowEnd: '2026-11-22T12:00:00Z', hours: 5.75, consumedL: 28.7 },
      { lineId: 'b', machine: 'MTR-12', day: '2026-11-22', windowStart: '2026-11-21T12:00:00Z', windowEnd: '2026-11-23T00:00:00Z', hours: 6, consumedL: 80.2 },
      // a second line on the same window: once
      { lineId: 'c', machine: 'MTR 12', day: '2026-11-22', windowStart: '2026-11-21T12:00:00Z', windowEnd: '2026-11-23T00:00:00Z', hours: 6, consumedL: 80.2 },
      // no window: not a checked shift
      { lineId: 'd', machine: 'MTR-12', day: '2026-11-23', windowStart: null, windowEnd: null, hours: 4, consumedL: 30 },
    ] };
    const std = report({ review, kept }).standard;
    expect(std.shiftDays.reduce((t, d) => t + d.shifts, 0)).toBe(2);
    expect(std.shiftDays.find((d) => d.day === '2026-11-22')?.consumedL).toBe(80.2);
    expect(std.shiftDaysMatch).toBe(true);
  });

  it('leaves the chart out when its shifts are not the summary’s, so the two cannot disagree', () => {
    const base = report();
    const shiftDays = [
      { day: '2026-11-15', consumedL: 100, standardL: 150, issuedL: 120, shifts: 2 },
      { day: '2026-11-16', consumedL: 50, standardL: 60, issuedL: 40, shifts: 1 },
    ];
    const doc = (match) => opsReportHtml({ ...base, standard: { ...base.standard, shifts: { ...base.standard.shifts, judged: 3 }, shiftDays, shiftDaysMatch: match, breakdown: null } },
      { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(doc(true)).toContain('Fuel consumption against expectation on monitored shifts, machines rated in litres per hour (cumulative)');
    expect(doc(false)).not.toContain('Fuel consumption against expectation on monitored shifts, machines rated in litres per hour (cumulative)');
  });

  it('gives the chart’s gap as the difference of the whole totals Key findings prints', () => {
    // December: 94,654.6 expected and 60,514.4 used print as 94,655 and 60,514, so the gap is 34,141, not 34,140
    // (user, 29 Dec 2026: figures that appear twice must match)
    const base = report();
    const shiftDays = [
      { day: '2026-11-15', consumedL: 30000.2, standardL: 47000.3, issuedL: 40000, shifts: 2 },
      { day: '2026-11-16', consumedL: 30514.2, standardL: 47654.3, issuedL: 40000, shifts: 1 },
    ];
    const rep = { ...base, standard: { ...base.standard, shifts: { ...base.standard.shifts, judged: 3 }, measuredShifts: 5, shiftDays } };
    const html = opsReportHtml(noBd(rep), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).toContain('34,141 L less than expected');
    expect(html).not.toContain('34,140 L less than expected');
  });

  it('ends each line with its total, the note says the pumps are in line with the tank readings, and no date runs into the last (user, 29 Dec 2026)', async () => {
    const { linesChart } = await import('./opsReportParts');
    const base = report();
    const shiftDays = [
      { day: '2026-11-15', consumedL: 30000.2, standardL: 47000.3, issuedL: 40000.4, shifts: 2 },
      { day: '2026-11-16', consumedL: 30514.2, standardL: 47654.3, issuedL: 39200.2, shifts: 1 },
    ];
    const rep = { ...base, standard: { ...base.standard, shifts: { ...base.standard.shifts, judged: 3 }, measuredShifts: 5, shiftDays } };
    const html = opsReportHtml(noBd(rep), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(html).toContain('>Expected 94,655 L</text>');
    expect(html).toContain('>Issued 79,201 L</text>');
    expect(html).toContain('>Used 60,514 L</text>');
    expect(html).toContain('is also below expected, in line with the tank readings.</div>');
    expect(html).not.toContain('confirms the tank readings');
    // 29 days ticked every 3: 28 Dec is left out beside 29 Dec, 25 Dec stays
    const days = Array.from({ length: 29 }, (_, i) => `${i + 1} Dec`);
    const svg = linesChart(days, [{ name: 'a', values: days.map((_, i) => i), end: 'A 28 L' }], { w: 1024, xticksEvery: 3 });
    const labels = [...svg.matchAll(/font-size="12">(\d+ Dec)<\/text>/g)].map((m) => m[1]);
    expect(labels).toContain('25 Dec');
    expect(labels).toContain('29 Dec');
    expect(labels).not.toContain('28 Dec');
  });

  it('draws three lines with no shading, as the legend names them', () => {
    const base = report();
    const shiftDays = [
      { day: '2026-11-15', consumedL: 100, standardL: 150, issuedL: 120, shifts: 2 },
      { day: '2026-11-16', consumedL: 50, standardL: 60, issuedL: 40, shifts: 1 },
    ];
    const rep = { ...base, standard: { ...base.standard, shifts: { ...base.standard.shifts, judged: 3 }, measuredShifts: 5, shiftDays } };
    const html = opsReportHtml(noBd(rep), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    const at = html.indexOf('<h2>Fuel consumption against expectation on monitored shifts, machines rated in litres per hour (cumulative)</h2>');
    expect(at).toBeGreaterThan(-1);
    const block = html.slice(at, html.indexOf('</div>', html.indexOf('<div class="legend stack">', at)));
    expect(block).toContain('<div class="sub">Tank levels were measured at the start and end of 5 shifts. Of these, 3 were on machines rated in litres per hour that worked during the shift and have an approved standard burn rate to calculate expected consumption, and are shown here.</div>');
    // the key under the chart, one line each (user, 28 Dec 2026)
    const key = block.slice(block.indexOf('<div class="legend stack">'));
    expect(block.indexOf('</svg>')).toBeLessThan(block.indexOf('<div class="legend stack">'));
    expect([...key.matchAll(/<\/i>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual([
      'Fuel used is the fuel the machines consumed.',
      'Expected is the fuel they should have consumed as per the standard burn rates for the hours worked.',
      'Fuel issued is the fuel dispensed to them during those shifts.',
    ]);
    // 210 L expected against 150 L used
    expect(block).toContain('60 L less than expected');
    expect(block).not.toContain('Gap:');
    expect(block).not.toMatch(/<path[^>]*fill="#c9d6e3"/i);
    expect(block.match(/<polyline|<path[^>]*fill="none"/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
