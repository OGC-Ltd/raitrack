import { describe, it, expect } from 'vitest';
import { buildExecReport } from './execReport';
import { execReport2Html, direction } from './execReport2Doc';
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
    expect(html.match(/class="page"/g)).toHaveLength(7);
    expect(html.match(/class="lh"/g)).toHaveLength(7);
    expect(html).toContain('Page 1 of 7');
    expect(html).toContain('Page 7 of 7');
    expect(html).toContain('A4 portrait');
    expect(filename).toBe('Monthly-Report-2-MENENGAI-2026-10.pdf');
    expect(reportNo).toMatch(/^MR2-/);
    for (const s of ['Executive summary', 'Fuel', 'Safety performance', 'Worst offenders', 'Units with most recorded policy breaches', 'Fleet utilization', 'System health', 'The month week by week']) {
      expect(html).toContain(s);
    }
  });

  it('every page closes with what the figures mean', () => {
    const { html } = docOf(buildExecReport(base()));
    // Fuel, safety, fleet utilization and system health close on a Key insight; the summary and
    // the week-by-week page close on their own words instead
    expect(html.match(/class="tt">Key insight/g)).toHaveLength(5);
  });

  it('each paragraph of the overview carries its own heading', () => {
    // no weighbridge here, so the weighbridge heading is not printed and the rest keep their own
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('<div class="part-h">Overall</div>');
    expect(html).toContain('<div class="part-h">Incidents</div>');
    expect(html).toContain('<div class="part-h">Tracking system and hardware</div>');
    expect(html).not.toContain('Weighbridge activities');
  });

  it('the overview opens on the month, the units that ran and the distance', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('During the month, <span class="num">3</span> of the <span class="num">4</span> units reporting telemetry were in active service');
    expect(html).toContain('3,500 km');
    // no fills read: the page says so rather than printing a cost from nothing
    expect(html).toContain('Fuel dispensing was not recorded for the period');
    expect(html).not.toContain('KSh');
  });

  it('fuel filled is priced at the dashboard’s own rate, and never called fuel burnt', () => {
    const fills = [
      { vehicleId: 'v1', filledAt: '2026-10-05T08:00:00Z', filledMl: 100_000, verdict: 'REFILL' },
      { vehicleId: 'v2', filledAt: '2026-10-06T08:00:00Z', filledMl: 50_000, verdict: 'REFILL' },
    ];
    const rep = buildExecReport(base({ fills }));
    const { html } = docOf(rep);
    const litres = rep.fuel.filled.total;
    expect(litres).toBeGreaterThan(0);
    expect(html).toContain(`${litres.toLocaleString('en-GB')} litres`);
    expect(html).toContain(`KSh ${(litres * 180).toLocaleString('en-GB')}`);
    expect(html).toContain('a standard rate of KSh 180 per litre');
    expect(html).toContain('figures estimated as per the fuel probes');
    expect(html).toContain('fuel dispensed into tanks rather than fuel consumed');
  });

  it('the breaches are ranked by share, and theft is counted as the critical case', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 9, phone: 0, covered: 0, days: { '2026-10-02': { harsh: 0, dashcam: 9, belt: 9 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } }));
    const { html } = docOf(rep);
    expect(html).toContain('policy');
    expect(html).toContain('represented the largest share of policy breaches at');
    expect(html).toContain('No confirmed case of fuel theft was recorded during the period');
  });

  it('the hardware paragraph ranks the faults and makes the probe point', () => {
    const rep = buildExecReport(base({
      // "sending no data" is a probe whose unit read no fuel in the last week of the month: v3 last
      // moved on the 3rd, v1 was still reading on the 31st
      probes: [{ vehicleId: 'v1', fuelSensor: { fitted: true } }, { vehicleId: 'v3', fuelSensor: { fitted: true } }],
    }));
    const { html } = docOf(rep);
    expect(html).toContain('On equipment status,');
    expect(html).toContain('fuel probe returned no data');
    expect(html).toContain('a probe that is not reporting cannot detect a drain');
  });

  it('neither the focus table nor the cards are on the page: the paragraphs carry it', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).not.toContain('Recommended focus areas');
    expect(html).not.toContain('class="tag t-high"');
    expect(html).not.toContain('Strategic overview');
    expect(html).not.toContain('Key findings');
    // "Prepared for" went with them; the organisation stands on its own
    expect(html).toContain('<strong>Test</strong></div>');
    expect(html).not.toContain('Prepared for');
  });

  it('the cards are dark and carry an icon', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toMatch(/<div class="kpi"><div class="kpi-ic"><svg/);
  });

  it('landscape prints the same report on a wider page', () => {
    const rep = buildExecReport(base());
    const tall = docOf(rep).html;
    const wide = docOf(rep, { landscape: true }).html;
    expect(tall).toContain('A4 portrait');
    expect(tall).toContain('width:210mm; height:297mm');
    expect(wide).toContain('A4 landscape');
    expect(wide).toContain('width:297mm; height:210mm');
    // the same pages, with the same figures, in the same order
    expect(wide.match(/class="page"/g)).toHaveLength(tall.match(/class="page"/g).length);
    for (const s of ['Overview of the month', 'Trend analysis', 'Fuel', 'System health']) expect(wide).toContain(s);
    // and the sentences run in columns, which only landscape does
    expect(wide).toContain('column-count:2');
    expect(tall).not.toContain('column-count:2');
  });

  it('trend analysis: the breaches and the theft, first week against last', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 5, phone: 0, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 4, belt: 4 }, '2026-10-28': { harsh: 0, dashcam: 1, belt: 1 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } }));
    expect(rep.safety.weeks.map((w) => w.seatbelt)).toEqual([4, 0, 0, 1]);
    const { html } = docOf(rep);
    expect(html).toContain('Trend analysis');
    // the sentence the operator approved: the verb once per direction, the percentage with both figures
    expect(html).toContain('Between the first and last weeks of the period,');
    expect(html).toContain('seatbelt non-compliance declined by 75% (4 to 1)');
  });

  it('shows each trend measure in its own weekly bar group', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 5, phone: 0, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 4, belt: 4 }, '2026-10-28': { harsh: 0, dashcam: 1, belt: 1 } } }];
    const rep = buildExecReport(base({
      conduct,
      dashcam: { from: at('2026-10-01T00:00:00') },
      thefts: [{ vehicleId: 'v1', beganAt: '2026-10-28T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 26_000, cleanDropMl: 26_000 }],
    }));
    rep.safety.weeks = rep.safety.weeks.map((week, i) => ({ ...week, night: [237, 231, 230, 316][i] }));
    rep.fuel.weeks = rep.fuel.weeks.map((week, i) => ({ ...week, theftL: [0, 12, 17, 26][i] }));
    const { html } = docOf(rep);
    const chart = html.match(/<div class="chart"><div class="wkgrid"[\s\S]*?<\/div><\/div>\s*<p class="narrative">/);
    expect(chart).not.toBeNull();
    expect((chart[0].match(/class="wkcol"/g) ?? [])).toHaveLength(4);
    expect(chart[0]).toContain('No seatbelt');
    expect(chart[0]).toContain('Overspeeding');
    expect(chart[0]).toContain('Night driving');
    expect(chart[0]).toContain('Confirmed theft, L');
    expect(chart[0]).toContain('class="wkb"');
    expect(chart[0]).toContain('22–31');
  });

  it('a week before the dashcams reach is drawn as a dash, not a zero', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 6, phone: 0, covered: 0,
      days: { '2026-10-12': { harsh: 0, dashcam: 4, belt: 4 }, '2026-10-28': { harsh: 0, dashcam: 2, belt: 2 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-11T00:00:00') } }));
    expect(rep.safety.weeks.map((w) => w.seatbelt)).toEqual([null, 4, 0, 2]);
    const { html } = docOf(rep);
    expect(html).toMatch(/<span>–<\/span><em>1–7<\/em>/);
  });

  it('a measure that starts at nil is said so, with its unit', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-28T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 26_000, cleanDropMl: 26_000, initialLocation: 'Molo' },
    ] }));
    expect(docOf(rep).html).toContain('confirmed fuel theft from nil to 26 litres');
  });

  it('nothing moved: the sentence says so rather than listing four no-changes', () => {
    const rep = buildExecReport(base());
    rep.safety.weeks = rep.safety.weeks.map((w) => ({ ...w, events: 10, night: 10, seatbelt: null }));
    rep.fuel.weeks = rep.fuel.weeks.map((w) => ({ ...w, theftL: 0 }));
    const { html } = docOf(rep);
    expect(html).toContain('measures closed the period broadly where they opened.');
    expect(html).not.toContain('Between the first and last weeks');
  });

  it('no dashcam at all: the seatbelt week is blank, not a clean week', () => {
    const rep = buildExecReport(base());
    expect(rep.safety.weeks.map((w) => w.seatbelt)).toEqual([null, null, null, null]);
  });

  it('a figure corrected moves the sentences with it', () => {
    const rep = buildExecReport(base());
    const one = docOf(applyEdits(rep, {})).html;
    const two = docOf(applyEdits(rep, { figures: { 'safety.events': 400 } })).html;
    expect(one).toContain('alongside <span class="num">1</span> policy breach');
    expect(two).toContain('alongside <span class="num">400</span> policy breaches');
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
    expect(html).toContain('No confirmed case of fuel theft was recorded during the period');
    expect(html).not.toContain('class="alert');
    expect(html).toContain('No fuel probes are fitted on this fleet');
  });

  it('uses the letterhead for the Fuel page title without repeating it below', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('<span class="sec">Fuel</span>');
    expect(html).not.toContain('<h1 class="sm">Fuel</h1>');
  });

  it('labels the platform fleet total as units in platform', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('<div class="lbl">Units in platform</div>');
    expect(html).not.toContain('Units monitored');
  });

  it('each theft case carries a line for the action taken and what the fuel was worth', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 12_000, cleanDropMl: 12_000,
        initialLocation: 'Molo', reviewNote: 'Driver suspended pending enquiry', reviewedBy: { fullName: 'J. Mwangi' } },
    ] }));
    const { html } = docOf(rep);
    expect(html).not.toContain('class="alert');
    expect(html).not.toContain('Every case below was reviewed and confirmed');
    expect(html).toContain('Feedback and action taken:');
    expect(html).toContain('Driver suspended pending enquiry');
    expect(html).not.toContain('Confirmed by J. Mwangi');
    // 12 L at the standing rate, on the case and in the total
    expect(html).toContain('KSh 2,160');
    expect(html).toContain('value at KSh 180 per litre');
    // the driver where the record carries one, and said plainly where it does not
    expect(html).toContain('<th>Driver</th>');
    expect(html).toContain('Not recorded');
  });

  it('a case carries its driver when the record has one', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 12_000, cleanDropMl: 12_000,
        initialLocation: 'Molo', driver: { fullName: 'S. Otieno' } },
    ] }));
    expect(rep.fuel.cases[0].driver).toBe('S. Otieno');
    expect(docOf(rep).html).toContain('S. Otieno');
  });

  it('a case with nothing recorded against it says so, and can be typed on the page', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 12_000, cleanDropMl: 12_000, initialLocation: 'Molo' },
    ] }));
    expect(docOf(rep).html).toContain('<i>to be recorded</i>');
    expect(docOf(rep, { texts: { 'fuel.case.0.feedback': 'Recovered in full' } }).html).toContain('Recovered in full');
  });

  it('the busiest weighing point is named, and never the factory', () => {
    const rep = buildExecReport(base());
    rep.weighbridge = {
      tonnes: 100, loads: 10, avgTonnes: 10, units: 5, days: 20, toMill: 6,
      byWeek: [], byGroup: [{ key: 'mg:T', label: 'Tractors', units: 4, loads: 10, tonnes: 100 }],
      byCentre: [{ key: 'FACTORY', label: 'FACTORY', units: 4, loads: 6, tonnes: 60 }, { key: 'OPAPO', label: 'OPAPO', units: 3, loads: 3, tonnes: 30 },
        { key: 'OYANI', label: 'OYANI', units: 1, loads: 1, tonnes: 10 }],
      busiestWeek: { label: '1–7', loads: 6, tonnes: 60 }, top: [],
    };
    const { html } = docOf(rep);
    expect(html).toContain('OPAPO was the busiest weighing point over the period');
    expect(html).not.toContain('FACTORY was the busiest');
  });

  it('theft cases are listed with the place, and the insight gives the loss and its value', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 80_000, cleanDropMl: 60_000, initialLocation: 'Molo' },
      { vehicleId: 'v2', beganAt: '2026-10-20T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 20_000, cleanDropMl: 20_000, initialLocation: 'Molo' },
    ] }));
    const { html } = docOf(rep);
    expect(html).toContain('Molo');
    expect(html).toContain('Confirmed fuel theft');
    // the insight gives the loss, its value and what limits detection
    expect(html).toContain('Confirmed losses totalled');
    expect(html).toContain('valued at');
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
    expect(html.match(/class="page"/g)).toHaveLength(8);
    expect(html).toContain('Cargo and weighbridge');
    expect(html).toContain('Cargo weighed');
    expect(html).toContain('FACTORY');
    expect(html).toContain('OPAPO');
    // the load on a vehicle we do not track is named on the page and in the overview
    expect(html).toContain('Not on the platform');
    expect(html).toContain('not registered on the tracking platform');
    expect(html).toContain('Weighbridge activity accounted for');
    expect(html).toContain('<div class="part-h">Weighbridge activities</div>');
    // a group's delivery reads in the plural, with its own unit count
    expect(html).toMatch(/delivered <span class="num">\d+ tonnes<\/span> across <span class="num">\d+<\/span> units/);
  });

  it('no tickets: no weighbridge page at all, and nothing claims a tonnage', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html.match(/class="page"/g)).toHaveLength(7);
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

  it('phone use is counted beside the seatbelt, and both wait on the dashcams', () => {
    const conduct = [
      { unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 4, phone: 3, covered: 0, days: {} },
      { unit: unit('KBT 112R'), accel: 0, brake: 0, corner: 0, seatbelt: 0, phone: 2, covered: 0, days: {} },
    ];
    expect(buildExecReport(base({ conduct })).safety.phone).toBeNull();
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } }));
    expect(rep.safety.phone).toMatchObject({ total: 5, units: 2, whole: true });
    expect(rep.safety.byGroup.find((g) => g.label === 'Tankers').phone).toBe(3);
    const { html } = docOf(rep);
    expect(html).toContain('Phone use');
    expect(html).toMatch(/[Pp]hone use at the wheel/);
  });

  it('the worst offenders are ranked across every breach, each with a line for the action taken', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 4, phone: 3, covered: 0, days: {} }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } }));
    // KCH 012A: 1 overspeed + 4 seatbelt + 3 phone
    expect(rep.safety.offenders[0]).toMatchObject({ plate: 'KCH 012A', overspeed: 1, seatbelt: 4, phone: 3, total: 8 });
    const { html } = docOf(rep);
    expect(html).toContain('Units with most recorded policy breaches');
    expect(html).toContain('<th>Driver</th>');
    expect(html).toContain('<b>Action taken:</b>');
    expect(html).toContain('violations recorded in the period');
    expect(html).toContain('<i>to be recorded</i>');
    // and what is typed there stands in its place
    expect(docOf(rep, { texts: { 'safety.off.0.action': 'Driver stood down for retraining' } }).html).toContain('Driver stood down for retraining');
  });

  it('no breach at all: the offenders table says so rather than drawing an empty one', () => {
    const rep = buildExecReport(base({ overspeeds: new Map() }));
    expect(rep.safety.offenders).toEqual([]);
    expect(docOf(rep).html).toContain('No unit recorded a policy breach during the period.');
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
