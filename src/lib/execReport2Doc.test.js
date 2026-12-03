import { describe, it, expect } from 'vitest';
import { buildExecReport } from './execReport';
import { execReport2Html, focusAreas, direction } from './execReport2Doc';
import { applyEdits } from './execEdits';
import { monthUnits } from './monthlyReport';

const at = (s) => Date.parse(`${s}+03:00`);
const NOW = at('2026-11-27T12:00:00');
const LOGOS = { rai: '', ogc: '' };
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
const docOf = (rep, o = {}) => execReport2Html(rep, { companyName: 'Test', orgCode: 'MENENGAI', logos: LOGOS, now: NOW, ...o });

describe('Monthly report 2, the document', () => {
  it('a page per theme, our letterhead on each, numbered to the pages built', () => {
    const { html, filename, reportNo } = docOf(buildExecReport(base()));
    // No weighbridge in this fixture: six pages, not seven
    expect(html.match(/class="page"/g)).toHaveLength(6);
    expect(html.match(/class="lh"/g)).toHaveLength(6);
    expect(html).toContain('Page 1 of 6');
    expect(html).toContain('Page 6 of 6');
    expect(html).toContain('A4 portrait');
    expect(filename).toBe('Monthly-Report-2-MENENGAI-2026-10.pdf');
    expect(reportNo).toMatch(/^MR2-/);
    for (const s of ['Executive summary', 'Fuel integrity', 'Safety performance', 'Fleet utilization', 'System health', 'The month week by week']) {
      expect(html).toContain(s);
    }
  });

  it('every page closes with what the figures mean', () => {
    const { html } = docOf(buildExecReport(base()));
    // Fuel, safety, fleet utilization and system health; the summary and the week-by-week page
    // close on their own words instead
    expect(html.match(/class="tt">Key takeaway/g)).toHaveLength(4);
  });

  it('the overview is written from the figures, and names the worst unit', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('In October, Test&rsquo;s monitored fleet ran');
    expect(html).toContain('KCH 012A alone accounts for');
    expect(html).toContain('peaking at 95 km/h where the limit is 80');
  });

  it('a figure corrected moves the sentences with it', () => {
    const rep = buildExecReport(base());
    const one = docOf(applyEdits(rep, {})).html;
    const two = docOf(applyEdits(rep, { figures: { 'safety.events': 400 } })).html;
    expect(one).toContain('Overspeeding was recorded <span class="num">1</span> time');
    expect(two).toContain('Overspeeding was recorded <span class="num">400</span> times');
    // and the correction is marked in the preview, never in the PDF
    expect(docOf(applyEdits(rep, { figures: { 'safety.events': 400 } }), { marks: true }).html).toContain('class="fig ed"');
    expect(two).not.toContain('class="fig ed"');
  });

  it('a sentence rewritten by hand stands in place of the generated one', () => {
    const rep = buildExecReport(base());
    const { html } = docOf(rep, { texts: { 'n2.over.0': 'October was a short month for us.' } });
    expect(html).toContain('October was a short month for us.');
    expect(html).not.toContain('In October, Test&rsquo;s monitored fleet ran');
  });

  it('no theft, every probe reporting: the page says so rather than leaving a hole', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('No confirmed fuel theft');
    expect(html).toContain('No fuel probes are fitted on this fleet');
  });

  it('theft cases are listed with the place, and the takeaway counts the places', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 80_000, cleanDropMl: 60_000, initialLocation: 'Molo' },
      { vehicleId: 'v2', beganAt: '2026-10-20T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 20_000, cleanDropMl: 20_000, initialLocation: 'Molo' },
    ] }));
    const { html } = docOf(rep);
    expect(html).toContain('Molo');
    expect(html).toContain('all of them at Molo');
    expect(html).toContain('Confirmed fuel theft');
  });

  it('the focus table is built from the figures, worst first, and nothing is invented', () => {
    const rep = buildExecReport(base({
      probes: [{ vehicleId: 'v1', fuelProbe: { state: 'WORKING' } }, { vehicleId: 'v2', fuelProbe: { state: 'SILENT' } }],
      repairs: [{ createdAt: '2026-10-04T08:00:00Z', resolvedAt: null }],
    }));
    const areas = focusAreas(rep);
    expect(areas.length).toBeGreaterThan(0);
    expect(areas.map((a) => a.rank)).toEqual([...areas.map((a) => a.rank)].sort((x, y) => x - y));
    expect(areas.some((a) => /Reduced visibility/.test(a.what))).toBe(true);
    expect(areas.every((a) => a.act && a.what)).toBe(true);
    const { html } = docOf(rep);
    expect(html).toContain('Recommended focus areas');
    expect(html).toMatch(/class="tag t-(high|med|low)"/);
  });

  it('nothing to flag: the table is not drawn empty', () => {
    const quiet = buildExecReport(base({ overspeeds: new Map() }));
    quiet.use.noData = 0;
    quiet.use.worked = quiet.use.units;
    quiet.use.reporting = quiet.use.units;
    expect(focusAreas(quiet)).toEqual([]);
    expect(docOf(quiet).html).toContain('Nothing this month needs attention beyond the figures above');
  });

  it('the week-by-week page counts units that moved, and never guesses a figure', () => {
    const rep = buildExecReport(base());
    expect(rep.use.weeks.map((w) => w.moved)).toEqual([3, 1, 1, 2]);
    const { html } = docOf(rep);
    expect(html).toContain('Units that moved');
    expect(html).not.toContain('~');
    expect(html).toContain('No earlier month is saved for Test yet');
  });

  it('the last week against the first, in the right direction', () => {
    expect(direction(100, 50)).toMatchObject({ word: 'down 50% on the first', down: true });
    expect(direction(100, 150)).toMatchObject({ word: 'up 50% on the first', down: false });
    expect(direction(100, 105).word).toBe('about the same as the first');
    expect(direction(0, 5)).toBeNull();
  });

  it('real weighbridge tickets add the page, the cargo card and the off-platform share', () => {
    // The tickets api/weighbridgeTonnage loadTickets brings back, through the figures themselves —
    // not a hand-made weighbridge object (operator, 3 Dec 2026: Sukari saw no weighbridge data)
    const ticket = (o) => ({ id: o.id, token: o.id, grossAt: o.at, vehicleId: o.vehicleId ?? null, vehiclePlate: o.plate ?? null,
      driverName: 'A. Driver', factoryNetWeightKg: o.millKg ?? null, netWeightKg: o.centreKg ?? null, centerName: o.where });
    const rep = buildExecReport(base({ weighbridge: [
      ticket({ id: 1, at: '2026-10-02T08:00:00Z', vehicleId: 'v1', plate: 'KCH 012A', millKg: 28_000, where: 'FACTORY' }),
      ticket({ id: 2, at: '2026-10-09T08:00:00Z', vehicleId: 'v2', plate: 'KCK 456G', millKg: 30_000, where: 'FACTORY' }),
      ticket({ id: 3, at: '2026-10-20T08:00:00Z', vehicleId: null, plate: 'KXX 999X', centreKg: 30_000, where: 'OPAPO' }),
      // outside the month: not counted
      ticket({ id: 4, at: '2026-09-20T08:00:00Z', vehicleId: 'v1', plate: 'KCH 012A', millKg: 99_000, where: 'FACTORY' }),
    ] }));
    expect(rep.weighbridge).toMatchObject({ loads: 3, tonnes: 88, units: 3 });
    const { html } = docOf(rep);
    expect(html.match(/class="page"/g)).toHaveLength(7);
    expect(html).toContain('Cargo and weighbridge');
    expect(html).toContain('Cargo weighed');
    expect(html).toContain('FACTORY');
    expect(html).toContain('OPAPO');
    // the load on a vehicle we do not track is named, and reaches the focus table
    expect(html).toContain('Not on the platform');
    expect(focusAreas(rep).some((a) => /do not track/.test(a.what))).toBe(true);
  });

  it('no tickets: no weighbridge page at all, and nothing claims a tonnage', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html.match(/class="page"/g)).toHaveLength(6);
    expect(html).not.toContain('Cargo and weighbridge');
    expect(html).not.toContain('Cargo weighed');
  });

  it('key notes print numbered, and leave blank lines when there are none', () => {
    const rep = buildExecReport(base());
    expect(docOf(rep).html).toContain('<ol class="notes"><li></li><li></li><li></li></ol>');
    const typed = docOf(rep, { notes: ['Tankers to be audited', '', ' Seatbelt campaign in December '] }).html;
    expect(typed).toContain('Tankers to be audited');
    expect(typed).toContain('Seatbelt campaign in December');
    expect(typed).not.toContain('<li></li>');
  });

  it('the seatbelt figure says where it starts, and is not shown as a zero when it cannot be read', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 4, phone: 0, covered: 0, days: {} }];
    const without = docOf(buildExecReport(base({ conduct }))).html;
    expect(without).toContain('no dashcam alarms could be read');
    const withBelt = docOf(buildExecReport(base({ conduct, dashcam: { from: at('2026-10-11T00:00:00') } }))).html;
    expect(withBelt).toContain('from 11/10');
    expect(withBelt).toContain('No seatbelt');
  });
});
