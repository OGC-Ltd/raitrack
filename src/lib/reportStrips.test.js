import { describe, it, expect } from 'vitest';
import { REPORTS } from './reportTables';
import { daySeries, trendWords, topRows } from '../components/screens/ReportStrip';

const unit = (plate) => ({ key: plate, plate });

describe('every table report has Driver conduct’s cards', () => {
  const withStrip = Object.values(REPORTS).filter((d) => d.key !== 'behaviour');

  it('gives a strip for each table report, and its titles with no rows', () => {
    for (const def of withStrip) {
      expect(typeof def.strip, def.key).toBe('function');
      const cells = def.strip([], {});
      expect(cells.length, def.key).toBeGreaterThanOrEqual(2);
      expect(cells[0].kind, def.key).toBe('lead');
      for (const c of cells) expect(c.title, def.key).toBeTruthy();
    }
  });

  it('counts overspeeding from the rows, the fastest first', () => {
    const rows = [
      { unit: unit('KDA 001A'), count: 3, seconds: 120, km: 1.5, peakKmh: 92, limitKmh: 80, driver: 'A' },
      { unit: unit('KDB 002B'), count: 1, seconds: 40, km: 0.4, peakKmh: 101, limitKmh: 80, driver: '' },
    ];
    const [lead, most, fastest] = REPORTS.overspeed.strip(rows);
    expect(lead.figure).toBe('4');
    expect(most.rows.map((r) => r.name)).toEqual(['KDA 001A', 'KDB 002B']);
    expect(fastest.rows[0]).toMatchObject({ name: 'KDB 002B', n: '101 km/h', tone: 'crit' });
  });

  it('puts the shifts furthest behind first, under 70% only', () => {
    const rows = [
      { unit: unit('EX-01'), tone: 'bad', elapsed: 8, hours: 2, usedL: 40 },
      { unit: unit('EX-02'), tone: 'warn', elapsed: 8, hours: 5, usedL: 60 },
      { unit: unit('EX-03'), tone: 'good', elapsed: 8, hours: 7, usedL: 80 },
    ];
    const [lead, behind] = REPORTS.shiftHours.strip(rows);
    expect(lead.mix.parts.map((p) => p.n)).toEqual([1, 1, 1, 0]);
    expect(behind.rows.map((r) => [r.name, r.n])).toEqual([['EX-01', '25%'], ['EX-02', '63%']]);
  });
});

describe('the strip’s helpers', () => {
  it('lays out the days, both ends included', () => {
    expect(daySeries('2026-12-08', '2026-12-10', ['n'])).toEqual([
      { day: '2026-12-08', n: 0 }, { day: '2026-12-09', n: 0 }, { day: '2026-12-10', n: 0 },
    ]);
    expect(daySeries(null, null, ['n'])).toEqual([]);
  });

  it('says one day where there is nothing to compare', () => {
    expect(trendWords(daySeries('2026-12-10', '2026-12-10', ['n']), 'all units')).toBe('one day, all units');
    expect(trendWords(daySeries('2026-12-04', '2026-12-10', ['n']), 'all units')).toBe('last 3d vs previous 3d, all units');
  });

  it('ranks rows either way, leaving out what keep refuses', () => {
    const rows = [{ p: 'A', v: 3 }, { p: 'B', v: 0 }, { p: 'C', v: 7 }];
    expect(topRows(rows, { name: (r) => r.p, n: (r) => r.v }).map((r) => r.name)).toEqual(['C', 'A']);
    expect(topRows(rows, { name: (r) => r.p, n: (r) => r.v, asc: true, keep: () => true, show: (v) => `${v} L` }).map((r) => r.n))
      .toEqual(['0 L', '3 L', '7 L']);
  });
});
