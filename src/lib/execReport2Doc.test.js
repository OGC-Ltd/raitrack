import { describe, it, expect } from 'vitest';
import { buildExecReport, weekDays, faultDetailRows } from './execReport';
import { execReport2Html, direction, roundParts, fewUnits } from './execReport2Doc';
import { applyEdits } from './execEdits';
import { monthUnits, monthWeeks, monthPeriod, isMachine } from './monthlyReport';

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
    for (const s of ['Executive summary', 'Fuel', 'Safety performance', 'Worst offenders', 'Top 10 units with most policy breaches', 'Fleet utilization', 'System health', 'The month in detail']) {
      expect(html).toContain(s);
    }
  });

  it('every page closes with what the figures mean', () => {
    const { html } = docOf(buildExecReport(base()));
    // Fuel, safety, fleet utilization and system health close on a Key insight; the summary and
    // the week-by-week page close on their own words instead
    expect(html.match(/class="tt">Key insight/g)).toHaveLength(5);
  });

  it('gives each page a stable body class and anchors insights above the footer', () => {
    const { html } = docOf(buildExecReport(base()), { landscape: true });
    expect(html).toContain('<div class="body report-body report-body-executive-summary">');
    expect(html).toContain('<div class="body report-body report-body-fuel">');
    expect(html).toContain('<div class="body report-body report-body-safety-performance">');
    expect(html).toContain('.body[class*="report-body-"] { padding:4mm 9mm 3mm }');
    expect(html).toContain('.body > .take { margin-top:auto; flex:none }');
    expect(html).toContain('.report-body-safety-performance .sec-title, .report-body-fleet-utilization .sec-title { margin:2mm 0 1mm; padding-bottom:.8mm }');
    expect(html).toContain('.report-body-system-health .sec-title { margin:2.2mm 0 1.2mm; padding-bottom:1mm }');
  });

  it('renders overview sections as cards and uses two columns on landscape pages', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html.match(/<article class="story-card">/g)).toHaveLength(3);
    expect(html).toContain('<div class="hd">Overall</div>');
    expect(html).toContain('<div class="hd">Incidents</div>');
    expect(html).toContain('<div class="hd">Tracking system and hardware</div>');
    expect(html).not.toContain('<div class="hd">Weighbridge activities</div>');
    expect(html).toContain('.story-grid { display:grid; grid-template-columns:1fr; gap:3mm }');
    const wide = docOf(buildExecReport(base()), { landscape: true }).html;
    expect(wide).toContain('.story-grid { grid-template-columns:1fr 1fr; gap:3mm }');
  });

  it('the overview opens on the month, the units that ran and the distance', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('During the month, <span class="num">4</span> of the <span class="num">4</span> units integrated into the platform reported telemetry, with <span class="num">3</span> in active service (moved or ran their engine),');
    expect(html).toContain('3,500 km');
    // no fills read: the page says so rather than printing a cost from nothing
    expect(html).toContain('Fuel dispensing was not recorded for the period');
    expect(html).not.toContain('KSh');
  });

  it('counts all platform units in the confirmed-theft card, even when there are no cases', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('0 cases · no fuel probes fitted');
    expect(html).not.toContain('0 cases across <span class="fig" data-fig="fuel.theftUnits">0</span> units');
  });

  it('distinguishes all integrated units from those that reported telemetry', () => {
    const input = base();
    input.usage.delete('v4');
    const { html } = docOf(buildExecReport(input));
    expect(html).toContain('During the month, <span class="num">3</span> of the <span class="num">4</span> units integrated into the platform reported telemetry, with <span class="num">3</span> in active service');
  });

  it('fleet utilization cards add up: in service + reported but did not work + no data = platform', () => {
    // v4 sent data and never moved; v3 sent nothing all month
    const input = base();
    input.usage.delete('v3');
    const report = buildExecReport(input);
    const { use } = report;
    expect([use.worked, use.glance.idleReporting, use.noData, use.units]).toEqual([2, 1, 1, 4]);
    expect(use.worked + use.glance.idleReporting + use.noData).toBe(use.units);
    const { html } = docOf(report);
    expect(html).toContain('<span class="fig" data-fig="use.glance.idleReporting">1</span> other reported but did not work');
    expect(html).toContain('In service: a vehicle moved 1 km or more in a day, or a machine ran its engine.');
  });

  it('keeps the plain in-service wording when every reporting unit worked', () => {
    const input = base();
    input.usage.delete('v4');
    const { html } = docOf(buildExecReport(input));
    expect(html).toContain('<div class="sub">moved, or ran their engine</div>');
    expect(html).not.toContain('reported but did not work');
    expect(html).not.toContain('In service: a vehicle moved');
  });

  it('shows editable moved-day bands on the non-split utilization page', () => {
    const report = buildExecReport(base());
    const { html } = docOf(report);
    expect(html).toContain('Share of serviceable units');
    expect(html).not.toContain('Share in service');
    expect(html).toContain('Active days by unit');
    expect(html).toContain('25+ days');
    expect(html).toContain('21+ days');
    expect(html).toContain('15+ days');
    expect(html).not.toMatch(/<th[^>]*>1\+ days/);
    expect(html).not.toContain('0 days');
    expect(html).not.toContain('Cumulative thresholds overlap');
    expect(html).toContain('data-fig="use.bands.twentyFivePlus">0</span>');
    expect(html).toContain('data-fig="use.bands.twentyOnePlus">0</span>');
    expect(html).toContain('data-fig="use.bands.fifteenPlus">0</span>');
    expect(applyEdits(report, { figures: { 'use.bands.twentyFivePlus': 2 } }).use.dayBands.twentyFivePlus).toBe(2);
  });

  it('shows each group’s 25+ share and highlights its most-worked unit', () => {
    const usageForDays = (count) => usageOf(Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, 1])));
    const report = buildExecReport(base({
      usage: new Map([
        ['v1', usageForDays(25)],
        ['v2', usageForDays(21)],
        ['v3', usageForDays(15)],
      ]),
    }));
    const group = report.use.dayGroups.find((g) => g.topUnit?.plate === 'KCH 012A');
    const key = `use.dayGroups.${group.kind}`;
    const { html } = docOf(report);
    expect(html).toContain('Units worked more than 25 days');
    expect(html).toContain('Units reaching 25+ days');
    expect(html).toContain('Most worked unit');
    expect(html).toContain('KCH 012A');
    expect(html).toContain(`data-fig="${key}.units25Plus">${group.units25Plus}</span> / ${group.units}`);
    expect(html).toContain(`data-fig="${key}.topUnit.days">25</span>`);
    expect(html).toContain(`${Math.round(group.topUnit.share * 100)}%`);
  });

  it('shows separate engine-day and moved-day bands when FactorySuite splits the fleet', () => {
    const fuel = {
      factory: 'Test',
      lines: [{ lineId: 'plan', day: '2026-10-01', department: 'Works', machine: 'KCH 012A', plannedHours: 1, planStatus: 'APPROVED' }],
      issues: [],
      machines: [{ reference: 'KCH 012A', vehicleId: 'v1' }],
      vehicleRequests: [],
    };
    const report = buildExecReport(base({ plans: { fuel, kept: { shifts: [] } } }));
    const { html } = docOf(report);
    expect(html).toContain('Machinery and equipment (engine days)');
    expect(html).toContain('Other vehicles (moved days)');
    expect(html).toContain('data-fig="use.split.dayBands.machinery.fifteenPlus">0</span>');
    expect(html).toContain('data-fig="use.split.dayBands.vehicles.fifteenPlus">0</span>');
    expect(applyEdits(report, { figures: { 'use.split.dayBands.machinery.fifteenPlus': 8 } }).use.split.dayBands.machinery.fifteenPlus).toBe(8);
  });

  it('does not render a restored pre-cumulative report as zero-valued current bands', () => {
    const report = buildExecReport(base());
    report.use.dayBands = { fifteenPlus: 169, under15: 44, none: 25 };
    const { html } = docOf(report);
    expect(html).toContain('This saved report predates the current cumulative day bands');
    expect(html).toContain('<td class="r">–</td>');
    expect(html).not.toContain('data-fig="use.bands.fifteenPlus"');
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
    expect(html).toContain(`KSh ${(litres * 226).toLocaleString('en-GB')}`);
    expect(html).toContain('a standard rate of KSh 226 per litre');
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

  it('the hardware paragraph reports Wialon sensor health and current fuel coverage', () => {
    const rep = buildExecReport(base({
      // "sending no data" is a probe whose unit read no fuel in the last week of the month: v3 last
      // moved on the 3rd, v1 was still reading on the 31st
      probes: [
        { vehicleId: 'v1', fuelSensor: { fitted: true, uncalibrated: false } },
        { vehicleId: 'v3', fuelSensor: { fitted: true, uncalibrated: false } },
      ],
      wialon: {
        insights: { episodes: 5, units: 2, totalSeconds: 0, longestSeconds: 0, openNow: 1, byKind: [] },
        openDetails: [{ kind: 'fuel_probe_status', detail: 'Status error', episodes: 1, units: 1 }],
        resolvedDetails: [{ kind: 'fuel_probe_status', detail: 'Status recovered', episodes: 4, units: 2 }],
      },
    }));
    const { html } = docOf(rep);
    expect(html).toContain('<span class="num">5</span> fault episodes were active across <span class="num">2</span> units during October 2026; <span class="num">4</span> were resolved and <span class="num">1</span> remains open.');
    expect(html).toContain('Current fuel-probe coverage: <span class="num">1</span> of <span class="num">2</span> probes sending readings, <span class="num">1</span> with no data, and <span class="num">0</span> needing calibration; <span class="num">2</span> units have no probe fitted.');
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
    expect(wide).toContain('.story-grid { grid-template-columns:1fr 1fr; gap:3mm }');
    expect(tall).toContain('.story-grid { display:grid; grid-template-columns:1fr; gap:3mm }');
  });

  it('trend analysis: the breaches and the theft, first week against last', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 5, phone: 0, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 4, belt: 4 }, '2026-10-28': { harsh: 0, dashcam: 1, belt: 1 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } }));
    expect(rep.safety.weeks.map((w) => w.seatbelt)).toEqual([4, 0, 0, 1]);
    const { html } = docOf(rep);
    expect(html).toContain('Trend analysis');
    // the sentence the operator approved: the verb once per direction, the percentage with both figures
    expect(html).toContain('On a daily average, ');
    expect(html).toContain('seatbelt non-compliance declined by 83% (0.6 to 0.1 a day)');
  });

  it('phone use keeps its chart and stays out of the trend sentence', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 0, phone: 5, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 4, phone: 4 }, '2026-10-28': { harsh: 0, dashcam: 1, phone: 1 } } }];
    const { html } = docOf(buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } })));
    const line = html.match(/<p class="narrative trend-line">[\s\S]*?<\/p>/)?.[0] ?? '';
    expect(html).toContain('</i>Phone use</div>');
    expect(line).not.toContain('phone use');
    expect(html).not.toContain('so the total is incomplete');
  });

  it('shows each original weekly bar chart inside its own card', () => {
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
    expect(html.match(/<article class="trend-card">/g)).toHaveLength(4);
    expect(html).toContain('No seatbelt');
    expect(html).toContain('Overspeeding');
    expect(html).toContain('Night driving');
    expect(html).toContain('Confirmed theft, L');
    expect(html.match(/class="wkrow"/g)).toHaveLength(4);
    expect(html).toContain('class="wkb"');
    expect(html).not.toContain('class="trend-sparkline"');
    expect(html).not.toContain('class="trend-badge"');
    expect(html).toContain('<span>4</span><em>1–7</em>');
    expect(html).toContain('<span>26</span><em>22–31</em>');
    expect(html).toContain('.trend-cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:2mm }');
    expect(html).toContain('.report-body-executive-summary .wkrow { height:16mm }');
    const wide = docOf(rep, { landscape: true }).html;
    expect(wide).toContain('.trend-cards { grid-template-columns:repeat(var(--n,4),minmax(0,1fr)); gap:2mm }');
    expect(wide).toContain('.report-body-executive-summary .wkrow { height:34mm }');
  });

  it('phone use has its own trend card, and each bar is drawn to its own height', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 0, phone: 19, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 10, belt: 0, phone: 10 }, '2026-10-10': { harsh: 0, dashcam: 9, belt: 0, phone: 9 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00') } }));
    expect(rep.safety.weeks.map((w) => w.phone)).toEqual([10, 9, 0, 0]);
    const { html } = docOf(rep);
    const card = html.match(/<article class="trend-card"><div class="trend-card-title"><i [^>]*><\/i>Phone use[\s\S]*?<\/article>/)[0];
    expect(card).toContain('height:100.0%');
    expect(card).toContain('height:90.0%');
    // the bar sits in a space of its own, so its labels cannot shrink it
    expect(html).toContain('.wkz { flex:1; width:100%; min-height:0; display:flex; align-items:flex-end }');
    expect(card.match(/<div class="wkz"><div class="wkb"/g)).toHaveLength(4);
  });

  it('leaves the units with unreliable probes out of the fuel total, and lists them on the Fuel page', () => {
    const vehicles = MENENGAI.map((v) => (v.vehicleId === 'v1' ? { ...v, tankCapacityL: 595 } : v));
    const fill = (vehicleId, day, filled, before) => ({ vehicleId, filledAt: `2026-10-${day}T08:00:00Z`, filledMl: filled * 1000, initialFuelLevelMl: before * 1000, finalFuelLevelMl: (before + filled) * 1000, verdict: 'REFILL' });
    const fills = [fill('v1', '05', 2221, 1), fill('v2', '06', 600, 3495), fill('v3', '07', 300, 50)];
    const rep = buildExecReport(base({ vehicles, fills, checkProbes: true }));
    expect(rep.fuel.filled.total).toBe(300);
    expect(rep.fuel.weeks.map((w) => w.filledL)).toEqual([300, 0, 0, 0]);
    expect(rep.fuel.leftOut.map((x) => [x.plate, x.litres])).toEqual([['KCH 012A', 2221], ['KCK 456G', 600]]);
    const { html } = docOf(rep);
    expect(html).toContain('Fuel excludes KCH 012A and KCK 456G, whose probe readings were not reliable during the month.');
    expect(html).toContain('Units with fuel reading issues');
    expect(html).toContain('1 refill larger than the tank, the largest 2,221 litres.');
    expect(html).toContain('The probe read 4,095, the highest value the sensor can send.');
    // only where the report asks: the other monthly report keeps its figures
    expect(buildExecReport(base({ vehicles, fills })).fuel.filled.total).toBe(3121);
    expect(docOf(buildExecReport(base({ fills: [fill('v3', '07', 300, 50)], checkProbes: true }))).html).not.toContain('Units with fuel reading issues');
  });

  it('says so where the cameras stopped sending seatbelt alarms, instead of an improvement', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 41, phone: 0, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 40, belt: 40 }, '2026-10-28': { harsh: 0, dashcam: 1, belt: 1 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00'), beltStop: at('2026-10-18T20:29:00') } }));
    const { html } = docOf(rep);
    expect(html).toContain('Seatbelt alarms were not received from the cameras after 18 October.');
    expect(html).toContain('Seatbelt alarms were not received after 18 October, so the total is incomplete.');
    expect(html).not.toContain('seatbelt non-compliance declined');
  });

  it('says between which days no seatbelt alarm came, where they came back before the end', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 41, phone: 0, covered: 0,
      days: { '2026-10-02': { harsh: 0, dashcam: 40, belt: 40 }, '2026-10-31': { harsh: 0, dashcam: 1, belt: 1 } } }];
    const { html } = docOf(buildExecReport(base({ conduct, dashcam: { from: at('2026-10-01T00:00:00'), beltStop: at('2026-10-19T08:30:00'), beltResumed: at('2026-10-31T21:13:00') } })));
    expect(html).toContain('Seatbelt alarms were not received from the cameras between 19 and 31 October.');
    expect(html).toContain('Seatbelt alarms were not received between 19 and 31 October, so the total is incomplete.');
    expect(html).toContain('on 1 unit, none received between 19 and 31 October');
    expect(html).not.toContain('seatbelt non-compliance declined');
  });

  it('a theft in the middle of the month is not said to have moved from nil to nil', () => {
    const { html } = docOf(buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-12T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 26_000, cleanDropMl: 26_000 },
    ] })));
    expect(html).toContain('Confirmed theft, L');
    expect(html).not.toContain('confirmed fuel theft from nil');
  });

  it('counts the fuel drops nobody has reviewed, and prints no phone number from a note', () => {
    const drop = (vehicleId, o = {}) => ({ vehicleId, beganAt: '2026-10-12T10:00:00Z', verdict: 'DRAIN', stolenMl: 9_000, reviewStatus: null, ...o });
    const rep = buildExecReport(base({ thefts: [
      drop('v1'), drop('v1'), drop('v2'), drop('v2', { verdict: 'REDISTRIBUTION' }), drop('v2', { reviewStatus: 'NOT_THEFT' }),
      drop('v2', { beganAt: '2026-11-02T10:00:00Z' }),
      drop('v1', { reviewStatus: 'CONFIRMED_THEFT', reviewNote: 'Closed at 0930hrs on 12/10/2026 (Site Manager +254 700 000000). Driver warned.' }),
    ] }));
    expect(rep.fuel.unreviewed).toEqual({ drops: 3, units: 2 });
    const { html } = docOf(rep);
    expect(html).toContain('A further <span class="num">3 fuel drops</span> on 2 units have not been reviewed.');
    expect(html).toContain('Closed at 0930hrs on 12/10/2026 (Site Manager). Driver warned.');
    expect(docOf(buildExecReport(base())).html).not.toContain('not been reviewed');
  });

  it('a week before the dashcams reach is drawn as a dash, not a zero', () => {
    const conduct = [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt: 6, phone: 0, covered: 0,
      days: { '2026-10-12': { harsh: 0, dashcam: 4, belt: 4 }, '2026-10-28': { harsh: 0, dashcam: 2, belt: 2 } } }];
    const rep = buildExecReport(base({ conduct, dashcam: { from: at('2026-10-11T00:00:00') } }));
    expect(rep.safety.weeks.map((w) => w.seatbelt)).toEqual([null, 4, 0, 2]);
    const { html } = docOf(rep);
    expect(html).toContain('<span>–</span><em>1–7</em>');
  });

  it('a measure that starts at nil is said so, with its unit', () => {
    const rep = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-28T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 26_000, cleanDropMl: 26_000, initialLocation: 'Molo' },
    ] }));
    expect(docOf(rep).html).toContain('confirmed fuel theft from nil to 2.6 litres a day');
  });

  it('nothing moved: the sentence says so rather than listing four no-changes', () => {
    const rep = buildExecReport(base());
    rep.safety.weeks = rep.safety.weeks.map((w, i) => ({ ...w, events: i === 3 ? 20 : 14, night: i === 3 ? 20 : 14, seatbelt: null }));
    rep.fuel.weeks = rep.fuel.weeks.map((w) => ({ ...w, theftL: 0 }));
    const { html } = docOf(rep);
    expect(html).toContain('measures closed the period broadly where they opened.');
    expect(html).not.toContain('On a daily average');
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
    expect(html).toContain('KSh 2,712');
    expect(html).toContain('value at KSh 226 per litre');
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

  it('removing a theft case in the preview updates the PDF and leaves restore available', () => {
    const report = buildExecReport(base({ thefts: [
      { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 12_000, cleanDropMl: 12_000 },
      { vehicleId: 'v3', beganAt: '2026-10-20T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 8_000, cleanDropMl: 8_000 },
    ] }));
    const edited = applyEdits(report, { figures: { 'fuel.case.0.hidden': 1 } });
    const preview = docOf(edited, { marks: true }).html;
    const pdf = docOf(edited).html;

    expect(preview).toContain('data-restore-case="0"');
    expect(preview).toContain('data-del-case="1"');
    expect(pdf).not.toContain('data-del-case=');
    expect(pdf).toContain('data-fig="fuel.theftL">8</span>');
    expect(pdf).toContain('1 case · no fuel probes fitted');
    expect(pdf).toContain('8 L in total');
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
    expect(html).toContain("No previous reporting period is available for Test, so there is no historical data for comparison. The charts provide a weekly breakdown of this month's performance and will establish the baseline for comparison in subsequent reports.");
  });

  it('omits redundant report explanations for every organization', () => {
    const rep = buildExecReport(base({
      repairs: [{ createdAt: '2026-10-04T08:00:00Z' }],
      dashcam: { from: at('2026-10-11T00:00:00') },
    }));
    for (const org of [
      { companyName: 'Menengai Oil Refineries Ltd', orgCode: 'MENENGAI' },
      { companyName: 'Sukari Industries', orgCode: 'SUKARI' },
    ]) {
      const { html } = docOf(rep, org);
      expect(html).not.toContain('monitored units overspeed at all');
      expect(html).not.toContain('action on that short list');
      expect(html).not.toContain('Action recorded against each unit appears beneath it');
      expect(html).not.toContain('a line left blank is one where no action has yet been entered');
      expect(html).not.toContain('That queue is the same thing as');
      expect(html).not.toContain('a silent unit cannot be told apart');
      expect(html).not.toContain('no figure on the earlier pages can cover it');
      expect(html).not.toContain('Counted across every breach in this report');
      expect(html).not.toContain('Seatbelt and phone alerts counted from');
      expect(html).not.toContain('Cumulative days moved at least 1 km');
      expect(html).not.toContain('Cumulative thresholds overlap');
      expect(html).not.toContain('longest standing first');
      expect(html).not.toContain('Red below 85%, amber below 95%');
      expect(html).not.toContain('Counted over this month only');
      expect(html).not.toContain('Repairs outstanding');
      expect(html).not.toContain('Repairs this month');
    }
  });

  it('uses Wialon faults for system health KPIs, chart, table, and takeaway', () => {
    const report = buildExecReport(base({
      repairs: [{ createdAt: '2026-10-04T08:00:00Z' }],
      wialon: {
        insights: {
          episodes: 14, units: 9, totalSeconds: 7200, longestSeconds: 3600, openNow: 3,
          byKind: [
            { kind: 'fuel_probe_status', episodes: 6, seconds: 1800 },
            { kind: 'gnss_fault', episodes: 8, seconds: 5400 },
          ],
        },
        openDetails: [{ kind: 'gnss_fault', detail: 'No signal', episodes: 3, units: 4 }],
        resolvedDetails: [{ kind: 'fuel_probe_status', detail: 'Sensor Not Found', episodes: 11, units: 1 }],
        openCases: [{ plate: 'KCH 012A', kind: 'gnss_fault', detail: 'No signal', startedAt: '2026-10-15T10:20:00Z' }],
        probeUnits: 4,
      },
    }));
    const { html } = docOf(report);
    expect(html).toContain('<div class="kpis" style="--n:3">');
    expect(html).not.toContain('Repairs outstanding');
    expect(html).not.toContain('Repairs this month');
    expect(html).toContain('<div class="lbl">Units with faults</div><div class="val"><span class="fig" data-fig="wialon.insights.units">9</span></div>');
    expect(html).toContain('data-fig="wialon.insights.episodes">14</span> episodes, <b><span class="fig" data-fig="wialon.resolvedEpisodes">11</span> resolved</b>, <b><span class="fig" data-fig="wialon.unresolvedEpisodes">3</span> unresolved</b>');
    expect(html).toContain('data-fig="wialon.resolvedEpisodes">11</span> resolved;');
    expect(html).toContain('data-fig="wialon.unresolvedEpisodes">3</span> remain open.');
    expect(html).toContain('GNSS fault');
    expect(html).toContain('data-fig="wialon.gnssHours">2</span> hours total');
    expect(html).toContain('Probe status');
    expect(html).toContain('GNSS fault — No signal');
    expect(html).toContain('Faults by error type and status');
    expect(html).toContain('<th>Status</th>');
    expect(html).toContain('<td>Open</td>');
    expect(html).toContain('<td>Resolved</td>');
    expect(html).toContain('Probe status — Sensor Not Found');
    expect(html).toContain('<div class="sec-title"><span>Faults by error type and status</span></div><table');
    expect(html).toContain('Open cases by unit');
    expect(html).toContain('KCH 012A');
    expect(html).toContain('15 Oct, 13:20');
    expect(html).toContain('data-fig="wialon.probeUnits">4</span> units affected');
    expect(html.indexOf('<div class="lb">GNSS fault</div>')).toBeLessThan(html.indexOf('<div class="lb">Probe status</div>'));

    report.wialon.insights.openNow = 0;
    report.wialon.openDetails = [];
    report.wialon.resolvedDetails = [{ kind: 'gnss_fault', detail: 'No signal', episodes: 14, units: 9 }];
    report.wialon.resolvedEpisodes = 14;
    report.wialon.unresolvedEpisodes = 0;
    expect(docOf(report).html).toContain('data-fig="wialon.resolvedEpisodes">14</span> resolved; no tracker faults remain open.');
  });

  it('does not substitute Wialon fault data with the legacy monitoring metrics', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html).toContain('Wialon fault data is unavailable for this report.');
    expect(html).not.toContain('Weekly reporting rate');
    expect(html).not.toContain('Silent trackers');
    expect(html).not.toContain('Probes not reporting');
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
    const ticket = (o) => ({ id: o.id, token: o.id, tokenAt: o.at, grossAt: o.at, vehicleId: o.vehicleId ?? null, vehiclePlate: o.plate ?? null,
      driverName: 'A. Driver', factoryNetWeightKg: o.millKg ?? null, netWeightKg: o.centreKg ?? null, centerName: o.where });
    const rep = buildExecReport(base({ weighbridge: [
      ticket({ id: 1, at: '2026-10-02T08:00:00Z', vehicleId: 'v1', plate: 'KCH 012A', millKg: 28_000, centreKg: 28_000, where: 'FACTORY' }),
      ticket({ id: 2, at: '2026-10-09T08:00:00Z', vehicleId: 'v2', plate: 'KCK 456G', millKg: 30_000, centreKg: 30_000, where: 'FACTORY' }),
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
    expect(html.match(/<article class="story-card">/g)).toHaveLength(4);
    expect(html).toContain('<div class="hd">Weighbridge activities</div>');
    // a group's delivery reads in the plural, with its own unit count
    expect(html).toMatch(/delivered <span class="num">\d+ tonnes<\/span> across <span class="num">\d+<\/span> units/);
  });

  it('cane received and cane sent on are given apart, never added together', () => {
    const cane = (id, day, kg, where, category = 'CANE_DELIVERY') => ({ id, token: id, tokenAt: `2026-10-${day}T08:00:00Z`, vehiclePlate: `K${id}`, netWeightKg: kg, centerName: where, category });
    const TICKETS = [
      cane(1, '02', 10_000, 'NAITIRI YARD'), cane(2, '03', 9_000, 'MISIKHU YARD'), cane(3, '04', 8_000, 'KITALE (AMUKA) YARD'),
      cane(4, '05', 16_000, 'MISIKHU YARD', 'CANE_TRANSFER'),
    ];
    const plain = (rep) => docOf(rep).html.replace(/<[^>]+>/g, '');
    const both = plain(buildExecReport(base({ weighbridge: TICKETS })));
    expect(both).toContain('The weighbridges received 27 tonnes of sugarcane throughout the month: 17 at the outstations and 10 at Naitiri. The outstations sent 16 tonnes on to the factory. Misikhu Yard was the busiest, with 9 tonnes in and 16 tonnes out.');
    expect(both).toContain('Sugarcane received');
    expect(both).toContain('Outstations&nbsp;17&nbsp;t · Naitiri&nbsp;10&nbsp;t');
    expect(both).not.toContain('transferred to the factory');
    expect(both).toContain('Cane received');
    expect(both).not.toContain('not registered on the tracking platform');
    // The Cargo and weighbridge page and the month in detail say the same as page 1
    expect(both).toContain('27 t in total');
    expect(both).toContain('Cane sent to the factory by group');
    expect(both).toContain('27 t of sugarcane was received over 3 loads, an average of 9.0 t a load');
    expect(both).not.toContain('43 t');
    expect(both).not.toContain('Tonnage weighed');
    expect(both).not.toContain('Not on the platform');
    // A factory with no outstations (Kabras, Nzoia)
    const one = plain(buildExecReport(base({ weighbridge: [cane(1, '02', 10_000, 'KABRAS FACTORY YARD')] })));
    expect(one).toContain('The weighbridges received 10 tonnes of sugarcane throughout the month, all at the factory.');
    expect(one).not.toContain('busiest,');
    expect(one).not.toContain('Sent to the factory');
    expect(one).toContain('1 load');
    expect(one).not.toContain('Factory 10 t');
    // Sukari's factory scale
    expect(plain(buildExecReport(base({ weighbridge: [cane(1, '02', 10_000, 'FACTORY'), cane(2, '03', 5_000, 'OPAPO'), cane(3, '04', 5_000, 'OPAPO', 'CANE_TRANSFER')] }))))
      .toContain('5 at the outstations and 10 at the factory. The outstations sent 5 tonnes on to the factory. Opapo was the busiest, with 5 tonnes in and 5 tonnes out.');
  });

  it('no tickets: no weighbridge page at all, and nothing claims a tonnage', () => {
    const { html } = docOf(buildExecReport(base()));
    expect(html.match(/class="page"/g)).toHaveLength(7);
    expect(html).not.toContain('Cargo and weighbridge');
    expect(html).not.toContain('Cargo weighed');
  });

  it('ends the week-by-week page after its charts without notes or sign-off', () => {
    const rep = buildExecReport(base());
    const html = docOf(rep, { notes: ['Tankers to be audited', '', ' Seatbelt campaign in December '] }).html;
    expect(html).toContain('The month in detail');
    expect(html).toContain('Overspeeds');
    expect(html).not.toContain('Key notes');
    expect(html).not.toContain('Tankers to be audited');
    expect(html).not.toContain('Seatbelt campaign in December');
    expect(html).not.toContain('Prepared by');
    expect(html).not.toContain('Reviewed by');
    expect(html).not.toContain('class="notes"');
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
    expect(html).toContain('Top 10 units with most policy breaches');
    expect(html).toContain('<th>Driver</th>');
    expect(html).toContain('<b>Action taken:</b>');
    expect(html).toContain('policy breaches recorded in the period');
    expect(html).toContain('<i>to be recorded</i>');
    // and what is typed there stands in its place
    expect(docOf(rep, { texts: { 'safety.off.0.action': 'Driver stood down for retraining' } }).html).toContain('Driver stood down for retraining');
  });

  it('lists the top ten units by total policy breaches', () => {
    const vehicles = Array.from({ length: 12 }, (_, i) => {
      const plate = `TEST ${String(i + 1).padStart(2, '0')}`;
      return { id: `TEST FLEET - ${plate}`, name: `TEST FLEET - ${plate}`, vehicleId: `policy-${i + 1}`, regPlate: plate, vehicleType: 'TRUCK' };
    });
    const conduct = monthUnits(vehicles).units.map((unit, i) => ({
      unit, accel: 0, brake: 0, corner: 0, seatbelt: 12 - i, phone: 0, covered: 0, days: {},
    }));
    const report = buildExecReport(base({
      vehicles, usage: new Map(), overspeeds: new Map(), conduct,
      dashcam: { from: at('2026-10-01T00:00:00') },
    }));
    expect(report.safety.offenders).toHaveLength(10);
    expect(report.safety.offenders[0].total).toBe(12);
    expect(report.safety.offenders[9].total).toBe(3);
    expect(docOf(report).html.match(/<tr class="case">/g)).toHaveLength(10);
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

describe('Monthly report 2, the January 2027 review', () => {
  const SITE = [
    { id: 'KHMA 919M', name: 'KHMA 919M', vehicleId: 'm1', regPlate: 'KHMA 919M', vehicleType: 'TRUCK' },
    { id: 'KBU 735P', name: 'KBU 735P', vehicleId: 't1', regPlate: 'KBU 735P', vehicleType: 'TRUCK' },
    { id: 'KTCB 497Z', name: 'KTCB 497Z', vehicleId: 't2', regPlate: 'KTCB 497Z', vehicleType: 'TRUCK' },
    { id: 'KCA 001A', name: 'KCA 001A', vehicleId: 't3', regPlate: 'KCA 001A', vehicleType: 'TRUCK' },
    { id: 'KCA 002A', name: 'KCA 002A', vehicleId: 't4', regPlate: 'KCA 002A', vehicleType: 'TRUCK' },
  ];
  const still = (count) => usageOf(Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, 0])));
  const driven = (count) => usageOf(Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, 20])));

  it('a machine works by its engine; a truck or a tractor that only idles does not', () => {
    // all three stand still with the engine on an hour a day; KCA 001A drives; KCA 002A sends nothing
    const report = buildExecReport(base({ vehicles: SITE, overspeeds: new Map(), usage: new Map([['m1', still(26)], ['t1', still(26)], ['t2', still(26)], ['t3', driven(26)]]) }));
    expect(report.use).toMatchObject({ units: 5, worked: 2, reporting: 4 });
    expect(report.use.dayBands).toEqual({ twentyFivePlus: 2, twentyOnePlus: 2, fifteenPlus: 2 });
    expect(report.use.idle.filter((u) => !u.noData).map((u) => u.plate).sort()).toEqual(['KBU 735P', 'KTCB 497Z']);
    const { html } = docOf(report);
    expect(html).toContain('Units (active days)');
    expect(html).toContain('2 units that sent data');
    const list = html.slice(html.indexOf('Units that did not work'), html.indexOf('Units worked more than 25 days'));
    expect(list).toContain('KBU 735P');
    expect(list).not.toContain('KCA 002A');      // nothing can be said of a silent unit's work
  });

  it('a machine that moved one day and ran its engine on others is active on all of them', () => {
    const usage = still(14);
    usage.days['2026-10-15'] = { ...dayRec(5, '15'), engineOnMin: 0 };
    const report = buildExecReport(base({ vehicles: SITE, overspeeds: new Map(), usage: new Map([['m1', usage]]) }));
    expect(report.use.dayBands.fifteenPlus).toBe(1);
  });

  it('isMachine: by type, by name and by heavy machinery plate, never a tractor or a truck', () => {
    const named = (name, vehicleType = 'TRUCK') => isMachine({ id: name, name, regPlate: name, vehicleType });
    for (const n of ['KHMA 520K', 'SEM 919', 'CAT 214B', 'OLD PONTOON 322', 'BACKHOE N3192768', 'D6KXPC 00668', 'SHOVEL-SEM 665K', 'West Sugar-CH27112', 'ZPBE02572']) expect([n, named(n)]).toEqual([n, true]);
    for (const n of ['KTCB 497Z', 'KCE 805Z', 'KBU 735P']) expect([n, named(n)]).toEqual([n, false]);
    expect(isMachine({ id: 'SAME 9358', name: 'SAME 9358', regPlate: 'KMHA 326X', vehicleType: 'TRACTOR' })).toBe(false);
  });

  it('a group’s 25+ share is of its units with data', () => {
    const report = buildExecReport(base({ vehicles: SITE.slice(3), overspeeds: new Map(), usage: new Map([['t3', driven(26)]]) }));
    const [group] = report.use.dayGroups;
    expect(group).toMatchObject({ units: 2, reporting: 1, units25Plus: 1, share25Plus: 1 });
    expect(docOf(report).html).toContain(`.units25Plus">1</span> / 1`);
    expect(docOf(report).html).toContain('the group’s units with data');
  });

  it('names a weakest group only when it is clearly behind', () => {
    const r = buildExecReport(base());
    r.use = { ...r.use, units: 200, reporting: 200, worked: 180, byGroup: [
      { kind: 'a', label: 'Trucks', units: 100, reporting: 100, worked: 91, share: 0.91, km: 1, idle: 9 },
      { kind: 'b', label: 'Tractors', units: 100, reporting: 100, worked: 89, share: 0.89, km: 1, idle: 11 },
    ] };
    expect(docOf(r).html).not.toContain('weakest group');
    r.use.worked = 160;
    r.use.byGroup[1] = { ...r.use.byGroup[1], worked: 69, share: 0.69, idle: 31 };
    expect(docOf(r).html).toContain('Tractors is the weakest group: 31 of its 100 units with data did not work.');
  });

  it('compares weeks by the day: ten days of the same pace are no increase', () => {
    const report = buildExecReport(base());
    report.safety.weeks = report.safety.weeks.map((w, i) => ({ ...w, events: [70, 70, 70, 100][i] }));
    expect(docOf(report).html).toContain('per day, last week about the same as the first');
    // v1 to v4 by unit-days: 3 in the first 7 days, 2 in the last 10
    expect(report.use.weeks.map((w) => w.movedPerDay)).toEqual([3 / 7, 1 / 7, 1 / 7, 2 / 10]);
    expect(docOf(report).html).toContain('units moving per day, last week down 53% on the first');
  });

  it('the GNSS card names the unit that has most of the faults, and only then', () => {
    const withTop = (episodes) => docOf(buildExecReport(base({ wialon: { insights: { episodes: 117, units: 8, openNow: 0, byKind: [{ kind: 'gnss_fault', episodes: 117, units: 8, seconds: 3600, top: { plate: 'KHMA 403U', episodes } }] }, probeUnits: 0, openDetails: [], resolvedDetails: [], openCases: [] } }))).html;
    expect(withTop(106)).toContain('106 of the faults on');
    expect(withTop(40)).not.toContain('of the faults on');
  });

  it('a fault whose message repeats its kind is said once', () => {
    const wialon = { insights: { episodes: 1, units: 1, openNow: 1, byKind: [{ kind: 'power_cut', episodes: 1, units: 1, seconds: 0 }] }, probeUnits: 0, resolvedDetails: [],
      openDetails: [{ kind: 'power_cut', detail: 'Vehicle battery disconnected', episodes: 1, units: 1 }],
      openCases: [{ plate: 'KCH 012A', kind: 'power_cut', detail: 'Vehicle battery disconnected (supply 0.00 V)', startedAt: '2026-10-05T08:00:00Z' }] };
    const { html } = docOf(buildExecReport(base({ wialon })));
    expect(html).not.toContain('Vehicle battery disconnected — ');
    expect(html).toContain('Vehicle battery disconnected (supply 0.00 V)');
  });

  it('a list of standing units too long for one column stands in two on the wide page', () => {
    const report = buildExecReport(base());
    report.use.idle = Array.from({ length: 11 }, (_, i) => ({ plate: `KZB ${100 + i}C`, group: 'Trucks', lastMoved: null, silent: false, noData: false }));
    const page = (landscape) => pagesOf(docOf(report, { landscape }).html).find((p) => p.includes('Units that did not work'));
    for (const landscape of [true, false]) for (let i = 0; i < 11; i++) expect(page(landscape).split(`KZB ${100 + i}C`)).toHaveLength(2);
    expect(page(true).match(/<th[^>]*>Last moved/g)).toHaveLength(2);
    expect(page(false).match(/<th[^>]*>Last moved/g)).toHaveLength(1);
  });

  it('an overspeed dismissed on review is not counted; an undecided or escalated one is', () => {
    const e = (day, reviewStatus) => ({ startedAt: `2026-10-${day}T06:00:00Z`, durationSec: 30, distanceM: 500, peakKmh: 95, limitKmh: 80, reviewStatus });
    const { safety } = buildExecReport(base({ overspeeds: new Map([
      ['v1', [e('01', 'DEESCALATED'), e('02', null), e('03', 'ESCALATED')]],
      ['v2', [e('04', 'DEESCALATED')]],
    ]) }));
    expect(safety).toMatchObject({ events: 2, units: 1, limitKmh: 80 });
    expect(safety.weeks.reduce((n, w) => n + w.events, 0)).toBe(2);
    expect(safety.top.map((t) => t.plate)).toEqual(['KCH 012A']);
  });

  it('a battery disconnection is one fault type, whatever its supply voltage', () => {
    const c = (vehicleId, v) => ({ kind: 'power_cut', vehicleId, detail: `Vehicle battery disconnected (supply ${v} V)` });
    const rows = faultDetailRows([c('a', '0.00'), c('a', '3.40'), c('b', '4.10')]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ detail: 'Vehicle battery disconnected', episodes: 3, units: 2 });
  });

  it('a running month’s last week is taken over the days it has had', () => {
    const [, , , last] = monthWeeks(monthPeriod('2026-10', NOW));
    expect(weekDays(last, { to: last.to })).toBe(10);
    expect(weekDays(last, { to: last.from + 3 * 86_400_000 })).toBe(3);
    expect(weekDays(last, { to: last.from - 1 })).toBe(0);
  });

  const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, '');
  const pagesOf = (html) => html.split('<div class="page">').slice(1);
  const belts = (seatbelt, days) => [{ unit: unit('KCH 012A'), accel: 0, brake: 0, corner: 0, seatbelt, phone: 0, covered: 0, days }];

  it('parts are rounded to add up to their total', () => {
    expect(roundParts([39.04, 8.46, 37.07, 15.42], 100)).toEqual([39, 9, 37, 15]);
    expect(roundParts([10.4, 10.4, 10.4])).toEqual([11, 10, 10]);
    // not the whole of the total (a figure typed over): each as it rounds
    expect(roundParts([10.4, 10.6], 50)).toEqual([10, 11]);
  });

  it('breach shares add up to 100% on both pages that print them', () => {
    const rep = buildExecReport(base({ conduct: belts(1, {}), dashcam: { from: at('2026-10-01T00:00:00') } }));
    rep.safety.events = 714; rep.safety.night = 297; rep.safety.seatbelt.total = 752; rep.safety.phone.total = 163;
    const { html } = docOf(rep);
    const bars = [...pagesOf(html)[2].matchAll(/class="vl">(\d+)%/g)].map((m) => Number(m[1]));
    expect(bars.reduce((a, b) => a + b, 0)).toBe(100);
    for (const b of bars) expect(pagesOf(html)[0]).toContain(`<span class="num">${b}%</span>`);
  });

  it('says the limit the overspeeds were judged against, and nights rather than trips', () => {
    const html = docOf(buildExecReport(base())).html;
    expect(html).toContain('above the 80 km/h limit');
    expect(html).not.toContain('posted limit');
    expect(html).toContain('22:00 to 04:00, on 0 units');
    expect(text(html)).not.toMatch(/night trips/i);
    const e = (limitKmh) => ({ startedAt: '2026-10-01T06:00:00Z', durationSec: 30, distanceM: 500, peakKmh: 120, limitKmh });
    const two = buildExecReport(base({ overspeeds: new Map([['v1', [e(80), e(110)]]]) }));
    expect(two.safety.limitKmh).toBeNull();
    expect(docOf(two).html).toContain('above the set speed limit');
  });

  it('the seatbelt card says when the alarms stopped; a group no camera reported on has a dash', () => {
    const dashcam = { from: at('2026-10-01T00:00:00'), beltStop: at('2026-10-18T20:00:00') };
    const page = pagesOf(docOf(buildExecReport(base({ conduct: belts(5, {}), dashcam }))).html)[2];
    expect(page).toContain('on 1 unit, none received after 18 October');
    expect(page).toMatch(/<td>Tankers<\/td>.*?<td class="r">5<\/td><td class="r">0<\/td><\/tr>/);
    expect(page).toMatch(/<td>Finished Goods<\/td>.*?<td class="r">–<\/td><td class="r">–<\/td><\/tr>/);
  });

  it('names the few units most of the overspeeding is on', () => {
    const top = [125, 124, 122, 84, 78, 20].map((events, i) => ({ plate: `KA${i} 00${i}A`, events, hours: 2.498 }));
    const s = { events: 714, hours: 14.68, units: 37, top };
    expect(fewUnits(s)).toHaveLength(5);
    expect(fewUnits({ ...s, events: 2000 })).toBeNull();
    const rep = buildExecReport(base());
    Object.assign(rep.safety, s);
    const said = text(docOf(rep).html);
    expect(said).toContain('Five units account for 75% of overspeed events and 85% of the time above the limit: KA0 000A, KA1 001A, KA2 002A, KA3 003A and KA4 004A. Action should begin with these units.');
    expect(said).not.toContain('rather than a few');
  });

  it('card figures are not drawn in the small style of their unit', () => {
    expect(docOf(buildExecReport(base())).html).toContain('.kpi .val span:not(.fig) {');
  });

  it('many faults and open cases run on to further pages, every row once and the insight last', () => {
    const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const wialon = {
      insights: { episodes: 788, units: 109, openNow: 60, byKind: [{ kind: 'gnss_fault', episodes: 117, units: 8, seconds: 0 }] }, probeUnits: 69,
      openDetails: rows(18, (i) => ({ kind: 'power_cut', detail: `open ${i}.`, episodes: 1, units: 1 })),
      resolvedDetails: rows(25, (i) => ({ kind: 'power_cut', detail: `done ${i}.`, episodes: 2, units: 1 })),
      openCases: rows(60, (i) => ({ plate: `KZA ${100 + i}B`, kind: 'power_cut', detail: 'x', startedAt: '2026-10-05T08:00:00Z' })),
    };
    for (const landscape of [true, false]) {
      const { html } = docOf(buildExecReport(base({ wialon })), { landscape });
      const health = pagesOf(html).filter((p) => p.includes('report-body-system-health'));
      expect(health.length).toBeGreaterThan(1);
      const all = health.join('');
      for (let i = 0; i < 60; i++) expect(all.split(`KZA ${100 + i}B`)).toHaveLength(2);
      for (let i = 0; i < 25; i++) expect(all.split(`done ${i}.`)).toHaveLength(2);
      expect(health.map((p) => p.includes('Key insight'))).toEqual(health.map((_, i) => i === health.length - 1));
      expect(html).toContain(`Page ${pagesOf(html).length} of ${pagesOf(html).length}`);
    }
  });

  it('weighing points past the eighth are added up on one line', () => {
    const t = (id, where, kg) => ({ id, token: id, tokenAt: '2026-10-02T08:00:00Z', vehiclePlate: `K${id}`, netWeightKg: kg, centerName: where, category: 'CANE_DELIVERY' });
    const tickets = Array.from({ length: 10 }, (_, i) => t(i + 1, `YARD ${String.fromCharCode(65 + i)}`, 20_400 - i * 1000));
    const page = pagesOf(docOf(buildExecReport(base({ weighbridge: tickets }))).html).find((p) => p.includes('Cane by weighing point'));
    const body = page.slice(page.indexOf('Cane by weighing point'));
    const rows = [...body.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) => c[1])).filter((r) => r.length);
    expect(rows).toHaveLength(10);
    expect(rows[8][0]).toBe('2 other points');
    expect(rows.slice(0, 9).reduce((n, r) => n + Number(r[2]), 0)).toBe(Number(rows[9][2]));
  });

  it('does not send the reader to page 1 for earlier months', () => {
    expect(docOf(buildExecReport(base()), { history: [{ period: '2026-09' }] }).html).not.toContain('is on page 1');
  });

  it('a week the cameras reached for a day is not compared', () => {
    const conduct = belts(30, { '2026-10-07': { harsh: 0, dashcam: 2, belt: 2 }, '2026-10-10': { harsh: 0, dashcam: 14, belt: 14 }, '2026-10-28': { harsh: 0, dashcam: 14, belt: 14 } });
    const said = text(docOf(buildExecReport(base({ conduct, dashcam: { from: at('2026-10-07T00:00:00') } }))).html);
    expect(said).toContain('(2.0 to 1.4 a day)');
    expect(said).not.toContain('from nil');
  });

  it('a running month is judged on the days it has had', () => {
    const rep = buildExecReport(base({ now: at('2026-10-10T00:00:00') }));
    expect(rep.use.dayGroups[0].topUnit.daysInPeriod).toBe(9);
    expect(docOf(rep).html).toContain('days in the month so far');
  });
});
