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
  reoffenceWords, thingsUnderReview, chartPoints, countingNotes, kindTable,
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
  it('reads fewer incidents as good news and more as bad', () => {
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
  it('says which days the line shows, not how it was drawn', () => {
    expect(dailyWords([{ day: '2026-12-02' }, { day: '2026-12-14' }])).toBe('Incidents each day, 2–14 December 2026.');
    expect(dailyWords([{ day: '2026-11-28' }, { day: '2026-12-10' }])).toBe('Incidents each day, 28 November – 10 December 2026.');
    expect(dailyWords([])).toBe('Incidents each day.');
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
    expect(notes[0]).toContain('332 cases carry no driver name');
    // The line says why the name is missing, not just that it is (16 Dec 2026).
    expect(notes[0]).toContain('signed out at the gate');
    expect(notes[0]).toContain('within the premises');
    expect(notes[0]).toContain('cannot be attributed to an individual');
    // The note about cases carrying another company's vehicles came off on
    // 16 Dec 2026 ("remove this wording"). The figure is still on the payload.
    expect(notes).toHaveLength(1);
  });

  it('says nothing when there is nothing to say', () => {
    expect(thingsUnderReview({ casesWithoutDriver: 0, casesOnOtherFleets: 0 })).toEqual([]);
    expect(thingsUnderReview(null)).toEqual([]);
  });
});

describe('the incidents, as the Driver conduct report counts them', () => {
  it('gives the six kinds with their vehicles, and the vehicles in the period under them', () => {
    const { rows, total } = kindTable(SAMPLE);
    expect(rows.map((r) => r.type)).toEqual(['Harsh acceleration', 'Harsh braking', 'Harsh cornering', 'No seatbelt', 'On phone', 'Camera covered']);
    expect(rows[0]).toEqual({ type: 'Harsh acceleration', count: 1100, vehicles: 80 });
    // A vehicle with two kinds is one vehicle: the total is not the column's sum
    expect(total).toEqual({ count: 1833, vehicles: 109 });
  });

  const meta = { from: '2026-11-15T21:00:00Z', to: '2026-12-15T10:00:00Z', dashcams: true, cornerCounted: false, dashcamFrom: '2026-12-01T10:00:00Z' };

  // Four notes came off on 16 Dec 2026 with the feeds they described: the
  // dashcam's 14-day reach, cornering over a day or less, alarms with no type,
  // and operator entries counted once. Everything is counted from the cases
  // now, so none of them limits what a period shows.
  it('no longer carries the notes about how the feeds were read', () => {
    const notes = countingNotes({ meta, kpis: { logged: 2 }, integrity: { untypedAlarms: 1288 } });
    expect(notes).toEqual([]);
  });

  it('still says when the fleet has no dashcams at all', () => {
    expect(countingNotes({ meta: { ...meta, dashcams: false } }))
      .toEqual(['This fleet has no dashcams: no seatbelt, on phone and camera covered are zero.']);
  });

  it('says nothing for a fleet that has dashcams', () => {
    expect(countingNotes({ meta: { ...meta, dashcams: true } })).toEqual([]);
    expect(countingNotes(null)).toEqual([]);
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
  longDate, initials, rating, groupsWorstFirst, summaryWords, periodWords, hoursText, groupsByActionRate, statusMatrix, qualityWords, weeklyBarsSvg, medianLineSvg, kpiTiles, kindSplit, axis, trendBarsSvg, dailyLineSvg,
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
      'A total of 1,833 driver conduct incidents were recorded on 109 vehicles, 359 fewer than the previous week. ' +
      'There were 120 cases reported, but feedback was recorded on only 30% of them. ' +
      // The unattended sentence came off on 16 Dec 2026, with the Overdue card.
      'More follow-up is needed in Tractors, where feedback was recorded on only 20% of cases, below the 70% target.',
    );
  });

  it('names up to three groups behind, worst first, with their rates in the same order', () => {
    const groups = [
      { group: 'Prime Movers', actionRate: 25, overdue: 5 },
      { group: 'Company Vehicles', actionRate: 15, overdue: 39 },
      { group: 'Trucks', actionRate: 15, overdue: 20 },
      { group: 'Tractors', actionRate: 90, overdue: 0 },
    ];
    // Rates differ, so each sits beside its own group and "respectively" goes.
    expect(summaryWords({ ...SAMPLE, groups })).toContain(
      'More follow-up is needed in Company Vehicles (15%), Trucks (15%) and Prime Movers (25%), ' +
      'all below the 70% target.');
    expect(summaryWords({ ...SAMPLE, groups })).not.toContain('respectively');
    expect(summaryWords({ ...SAMPLE, groups })).not.toContain('unattended');
  });

  // "on only 0%, 0% and 0% ... respectively" repeated a figure that says more
  // in words (operator, 16 Dec 2026).
  it('says it in words when no group behind target has any feedback at all', () => {
    const groups = [
      { group: 'Tractors', actionRate: 0, acted: 0, cases: 258, overdue: 0 },
      { group: 'Trucks', actionRate: 0, acted: 0, cases: 218, overdue: 0 },
      { group: 'Plant', actionRate: 0, acted: 0, cases: 30, overdue: 0 },
    ];
    const words = summaryWords({ ...SAMPLE, groups });
    expect(words).toContain('No feedback was recorded on any case in Plant, Tractors or Trucks, against the 70% target.');
    expect(words).not.toMatch(/\b0%/);
  });

  // 0% is a ROUNDED rate. Trucks answered one case of 218 and still reads 0%,
  // so "no feedback on any case" would be untrue of it (operator, 16 Dec 2026:
  // "but in trucks we have one case").
  it('does not claim nothing was answered when a rounded 0% hides a case', () => {
    const groups = [
      { group: 'Tractors', actionRate: 0, acted: 0, cases: 258, overdue: 0 },
      { group: 'Trucks', actionRate: 0, acted: 1, cases: 218, overdue: 0 },
      { group: 'Plant', actionRate: 0, acted: 0, cases: 30, overdue: 0 },
    ];
    const words = summaryWords({ ...SAMPLE, groups });
    expect(words).toContain(
      'More follow-up is needed in Plant, Tractors and Trucks, where feedback was recorded on just 1 of 506 cases, ' +
      'far below the 70% target.');
    expect(words).not.toContain('No feedback was recorded on any case');
    expect(words).not.toMatch(/\b0%/);
  });

  // One figure, said once.
  it('gives a shared rate once rather than group by group', () => {
    const groups = [
      { group: 'Tractors', actionRate: 12, acted: 6, cases: 50, overdue: 0 },
      { group: 'Trucks', actionRate: 12, acted: 6, cases: 50, overdue: 0 },
    ];
    expect(summaryWords({ ...SAMPLE, groups })).toContain(
      'More follow-up is needed in Tractors and Trucks, where feedback was recorded on only 12% of cases in each, ' +
      'both below the 70% target.');
  });

  it('makes no comparison where the period before is not like this one', () => {
    const words = summaryWords({ ...SAMPLE, kpis: { ...SAMPLE.kpis, breachesPrev: null } });
    expect(words).toContain('A total of 1,833 driver conduct incidents were recorded on 109 vehicles. ');
    expect(words).not.toContain('fewer');
  });

  it('writes the period as a range, across months, one day, or separate days', () => {
    expect(periodWords({ from: '2026-12-08T13:00:00Z', to: '2026-12-15T13:00:00Z', days: 7 })).toBe('from 8–15 December 2026');
    expect(periodWords({ from: '2026-11-27T21:00:00Z', to: '2026-12-05T21:00:00Z', days: 8 })).toBe('from 28 November – 5 December 2026');
    expect(periodWords({ from: '2026-12-07T21:00:00Z', to: '2026-12-08T21:00:00Z', days: 1 })).toBe('on 8 December 2026');
    expect(periodWords({ dates: ['2026-12-10', '2026-11-28', '2026-12-04'] })).toBe('on 28 November, 4 and 10 December 2026');
    expect(summaryWords({ ...SAMPLE, meta: { ...SAMPLE.meta, dates: ['2026-12-02', '2026-12-11'], from: '2026-12-01T21:00:00Z', to: '2026-12-11T21:00:00Z' } }))
      .toContain('On 2 and 11 December 2026, only 198 out of 644 active units (31%) reported data. A total of 1,833 driver conduct incidents were recorded on 109 vehicles, 359 fewer than the same days 10 days earlier.');
  });

  // The median tile came off the page on 15 Dec 2026 ("remove this card"),
  // and the one-hour target it was judged against went with it. The server's
  // own 24-hour target still drives "Actioned within target" in Supervisor
  // performance, which is a different figure.
  it('no longer offers a median tile', () => {
    expect(kpiTiles(SAMPLE).some((t) => t.key === 'median')).toBe(false);
  });

  it('gives five tiles, tinting only what the figures call for', () => {
    const tiles = kpiTiles(SAMPLE);
    expect(tiles.map((t) => t.label)).toEqual([
      'Cases reported', 'Action taken', 'Dashcam alarms', 'System incidents', 'Fleet coverage',
    ]);
    // The count leads, the share sits under it.
    expect(tiles.find((t) => t.key === 'acted')).toMatchObject({
      value: '36', sub: '30% of cases reported', tone: 'bad', bar: 30,
    });
  });

  // Taken off the row on 16 Dec 2026 ("remove this card"). The figure is still
  // counted: the fleet group table and the status matrix both show it.
  it('no longer offers an overdue tile', () => {
    expect(kpiTiles(SAMPLE).some((t) => t.key === 'overdue')).toBe(false);
  });

  it('counts the dashcam tile from the camera kinds alone', () => {
    const tile = kpiTiles(SAMPLE).find((t) => t.key === 'dashcam');
    // 250 + 17 + 66, not the 120 cases and not the 1,833 of every kind.
    expect(tile).toMatchObject({ value: '333', sub: 'No seatbelt 250, On phone 17, Camera covered 66' });
  });

  // The whole point of the pair: the two tiles are the period's incidents
  // split in two, so they add back to it. This is the check the operator ran
  // by hand on 16 Dec 2026 (6,390 total, 5,601 system, so 789 dashcam).
  it('makes the two incident tiles add up to every incident counted', () => {
    const tiles = kpiTiles(SAMPLE);
    const n = (key) => Number(tiles.find((t) => t.key === key).value.replace(/,/g, ''));
    expect(n('dashcam') + n('system')).toBe(SAMPLE.kpis.breaches);
  });

  it('counts the system tile from the tracker kinds alone', () => {
    const tile = kpiTiles(SAMPLE).find((t) => t.key === 'system');
    // 1,100 + 400 + 0.
    expect(tile).toMatchObject({ value: '1,500', sub: 'Harsh acceleration 1,100, Harsh braking 400, Harsh cornering 0' });
  });

  // The two families together are every kind the report counts: no incident
  // falls outside both tiles, and none is counted on both.
  it('splits every kind into exactly one of the two families', () => {
    const { dashcam, system } = kindSplit(SAMPLE);
    const named = [...dashcam.parts, ...system.parts].map((k) => k.type);
    expect(new Set(named).size).toBe(named.length);
    expect(named.sort()).toEqual(SAMPLE.breachesByType.map((k) => k.type).sort());
    expect(dashcam.count + system.count).toBe(SAMPLE.kpis.breaches);
  });

  // A period that carries no cornering at all (the server counts it only over
  // a day or less) must still show the kind, at zero.
  it('shows a kind the payload omits as zero rather than dropping it', () => {
    const thin = { ...SAMPLE, breachesByType: [{ type: 'No seatbelt', count: 4, vehicles: 2 }] };
    const tiles = kpiTiles(thin);
    expect(tiles.find((t) => t.key === 'system')).toMatchObject({
      value: '0', sub: 'Harsh acceleration 0, Harsh braking 0, Harsh cornering 0',
    });
  });

  it('draws no tile at all without figures to put on one', () => {
    expect(kpiTiles({ breachesByType: SAMPLE.breachesByType })).toEqual([]);
  });

  // Both counts the row used to carry are gone: the combined total repeated
  // the two families added together, and the case count moved into the subs.
  // The combined "Incidents recorded" tile stays off: it was the two incident
  // tiles added together, so it repeated the row.
  it('no longer offers a combined-incidents tile', () => {
    expect(kpiTiles(SAMPLE).map((t) => t.key)).not.toContain('incidents');
  });

  it('says what a case is on the case tile itself', () => {
    const tile = kpiTiles(SAMPLE).find((t) => t.key === 'cases');
    expect(tile).toMatchObject({
      value: '120', sub: "A case is one vehicle's incidents on a single day",
    });
  });

  it('rounds an axis up to four even steps', () => {
    expect(axis(276)).toEqual({ top: 400, ticks: [0, 100, 200, 300, 400] });
    expect(axis(39)).toEqual({ top: 40, ticks: [0, 10, 20, 30, 40] });
    expect(axis(0).top).toBe(4);
  });

  it('draws the charts with every value it was given, and nothing for too few days', () => {
    const bars = trendBarsSvg(SAMPLE.trend);
    // Three series a period now, not two.
    expect(bars.match(/class="cdc-bar"/g)).toHaveLength(4);
    expect(bars.match(/class="cdc-bar cdc-bar--sys"/g)).toHaveLength(4);
    expect(bars.match(/class="cdc-bar cdc-bar--done"/g)).toHaveLength(4);
    expect(bars).toContain('>150<');
    // A week is named by both its ends, on two lines.
    expect(bars).toContain('>17 Nov \u2013<');
    expect(bars).toContain('>23 Nov<');
    const line = dailyLineSvg(SAMPLE.daily);
    // Bars a day, three of them, in place of the old line and its average.
    expect(line.match(/class="cdc-bar"/g)).toHaveLength(13);
    expect(line.match(/class="cdc-bar cdc-bar--sys"/g)).toHaveLength(13);
    expect(line.match(/class="cdc-bar cdc-bar--done"/g)).toHaveLength(13);
    expect(line).toContain('aria-label="Dashcam incidents, system incidents and cases actioned each day"');
    expect(line).not.toContain('class="cdc-avg"');
    expect(dailyLineSvg(SAMPLE.daily.slice(0, 1))).toBe('');
  });
});

describe('the second sample (operator, 15 Dec 2026)', () => {
  it('writes hours as the sample does', () => {
    expect(hoursText(17.06)).toBe('17.1 h');
    expect(hoursText(765.6)).toBe('31.9 days');
    expect(hoursText(null)).toBe('—');
  });

  // Ranked on "Actioned within target" until 15 Dec 2026, when that column
  // came off the table; it now follows the actioned rate the table shows.
  it('ranks fleet groups on the share actioned, worst first', () => {
    expect(groupsByActionRate(SAMPLE.groups).map((g) => g.group)).toEqual(['Tractors', 'Trucks', 'Light vehicles']);
    // Not the same order as the old rate would give on every fixture: this one
    // agrees, so pin a case where they differ.
    const groups = [
      { group: 'A', actionRate: 90, onTimeRate: 10, overdue: 0 },
      { group: 'B', actionRate: 20, onTimeRate: 95, overdue: 0 },
    ];
    expect(groupsByActionRate(groups).map((g) => g.group)).toEqual(['B', 'A']);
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


describe('the km still being read', () => {
  it('says so under review, and only then', () => {
    expect(thingsUnderReview({ kmPending: true }).join(' ')).toMatch(/Km driven is still being read/);
    expect(thingsUnderReview({ kmPending: false })).toEqual([]);
  });
});
