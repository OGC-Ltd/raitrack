import { describe, it, expect } from 'vitest';
import { buildExecReport, filledByUnit, filledByWeek } from './execReport';
import { refuelsOf, summary } from './fuelFilledReport';
import { execReportHtml } from './execReportDoc';
import { applyEdits } from './execEdits';
import { monthUnits, unitFinder, monthPeriod } from './monthlyReport';

const at = (s) => Date.parse(`${s}+03:00`);
const NOW = at('2026-11-27T12:00:00');
const MENENGAI = [
  { id: 'TANKER - MENENGAI - KCH 012A', name: 'TANKER - MENENGAI - KCH 012A', vehicleId: 'v1', regPlate: 'KCH 012A', vehicleType: 'TRUCK' },
  { id: 'TANKER - MENENGAI - KCK 456G', name: 'TANKER - MENENGAI - KCK 456G', vehicleId: 'v2', regPlate: 'KCK 456G', vehicleType: 'TRUCK' },
  { id: 'FG - MENENGAI - KBT 112R', name: 'FG - MENENGAI - KBT 112R', vehicleId: 'v3', regPlate: 'KBT 112R', vehicleType: 'TRUCK' },
  { id: 'MENENGAI - KZZ 999Z', name: 'MENENGAI - KZZ 999Z', vehicleId: 'v4', regPlate: 'KZZ 999Z', vehicleType: 'TRUCK' },
];
const dayRec = (km, d) => ({ km, movingMin: km, idleMin: 10, engineOnMin: 60, readings: 100, fuelReadings: 50, dayShiftKm: km, lastAt: at(`2026-10-${d}T18:00:00`) });
const usageOf = (perDay) => ({ days: Object.fromEntries(Object.entries(perDay).map(([d, km]) => [`2026-10-${String(d).padStart(2, '0')}`, dayRec(km, String(d).padStart(2, '0'))])), nights: [] });
const { units } = monthUnits(MENENGAI);
const unit = (plate) => units.find((u) => u.plate === plate);

const base = (o = {}) => ({
  month: '2026-10', now: NOW, vehicles: MENENGAI,
  usage: new Map([['v1', usageOf({ 1: 500, 9: 500, 16: 500, 31: 500 })], ['v2', usageOf({ 2: 250, 30: 250 })], ['v3', usageOf({ 3: 1000 })], ['v4', usageOf({ 31: 0 })]]),
  overspeeds: new Map([['v1', [{ startedAt: '2026-10-01T06:00:00Z', durationSec: 30, distanceM: 500, peakKmh: 95, limitKmh: 80, driverName: 'P. Kamau' }]]]),
  conduct: [], dashcam: null, thefts: [], fills: null, probes: [], repairs: null,
  ...o,
});

describe('Monthly report 2', () => {
  it('groups add up to the fleet', () => {
    const r = buildExecReport(base());
    const t = (k) => r.use.byGroup.reduce((s, g) => s + g[k], 0);
    expect(t('units')).toBe(r.use.units);
    expect(t('worked')).toBe(r.use.worked);
    expect(t('km')).toBe(r.use.km);
    expect(r.safety.byGroup.reduce((s, g) => s + g.events, 0)).toBe(r.safety.events);
    expect(r.use.weeks.reduce((s, w) => s + w.km, 0)).toBe(r.use.km);
    expect(r.units).toHaveLength(4);
  });

  it('a unit that never moves 1 km in a day is not active, whatever its month adds up to', () => {
    const o = base();
    o.usage.set('v4', usageOf({ 3: 0.6, 10: 0.7, 12: 0.8, 31: 0.9 }));   // 3 km over the month
    const r = buildExecReport(o);
    expect(r.use).toMatchObject({ units: 4, worked: 3, reporting: 4 });
    expect(r.use.glance).toEqual({ worked: 3, idleReporting: 1, idleSilent: 0 });
    expect(r.use.km).toBeCloseTo(3503);                                   // its distance still counts
    expect(r.use.idle.map((u) => u.plate)).toEqual(['KZZ 999Z']);
    expect(r.use.weeks.map((w) => w.moved)).toEqual([3, 1, 1, 2]);
  });

  it('counts non-split moved-day thresholds cumulatively at 15, 21 and 25 days', () => {
    const usageForDays = (count) => usageOf(Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, 1])));
    const usage = new Map([
      ['v1', usageForDays(25)],
      ['v2', usageForDays(21)],
      ['v3', usageForDays(15)],
    ]);
    const report = buildExecReport(base({ usage }));
    expect(report.use.dayBands).toEqual({ twentyFivePlus: 1, twentyOnePlus: 2, fifteenPlus: 3 });
    const group = report.use.dayGroups.find((g) => g.topUnit?.plate === 'KCH 012A');
    expect(group.units25Plus).toBe(1);
    expect(group.share25Plus).toBeCloseTo(1 / group.units);
    expect(group.topUnit).toMatchObject({ plate: 'KCH 012A', days: 25, daysInPeriod: 31 });
  });

  it('counts split thresholds cumulatively using engine days and moved days', () => {
    const vehicles = [
      { id: 'SITE - WL 01', name: 'SITE - WL 01', vehicleId: 'm1', regPlate: 'WL 01', vehicleType: 'UNSPECIFIED' },
      { id: 'SITE - EX 02', name: 'SITE - EX 02', vehicleId: 'm2', regPlate: 'EX 02', vehicleType: 'EXCAVATOR' },
      { id: 'SITE - DG 03', name: 'SITE - DG 03', vehicleId: 'm3', regPlate: 'DG 03', vehicleType: 'GENERATOR' },
      { id: 'SITE - TR 04', name: 'SITE - TR 04', vehicleId: 'm4', regPlate: 'TR 04', vehicleType: 'TRUCK' },
      { id: 'SITE - LV 05', name: 'SITE - LV 05', vehicleId: 'm5', regPlate: 'LV 05', vehicleType: 'LIGHT_VEHICLE' },
    ];
    const usageFor = (count, km, engineOnMin) => {
      const days = {};
      for (let i = 1; i <= count; i += 1) {
        const day = String(i).padStart(2, '0');
        days[`2026-10-${day}`] = { ...dayRec(km, day), engineOnMin };
      }
      return { days, nights: [] };
    };
    const fuel = {
      factory: 'Test',
      lines: [{ lineId: 'plan', day: '2026-10-01', department: 'Works', machine: 'WL-01', plannedHours: 1, planStatus: 'APPROVED' }],
      issues: [],
      machines: [{ reference: 'WL-01', vehicleId: 'm1' }, { reference: 'TR-04', vehicleId: 'm4' }],
      vehicleRequests: [],
    };
    const usage = new Map([
      ['m1', usageFor(25, 0, 15)],
      ['m2', usageFor(21, 0, 15)],
      ['m3', usageFor(15, 0, 15)],
      ['m4', usageFor(1, 0, 14)],
      ['m5', usageFor(21, 1, 0)],
    ]);
    const report = buildExecReport(base({
      vehicles, usage, overspeeds: new Map(),
      plans: { fuel, kept: { shifts: [] } },
    }));
    expect(report.use.split.machinery.dayBands).toEqual({ twentyFivePlus: 1, twentyOnePlus: 1, fifteenPlus: 1 });
    expect(report.use.split.offRegister.dayBands).toEqual({ twentyFivePlus: 0, twentyOnePlus: 1, fifteenPlus: 2 });
    expect(report.use.split.others.dayBands).toEqual({ twentyFivePlus: 0, twentyOnePlus: 1, fifteenPlus: 1 });
    expect(report.use.split.dayBands.machinery).toEqual({ twentyFivePlus: 1, twentyOnePlus: 2, fifteenPlus: 3 });
    expect(report.use.dayGroups.find((g) => g.topUnit?.plate === 'SITE - WL 01').topUnit.days).toBe(25);
  });

  it('idle units, longest idle first, with their tracker', () => {
    const r = buildExecReport(base());
    expect(r.use.idle.map((x) => x.plate)).toEqual(['KZZ 999Z']);
    expect(r.use.idle[0]).toMatchObject({ lastMoved: null, silent: false });
  });

  it('top overspeeding units carry the driver and the top speed', () => {
    const r = buildExecReport(base());
    expect(r.safety.top[0]).toMatchObject({ plate: 'KCH 012A', group: 'Tankers', driver: 'P. Kamau', events: 1, peakKmh: 95, limitKmh: 80 });
  });

  it('no seatbelt: from when the dashcams reach, by group and top units; none without dashcams', () => {
    const conduct = [
      { unit: unit('KCH 012A'), accel: 900, brake: 800, corner: 0, seatbelt: 4, phone: 0, covered: 0, days: {} },
      { unit: unit('KBT 112R'), accel: 2, brake: 1, corner: 0, seatbelt: 1, phone: 2, covered: 0, days: {} },
    ];
    expect(buildExecReport(base({ conduct })).safety.seatbelt).toBeNull();
    const r = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-11T00:00:00') } }));
    expect(r.safety.seatbelt).toMatchObject({ total: 5, units: 2, whole: false, from: at('2026-10-11T00:00:00') });
    expect(r.safety.seatbelt.top[0]).toEqual({ plate: 'KCH 012A', group: 'Tankers', alerts: 4 });
    expect(r.safety.byGroup.find((g) => g.label === 'Tankers').seatbelt).toBe(4);
    expect(r.attention).toContain('4 no-seatbelt alerts on Tankers (from 11 October). p.3');
    expect(buildExecReport(base({ conduct, dashcam: { from: at('2026-09-01T00:00:00') } })).safety.seatbelt.whole).toBe(true);
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('No seatbelt from 11 October');
    expect(html).not.toContain('Harsh');
  });

  it('fuel: confirmed theft only, each case listed', () => {
    const r = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 80_000, cleanDropMl: 60_000, initialLocation: 'Molo' },
      { vehicleId: 'v3', beganAt: '2026-10-20T10:00:00Z', verdict: 'DRAIN', drainCause: 'SIPHON', stolenMl: 30_000 },
    ] }));
    expect(r.fuel.theftL).toBe(60);
    expect(r.fuel.cases).toEqual([{ at: Date.parse('2026-10-02T10:00:00Z'), vehicleId: 'v1', plate: 'KCH 012A', group: 'Tankers', where: 'Molo', litres: 60, feedback: '', note: '', driver: null }]);
    expect(r.attention[0]).toBe('Tankers lost 60 L to confirmed theft on 1 unit (KCH 012A). p.2');
  });

  it('a fill reported twice within two minutes counts once; refused fills do not count', () => {
    const find = unitFinder(units);
    const period = monthPeriod('2026-10', NOW);
    const per = filledByUnit([
      { vehicleId: 'v1', filledAt: '2026-10-05T08:00:00Z', filledMl: 200_000, verdict: 'REFILL' },
      { vehicleId: 'v1', filledAt: '2026-10-05T08:01:00Z', filledMl: 210_000, verdict: 'REFILL' },
      { vehicleId: 'v1', filledAt: '2026-10-09T08:00:00Z', filledMl: 100_000, verdict: 'REDISTRIBUTION' },
      { vehicleId: 'v3', filledAt: '2026-10-09T08:00:00Z', filledMl: 50_000 },
    ], find, period);
    expect(per.get(unit('KCH 012A').key)).toBe(210);
    expect(per.get(unit('KBT 112R').key)).toBe(50);
  });

  it('a refuel split over overlapping rows counts once, as Fuel Filled counts it; refuels hours apart both count', () => {
    const find = unitFinder(units);
    const period = monthPeriod('2026-10', NOW);
    const fills = [
      // EX-17's shape (23 Nov 2026): one pump issue on two rows six minutes apart, each measuring the whole rise
      { vehicleId: 'v1', filledAt: '2026-10-05T08:05:00Z', filledMl: 579_600, initialFuelLevelMl: 53_300, finalFuelLevelMl: 633_000, verdict: 'REFILL' },
      { vehicleId: 'v1', filledAt: '2026-10-05T08:11:00Z', filledMl: 231_500, initialFuelLevelMl: 401_500, finalFuelLevelMl: 633_000, verdict: 'REFILL' },
      // The next refuel, the same day but hours later: fuel of its own
      { vehicleId: 'v1', filledAt: '2026-10-05T14:00:00Z', filledMl: 300_000, initialFuelLevelMl: 100_000, finalFuelLevelMl: 400_000, verdict: 'REFILL' },
      // Two fills one after another at one stop (the level rose again from where the last left it): both count
      { vehicleId: 'v3', filledAt: '2026-10-20T08:00:00Z', filledMl: 40_000, initialFuelLevelMl: 10_000, finalFuelLevelMl: 50_000, verdict: 'REFILL' },
      { vehicleId: 'v3', filledAt: '2026-10-20T08:20:00Z', filledMl: 30_000, initialFuelLevelMl: 50_000, finalFuelLevelMl: 80_000, verdict: 'PENDING' },
    ];
    const per = filledByUnit(fills, find, period);
    expect(per.get(unit('KCH 012A').key)).toBeCloseTo(879.6, 6); // not 1,111.1: the 231.5 L row is the same fuel
    expect(per.get(unit('KBT 112R').key)).toBeCloseTo(70, 6);
    // The same litres as the Fuel Filled report over the same rows, and the weeks add up to it
    const total = [...per.values()].reduce((s, x) => s + x, 0);
    expect(total).toBeCloseTo(summary(refuelsOf(fills)).litres, 6);
    const weeks = filledByWeek(fills, period);
    expect(weeks.map((x) => Math.round(x * 10) / 10)).toEqual([879.6, 0, 70, 0]);
    expect(weeks.reduce((s, x) => s + x, 0)).toBeCloseTo(total, 6);
  });

  it('tanker trips: depot to MORL from the visits the month read kept, by the week they arrived', () => {
    const usage = base().usage;
    const d = (s) => Date.parse(`${s}+03:00`);
    usage.set('v1', { ...usage.get('v1'), visits: [
      { place: 'depot', in: d('2026-10-02T06:00:00'), out: d('2026-10-02T08:00:00') }, { place: 'morl', in: d('2026-10-03T04:00:00'), out: d('2026-10-03T09:00:00') },
      { place: 'depot', in: d('2026-10-24T06:00:00'), out: d('2026-10-24T10:00:00') }, { place: 'morl', in: d('2026-10-25T12:00:00'), out: d('2026-10-25T13:00:00') },
    ] });
    usage.set('v2', { ...usage.get('v2'), visits: [{ place: 'depot', in: d('2026-10-30T06:00:00'), out: d('2026-10-31T20:00:00') }] });
    const r = buildExecReport(base({ usage, tankerGroup: 'Tankers' }));
    expect(r.ops).toMatchObject({ kind: 'tankers', tankers: 2, trips: 2, tankersWithTrip: 1, avgHours: 23 });
    expect(r.ops.byWeek.map((w) => w.trips)).toEqual([1, 0, 0, 1]);
    expect(r.ops.longest).toMatchObject({ plate: 'KCH 012A', hours: 26 });
    expect(r.ops.fastest.label).toBe('1–7');
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html.replace(/<[^>]+>/g, '')).toContain('23.0 h average, depot to MORL');
    expect(buildExecReport(base()).ops).toBeNull();
  });

  it('time over the limit in minutes, hours and minutes above an hour; the weeks in plain words', async () => {
    const { timeWords } = await import('./execReportDoc');
    expect(timeWords(0.3)).toBe('18 min');
    expect(timeWords(2.25)).toBe('2 h 15 min');
    expect(timeWords(3)).toBe('3 h');
    const r = buildExecReport(base({ overspeeds: new Map([['v1', [
      { startedAt: '2026-10-02T06:00:00Z', durationSec: 30, distanceM: 1 },
      { startedAt: '2026-10-23T06:00:00Z', durationSec: 30, distanceM: 1 }, { startedAt: '2026-10-24T06:00:00Z', durationSec: 30, distanceM: 1 },
      { startedAt: '2026-10-25T06:00:00Z', durationSec: 30, distanceM: 1 },
    ]]]) }));
    expect(r.brief[1]).toBe('4 overspeeds this month, rising from 1 in the first week (1–7 Oct) to 3 in the last week (22–31 Oct).');
  });

  it('overspeeds as counts; key notes numbered, or blank lines to write on', () => {
    const r = buildExecReport(base());
    expect(r.attention).toContain('Tankers had the most overspeeds: 1 overspeed on 1 unit. p.3');
    const logos = { rai: '', ogc: '' };
    const blank = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos, now: NOW }).html;
    expect(blank).toContain('Key notes');
    expect(blank.match(/<li><br><\/li>/g)).toHaveLength(3);
    expect(blank).not.toContain('per 1,000 km');
    expect(blank).not.toContain('Fleets filter');
    expect(blank).toContain('Fleet utilization');
    const typed = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos, now: NOW, notes: ['Tankers to be audited', '', ' Seatbelt campaign in December '] }).html;
    expect(typed).toContain('<ol class="pts"><li>Tankers to be audited</li><li>Seatbelt campaign in December</li></ol>');
    expect(blank).toContain('Policy breaches');
    expect(blank).toContain('share of all breaches');
  });

  it('the document has five pages (the unit list only when asked for), a block without data says why', () => {
    const r = buildExecReport(base());
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html.match(/class="page"/g)).toHaveLength(5);
    expect(html).toContain('Page 5 of 5');
    expect(html).not.toContain('Appendix');
    const withList = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW, appendix: true }).html;
    expect(withList).toContain('Page 6 of 6');
        expect(html).toContain('No dashcam alarms could be read for this month.');
    // No placeholder for figures that do not exist yet (operator, 1 Dec 2026: the whitespace)
    expect(html).not.toContain('Comes with its server step');
  });

  it('a thin month leaves out what only repeats a total, and the pages after the summary may share a page', () => {
    // Only the tankers moved: one group with distance, and no theft
    const r = buildExecReport(base({ usage: new Map([['v1', usageOf({ 1: 500, 9: 500 })], ['v2', usageOf({ 2: 250 })]]) }));
    expect(r.use.byGroup.filter((g) => g.km > 0).length).toBe(1);
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    // One group drove: no one-bar distance chart; overspeeds by group stands in for the month in brief
    expect(html).not.toContain('Distance by group, km');
    expect(html).toContain('Overspeeds by group');
    expect(html).not.toContain('The month in brief');
    // No theft: one line, not two empty blocks and an empty case table
    expect(html).toContain('No theft was confirmed this month.');
    expect(html).not.toContain('Confirmed theft, each case');
    expect(html).not.toContain('Confirmed theft by group, L');
    // Four cards, no dashed placeholder card
    expect(html).toContain('class="cards" style="--n:4"');
    expect(html).not.toContain('card off');
    // The summary keeps its own page; the four after it are packed in the document itself
    expect(html.match(/<div class="page" data-pack/g)).toHaveLength(4);
    expect(html).toContain('<div id="flow">');
    expect(html).toContain('data-pages');
  });

  it('a month with groups to compare and theft keeps its charts and case table', () => {
    const r = buildExecReport(base({
      usage: new Map([['v1', usageOf({ 1: 500 })], ['v3', usageOf({ 3: 1000 })], ['v4', usageOf({ 4: 200 })]]),
      thefts: [{ vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 80_000, cleanDropMl: 60_000, initialLocation: 'Molo' }],
    }));
    expect(r.use.byGroup.filter((g) => g.km > 0).length).toBeGreaterThan(1);
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('Distance by group, km');
    expect(html).toContain('Confirmed theft, each case');
    expect(html).toContain('Confirmed theft by group, L');
  });

  it('machinery against the work plan: hours run and fuel by department, never ran, worked with no plan', () => {
    const line = (lineId, day, department, machine, plannedHours, fuelL, o = {}) => ({ lineId, day, department, machine, plannedHours, planStatus: 'APPROVED', issuedLitres: 0, ...fuelL, ...o });
    const fuel = {
      factory: 'MUFINDI PAPER MILLS',
      lines: [
        line('a', '2026-10-05', 'Agriculture', 'EX-01', 10, { requestLitres: 200, issuedLitres: 180 }),
        line('b', '2026-10-06', 'Agriculture', 'EX-01', 10, { litresRequested: 100 }),
        // Same machine, same shift on a second plan: one window, its hours counted once
        line('b2', '2026-10-06', 'Agriculture', 'EX-01', 10, {}),
        line('x', '2026-10-06', 'Factory', 'DZ-02', 8, { requestLitres: 999 }, { planStatus: 'DRAFT' }),
        line('c', '2026-10-06', 'Factory', 'DZ-02', 8, { needLitres: 50, issuedLitres: 40 }),
        // Submitted, or missed (its day passed undecided): not counted, as FactorySuite does not
        line('s', '2026-10-07', 'Factory', 'DZ-02', 8, { requestLitres: 70 }, { planStatus: 'SUBMITTED' }),
        line('y', '2026-10-08', 'Factory', 'DZ-02', 8, { requestLitres: 70 }, { planStatus: 'MISSED' }),
        line('d', '2026-10-20', 'Factory', 'TR-03', 8, {}),
        line('e', '2026-09-30', 'Factory', 'DZ-02', 8, {}),
      ],
      // Every fuelling at the pump, plan or none (Transport's bus fuels on a vehicle request)
      issues: [{ day: '2026-10-05', litres: 180, department: 'Agriculture' }, { day: '2026-10-06', litres: 60, department: 'FACTORY' }, { day: '2026-10-07', litres: 25.5, department: 'Transport', machine: 'BUS-1', flags: ['Operator mismatch'] }, { day: '2026-11-01', litres: 99, department: 'Transport' }],
      machines: [{ reference: 'EX-01', vehicleId: 'v9' }, { reference: 'DZ-02', vehicleId: 'v8' }, { reference: 'TR-03', vehicleId: null }, { reference: 'BUS-1', vehicleId: 'v2' }, { reference: 'WL-07', vehicleId: 'v1' }],
      vehicleRequests: [{ machine: 'BUS-1' }],
    };
    const win = (lineId, machine, day, start, hours, run) => ({ lineId, machine, day, windowStart: `${day}T${start}:00.000Z`, windowEnd: new Date(Date.parse(`${day}T${start}:00Z`) + hours * 3_600_000).toISOString(), hours: run });
    const kept = { shifts: [
      win('a', 'EX-01', '2026-10-05', '03:00', 10, 8),
      win('b', 'EX-01', '2026-10-06', '03:00', 10, 0),
      win('b2', 'EX-01', '2026-10-06', '03:00', 10, 0),
      win('c', 'DZ-02', '2026-10-06', '05:00', 8, 0.1),
    ] };
    expect(buildExecReport(base()).machinery).toBeNull();
    const r = buildExecReport(base({ plans: { fuel, kept } }));
    const m = r.machinery;
    // Hours planned are FactorySuite's (every approved line); run is judged on the tracked windows (28 h)
    expect(m).toMatchObject({ planFrom: '2026-10-05', whole: false, shifts: 5, machines: 3, judged: 4, ran: 1, notRun: 3, hoursPlanned: 46, hoursTracked: 28, fuelPlannedL: 350, fuelIssuedL: 265.5, fuellings: 3 });
    expect(m.hoursRun).toBeCloseTo(8.1);
    expect(m.runShare).toBeCloseTo(8.1 / 28);
    expect(m.byDept.map((d) => [d.label, d.shifts, d.hoursPlanned, d.fuelPlannedL, d.fuelIssuedL])).toEqual([['Agriculture', 3, 30, 300, 180], ['Factory', 2, 16, 50, 60], ['Transport', 0, 0, 0, 25.5]]);
    expect(m.byDept[0].runShare).toBeCloseTo(0.4);
    expect(m.byDept[2].noPlan).toBe(true);
    // DZ-02 never ran a judged shift; TR-03 is not one of our units, so it is not judged
    expect(m.neverRan.map((x) => x.machine)).toEqual(['DZ-02']);
    // WL-07 (KCH 012A) ran its engine on 9, 16 and 31 October with no plan (an hour each); BUS-1 runs on vehicle requests
    expect(m.noPlan).toEqual([{ machine: 'WL-07', plate: 'KCH 012A', group: 'Tankers', days: 3, hours: 3 }]);
    expect(m.weeks[0]).toMatchObject({ hoursPlanned: 38, hoursTracked: 28 });
    // Fuel apart: machinery from the pump, the other units from their probes
    expect(r.fuel.split.machinery).toMatchObject({ litres: 265.5, fuellings: 3, flagged: 1 });
    expect(r.fuel.split.machinery.byDept.map((d) => d.label)).toEqual(['Agriculture', 'FACTORY', 'Transport']);
    // Utilization apart: v9/v8 are not our units here, so the machinery is WL-07 (v1) and BUS-1 (v2)
    // Engine hours against planned hours over the plans' days (from 5 October): 4 h of the month's 6
    expect(r.use.split.machinery).toMatchObject({ units: 2, worked: 2, engineH: 4, engineMonthH: 6, planFrom: '2026-10-05', whole: false });
    expect(r.machinery).toMatchObject({ shifts: 5, machineShifts: 4 });
    expect(r.coverage).toMatchObject({ plansFrom: '2026-10-05', pumpFrom: '2026-10-05', beltFrom: null });
    expect(r.use.split.others).toMatchObject({ units: 2, worked: 1, km: 1000 });
    // The reads are not changed
    expect(fuel.lines[0]).not.toHaveProperty('state');

    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'KASULU', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('Machinery against the work plan');
    expect(html).toContain('operations planned from 5 October, on 4 machine-shifts');
    expect(html).toContain('Planned hours run');
    expect(html).toContain('class="cards" style="--n:5"');
    expect(html).toContain('data-max-pages="6"');
    expect(html).toContain('Machinery: litres issued by department');
    expect(html).toContain('Other units: fuel probes');
    expect(html).toContain('Machinery, engine hours');
    expect(html).toContain('Other units, distance');
    expect(html).toContain('Ran with no plan');

    // A department's hours corrected: the totals and the share follow
    const e = applyEdits(r, { figures: { 'mach.d.0.hoursRun': 10 } });
    expect(e.machinery.byDept[0].runShare).toBeCloseTo(0.5);
    expect(e.machinery.hoursRun).toBeCloseTo(10.1);
  });

  it('machines are judged on their engines, on the register or not; a generator never by distance', () => {
    const MUFINDI = [
      { id: 'MUFINDI - WL 07', name: 'MUFINDI - WL 07', vehicleId: 'w1', regPlate: 'WL 07', vehicleType: 'UNSPECIFIED' },
      { id: 'MUFINDI - EX 15', name: 'MUFINDI - EX 15', vehicleId: 'w2', regPlate: 'EX 15', vehicleType: 'EXCAVATOR' },
      { id: 'MUFINDI: DG 09', name: 'MUFINDI: DG 09', vehicleId: 'w3', regPlate: 'DG 09', vehicleType: 'UNSPECIFIED' },
      { id: 'MUFINDI: FTT 02', name: 'MUFINDI: FTT 02', vehicleId: 'w4', regPlate: 'FTT 02', vehicleType: 'TRUCK' },
      { id: 'MUFINDI - LMV 40', name: 'MUFINDI - LMV 40', vehicleId: 'w5', regPlate: 'LMV 40', vehicleType: 'LIGHT_VEHICLE' },
    ];
    // [day, km, engine minutes]
    const daysOf = (list) => ({ days: Object.fromEntries(list.map(([d, km, eng]) => [`2026-10-${d}`, { ...dayRec(km, d), engineOnMin: eng }])), nights: [] });
    const usage = new Map([
      ['w1', daysOf([['05', 0, 300]])],
      // Dug all day on two days without going anywhere
      ['w2', daysOf([['05', 0.4, 360], ['06', 0.4, 360]])],
      // A genset's drift: 30 km on paper
      ['w3', daysOf([['07', 30, 600]])],
      ['w4', daysOf([['08', 120, 200]])],
      ['w5', daysOf([['09', 0, 0]])],
    ]);
    const fuel = { factory: 'MUFINDI PAPER MILLS', lines: [{ lineId: 'a', day: '2026-10-05', department: 'Roads', machine: 'WL-07', plannedHours: 8, planStatus: 'APPROVED', issuedLitres: 0 }], issues: [], machines: [{ reference: 'WL-07', vehicleId: 'w1' }], vehicleRequests: [] };
    const r = buildExecReport(base({ vehicles: MUFINDI, usage, overspeeds: new Map(), plans: { fuel, kept: { shifts: [] } } }));
    const s = r.use.split;
    expect(s.machinery).toMatchObject({ units: 1, worked: 1, engineH: 5, plannedH: 8 });
    // Not on the register: the excavator and the generator by engine hours, with no plan
    const rows = (list) => list.map((g) => [g.label, g.units, g.worked, g.engineH ?? g.km]).sort((a, b) => a[0].localeCompare(b[0]));
    expect(s.offRegister).toMatchObject({ units: 2, worked: 2, engineH: 22, plannedH: 0 });
    expect(rows(s.offRegister.byGroup)).toEqual([['Excavator', 1, 1, 12], ['Generator', 1, 1, 10]]);
    // The rest by distance: the generator's 30 km are not anyone's distance
    expect(s.others).toMatchObject({ units: 2, worked: 1, km: 120 });
    expect(rows(s.others.byGroup)).toEqual([['Light Vehicle', 1, 0, 0], ['Truck', 1, 1, 120]]);
    expect(s.others.idle.map((x) => x.plate)).toEqual(['MUFINDI - LMV 40']);
    // Page 1's "units that worked" counts by the same rule: four of five, not the two that moved
    expect(r.use).toMatchObject({ units: 5, worked: 4 });
    expect(applyEdits(r, {}).use.worked).toBe(4);
    // Without FactorySuite too: a machine by its engine, a vehicle by distance (user, 1 Jan 2027)
    expect(buildExecReport(base({ vehicles: MUFINDI, usage, overspeeds: new Map() })).use.worked).toBe(4);

    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'KASULU', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('Other machines, engine hours');
    expect(html).toContain('Other vehicles, distance');
  });

  it('the November review: machines carry no distance, no data is not idle, the sources say when they start, the weightiest point first', () => {
    const MUFINDI = [
      { id: 'MUFINDI - EX 15', name: 'MUFINDI - EX 15', vehicleId: 'w2', regPlate: 'EX 15', vehicleType: 'EXCAVATOR' },
      { id: 'MUFINDI: DG 09', name: 'MUFINDI: DG 09', vehicleId: 'w3', regPlate: 'DG 09', vehicleType: 'UNSPECIFIED' },
      { id: 'MUFINDI: FTT 02', name: 'MUFINDI: FTT 02', vehicleId: 'w4', regPlate: 'FTT 02', vehicleType: 'TRUCK' },
      { id: 'MUFINDI - LMV 40', name: 'MUFINDI - LMV 40', vehicleId: 'w5', regPlate: 'LMV 40', vehicleType: 'LIGHT_VEHICLE' },
    ];
    const daysOf = (list) => ({ days: Object.fromEntries(list.map(([d, km, eng]) => [`2026-10-${d}`, { ...dayRec(km, d), engineOnMin: eng }])), nights: [] });
    // LMV 40's tracker sent nothing all month
    const usage = new Map([['w2', daysOf([['05', 18, 360]])], ['w3', daysOf([['07', 30, 600]])], ['w4', daysOf([['08', 120, 200]])]]);
    const issue = (n, flagged) => ({ day: '2026-10-20', litres: 50, department: n % 2 ? 'Roads' : 'Factory', machine: 'EX-15', flags: flagged ? ['Operator mismatch'] : [] });
    const fuel = {
      factory: 'MUFINDI PAPER MILLS', machines: [], vehicleRequests: [],
      lines: [{ lineId: 'a', day: '2026-10-14', department: 'Roads', machine: 'GR-01', plannedHours: 8, planStatus: 'APPROVED', issuedLitres: 0 }],
      issues: Array.from({ length: 10 }, (_, n) => issue(n, n < 5)),
    };
    const r = buildExecReport(base({ vehicles: MUFINDI, usage, overspeeds: new Map(), plans: { fuel, kept: { shifts: [] } } }));
    // The excavator's 18 km on a lowbed and the generator's 30 km of drift are nobody's distance
    expect(r.use.km).toBe(120);
    const g = Object.fromEntries(r.use.byGroup.map((x) => [x.label, x]));
    expect(g.Excavator).toMatchObject({ km: 0, noDistance: true });
    expect(g.Generator).toMatchObject({ km: 0, noDistance: true });
    expect(g.Truck.noDistance).toBe(false);
    expect(r.units.find((x) => x.plate === 'MUFINDI: DG 09')).toMatchObject({ km: null, night: null });
    // Three worked (two engines ran, the truck moved); the light vehicle is no data, not idle
    expect(r.use).toMatchObject({ units: 4, worked: 3, noData: 1, reporting: 3 });
    expect(r.use.glance).toEqual({ worked: 3, idleReporting: 0, idleSilent: 1 });
    expect(r.coverage).toMatchObject({ units: 4, reporting: 3, plansFrom: '2026-10-14', pumpFrom: '2026-10-20' });
    // Half the pump's fuellings flagged comes before the trackers that sent nothing
    expect(r.attention[0]).toBe('5 of 10 pump fuellings were flagged (50%), the most in Factory (3). p.2');
    expect(r.attention[1]).toBe('1 tracker sent no data all month (25% of the fleet): those units cannot be judged. p.6');

    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'KASULU', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('Vehicle distance');
    expect(html).toContain('No data all month');
    expect(html).toContain('work plans from 14 October · pump records from 20 October');
  });

  it('repairs from FactorySuite job cards: opened, released, in at month end; cancelled left out', () => {
    const card = (n, checkedInAt, o = {}) => ({ cardNumber: `JC-${n}`, machine: o.machine ?? 'EX-01', status: o.status ?? 'RELEASED', category: o.category ?? 'MINOR', source: 'WORKSHOP_RAISED', checkedInAt, releasedAt: o.releasedAt ?? null, workCompletedAt: o.workCompletedAt ?? null });
    const cards = [
      card(1, '2026-10-02T06:00:00Z', { releasedAt: '2026-10-02T10:00:00Z' }),
      card(2, '2026-10-03T06:00:00Z', { releasedAt: '2026-10-04T06:00:00Z', category: 'MAJOR' }),
      card(3, '2026-10-30T06:00:00Z', { status: 'COMPLETED', workCompletedAt: '2026-10-30T09:00:00Z', machine: 'DZ-02' }),
      card(4, '2026-10-31T06:00:00Z', { status: 'IN_PROGRESS', machine: 'DZ-02' }),
      card(5, '2026-10-10T06:00:00Z', { status: 'CANCELLED' }),
      // In from September, released in October: released this month, not opened
      card(6, '2026-09-29T06:00:00Z', { releasedAt: '2026-10-01T06:00:00Z' }),
    ];
    const r = buildExecReport(base({ repairs: [], jobCards: { cards } }));
    expect(r.monitoring.repairs).toMatchObject({ source: 'factorysuite', raised: 4, closed: 3, inAtEnd: 2, doneWaiting: 1, stillIn: 1, major: 1 });
    expect(r.monitoring.repairs.medianHours).toBeCloseTo(24);
    expect(r.monitoring.repairs.top[0]).toMatchObject({ machine: 'DZ-02', cards: 2 });
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'KASULU', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('FactorySuite job cards');
  });

  it('a figure shown in a table is not drawn again as a chart beside it', () => {
    const r = buildExecReport(base({ usage: new Map([['v1', usageOf({ 1: 500 })], ['v3', usageOf({ 3: 1000 })], ['v4', usageOf({ 4: 200 })]]) }));
    const { html } = execReportHtml(r, { companyName: 'Test', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('The three breaches by group');
    expect(html).not.toContain('Share of each group that worked');
    expect(html).toContain('data-max-pages="5"');
  });
});

// ── Weighbridge ─────────────────────────────────────────────────────────────
// Operator, 3 Dec 2026: "for the current monthly report that is live, can we
// add weighbridge data for the organizations that do have". So the tonnage is
// added for the fleets with scales and nothing changes for the rest — the
// report other organisations already receive must come out exactly as before.
describe('the weighbridge, where the organisation has scales', () => {
  const ticket = (x) => ({
    id: x.id, token: x.id, tokenAt: x.at, grossAt: x.at, vehicleId: x.vehicleId ?? null,
    vehiclePlate: x.plate ?? null, driverName: 'A. Driver',
    factoryNetWeightKg: x.mill ?? null, netWeightKg: x.centre ?? null, centerName: x.where ?? null,
  });
  // Three loads inside October and one outside it, across two weighing points
  const TICKETS = [
    ticket({ id: 't1', at: '2026-10-02T08:00:00Z', vehicleId: 'v1', plate: 'KCH 012A', mill: 28_000, centre: 27_500, where: 'Mill' }),
    ticket({ id: 't2', at: '2026-10-09T08:00:00Z', vehicleId: 'v1', plate: 'KCH 012A', mill: 30_000, centre: 29_000, where: 'Mill' }),
    ticket({ id: 't3', at: '2026-10-16T08:00:00Z', vehicleId: null, plate: 'T 777 ZZZ', centre: 12_000, where: 'Outstation' }),
    ticket({ id: 't4', at: '2026-09-28T08:00:00Z', vehicleId: 'v1', plate: 'KCH 012A', mill: 99_000, centre: 98_000, where: 'Mill' }),
  ];
  const wb = (o = {}) => buildExecReport(base({ weighbridge: TICKETS, ...o })).weighbridge;
  const html = (o = {}) => execReportHtml(buildExecReport(base(o)), {
    companyName: 'Menengai Oil Refineries Ltd', orgCode: 'MENENGAI', logos: { rai: 'a', ogc: 'b' }, now: NOW,
  }).html;

  it('is null for an organisation with no scales, and adds no page', () => {
    expect(buildExecReport(base()).weighbridge).toBeNull();
    const page = html();
    expect(page).not.toContain('Weighbridge');
    expect(page).not.toContain('Tonnage weighed');
    // And the report keeps the page count it had
    expect(page).toContain('data-max-pages="5"');
  });

  it('weighs only the loads inside the month', () => {
    const w = wb();
    // The 28 September load is last month's
    expect([w.loads, w.tonnes]).toEqual([3, 68.5]);
    expect(w.avgTonnes).toBe(22.8);
    expect(w.days).toBe(3);
  });

  it('uses the ticket net reported by the weighbridge page, not the factory-leg net', () => {
    const w = wb({
      weighbridge: [ticket({ id: 'x', at: '2026-10-02T08:00:00Z', plate: 'KCH 012A', mill: 28_000, centre: 27_500, where: 'Mill' })],
    });
    expect([w.loads, w.tonnes]).toEqual([1, 27.5]);
    expect(w.toMill).toBe(1);
  });

  it('matches Weighbridges page totals: ticket time, centre net, and tickets with no net', () => {
    const w = buildExecReport(base({ weighbridge: [
      { id: 'wb1', tokenAt: '2026-10-02T08:00:00Z', grossAt: '2026-11-02T08:00:00Z', vehiclePlate: 'KCH 012A', netWeightKg: 19000, factoryNetWeightKg: 18000 },
      { id: 'wb2', tokenAt: '2026-10-03T08:00:00Z', grossAt: '2026-10-03T08:00:00Z', vehiclePlate: 'KCH 012A', netWeightKg: null, grossWeightKg: 43000, tareWeightKg: 18000 },
      { id: 'wb3', tokenAt: '2026-11-02T08:00:00Z', grossAt: '2026-10-02T08:00:00Z', vehiclePlate: 'KCH 012A', netWeightKg: 50000 },
      { id: 'wb4', tokenAt: '2026-10-04T08:00:00Z', grossAt: '2026-10-04T08:00:00Z', vehiclePlate: 'KCH 012A', netWeightKg: 82000 },
    ] })).weighbridge;
    expect([w.loads, w.tonnes]).toEqual([3, 101]);
  });

  it('buckets the month into the report’s own weeks', () => {
    expect(wb().byWeek.map((x) => [x.label, x.loads, x.tonnes])).toEqual([
      ['1–7', 1, 27.5], ['8–14', 1, 29], ['15–21', 1, 12], ['22–31', 0, 0],
    ]);
    expect(wb().busiestWeek.label).toBe('8–14');
  });

  it('credits tonnage to the fleet group of the unit the scale weighed', () => {
    const groups = wb().byGroup;
    // KCH 012A is a Menengai tanker; T 777 ZZZ is on no fleet, so it is named as such rather than dropped
    const onPlatform = groups.filter((g) => g.key);
    expect(onPlatform.reduce((t, g) => t + g.tonnes, 0)).toBe(56.5);
    const off = groups.find((g) => !g.key);
    expect([off.label, off.loads, off.tonnes]).toEqual(['Not on the platform', 1, 12]);
    // Every load is in exactly one group, so the groups add up to the month
    expect(groups.reduce((t, g) => t + g.loads, 0)).toBe(wb().loads);
    expect(groups.reduce((t, g) => t + g.tonnes, 0)).toBe(wb().tonnes);
  });

  it('ranks weighing points and units by tonnage', () => {
    expect(wb().byCentre.map((c) => [c.label, c.tonnes])).toEqual([['Mill', 56.5], ['Outstation', 12]]);
    expect(wb().top[0]).toMatchObject({ label: 'KCH 012A', loads: 2, tonnes: 56.5 });
  });

  it('prints its own page and a card, and raises the page count', () => {
    const page = html({ weighbridge: TICKETS });
    expect(page).toContain('Tonnage weighed');
    expect(page).toContain('Tonnage by week');
    expect(page).toContain('Tonnage by fleet group');
    expect(page).toContain('Tonnage by weighing point');
    expect(page).toContain('data-max-pages="6"');
    expect(page).toContain('data-section="Weighbridge"');
    // The scales' own coverage is stated, so a part-month of tickets is not read as a quiet month
    expect(page).toMatch(/Scale records run 2 October to 16 October/);
  });

  it('never prints a broken figure', () => {
    for (const page of [html(), html({ weighbridge: TICKETS }), html({ weighbridge: [] })]) {
      expect(page.split('<script>')[0]).not.toMatch(/undefined|NaN|Infinity/);
    }
  });
});



