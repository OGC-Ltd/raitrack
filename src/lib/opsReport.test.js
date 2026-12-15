import { describe, it, expect } from 'vitest';
import { buildOpsReport, pumpDays, monthDays, fuelPoint, equipmentGroup, kmType, unitRef, isTestAccount, deptName, outputUnit, outputChecks } from './opsReport';
import { opsReportHtml } from './opsReportDoc';
import { workPlanMap } from './opsReportMap';
import { toFixedEven, pct, runBand, n1, linesChart } from './opsReportParts';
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

describe('the report’s figures', () => {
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
    expect(rep.fuel.requested).toMatchObject({ reqL: 550, reqIssuedL: 500, fullTankL: 300 });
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

describe('fuel consumed by location (user, 4 Dec 2026, showing FactorySuite’s Consumption by location: "these are the actual consumption by location")', () => {
  // The month's fills, each with the location the Fuel page's read gives it (the issue's `pump`), matched on its id
  const located = (fills, where) => report({ ops: { ...OPS, fills }, fuel: { ...FUEL, issues: Object.entries(where).map(([id, pump]) => ({ id, pump })) } });
  const cover = (rep) => printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
  const heading = (html) => /<div class="cm-h"><b>Fuel consumed by location<\/b><span>([^<]*)<\/span>/.exec(html)?.[1];
  const tallyOf = (html) => /<p class="cm-tally">([^<]*)<\/p>/.exec(html)?.[1];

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
    expect(html).toContain('<div class="card-l">Fuel issued</div><div class="card-v">166 L</div>');
    // the figure on the map is the one in the tally, under its own key
    expect(html).toContain('>101 L</text>');
    expect(html).toContain('>Litres issued</text>');
    // the tally line closes page 2's Litres issued by location chart, not the cover map (user, 15 Dec 2026)
    const coverMap = html.slice(html.indexOf('<div class="cover-map">'), html.indexOf('<h2>Litres issued by location</h2>'));
    expect(coverMap).not.toContain('cm-tally');
    const chartEnd = html.indexOf('</svg>', html.indexOf('<h2>Litres issued by location</h2>'));
    expect(html.indexOf('<p class="cm-tally">')).toBeGreaterThan(chartEnd);
    expect(html.slice(chartEnd, html.indexOf('<p class="cm-tally">'))).not.toMatch(/<h[12]>/);
  });

  it('opens page 2 with the cover map’s litres as bars, the same figures largest first (user, 15 Dec 2026)', () => {
    const rep = located([fill({ id: 'a', litres: 100.4 }), fill({ id: 'b', litres: 25.4 }), fill({ id: 'c', litres: 40.4 })], { a: 'Zone 4', b: 'Workshop yard', c: null });
    const html = cover(rep);
    const at = html.indexOf('<h2>Litres issued by location</h2>');
    expect(at).toBeGreaterThan(-1);
    // its own page, straight after the cover and ahead of the summary
    const src = html.slice(html.lastIndexOf('<div class="src"', at), at);
    expect(src).toContain('data-sec="loc"');
    expect(src).toContain('data-brk="1"');
    expect(at).toBeLessThan(html.indexOf('What the data says'));
    const chart = html.slice(at, html.indexOf('</svg>', at));
    // the tally's figures, rounded together: 101 + 40 + 25 = 166, with each place's share and fills
    expect(chart).toContain('>101 L · 61% · 1 fill</text>');
    expect(chart).toContain('>40 L · 24% · 1 fill</text>');
    expect(chart).toContain('>25 L · 15% · 1 fill</text>');
    expect(chart.indexOf('>Zone 4<')).toBeLessThan(chart.indexOf('>Not recorded<'));
    expect(chart.indexOf('>Not recorded<')).toBeLessThan(chart.indexOf('>Workshop yard<'));
  });

  it('prints whole litres and allocates remainders so the location parts add to the total', () => {
    // 50.9 L at Zone 4 and 50.9 L unrecorded: drop the total's fractional litre, then allocate one remainder.
    const rep = located([fill({ id: 'a', litres: 50.9 }), fill({ id: 'b', litres: 50.9 })], { a: 'Zone 4', b: '' });
    const html = cover(rep);
    expect(html).toContain('<div class="card-l">Fuel issued</div><div class="card-v">101 L</div>');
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
    const doc = opsReportHtml(report(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW });
    expect(doc.filename).toBe('Operations-Performance-Report-KASULU-2026-11.pdf');
    expect(doc.html).toContain('Test and improve the accuracy of the GPS sensors and accelerometers.');
    expect(doc.html).toContain('Caution: fuel point data');
    expect(doc.html).toContain('The fueling data may not accurately represent the dispensing points because of the tests conducted in November.');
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
    // the test accounts are named as such
    expect(doc.html).toContain('“Dev Admin”');
    // Zone 4 has no fence here, so the map places it at the estate drawing's label
    const rep = report();
    const { svg, facts } = workPlanMap(rep.work.byLocation, { places: rep.places, roads: rep.roads, drawing: null });
    expect(svg).toContain('<svg');
    expect([facts.placed, facts.total]).toEqual([8, 8]);
    // the cover's map is the litres the pumps issued at each location, as the fills record it: s1's 200 L at
    // Zone 4, in its own key (s2's Logistics Centre 2 has no outline here)
    expect(doc.html).toContain('Fuel consumed by location');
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
    // the summary cards: one short line under each figure, saying what it is out of (user, 4 Dec 2026: "no vague data")
    const lines = [...doc.html.matchAll(/<div class="card-s">([^<]*)<\/div>/g)].map((m) => m[1]).slice(4);
    expect(lines).toEqual([
      '2 machines, 15–20 Nov', 'no fuel could be judged', '6 of 8 tracked h', 'of 1 tracked shift',
      '0 of 8 h · 0 h with no tracker', '10 of 30 department-days by 16:00 the day before', 'of 2 fills · probe, meter or plan disagreed', '0 high-severity · 0 units',
    ]);
    // the opening says where each record starts inside the period, those starting the same day together
    const sum = doc.html.slice(doc.html.indexOf('data-sec="sum"'));
    expect(/<p class="lede">([^<]*)<\/p>/.exec(sum)?.[1]).toBe('Trackers cover all of 1–30 November; approved work plans and pump records start on 15 Nov.');
    // the report names no outside system, and its appendix is the definitions alone
    expect(printed(doc.html)).not.toMatch(/FactorySuite/i);
    expect(doc.html).not.toContain('Not measurable yet');
    expect(doc.html).toContain('<b>Fuel issued</b>');
    // the definitions say what the summary's unverifiable hours and fuel exceptions count
    expect(doc.html).toContain('<b>Planned hours unverifiable</b>');
    // the fills card says what its flags are (user, 4 Dec 2026), and over tank room is Section 2's
    expect(doc.html).toContain('<div class="card-l">Fills flagged on litres</div>');
    expect(doc.html).not.toContain('Fuel exceptions');
    expect(doc.html).toContain('Fills over the tank’s room are in Section 2, not here');
    // a place nothing knows stays off the map, and the cover says so
    const nowhere = report({ fuel: { ...FUEL, lines: FUEL.lines.map((l) => ({ ...l, workLocation: 'Workshop yard' })), issues: FUEL.issues.map((i) => ({ ...i, pump: 'Workshop yard' })) } });
    const nowhereHtml = opsReportHtml(nowhere, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    expect(nowhereHtml).toContain('<p class="cm-empty">No location of this month’s plans or fills could be placed on the map.</p>');
    expect(scope(nowhereHtml)).toMatch(/^Scope: 1 department · 1 asset /);
  });
  it('names the kinds of machine on the plans as the template did', () => {
    const kindsOf = (machines) => {
      const lines = machines.map(([ref], i) => ({ ...FUEL.lines[0], lineId: `k${i}`, machine: ref, operators: [`Op ${i}`], operator: `Op ${i}` }));
      const register = machines.map(([ref, category]) => ({ reference: ref, category, basis: 'HOUR', rate: 10 }));
      const rep = report({ fuel: { ...FUEL, lines }, ops: { ...OPS, register } });
      const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      return /\d+ assets? \(([^)]*)\)/.exec(/<p class="scope-line">([^<]*)<\/p>/.exec(html)[1])?.[1];
    };
    expect(kindsOf([['EX-18', 'Excavator'], ['FTT 03', 'Truck'], ['DG 21', 'DIESEL GENERATORS'], ['LMV 12', 'LMV'], ['MC 4', 'Motor Cycle']]))
      .toBe('heavy machinery, trucks &amp; plant, light vehicles, other equipment');
    expect(kindsOf([['FTT 03', 'Truck']])).toBe('trucks');
    expect(kindsOf([['DG 21', 'DIESEL GENERATORS'], ['CASE 3', 'CASE PUMA']])).toBe('heavy machinery, plant');
  });
  it('says a month running is to date', () => {
    const rep = report({ month: '2026-12', ops: { ...OPS, fills: [fill({ id: 'd1', day: '2026-12-01' })] }, fuel: { ...FUEL, lines: [] }, kept: { shifts: [] } });
    const doc = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW });
    expect(doc.html).toContain('Reporting period: 1–2 December 2026 (to date)');
    // no approved plans and the first fill on the first day: the trackers and the pumps cover the days so far
    expect(doc.html).toContain('<p class="lede">Trackers and pump records cover all of 1–2 December.</p>');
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
      return opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
    };
    const loose = judged(35323);
    // the summary point gives the fleet's figures and no type's average rating, which read as one machine's burn
    // (user, 4 Dec 2026: "where did you get the burn rate of 43L/H?", "WE CAN JUST REMOVE THAT FROM REPORT"), and adds
    // the refills' litres to the shifts' burn so its litres add up to the Fuel above standard card's: 35,323 + 8,948 =
    // 44,271 (user, 4 Dec 2026: "the burn 44.3kl wont match the Judged shifts burned … machines burned 35,323 L")
    expect(loose).toContain('<li><b>Judged shifts burned 64% of the register standard.</b> On 655 probe-measured shifts, machines burned 35,323 L against 54,837 L at register rates. Together with the 8,948 L refilled into 6 generators, 44,271 L was judged.</li>');
    expect(judged(35323, { units: 1, judgedL: 8948, groups: ['Diesel generators'] })).toContain('Together with the 8,948 L refilled into 1 generator, 44,271 L was judged.</li>');
    expect(judged(35323, { units: 2, judgedL: 8948, groups: ['Diesel generators', 'Other equipment'] })).toContain('Together with the 8,948 L refilled into 2 machines, 44,271 L was judged.</li>');
    // every litre judged on shifts: nothing to add
    expect(judged(44271, { units: 0, judgedL: 0, groups: [] })).toContain('machines burned 44,271 L against 54,837 L at register rates.</li>');
    // the finding and the fleet note give the figures too
    expect(loose).toContain('Elsewhere machines burned well under their standard: 64% of it across 655 judged shifts, so a loss of a third would still read as “within standard”.');
    expect(loose).toContain('Judged shifts burned 64% of the register standard: confirm the rates with dip tests before using them to judge losses.');
    expect(printed(loose)).not.toMatch(/too loose|generous|too high|frugal|rated about/);
    // near the standard, the point says so in its figure
    expect(judged(52095)).toContain('<li><b>Judged shifts burned 95% of the register standard.</b>');
  });
  it('counts the machines judged on their refills and their litres, which the judged-shifts point adds to the burn', () => {
    const review = { totals: { judgedL: 120, consumedL: 70 }, units: [
      { id: 'u1', ref: 'DG-21', group: 'Diesel generators', judgedOn: 'refills', judgedL: 30, litres: 33 },
      { id: 'u2', ref: 'DG-22', group: 'Diesel generators', judgedOn: 'refills', judgedL: 20.04, litres: 25 },
      { id: 'u3', ref: 'EX-18', group: 'Excavators', judgedOn: 'shifts', judgedL: 70, consumedL: 70, litres: 80 },
      { id: 'u4', ref: 'KCX 100A', group: 'Trucks', judgedOn: null, litres: 50 },
    ] };
    expect(report({ review }).standard.refills).toEqual({ units: 2, judgedL: 50, groups: ['Diesel generators'] });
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
    expect(lede).toContain('Of the fuel issued, 47,817 L went to 76 machines that can be judged against their register rate and 40,771 L to 116 that cannot.');
    expect(html).toContain('88,588 L issued at the pumps on');
    expect(html).toContain('The pumps issued 88,588 L');
    expect(html).toContain('<div class="card-l">Fuel issued</div><div class="card-v">88.6K L</div><div class="card-s">192 machines, 15–20 Nov</div>');
    // the share above standard is out of the litres judged against register rates, not the litres issued to those
    // machines, and says so in one short line (user, 4 Dec 2026: the line naming both parts "looks vague and hard to
    // intepreate"). November: 5,185.4 of 44,271.15 L
    const card2 = /<div class="card-l">Fuel above standard<\/div><div class="card-v">[^<]*<\/div><div class="card-s">([^<]*)<\/div>/
      .exec(opening({ ...rep, standard: { ...rep.standard, judgedL: 44271.15, excessL: 5185.4, excessShare: 5185.4 / 44271.15, consumedL: 35323.15 } }).html)?.[1];
    expect(card2).toBe('11.7% of 44,271 L judged against register rates');
    // the machines not adding up to those fuelled: the litres alone
    expect(opening({ ...rep, fuel: { ...rep.fuel, machines: 190 } }).lede).toContain('went to machines that can be judged against their register rate and 40,771 L to machines that cannot.');
    // the review's litres not the litres issued: no split
    expect(opening({ ...rep, standard: { ...rep.standard, litres: 80000 } }).lede).not.toContain('Of the fuel issued');
  });
  it('heads the summary with the hours run in words, and gives the hours run and unverifiable out of hours that add up', () => {
    // November: 20,465.5 planned h, 11,671.5 in tracked windows (5,411.3 run), 7,253 on machines with no tracker
    const base = report();
    const sum = (work) => {
      const html = opsReportHtml({ ...base, work: { ...base.work, ...work } }, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
      const card = (l) => new RegExp(`<div class="card-l">${l}</div><div class="card-v">([^<]*)</div><div class="card-s">([^<]*)</div>`).exec(html)?.slice(1);
      return { title: /<h1>([^<]*)<\/h1>/.exec(html.slice(html.indexOf('data-sec="sum"')))?.[1], run: card('Planned hours run'), unver: card('Planned hours unverifiable') };
    };
    const nov = sum({ plannedH: 20465.5, trackedH: 11671.5, runH: 5411.3, untrackedH: 7253 });
    // the title in words, so the card under it keeps the figure (46% of hours run and 46% of fuel not judged in November)
    expect(nov.title).toBe('Tracked machines ran under half their planned hours');
    // 11,672 tracked + 8,794 unverifiable = 20,466 planned
    expect(nov.run).toEqual(['46%', '5,411 of 11,672 tracked h']);
    expect(nov.unver).toEqual(['43%', '8,794 of 20,466 h · 7,253 h with no tracker']);
    expect(sum({ trackedH: 100, runH: 55 }).title).toBe('Tracked machines ran just over half their planned hours');
    expect(sum({ trackedH: 100, runH: 72 }).title).toBe('Tracked machines ran 72% of their planned hours');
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
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const at = html.indexOf('<h2>Machines rated in L/h with the most fuel above standard');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').trim()));
    expect(rows.slice(1).map((r) => r.slice(4))).toEqual([
      ['95.0', '2,030', '475', '1,555', '4.27×'],
      ['5.8', '509', '172', '337', '2.96×'],
    ]);
    expect(t).not.toContain('4.31×');
    // the summary point gives all its fills, then the 7 its meter measures; the first has no fill before it to measure
    // from (user, 4 Dec 2026: "dg-21 has 8 refills, why do you have 7?")
    expect(html).toContain('<b>DG-21 accounts for 30% of the fuel above standard.</b> The Factory generator took 2,133 L on 8 fills; the 7 after the first replaced 2,030 L burned over 95 metered hours, 21.4 L/h against a 5 L/h rating: 1,555 L above standard.');
    // and so do Section 1's finding and the action plan
    expect(html).toContain('It drew 2,030 L on the 7 fills after its first (2,133 L on all 8): either the rating is wrong or fuel is leaving the tank.');
    expect(html).toContain('reconcile its 8 fills to its hour meter');
    expect(html).not.toMatch(/7 refills/);
  });
  it('names the machine types none of which was assessed, and no partly assessed type', () => {
    // November's point: the "18 of 37 other tractors were not" tail did not make sense (user, 2 Dec 2026)
    const base = report();
    const g = (group, units, assessed, litres) => ({ group, units, assessed, litres });
    const rep = { ...base, standard: { ...base.standard, notJudgedL: 40771, issuedL: 88589,
      groups: [g('Trucks', 20, 0, 11100), g('Challenger tractors', 11, 0, 3900), g('Light vehicles', 9, 0, 3700), g('Other tractors', 37, 19, 9000)] } };
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // the types by name, their litres in parts that add up to the total given
    const point = /<b>No [^<]*could be judged against a standard\.<\/b>[^<]*/.exec(html)?.[0] ?? '';
    expect(point).toBe('<b>No truck, Challenger tractor or light vehicle could be judged against a standard.</b> Together they drew 18,700 L: trucks 11,100 L, Challenger tractors 3,900 L and light vehicles 3,700 L.');
    expect(html).not.toMatch(/of 37 other tractors were not/);
    // the actions box is named for what the figures show: nothing has been put to management yet
    expect(html).toContain('<b class="h">What this month’s figures call for</b>');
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
    expect(rep.fuel.burned).toEqual({ litres: 275.5, shifts: 3, unmeasured: 1, from: '2026-11-15' });
    expect(rep.fuel.byDept.some((d) => 'expectedL' in d)).toBe(false);
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(html).toContain('Fuel by department: actual burn, requested and issued');
    for (const t of ['Actual burn', 'Requested', 'Issued']) expect(html).toMatch(new RegExp(`>${t}</`));
    expect(html).not.toMatch(/Expected burn|rated consumption/);
    expect(html).not.toMatch(/Issued, all fills|Issued against those requests|litres on the request\)/);
    // the note in plain words (user, 3 Dec 2026: the first one was "very confusing")
    expect(html).toContain('<div class="sub">Actual burn: what the tank probes measured on the approved planned shifts from 15 Nov, fuel at the start − fuel at the end + litres issued during the shift (3 shifts; the 1 with no probe reading adds nothing). Requested: what departments asked for; a full tank counts at the tank’s size, or at what it drew where the size is unknown. Issued: what the pumps gave out. The % compares issued with requested.</div>');
    // and no note under the table (user, 3 Dec 2026: the Others list and the judged source taken out)
    expect(html).not.toMatch(/Others: |Judged and above standard:/);
  });
});

describe('Section 1’s opening', () => {
  /** The department table's cells, header and total row included, as printed. */
  const deptRows = (html) => {
    const at = html.indexOf('<h2>Fuel by department: actual burn');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    return [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').trim()));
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
    const intro = /The pumps issued [^<]*/.exec(html)?.[0];
    expect(intro).toBe('The pumps issued 651 L on 4 fills from 15 Nov, the first day of pump records in the month.'
      + ' Requests came to 700 L: 400 L named on 2 requests and 300 L for 1 full tank of unknown size, counted at what it drew.'
      + ' One fill, 50 L, had no request.'
      + ' Departments asked for more than they drew: 651 L issued against 700 L requested (93%).');
  });

  it('rounds the department rows together, so each litre column adds up to its total (user, 3 Dec 2026: "not adding up to 88589")', () => {
    const fills = ['IRRIGATION', 'ROADS', 'CIVIL'].map((department, i) => fill({ id: `f${i}`, department, litres: 1000.4, request: { litres: 1200.4, fullTank: false } }));
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    // 1,000.4 L each rounds to 1,000, three of them to 3,000, but the total is 3,001: the largest remainder takes the litre
    expect(deptRows(html).map((r) => r.slice(0, 7))).toEqual([
      ['Department', 'Machines', 'Fills', 'Issued (L)', 'Requested (L)', 'Full tank, size unknown (L)', 'Issued vs req.'],
      ['Irrigation', '1', '1', '1,001', '1,201', '–', '−17%'],
      ['Roads', '1', '1', '1,000', '1,200', '–', '−17%'],
      ['Civil', '1', '1', '1,000', '1,200', '–', '−17%'],
      ['Total', '1', '3', '3,001', '3,601', '–', '−17%'],
    ]);
  });

  it('counts a full tank of unknown size as requested at what it drew, and works the % from the printed columns (user, 3 Dec 2026: "the % does not add up")', () => {
    const fills = [
      fill({ id: 'a', department: 'ROADS', litres: 800, request: { litres: 1000, fullTank: false } }),
      // a full tank on a machine with no known tank size was still asked for: requested at what it drew
      fill({ id: 'b', department: 'ROADS', machine: 'FES 731', litres: 700, request: { litres: null, fullTank: true } }),
      // a fill with no request is issued with nothing asked
      fill({ id: 'c', department: 'ROADS', litres: 100, request: null }),
    ];
    const html = printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    const rows = deptRows(html);
    expect(rows[0]).not.toContain('Issued on them (L)');
    expect(rows[0]).not.toContain('No litres asked (L)');
    // 1,600 ÷ 1,700 − 1 = −6%: Issued over Requested as printed, the opening's 94%
    expect(rows.slice(1).map((r) => r.slice(0, 7))).toEqual([
      ['Roads', '2', '3', '1,600', '1,700', '700', '−6%'],
      ['Total', '2', '3', '1,600', '1,700', '700', '−6%'],
    ]);
    expect(/The pumps issued [^<]*/.exec(html)?.[0]).toBe('The pumps issued 1,600 L on 3 fills from 15 Nov, the first day of pump records in the month.'
      + ' Requests came to 1,700 L: 1,000 L named on 1 request and 700 L for 1 full tank of unknown size, counted at what it drew.'
      + ' One fill, 100 L, had no request.'
      + ' Departments asked for more than they drew: 1,600 L issued against 1,700 L requested (94%).');
  });
});

describe('full-tank requests at the tank’s size (user, 3 Dec 2026: "we can pick the tank capacity from wialon")', () => {
  const fills = [
    fill({ id: 'a', litres: 200, request: { litres: 250, fullTank: false } }),
    // the register's tank first
    fill({ id: 'b', litres: 300, request: { litres: null, fullTank: true } }),
    // no register size: the Wialon unit's, by the unit's name
    fill({ id: 'c', machine: 'DB-02', department: 'LOGISTICS', litres: 350, request: { litres: null, fullTank: true } }),
    // neither known: carries none
    fill({ id: 'd', machine: 'FES 731', department: 'FES', litres: 400, request: { litres: null, fullTank: true } }),
  ];
  const vehicles = [{ ...VEHICLES[0], tankCapacityL: 999 }, { ...VEHICLES[1], tankCapacityL: 500 }];
  const rep = report({ vehicles, ops: { ...OPS, fills }, fuel: { ...FUEL, machines: [{ reference: 'EX-18', vehicleId: 'v1', tankLitres: 450 }] } });

  it('counts a full tank as the tank’s size: the register’s, else Wialon’s, else what it drew', () => {
    expect(rep.fuel.requested).toMatchObject({ reqL: 1600, reqIssuedL: 1250, reqFills: 4, tankL: 950, tankFills: 2, fullTankL: 400, fullTankFills: 1 });
  });

  it('says which requests were taken at the tank’s size, and which at what they drew', () => {
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(/The pumps issued [^<]*/.exec(html)?.[0]).toBe('The pumps issued 1,250 L on 4 fills from 15 Nov, the first day of pump records in the month.'
      + ' Requests came to 1,600 L: 250 L named on 1 request, 950 L for 2 full tanks at the tank’s size and 400 L for 1 full tank of unknown size, counted at what it drew.'
      + ' Departments asked for more than they drew: 1,250 L issued against 1,600 L requested (78%).');
    expect(html).toContain('Full tank, size unknown (L)');
  });

  it('counts a full tank FactorySuite gave the tank’s size among those taken at the tank’s size', () => {
    const own = report({ ops: { ...OPS, fills: [
      fill({ id: 'a', litres: 200, request: { litres: 250, fullTank: false } }),
      fill({ id: 'b', litres: 60, request: { litres: 320, fullTank: true } }),
    ] } });
    expect(own.fuel.requested).toMatchObject({ reqL: 570, reqIssuedL: 260, reqFills: 2, tankL: 320, tankFills: 1, fullTankFills: 0 });
    const html = printed(opsReportHtml(own, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(/The pumps issued [^<]*/.exec(html)?.[0]).toBe('The pumps issued 260 L on 2 fills from 15 Nov, the first day of pump records in the month.'
      + ' Requests came to 570 L: 250 L named on 1 request and 320 L for 1 full tank at the tank’s size.'
      + ' Departments asked for more than they drew: 260 L issued against 570 L requested (46%).');
  });
});

describe('Section 2’s fuel point table', () => {
  const docOf = (fills) => printed(opsReportHtml(report({ ops: { ...OPS, fills } }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
  const pointRows = (html) => {
    const at = html.indexOf('<h2>Fills, litres and the pump’s flags by fuel point');
    const t = html.slice(html.indexOf('<table', at), html.indexOf('</table>', at));
    return [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()));
  };
  const says = (html) => /<div class="note pt-says">([^<]*)<\/div>/.exec(html)?.[1];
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
    expect(pointRows(html).map((r) => [r[0], r[3]])).toEqual([['Fuel point', 'Litres'], ['DB-03', '201'], ['DB-02', '100'], ['All points', '301']]);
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
    expect(says(docOf(twice))).toContain('1 fill came within 6 hours of the same machine’s last: EX 07 (3.0 h).');
  });

  it('says what the table shows, then what its harder columns mean (user, 3 Dec 2026, of the old note: "it does not make sense or give insight")', () => {
    const html = docOf(month);
    expect(says(html)).toBe('DT-03 had a quantity flag on 9 of its 10 fills (90%), all for a sensor mismatch; DB-03, which gave out the most fuel, had the lowest rate, 8%.'
      + ' 2 fills put in more than the probe showed room for in the tank, 312 L past the room in all.'
      + ' One of them, 300 L into MTR-10, showed no rise on the probe: either that probe is faulty or the fuel went somewhere else.'
      + ' 4 fills (15%) were made between 18:00 and 06:00, all from DB-03.'
      + ' No machine was filled twice within 6 hours; the closest two fills of one machine were 9.0 hours apart (EX 07).');
    expect(html).toContain('Caution: fuel point data');
    expect(html).toContain('The fueling data may not accurately represent the dispensing points because of the tests conducted in November.');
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
  const html = () => printed(opsReportHtml(rep(), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);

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
    expect(h).toContain('The vs std column compares litres burned on the judged shifts with the standard, each machine’s register rate × its engine hours; above std as in Section 1.');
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
    expect(printed(opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html))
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
  const html = (r) => printed(opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);

  it('counts a shift as started when a machine that travels to work moved 1 km, whatever its engine-hour counter says', () => {
    const w = rep().work;
    expect([w.states.ran, w.states['not-run']]).toEqual([2, 4]);
    // the generator's 4 km is drift: it works standing still
    expect(w.neverRan.map((m) => m.machine).sort()).toEqual(['CTR-08', 'DG-09', 'HYD-01', 'WL-01']);
    expect(html(rep())).toContain('Ran: the tracker logged 15 minutes or more inside the planned window, or the machine moved 1&nbsp;km or more in it (not generators, pumps, drills or mixers, which work standing still).');
  });

  it('says beside each never-started machine what the register and the pumps record of it', () => {
    const by = Object.fromEntries(rep().work.neverRan.map((m) => [m.machine, m]));
    expect(by['WL-01']).toMatchObject({ downSince: '2026-11-23', litres: 0 });
    expect(by['HYD-01']).toMatchObject({ downSince: null, litres: 25 });
    const h = html(rep());
    expect(h).toContain('<th class="">Register and pump</th>');
    for (const s of ['Down since 23 Nov', 'Drew 25 L', 'No fuel drawn']) expect(h).toContain(s);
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
  const html = (r) => printed(opsReportHtml(r, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);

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
    const html = opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html;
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

describe('the judged shifts chart: issued, standard and burned from zero (user, 16 Dec 2026, a sketch)', () => {
  it('names each line at its end, the names kept apart', () => {
    const svg = linesChart(['1 Nov', '2 Nov', '3 Nov'], [
      { values: [0, 50, 100], stroke: '#8fa9c2', label: 'Issued 100 L' },
      { values: [0, 52, 101], dash: '3 4', stroke: '#c8963e', label: 'Standard 101 L' },
      { values: [0, 30, 60], label: 'Burned 60 L' },
    ], { h: 220, fillBetween: [0, 2] });
    for (const t of ['Issued 100 L', 'Standard 101 L', 'Burned 60 L']) expect(svg).toContain(`>${t}<`);
    const ys = ['Issued 100 L', 'Standard 101 L'].map((t) => Number(new RegExp(`y="([\\d.]+)"[^>]*>${t}<`).exec(svg)[1]));
    expect(Math.abs(ys[0] - ys[1])).toBeGreaterThanOrEqual(14.9);
    expect((svg.match(/<polyline /g) ?? []).length).toBe(3);
  });
});
describe('the judged shifts’ issued litres are their own (user, 16 Dec 2026: "we expect that the amount of issued fuel was less than what was actual burned")', () => {
  it('adds up what each judged shift kept as issued, not every fill the machine had that day', () => {
    const shift = (lineId, start, consumedL, issuedL) => ({ lineId, machine: 'EX-18', day: '2026-11-15', windowStart: `2026-11-15T${start}:00Z`, windowEnd: '2026-11-15T23:00:00Z', hours: 6, consumedL, issuedL });
    const review = { totals: { consumedL: 160, shiftStandardL: 120, shifts: { judged: 2 } },
      units: [{ id: 'v1', ref: 'EX 18', group: 'Excavators', basis: 'HOURS', rate: 10, judgedOn: 'shifts', consumedL: 160, shiftStandardL: 120 }] };
    const rep = report({
      review,
      // a fill of 500 L outside the shifts does not count
      ops: { ...OPS, fills: [fill({ id: 'a', machine: 'EX-18', litres: 500 })] },
      kept: { shifts: [shift('a', '05:00', 100, 60), shift('b', '14:00', 60, null),
        // not judged: no probe reading
        shift('c', '15:00', null, 80)] },
    });
    const d = rep.standard.shiftDays.find((x) => x.day === '2026-11-15');
    expect(d).toMatchObject({ consumedL: 160, standardL: 120, issuedL: 60, shifts: 2 });
    expect(d.issuedL).toBeLessThan(d.consumedL);
  });
});

describe('vehicles rated in km/L apart from machines rated in L/h (user, 16 Dec 2026: "we need to handle them separately and represented in their separate charts and visuals")', () => {
  const review = {
    totals: { litres: 900, judgedL: 700, excessL: 140, consumedL: 0, shiftStandardL: 0, shifts: { judged: 0 } },
    units: [
      // a light vehicle: 900 km between fills at 9 km/L allows 100 L; it took 160 L
      { id: 'v2', ref: 'T136ERL', group: 'Light vehicles', basis: 'DISTANCE', rate: 9, judgedOn: 'refills', work: 900, judgedL: 160, excessL: 60, litres: 200, usableRefills: 5, refills: 6 },
      // a generator rated in L/h
      { id: 'v3', ref: 'DG-21', group: 'Diesel generators', basis: 'HOURS', rate: 5, judgedOn: 'refills', work: 95, judgedL: 555, excessL: 80, litres: 700, usableRefills: 7, refills: 8 },
    ],
  };
  const rep = report({
    review,
    usage: new Map([['v2', { days: { '2026-11-15': { km: 180 }, '2026-11-16': { km: 90 } } }]]),
    ops: { ...OPS, fills: [fill({ id: 'a', machine: 'T136ERL', litres: 30, day: '2026-11-15' }), fill({ id: 'b', machine: 'T136ERL', litres: 12, day: '2026-11-16' })] },
  });
  it('keeps the km-rated out of the L/h table and works their standard as km ÷ km/L', () => {
    expect(rep.standard.top.map((t) => t.ref)).toEqual(['DG-21']);
    const [v] = rep.standard.km.units;
    expect(v).toMatchObject({ ref: 'T136ERL', group: 'LMV', km: 900, standardL: 100, judgedL: 160, excessL: 60, rate: 9 });
    expect(v.actual).toBeCloseTo(900 / 160, 6);
    const d = rep.standard.km.days.filter((x) => x.km);
    expect(d).toEqual([{ day: '2026-11-15', issuedL: 30, standardL: 20, km: 180 }, { day: '2026-11-16', issuedL: 12, standardL: 10, km: 90 }]);
  });
  it('reads the km and standard of the judged refills when the review gives them', () => {
    // 900 km over every refill, 720 km over the 5 judged: km/L and the standard read the judged ones
    const units = [{ ...review.units[0], judgedWork: 720, judgedStandardL: 80 }, review.units[1]];
    const [v] = report({ review: { ...review, units } }).standard.km.units;
    expect(v).toMatchObject({ km: 720, standardL: 80, judgedL: 160, exact: true });
    expect(v.actual).toBeCloseTo(720 / 160, 6);
  });
  it('gives them their own section, chart and table', () => {
    const html = printed(opsReportHtml(rep, { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: LOGOS, now: NOW }).html);
    expect(html).toContain('<h2>Vehicles rated in km/L, apart from the machines rated in L/h</h2>');
    expect(html).toContain('<h2>Vehicles rated in km/L: km per litre against the register</h2>');
    expect(html).toContain('>5.6 km/L · register 9.0 km/L</text>');
    expect(html).toContain('<h2>Vehicles rated in km/L: the most fuel above standard first</h2>');
    const l = html.indexOf('<h2>Machines rated in L/h with the most fuel above standard');
    expect(html.slice(l, html.indexOf('</table>', l))).not.toContain('T136ERL');
  });
});

describe('kmType', () => {
  it('names a bus a bus and the light vehicles LMV', () => {
    expect(kmType(null, 'KSPBUS-03', 'Other equipment')).toBe('Bus');
    expect(kmType('BUSES', 'KSP 12', 'Other equipment')).toBe('Bus');
    expect(kmType('LMV', 'T136ERL', 'Other equipment')).toBe('LMV');
    expect(kmType(null, 'T136ERL', 'Light vehicles')).toBe('LMV');
    expect(kmType(null, 'FTT 05', 'Trucks')).toBe('Trucks');
  });
});
