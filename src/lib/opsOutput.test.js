import { describe, it, expect } from 'vitest';
import { readOutputLog, matchOutput, outputFigures } from './opsOutput';
import { dayWords, qty } from './opsOutputDoc';
import { buildOpsReport } from './opsReport';
import { opsReportHtml } from './opsReportDoc';
import { monthUnits } from './monthlyReport';

const HEAD = ['DATE', 'REG NO', 'DEPARTMENT', 'EXPECTED OUTPUT', 'ACTUAL OUTPUT ', 'OUTPUT UNITS', 'FUEL CONSUMED '];
const line = (o) => ({ department: 'AGRICULTURE', day: '2026-12-30', machine: 'MTR-10', activity: 'Hauling', unit: 'Trips', quantity: 4, plannedHours: 12, plannedKm: null, ...o });
const entry = (o) => ({ row: 2, day: '2026-12-30', machine: 'MTR 10', department: 'AGRICULTURE', planned: 4, actual: 4, unit: 'TRIPS', ...o });

describe('reading the daily output log', () => {
  it('carries a date down its rows, and counts a blank actual as not reviewed, which is not 0', () => {
    const log = readOutputLog([['Work plan'], HEAD,
      [new Date('2026-12-30T00:00:00Z'), ' MTR 10', 'AGRICULTURE', 4, 3, 'TRIPS', 27], ['', 'MTR-16', 'AGRICULTURE', 5, 0, 'HA', 0],
      ['', 'FT-01', 'AGRICULTURE', 20, '', 'TONS', 11], ['', '', '', '', 7, '', ''], ['31/12/2026', 'DG 09', 'ELECTRICAL', 40, '1,023.5', 'KWH', 70]]);
    expect(log.entries.map((e) => [e.row, e.day, e.machine, e.planned, e.actual, e.unit])).toEqual([
      [3, '2026-12-30', 'MTR 10', 4, 3, 'TRIPS'], [4, '2026-12-30', 'MTR-16', 5, 0, 'HA'], [7, '2026-12-31', 'DG 09', 40, 1023.5, 'KWH']]);
    expect(log.blank).toBe(1);
  });

  it('does not leave rows on the day before when a date cannot be read, and refuses a sheet that is not the log', () => {
    const log = readOutputLog([HEAD, ['2026-12-30', 'MTR 10', '', 4, 4, 'TRIPS'], ['next day', 'MTR 11', '', 4, 4, 'TRIPS']]);
    expect(log.entries).toHaveLength(1);
    expect(log.undated).toBe(1);
    expect(readOutputLog([['BH 02'], ['BH 03']])).toBeNull();
    expect(readOutputLog([])).toBeNull();
  });
});

describe('matching the log to the approved plans', () => {
  const why = (log, lines) => matchOutput(log, lines).held.map((h) => h.why);

  it('matches by day and machine however it is written, and takes the plan’s quantity over the log’s', () => {
    const { kept, held } = matchOutput([entry({ machine: ' mtr-10', planned: 0, actual: 3 })], [line()]);
    expect(held).toEqual([]);
    expect(kept[0]).toMatchObject({ machine: 'MTR 10', dept: 'Agriculture', unit: 'trips', planned: 4, actual: 3, state: 'short' });
  });

  it('gives two shifts of a machine a line each, by quantity, and the third entry is entered twice', () => {
    const lines = [line({ quantity: 2 }), line({ quantity: 3 })];
    const { kept, held } = matchOutput([entry({ planned: 3, actual: 3 }), entry({ planned: 2, actual: 1 }), entry({ planned: 3, actual: 3 })], lines);
    expect(kept.map((k) => [k.planned, k.state])).toEqual([[3, 'met'], [2, 'short']]);
    expect(held.map((h) => h.why)).toEqual(['twice']);
  });

  it('leaves out no plan, a different unit, and a figure far above plan', () => {
    expect(why([entry({ day: '2026-12-29' })], [line()])).toEqual(['no-plan']);
    expect(why([entry({ unit: 'CUBIC METRES' })], [line({ unit: 'KWH' })])).toEqual(['unit']);
    expect(why([entry({ actual: 21 })], [line()])).toEqual(['high']);
    expect(why([entry({ actual: 20 })], [line()])).toEqual([]);
  });

  it('reads pipe hauling’s “L” as trips only where the log says so for the same quantity', () => {
    expect(matchOutput([entry({ planned: 3, actual: 2 })], [line({ unit: 'L', quantity: 3 })]).kept[0].unit).toBe('trips');
    expect(why([entry({ planned: 3, actual: 2 })], [line({ unit: 'L', quantity: 5000 })])).toEqual(['unit']);
  });
});

describe('the figures', () => {
  const lines = [line(), line({ machine: 'MTR-16', unit: 'Hectares', quantity: 5 }), line({ machine: 'DG-09', unit: 'KWH', quantity: 40, department: 'ELECTRICAL' }), line({ machine: 'EX-01' }), line({ day: '2026-12-05' })];
  const log = [entry(), entry({ machine: 'MTR 16', planned: 5, actual: 2.5, unit: 'HA' }), entry({ machine: 'DG 09', planned: 40, actual: 0, unit: 'KWH' }), entry({ day: '2027-01-01' })];

  it('counts each reviewed shift once, and the approved shifts of the days reviewed only', () => {
    const o = outputFigures(log, lines, '2026-12-01', '2026-12-31');
    expect(o).toMatchObject({ days: ['2026-12-30'], approved: 4, shifts: 3, met: 1, short: 1, none: 1, units: 3, held: [] });
    for (const list of [o.measures, o.depts]) expect(list.reduce((t, x) => t + x.met + x.short + x.none, 0)).toBe(o.shifts);
    expect(o.measures.find((m) => m.unit === 'ha')).toMatchObject({ planned: 5, actual: 2.5, share: 0.5 });
  });

  it('is null when nothing matches, so the month keeps the report it had', () => {
    expect(outputFigures([], lines, '2026-12-01', '2026-12-31')).toBeNull();
    expect(outputFigures([entry({ machine: 'ZZ 99' })], lines, '2026-12-01', '2026-12-31')).toBeNull();
  });
});

describe('the pages', () => {
  const VEHICLES = [{ id: 'MUFINDI: MTR 10', name: 'MUFINDI: MTR 10', vehicleId: 'v1', regPlate: 'MTR 10', vehicleType: 'TRACTOR' }];
  const days = ['2026-12-20', '2026-12-28', '2026-12-29', '2026-12-30'];
  const OPS = {
    factory: 'MUFINDI', from: '2026-12-01', to: '2026-12-31', capped: [], fills: [], plans: [], onTime: null, field: {}, places: [], roads: [], register: [],
    output: [{ department: 'AGRICULTURE', unit: 'Trips', quantity: 16 }], outputLines: days.map((day) => line({ day })),
  };
  const html = (outputLog, opt = {}) => opsReportHtml(buildOpsReport({
    month: '2026-12', now: Date.parse('2027-01-01T09:00:00+03:00'), vehicles: VEHICLES, units: monthUnits(VEHICLES).units, usage: new Map(), overspeeds: new Map(),
    harsh: { events: [] }, cam: { alarms: [], cameras: 0, reach: NaN }, conduct: [], fuel: { lines: [], machines: [], issues: [] }, kept: { shifts: [] }, review: null, ops: OPS, outputLog,
  }), { companyName: 'Mufindi Paper Mills Ltd', orgCode: 'KASULU', logos: { rai: 'https://example.test/r.jpeg', ogc: 'https://example.test/o.png' }, now: 0, ...opt }).html;
  const log = days.map((day, i) => entry({ day, actual: [4, 3, 0, 0][i] }));

  it('follow the machine hours in Section 4, in portrait and landscape, and replace the plan’s own quantities', () => {
    for (const landscape of [false, true]) {
      const h = html(log, { landscape });
      expect(h).toContain('<h1>Planned and actual output</h1>');
      expect(h).toContain('Output was reviewed for 4 of the 4 approved shifts (100%) on 20 and 28–30 Dec. 1 met plan, 1 fell short and 2 recorded no output.');
      expect(h).toContain('7 / 16 trips');
      expect(h).toContain('Units with no output on two or more shifts');
      expect(h.indexOf('never started</h2>')).toBeLessThan(h.indexOf('Planned and actual output</h1>'));
      expect(h).not.toContain('Planned output on the approved plans');
      expect(h).not.toContain('no actual output yet');
    }
  });

  it('are not there without a log, and the report is unchanged', () => {
    const h = html(null);
    expect(h).not.toContain('Planned and actual output');
    expect(h).toContain('Planned output on the approved plans');
    expect(h).toContain('no actual output yet');
    expect(html([])).toBe(h);
  });
});

describe('words', () => {
  it('joins the days reviewed and prints quantities plainly', () => {
    expect(dayWords(['2026-12-15', '2026-12-20', '2026-12-21', '2026-12-22'])).toBe('15 and 20–22 Dec');
    expect(dayWords(['2026-12-05'])).toBe('5 Dec');
    expect([604, 206.9, 1396.14, 16, 0].map(qty)).toEqual(['604', '206.9', '1,396', '16', '0']);
  });
});
