import { describe, it, expect } from 'vitest';
import { applyEdits, parseTyped } from './execEdits';
import { buildExecReport, trendMonths, trendPoint } from './execReport';
import { execReportHtml } from './execReportDoc';

const at = (s) => Date.parse(`${s}+03:00`);
const NOW = at('2026-11-27T12:00:00');
const MENENGAI = [
  { id: 'TANKER - MENENGAI - KCH 012A', name: 'TANKER - MENENGAI - KCH 012A', vehicleId: 'v1', regPlate: 'KCH 012A', vehicleType: 'TRUCK' },
  { id: 'TANKER - MENENGAI - KCK 456G', name: 'TANKER - MENENGAI - KCK 456G', vehicleId: 'v2', regPlate: 'KCK 456G', vehicleType: 'TRUCK' },
  { id: 'FG - MENENGAI - KBT 112R', name: 'FG - MENENGAI - KBT 112R', vehicleId: 'v3', regPlate: 'KBT 112R', vehicleType: 'TRUCK' },
];
const day = (km, d) => ({ km, movingMin: km, idleMin: 1, engineOnMin: 2, readings: 10, fuelReadings: 5, dayShiftKm: km, lastAt: at(`2026-10-${d}T18:00:00`) });
const base = buildExecReport({
  month: '2026-10', now: NOW, vehicles: MENENGAI,
  usage: new Map([['v1', { days: { '2026-10-02': day(500, '02'), '2026-10-30': day(300, '30') }, nights: [] }], ['v2', { days: { '2026-10-05': day(200, '05') }, nights: [] }], ['v3', { days: { '2026-10-06': day(100, '06') }, nights: [] }]]),
  overspeeds: new Map([['v1', [{ startedAt: '2026-10-02T06:00:00Z', durationSec: 60, distanceM: 1 }, { startedAt: '2026-10-03T06:00:00Z', durationSec: 60, distanceM: 1 }]], ['v3', [{ startedAt: '2026-10-06T06:00:00Z', durationSec: 30, distanceM: 1 }]]]),
  conduct: [], dashcam: null, fills: null, probes: [], repairs: null,
  thefts: [
    { vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 100_000 },
    { vehicleId: 'v3', beganAt: '2026-10-20T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 40_000 },
  ],
});
const kind = (label) => base.groups.find((g) => g.label === label).kind;

describe('corrections', () => {
  it('none: the report as read, and the base is never changed', () => {
    const r = applyEdits(base, {});
    expect(r.safety.events).toBe(base.safety.events);
    expect(r.edited.size).toBe(0);
    applyEdits(base, { figures: { 'use.km': 1 } });
    expect(base.use.km).toBe(1100);
  });

  it("a group's figure: its fleet total, the words and the charts follow", () => {
    const r = applyEdits(base, { figures: { [`safety.g.${kind('Tankers')}.events`]: 10 } });
    expect(r.safety.byGroup.find((g) => g.label === 'Tankers').events).toBe(10);
    expect(r.safety.events).toBe(11);
    expect(r.attention.join(' ')).toContain('Tankers had the most overspeeds: 10 overspeeds');
    const { html } = execReportHtml(r, { companyName: 'T', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW, marks: true });
    expect(html).toMatch(/data-fig="safety\.events">11</);
    expect(html).toContain('class="ed"');
  });

  it('a theft case: its group, its week and the total follow', () => {
    const r = applyEdits(base, { figures: { 'fuel.case.0.litres': 60 } });
    expect(r.fuel.theftByGroup.find((g) => g.label === 'Tankers').value).toBe(60);
    expect(r.fuel.theftL).toBe(100);
    expect(r.fuel.weeks[0].theftL).toBe(60);
  });

  it('removing a theft case updates totals, units, weeks, and the brief', () => {
    const r = applyEdits(base, { figures: { 'fuel.case.0.hidden': 1 } });
    expect(r.fuel.cases[0].hidden).toBe(true);
    expect(r.fuel.theftByGroup.find((g) => g.label === 'Tankers').value).toBe(0);
    expect(r.fuel.theftL).toBe(40);
    expect(r.fuel.theftUnits).toBe(1);
    expect(r.fuel.weeks[0].theftL).toBe(0);
    expect(r.fuel.weeks[2].theftL).toBe(40);
    expect(r.brief[2]).toBe('Confirmed theft came to 40 L on 1 unit.');
  });

  it('a total corrected itself stands; its parts stay', () => {
    const r = applyEdits(base, { figures: { 'use.km': 2000 } });
    expect(r.use.km).toBe(2000);
    expect(r.use.byGroup.reduce((s, g) => s + g.km, 0)).toBe(1100);
  });

  it('corrects Wialon system health figures', () => {
    const report = structuredClone(base);
    report.wialon = {
      insights: { units: 9, episodes: 14, openNow: 3, byKind: [] },
      gnssEpisodes: 8, gnssHours: 2, probeEpisodes: 6, probeUnits: 4,
      resolvedEpisodes: 11, unresolvedEpisodes: 3, openDetails: [],
    };
    const corrected = applyEdits(report, { figures: {
      'wialon.insights.units': 10,
      'wialon.gnssHours': 3,
      'wialon.probeUnits': 5,
      'wialon.resolvedEpisodes': 10,
    } });
    expect(corrected.wialon.insights.units).toBe(10);
    expect(corrected.wialon.gnssHours).toBe(3);
    expect(corrected.wialon.probeUnits).toBe(5);
    expect(corrected.wialon.resolvedEpisodes).toBe(10);
    expect(report.wialon.insights.units).toBe(9);
  });

  it('a group distance: km per working unit a day is worked out again', () => {
    const k = `use.g.${kind('Tankers')}`;
    const r = applyEdits(base, { figures: { [`${k}.km`]: 1500 } });
    const g = r.use.byGroup.find((x) => x.label === 'Tankers');
    expect(g.kmPerWorkingDay).toBeCloseTo(1500 / g.workDays);
    expect(r.use.km).toBe(1600);
  });

  it('words corrected stand, the rest are written again', () => {
    const r = applyEdits(base, { texts: { 'brief.0': 'A quiet month.' } });
    expect(r.brief[0]).toBe('A quiet month.');
    expect(r.brief[1]).toBe(base.brief[1]);
  });

  it("each theft case carries the control room's feedback, corrected or emptied here", () => {
    const withNote = buildExecReport({
      month: '2026-10', now: NOW, vehicles: MENENGAI, usage: new Map(), overspeeds: new Map(), conduct: [], dashcam: null, fills: null, probes: [], repairs: null,
      thefts: [{ vehicleId: 'v1', beganAt: '2026-10-02T10:00:00Z', reviewStatus: 'CONFIRMED_THEFT', verdict: 'DRAIN', stolenMl: 100_000, reviewNote: 'Driver admitted siphoning at Molo', reviewedBy: { fullName: 'J. Otieno' } }],
    });
    expect(withNote.fuel.cases[0].feedback).toBe('Confirmed by J. Otieno: Driver admitted siphoning at Molo');
    expect(applyEdits(withNote, { texts: { 'fuel.case.0.feedback': 'Driver dismissed, 2 Nov' } }).fuel.cases[0].feedback).toBe('Driver dismissed, 2 Nov');
    expect(applyEdits(withNote, { texts: { 'fuel.case.0.feedback': '' } }).fuel.cases[0].feedback).toBe('');
    expect(base.fuel.cases[0].feedback).toBe('');
    const { html } = execReportHtml(applyEdits(withNote, {}), { companyName: 'T', orgCode: 'MENENGAI', logos: { rai: '', ogc: '' }, now: NOW });
    expect(html).toContain('Feedback: <span data-txt="fuel.case.0.feedback">Confirmed by J. Otieno: Driver admitted siphoning at Molo</span>');
  });

  it('month by month from 1 November: one point a month, the newest saved, this month last, at most six', () => {
    const cur = { period: '2027-03', label: 'Mar', overspeeds: 5 };
    const saved = [
      { period: '2027-01', label: 'Jan', overspeeds: 9 }, { period: '2027-01', label: 'Jan', overspeeds: 1 },
      { period: '2026-10', label: 'Oct', overspeeds: 40 }, { period: '2026-11', label: 'Nov', overspeeds: 12 },
      { period: '2027-04', label: 'Apr', overspeeds: 2 },
    ];
    expect(trendMonths(cur, saved).map((m) => [m.label, m.overspeeds])).toEqual([['Nov', 12], ['Jan', 9], ['Mar', 5]]);
    const many = Array.from({ length: 9 }, (_, i) => ({ period: `2027-0${i + 1}`.replace('2027-010', '2027-10'), label: `m${i}`, overspeeds: i }));
    expect(trendMonths({ period: '2027-12', label: 'Dec', overspeeds: 0 }, many)).toHaveLength(6);
  });

  it('page 1: week by week until there are two months, then month by month', () => {
    const logos = { rai: '', ogc: '' };
    const one = execReportHtml(applyEdits(base, {}), { companyName: 'T', orgCode: 'MENENGAI', logos, now: NOW }).html;
    expect(one).toContain('The month week by week');
    expect(one).not.toContain('Month by month');
    const prev = { ...trendPoint(base), period: '2026-09', label: 'Sep' };
    const nov = { ...trendPoint(base), period: '2026-11', label: 'Nov' };
    const two = execReportHtml(applyEdits({ ...base, period: { ...base.period, key: '2026-12', label: 'December 2026' } }, {}), { companyName: 'T', orgCode: 'MENENGAI', logos, now: NOW, history: [prev, nov] }).html;
    expect(two).toContain('Month by month');
    expect(two).toContain('Nov – Dec');
  });

  it('reads what was typed', () => {
    expect(parseTyped('use.km', '1,234 km')).toBe(1234);
    expect(parseTyped('mon.reportingAll', '96%')).toBeCloseTo(0.96);
    expect(parseTyped('safety.hours', '2 h 15 min')).toBe(2.25);
    expect(parseTyped('safety.hours', '19 min')).toBeCloseTo(19 / 60);
    expect(parseTyped('ops.avgHours', '21.4')).toBe(21.4);
    expect(parseTyped('use.km', 'abc')).toBeNull();
  });
});

