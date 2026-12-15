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
    expect(words).toContain('Of 7 drivers subject to action between');
    expect(words).toContain('6 recorded a further breach after action was taken.');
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
