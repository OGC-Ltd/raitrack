/**
 * The Driver Conduct dashboard's wording.
 *
 * Every sentence here was approved line by line on 14 Dec 2026, so the tests
 * pin the words and not just the numbers. The rule the wording was settled
 * on: a subtitle says what the reader is looking at, never how the page was
 * built.
 */
import { describe, it, expect } from 'vitest';
import {
  num, percent, shortDate, coverageWords, breachChange, dailyWords,
  reoffenceWords, thingsUnderReview, barShares, chartPoints,
} from './conductDashboard';

describe('figures', () => {
  it('separates thousands and shows an absent figure as a dash', () => {
    expect(num(1833)).toBe('1,833');
    expect(num(0)).toBe('0');
    expect(num(null)).toBe('—');
    expect(percent(null)).toBe('—');
    expect(percent(31)).toBe('31%');
  });

  it('writes a date the way the reports do', () => {
    expect(shortDate('2026-12-14T09:00:00.000Z')).toBe('14/12/2026');
    expect(shortDate(null)).toBe('');
    expect(shortDate('not a date')).toBe('');
  });
});

describe('the coverage statement', () => {
  it('says what reported, what did not, and that the figures below follow it', () => {
    const words = coverageWords({
      activeUnits: 644, reportingUnits: 198, percent: 31, reportingUnitsPrev: 208,
    });
    expect(words).toContain('198 of 644 active units reported during this period (31%).');
    expect(words).toContain('The remaining 446 units transmitted no data and are excluded from all figures below.');
    expect(words).toContain('Coverage in the preceding period was 208 units.');
  });

  it('does not claim units were excluded when every one reported', () => {
    const words = coverageWords({ activeUnits: 12, reportingUnits: 12, percent: 100 });
    expect(words).toContain('All active units transmitted data during this period.');
    expect(words).not.toContain('excluded');
  });
});

describe('the change against the period before', () => {
  it('reads fewer breaches as good news and more as bad', () => {
    expect(breachChange(1833, 2192, 7)).toEqual({ tone: 'good', text: '▼ 359 vs previous 7 days' });
    expect(breachChange(2192, 1833, 7)).toEqual({ tone: 'bad', text: '▲ 359 vs previous 7 days' });
  });

  it('says so plainly when nothing moved', () => {
    expect(breachChange(10, 10, 7)).toEqual({ tone: 'flat', text: 'Level with previous 7 days' });
  });

  it('says nothing at all when there is no period to compare with', () => {
    expect(breachChange(10, null, 7)).toBeNull();
  });
});

describe('the daily chart subtitle', () => {
  const series = (values) => values.map((v, i) => ({ day: `d${i}`, breaches: v, average: v }));

  it('speaks in weeks, not in windows and moving averages', () => {
    const words = dailyWords(series(Array(15).fill(100)));
    expect(words).toContain('Breaches each day for the last four weeks.');
    expect(words).not.toContain('28');
    expect(words).not.toContain('moving average');
  });

  it('turns the direction word with the data', () => {
    // Eight points: the last is 87 against 100 a week earlier.
    const falling = series([100, 100, 100, 100, 100, 100, 100, 87]);
    expect(dailyWords(falling)).toContain('This week is 13% lower than last week.');

    const rising = series([100, 100, 100, 100, 100, 100, 100, 113]);
    expect(dailyWords(rising)).toContain('This week is 13% higher than last week.');

    const level = series([100, 100, 100, 100, 100, 100, 100, 100]);
    expect(dailyWords(level)).toContain('This week is level with last week.');
  });

  it('claims no comparison before there is a week to compare with', () => {
    expect(dailyWords(series([100, 100]))).toBe('Breaches each day for the last four weeks.');
    expect(dailyWords([])).toBe('Breaches each day for the last four weeks.');
  });
});

describe('the re-offence sentence', () => {
  const meta = { to: '2026-12-14T09:00:00.000Z' };

  it('states the cohort size inside the sentence, not in a footnote', () => {
    const words = reoffenceWords({ cohort: 7, reoffended: 6, rate: 86 }, meta);
    expect(words).toBe('6 of 7 drivers actioned between 15 Oct 2026 and 14 Nov 2026 (86%) recorded a further case within 30 days of action.');
  });

  it('says nothing at all when no driver was actioned', () => {
    expect(reoffenceWords({ cohort: 0, reoffended: 0, rate: null }, meta)).toBeNull();
    expect(reoffenceWords(null, meta)).toBeNull();
  });
});

describe('things under review', () => {
  it('names what the page cannot show rather than leaving a silent gap', () => {
    const notes = thingsUnderReview({ casesWithoutDriver: 332, casesOnOtherFleets: 2308 });
    expect(notes[0]).toContain('332 cases were recorded without a driver name');
    expect(notes[0]).toContain('cannot be attributed to an individual');
    expect(notes[1]).toContain('2,308 cases');
    expect(notes[1]).toContain('another company');
  });

  it('says nothing when there is nothing to say', () => {
    expect(thingsUnderReview({ casesWithoutDriver: 0, casesOnOtherFleets: 0 })).toEqual([]);
    expect(thingsUnderReview(null)).toEqual([]);
  });
});

describe('bars', () => {
  it('measures each bar against the largest value, not against the total', () => {
    const rows = barShares([{ type: 'a', count: 50 }, { type: 'b', count: 25 }]);
    expect(rows[0].share).toBe(100);
    expect(rows[1].share).toBe(50);
  });

  it('does not divide by zero when nothing was detected', () => {
    expect(barShares([{ type: 'a', count: 0 }])[0].share).toBe(0);
  });
});

describe('the daily line', () => {
  it('spreads the days across the width and measures height against the peak', () => {
    const { points, max } = chartPoints([
      { day: 'd1', breaches: 50, average: null },
      { day: 'd2', breaches: 100, average: null },
      { day: 'd3', breaches: 0, average: null },
    ]);
    expect(max).toBe(100);
    expect(points[0]).toMatchObject({ x: 0, y: 50 });
    expect(points[1]).toMatchObject({ x: 50, y: 0 });
    expect(points[2]).toMatchObject({ x: 100, y: 100 });
  });

  it('draws the average only where there is one', () => {
    const { average } = chartPoints([
      { day: 'd1', breaches: 10, average: null },
      { day: 'd2', breaches: 10, average: 10 },
    ]);
    expect(average).toHaveLength(1);
  });

  it('draws nothing at all from a single day', () => {
    expect(chartPoints([{ day: 'd1', breaches: 10, average: null }]).points).toEqual([]);
    expect(chartPoints(null).points).toEqual([]);
  });
});

// ── The director's layout (15 Dec 2026) ─────────────────────────────────────
import {
  longDate, initials, rating, groupsWorstFirst, summaryWords, periodWords, hoursText, groupsByOnTime, statusMatrix, qualityWords, weeklyBarsSvg, medianLineSvg, kpiTiles, axis, trendBarsSvg, dailyLineSvg,
} from './conductDashboard';
import { SAMPLE } from './conductDashboardFixture';

describe('the sample layout pieces', () => {
  it('writes a running-text date and a driver chip', () => {
    expect(longDate('2026-12-14T09:00:00.000Z')).toBe('14 Dec 2026');
    expect(initials('Daniel Mmani Atete Mukabana')).toBe('DM');
    expect(initials('Osoobra')).toBe('O');
    expect(initials('')).toBe('');
  });

  it('rates an action rate as the sample does, and leaves no rate unrated', () => {
    expect(rating(90)).toEqual({ tone: 'good', label: 'Green' });
    expect(rating(89)).toEqual({ tone: 'warn', label: 'Amber' });
    expect(rating(70)).toEqual({ tone: 'warn', label: 'Amber' });
    expect(rating(69)).toEqual({ tone: 'bad', label: 'Red' });
    expect(rating(null)).toBeNull();
  });

  it('lists fleet groups worst first', () => {
    expect(groupsWorstFirst(SAMPLE.groups).map((g) => g.group)).toEqual(['Tractors', 'Trucks', 'Light vehicles']);
    expect(groupsWorstFirst([{ group: 'A', actionRate: null, overdue: 0 }, { group: 'B', actionRate: 50, overdue: 0 }])
      .map((g) => g.group)).toEqual(['B', 'A']);
  });

  it('says the summary from the page\'s own figures, coverage first', () => {
    const words = summaryWords(SAMPLE);
    expect(words).toBe(
      'From 8–14 December 2026, only 198 out of 644 active units (31%) reported data. ' +
      'A total of 1,833 breaches were recorded, 359 fewer than the previous week. ' +
      'There were 120 cases reported, but action has only been taken on 30% of them. ' +
      'Another 61 cases have remained unattended for more than 48 hours, with Tractors accounting for the highest number (30). ' +
      'More follow-up is needed in Tractors, where action has been taken on only 20% of reported cases, below the 70% target. ' +
      'Additionally, 9 drivers have recorded three or more cases in the last 30 days.',
    );
  });

  it('names up to three groups behind, worst first, with their rates in the same order', () => {
    const groups = [
      { group: 'Prime Movers', actionRate: 25, overdue: 5 },
      { group: 'Company Vehicles', actionRate: 15, overdue: 39 },
      { group: 'Trucks', actionRate: 15, overdue: 20 },
      { group: 'Tractors', actionRate: 90, overdue: 0 },
    ];
    expect(summaryWords({ ...SAMPLE, groups })).toContain(
      'with Company Vehicles accounting for the highest number (39). More follow-up is needed in Company Vehicles, ' +
      'Trucks and Prime Movers, where action has been taken on only 15%, 15% and 25% of reported cases, respectively, ' +
      'all below the 70% target.');
  });

  it('says "speed limit breaches" only when every breach was one', () => {
    expect(summaryWords({ ...SAMPLE, breachesByType: [{ type: 'Overspeed', count: 5 }] })).toContain('speed limit breaches');
    expect(summaryWords(SAMPLE)).not.toContain('speed limit');
  });

  it('writes the period as a range, across months, one day, or separate days', () => {
    expect(periodWords({ from: '2026-12-08T13:00:00Z', to: '2026-12-15T13:00:00Z', days: 7 })).toBe('from 8–15 December 2026');
    expect(periodWords({ from: '2026-11-27T21:00:00Z', to: '2026-12-05T21:00:00Z', days: 8 })).toBe('from 28 November – 5 December 2026');
    expect(periodWords({ from: '2026-12-07T21:00:00Z', to: '2026-12-08T21:00:00Z', days: 1 })).toBe('on 8 December 2026');
    expect(periodWords({ dates: ['2026-12-10', '2026-11-28', '2026-12-04'] })).toBe('on 28 November, 4 and 10 December 2026');
    expect(summaryWords({ ...SAMPLE, meta: { ...SAMPLE.meta, dates: ['2026-12-02', '2026-12-11'], from: '2026-12-01T21:00:00Z', to: '2026-12-11T21:00:00Z' } }))
      .toContain('On 2 and 11 December 2026, only 198 out of 644 active units (31%) reported data. A total of 1,833 breaches were recorded, 359 fewer than the same days 10 days earlier.');
  });

  it('gives six tiles, tinting only what the figures call for', () => {
    const tiles = kpiTiles(SAMPLE);
    expect(tiles.map((t) => t.label)).toEqual([
      'Cases reported', 'Action taken', 'Median time to first action', 'Overdue', 'Fleet coverage', 'Breaches recorded',
    ]);
    expect(tiles.find((t) => t.key === 'acted')).toMatchObject({ value: '30%', sub: '36 with an action recorded', tone: 'bad', bar: 30 });
    expect(tiles.find((t) => t.key === 'median')).toMatchObject({ value: '17.1 h', sub: 'Target 24 h', tone: 'good' });
    expect(tiles.find((t) => t.key === 'breaches').sub2).toBe('22.56 per 1,000 km');
    expect(tiles.find((t) => t.key === 'overdue').tone).toBe('bad');
    expect(kpiTiles({ ...SAMPLE, kpis: { ...SAMPLE.kpis, overdue: 0 } }).find((t) => t.key === 'overdue').tone).toBeNull();
  });

  it('rounds an axis up to four even steps', () => {
    expect(axis(276)).toEqual({ top: 400, ticks: [0, 100, 200, 300, 400] });
    expect(axis(39)).toEqual({ top: 40, ticks: [0, 10, 20, 30, 40] });
    expect(axis(0).top).toBe(4);
  });

  it('draws the charts with every value it was given, and nothing for too few days', () => {
    const bars = trendBarsSvg(SAMPLE.trend);
    expect(bars.match(/class="cdc-bar"/g)).toHaveLength(4);
    expect(bars.match(/class="cdc-bar cdc-bar--done"/g)).toHaveLength(4);
    expect(bars).toContain('>150<');
    expect(bars).toContain('>17 Nov<');
    const line = dailyLineSvg(SAMPLE.daily);
    expect(line.match(/<circle/g)).toHaveLength(28);
    expect(line).toContain('class="cdc-avg"');
    expect(dailyLineSvg(SAMPLE.daily.slice(0, 1))).toBe('');
  });
});

describe('the second sample (operator, 15 Dec 2026)', () => {
  it('writes hours as the sample does', () => {
    expect(hoursText(17.06)).toBe('17.1 h');
    expect(hoursText(765.6)).toBe('31.9 days');
    expect(hoursText(null)).toBe('—');
  });

  it('ranks fleet groups on cases acted on within the target, worst first', () => {
    expect(groupsByOnTime(SAMPLE.groups).map((g) => g.group)).toEqual(['Tractors', 'Trucks', 'Light vehicles']);
  });

  it('shades the status matrix by size and totals it', () => {
    const { rows, total } = statusMatrix(SAMPLE.groups);
    expect(rows.map((r) => r.group)).toEqual(['Tractors', 'Trucks', 'Light vehicles']);
    expect(rows[1].shades.closedOnTime).toBe(4);
    expect(rows[2].shades.closedLate).toBe(0);
    expect(total).toMatchObject({ closedOnTime: 44, closedLate: 9, openWithin: 12, overdue: 35, total: 100 });
  });

  it('says how many cases were flagged for their record', () => {
    expect(qualityWords(SAMPLE.quality)).toBe('9 of 120 cases (8%) were closed with a blank or vague action note, with no action, or as no action needed with no reason given.');
    expect(qualityWords({ cases: 0 })).toBe('No cases were reported in this period.');
  });

  it('draws eight weeks of bars and puts a week far off the scale on its edge, said', () => {
    expect(weeklyBarsSvg(SAMPLE.weekly).match(/class="cdc-bar"/g)).toHaveLength(8);
    const line = medianLineSvg(SAMPLE.weekly, 24);
    expect(line).toContain('31.9 days, off scale');
    expect(line).toContain('Target 24 h');
    expect(medianLineSvg([{ weekStart: '2026-12-07', reported: 0, actioned: 0, medianHours: null }])).toBe('');
  });
});

