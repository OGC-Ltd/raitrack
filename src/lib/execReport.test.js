import { describe, it, expect } from 'vitest';
import { buildExecReport, filledByUnit } from './execReport';
import { execReportHtml } from './execReportDoc';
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
    expect(r.fuel.cases).toEqual([{ at: Date.parse('2026-10-02T10:00:00Z'), plate: 'KCH 012A', group: 'Tankers', where: 'Molo', litres: 60, feedback: '' }]);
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
    // One group drove: no one-bar distance or overspeed chart by group
    expect(html).not.toContain('Distance by group, km');
    expect(html).not.toContain('Overspeeds by group');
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
});
