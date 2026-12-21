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
  weekSpans, weekSpanNote, attentionTiles, groupShares, actionedWords, fractionWords,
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
      { group: 'Prime Movers', cases: 20, acted: 5, actionRate: 25, overdue: 5 },
      { group: 'Company Vehicles', cases: 40, acted: 6, actionRate: 15, overdue: 39 },
      { group: 'Trucks', cases: 20, acted: 3, actionRate: 15, overdue: 20 },
      { group: 'Tractors', cases: 10, acted: 9, actionRate: 90, overdue: 0 },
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
      // The target is named beside the share, and carried as a mark on the bar.
      value: '36', sub: '30% of cases. Target is 70%.', tone: 'bad', bar: 30, target: 70,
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
    expect(tile).toMatchObject({ value: '333', sub: 'No seatbelt 250 \u00b7 On phone 17 \u00b7 Camera covered 66' });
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
    expect(tile).toMatchObject({ value: '1,500', sub: 'Harsh acceleration 1,100 \u00b7 Harsh braking 400 \u00b7 Harsh cornering 0' });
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
      value: '0', sub: 'Harsh acceleration 0 \u00b7 Harsh braking 0 \u00b7 Harsh cornering 0',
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


/*
 * The 17 December 2026 sample's own pieces: the week spans under the bars, the
 * attention band, and each group's share of the incidents.
 */
describe('the sample\'s derived figures', () => {
  // A fleet day runs 00:00 to 00:00 Nairobi, which is 21:00Z the day before:
  // 26 November to 16 December, as the sample's period reads.
  const meta = { from: '2026-11-25T21:00:00.000Z', to: '2026-12-16T21:00:00.000Z' };

  it('clamps a part week to the period at both ends, never only at the start', () => {
    const weeks = weekSpans([{ weekStart: '2026-11-23' }, { weekStart: '2026-11-30' }, { weekStart: '2026-12-14' }], meta);
    expect(weeks.map((w) => [w.from, w.to, w.days, w.partial])).toEqual([
      // The period opens on the Thursday of the first week...
      ['2026-11-26', '2026-11-29', 4, true],
      // ...runs whole weeks through the middle...
      ['2026-11-30', '2026-12-06', 7, false],
      // ...and stops on the Wednesday of the last.
      ['2026-12-14', '2026-12-16', 3, true],
    ]);
    expect(weeks.map(weekSpanNote)).toEqual(['4 days', '', '3 days']);
  });

  // Clamping the start alone turned a week that ends before the period begins
  // into "8 Dec – 1 Nov", a label running backwards on the chart.
  it('leaves a week the period never touched with its own dates', () => {
    const [w] = weekSpans([{ weekStart: '2026-10-26' }], meta);
    expect([w.from, w.to, w.days, w.partial]).toEqual(['2026-10-26', '2026-11-01', 7, false]);
    expect(weekSpanNote(w)).toBe('');
  });

  it('names the groups with no follow-up at all, where another group had some', () => {
    const [tile] = attentionTiles({
      groups: [
        { group: 'Trucks', cases: 420, acted: 22 },
        { group: 'Tractors', cases: 42, acted: 0 },
        { group: 'Other', cases: 11, acted: 0 },
        { group: 'Plant', cases: 8, acted: 0 },
        { group: 'Saloons', cases: 0, acted: 0 },
      ],
    });
    expect(tile.value).toBe('0 / 61');
    expect(tile.label).toBe('Non-truck cases with no action');
    expect(tile.detail).toBe('Tractors 42, Other 11, Plant 8. None has any feedback recorded.');
    expect(tile.tone).toBe('bad');
  });

  it('says nothing about groups when every one of them was followed up, or none was', () => {
    expect(attentionTiles({ groups: [{ group: 'Trucks', cases: 10, acted: 2 }, { group: 'Plant', cases: 4, acted: 1 }] })).toEqual([]);
    // Nothing actioned anywhere is the whole report's story, not one band's.
    expect(attentionTiles({ groups: [{ group: 'Trucks', cases: 10, acted: 0 }, { group: 'Plant', cases: 4, acted: 0 }] })).toEqual([]);
  });

  it('flags a kind piled on a handful of vehicles, and calls a covered camera deliberate', () => {
    const tiles = attentionTiles({ breachesByType: [{ type: 'Camera covered', count: 420, vehicles: 3 }] });
    expect(tiles[0].value).toBe('420');
    expect(tiles[0].label).toBe('Camera covered, on just 3 vehicles');
    expect(tiles[0].detail).toBe('About 140 times each over the period. That looks deliberate.');
    // Harsh braking on three vehicles is three drivers, not one act.
    const braking = attentionTiles({ breachesByType: [{ type: 'Harsh braking', count: 420, vehicles: 3 }] });
    expect(braking[0].detail).toBe('About 140 times each over the period.');
    // Spread across the fleet, or too few to mean anything, and it does not fire.
    expect(attentionTiles({ breachesByType: [{ type: 'Camera covered', count: 420, vehicles: 40 }] })).toEqual([]);
    expect(attentionTiles({ breachesByType: [{ type: 'Camera covered', count: 12, vehicles: 2 }] })).toEqual([]);
  });

  it('shows at most three tiles, worst first', () => {
    const tiles = attentionTiles({
      groups: [{ group: 'Trucks', cases: 420, acted: 22 }, { group: 'Plant', cases: 8, acted: 0 }],
      breachesByType: [{ type: 'Camera covered', count: 420, vehicles: 3 }],
      integrity: { casesWithoutDriver: 481 },
    });
    expect(tiles.map((t) => t.key)).toEqual(['groupsWithNoAction', 'concentrated', 'noDriver']);
    expect(tiles[2].value).toBe('481');
  });

  it('gives each group its share of the incidents, biggest first', () => {
    const shares = groupShares({
      kpis: { breaches: 3533 },
      groups: [{ group: 'Tractors', breaches: 604 }, { group: 'Trucks', breaches: 2684 }, { group: 'Saloons', breaches: 0 }],
    });
    expect(shares.map((g) => [g.group, g.share])).toEqual([['Trucks', 76], ['Tractors', 17], ['Saloons', 0]]);
  });

  it('says where the actions went, under the chart', () => {
    expect(actionedWords({ kpis: { acted: 22 }, groups: [{ group: 'Trucks', acted: 22 }, { group: 'Plant', acted: 0 }] }))
      .toBe('22 in total, all on trucks');
    expect(actionedWords({ kpis: { acted: 30 }, groups: [{ group: 'Trucks', acted: 22 }, { group: 'Plant', acted: 8 }] }))
      .toBe('30 in total, across 2 fleet groups');
    expect(actionedWords({ kpis: { acted: 0 }, groups: [] })).toBe('No case was actioned in this period');
  });
});

/*
 * The sample's colour coding, in words: a group with nothing to answer is not
 * behind on answering it.
 */
describe('a group with no cases', () => {
  it('is never named among the groups behind target', () => {
    const groups = [
      { group: 'Trucks', cases: 420, acted: 22, actionRate: 5, overdue: 0 },
      { group: 'Plant', cases: 8, acted: 0, actionRate: 0, overdue: 0 },
      // Nothing happened here all period. Saying "no feedback was recorded on
      // any case in Saloons" of a group with no cases reads as a failure.
      { group: 'Saloons', cases: 0, acted: 0, actionRate: 0, overdue: 0 },
    ];
    const words = summaryWords({ ...SAMPLE, groups });
    expect(words).toContain('Trucks');
    expect(words).toContain('Plant');
    expect(words).not.toContain('Saloons');
  });
});

/* Option B (operator, 21 Dec 2026): Shared on WhatsApp leads, Action taken beside it. */
describe('the Shared on WhatsApp card and its sentence', () => {
  const kpis = { breaches: 392, vehicles: 26, cases: 34, acted: 1, actionRate: 3, shared: 12, sharedActionRate: 8 };

  it('leads with the shared count, Action taken beside it, the share of the shared', () => {
    const [card] = kpiTiles({ kpis, coverage: {} }).filter((t) => t.key === 'acted');
    expect(card).toMatchObject({
      label: 'Shared on WhatsApp', value: '12',
      aside: { label: 'Action taken', value: '1' },
      sub: '8% actioned. Target is 70%.', bar: 8, target: 70,
    });
  });

  it('says so when nothing was shared', () => {
    const [card] = kpiTiles({ kpis: { ...kpis, shared: 0, acted: 0, sharedActionRate: null }, coverage: {} })
      .filter((t) => t.key === 'acted');
    expect(card.value).toBe('0');
    expect(card.sub).toBe('None shared yet');
    expect(card.bar).toBeNull();
  });

  it('keeps the old card where the server sends no shared count', () => {
    const [card] = kpiTiles({ kpis: { cases: 34, acted: 1, actionRate: 3 }, coverage: {} }).filter((t) => t.key === 'acted');
    expect(card.label).toBe('Action taken');
    expect(card.aside).toBeUndefined();
  });

  it('the summary names the shared cases and the share of them', () => {
    const say = (k) => summaryWords({ ...SAMPLE, kpis: { ...SAMPLE.kpis, ...k }, groups: [] });
    expect(say(kpis)).toContain('There were 34 cases reported and 12 shared on WhatsApp, but feedback was recorded on only 8% of those shared.');
    expect(say({ ...kpis, shared: 10, acted: 8, sharedActionRate: 80 }))
      .toContain('There were 34 cases reported and 10 shared on WhatsApp, and feedback was recorded on 80% of those shared.');
    expect(say({ ...kpis, shared: 0, acted: 0, sharedActionRate: null }))
      .toContain('There were 34 cases reported, and none was shared on WhatsApp.');
  });
});

// ── Sharing read over the dashcam cases (approved 21 Dec 2026) ───────────────
import { groupFollowUp, sharingWords, sharingBehindWords } from './conductDashboard';

describe('sharing over the dashcam cases, feedback over the shared', () => {
  const kpis = {
    breaches: 900, vehicles: 40, cases: 210, acted: 5, actionRate: 2,
    dashcamCases: 136, systemOnlyCases: 74, shared: 21, sharedActed: 3, sharedRate: 15, sharedActionRate: 14,
  };
  const tile = (k, key) => kpiTiles({ kpis: k, coverage: {} }).find((t) => t.key === key);

  it('splits Cases reported into dashcam and system only', () => {
    expect(tile(kpis, 'cases')).toMatchObject({
      value: '210', sub: '136 with dashcam incidents · 74 system incidents only',
      sub2: "A case is one vehicle's incidents on a single day",
    });
  });

  it('gives the shared count over the dashcam cases, with both shares on the card', () => {
    expect(tile(kpis, 'acted')).toMatchObject({
      label: 'Shared on WhatsApp', value: '21', unit: 'shared of 136 dashcam cases',
      aside: { label: 'Action taken', value: '3' },
      sub: '15% shared · 14% actioned. Target is 70% for both.', bar: 15, target: 70, tone: 'bad',
    });
  });

  it('is red when either share is short of 70%, green when both reach it', () => {
    expect(tile({ ...kpis, sharedRate: 80, sharedActionRate: 69 }, 'acted').tone).toBe('bad');
    expect(tile({ ...kpis, sharedRate: 69, sharedActionRate: 80 }, 'acted').tone).toBe('bad');
    expect(tile({ ...kpis, sharedRate: 70, sharedActionRate: 70 }, 'acted').tone).toBe('good');
  });

  it('says nothing was shared, and that there were no dashcam cases', () => {
    expect(tile({ ...kpis, shared: 0, sharedActed: 0, sharedRate: 0, sharedActionRate: null }, 'acted').sub)
      .toBe('0% shared. Target is 70%.');
    const none = tile({ ...kpis, dashcamCases: 0, systemOnlyCases: 210, shared: 0, sharedActed: 0, sharedRate: null, sharedActionRate: null }, 'acted');
    expect(none.sub).toBe('No dashcam cases');
    expect(none.tone).toBeNull();
  });

  it('writes the summary sentence as approved', () => {
    expect(sharingWords(kpis)).toBe('There were 210 cases reported, 136 with dashcam incidents. 21 of those were shared on WhatsApp (15%), ' +
      'and feedback was recorded on 3 of the shared cases (14%), against a 70% target for both.');
    expect(sharingWords({ ...kpis, shared: 0, sharedActed: 0, sharedRate: 0, sharedActionRate: null }))
      .toBe('There were 210 cases reported, 136 with dashcam incidents. None of those was shared on WhatsApp, against the 70% target.');
    expect(sharingWords({ ...kpis, dashcamCases: 0 })).toBe('There were 210 cases reported, none with dashcam incidents.');
    const said = summaryWords({ ...SAMPLE, kpis: { ...SAMPLE.kpis, ...kpis }, groups: [] });
    expect(said).toContain('21 of those were shared on WhatsApp (15%)');
    expect(said).not.toContain('feedback was recorded on only');
  });

  const g = (group, dashcamCases, shared, sharedActed) => ({
    group, cases: dashcamCases + 5, dashcamCases, systemOnlyCases: 5, shared, sharedActed,
    sharedRate: dashcamCases ? Math.round((shared / dashcamCases) * 100) : null,
    sharedActionRate: shared ? Math.round((sharedActed / shared) * 100) : null,
  });

  it('names the groups behind on each measure, worst first, up to three', () => {
    const groups = [g('Trucks', 10, 4, 4), g('Plant', 6, 0, 0), g('Prime Movers', 10, 10, 3), g('Saloons', 10, 9, 9), g('Tractors', 0, 0, 0)];
    expect(sharingBehindWords(groups))
      .toBe('Sharing is behind in Plant (0%) and Trucks (40%); feedback is behind in Prime Movers (30%), all below the 70% target.');
    expect(sharingBehindWords([g('Trucks', 10, 4, 4)])).toBe('Sharing is behind in Trucks (40%), below the 70% target.');
    expect(sharingBehindWords([g('A', 10, 10, 1), g('B', 10, 10, 2)])).toBe('Feedback is behind in A (10%) and B (20%), both below the 70% target.');
    expect(sharingBehindWords([g('Saloons', 10, 9, 9)])).toBe('');
    const many = [g('A', 10, 1, 1), g('B', 10, 2, 2), g('C', 10, 3, 3), g('D', 10, 4, 4)];
    expect(sharingBehindWords(many)).toBe('Sharing is behind in A (10%), B (20%) and C (30%), all below the 70% target.');
  });

  it('builds each group card as approved', () => {
    expect(groupFollowUp(g('Trucks', 12, 10, 3))).toEqual({
      value: '10', unit: 'shared · of 12 dashcam cases', line: '3 actioned', rest: ' · 7 shared with no feedback', lineBad: false,
      bar: 83, chips: [{ text: '83% shared', tone: 'good' }, { text: '30% actioned', tone: 'bad' }], bad: true,
    });
    expect(groupFollowUp(g('Plant', 12, 0, 0))).toMatchObject({
      value: '0', unit: 'shared · of 12 dashcam cases', line: 'None shared yet', lineBad: true,
      chips: [{ text: '0% shared', tone: 'bad' }], bad: true,
    });
    expect(groupFollowUp({ group: 'Tractors', cases: 67, dashcamCases: 0, systemOnlyCases: 67, shared: 0, sharedActed: 0 })).toMatchObject({
      line: 'No dashcam cases · 67 system incidents only', chips: [{ text: 'Email report', tone: 'mut' }], bad: false,
    });
    expect(groupFollowUp({ group: 'Saloons', cases: 0, dashcamCases: 0 })).toMatchObject({
      line: 'No incidents this period', chips: [{ text: 'Clean', tone: 'good' }], bad: false,
    });
    expect(groupFollowUp(g('Vans', 10, 8, 8)).bad).toBe(false);
  });

  it('keeps the old card where the server sends no sharing figures', () => {
    expect(groupFollowUp({ group: 'Trucks', cases: 74, acted: 2, open: 72, actionRate: 3 })).toMatchObject({
      value: '74', unit: 'cases', line: '2 actioned', chips: [{ text: '3% actioned', tone: 'bad' }], bad: true,
    });
  });
});

/* The two tiles that take a tone from what they hold, as the sample does. */
describe('the card row\'s own warnings', () => {
  it('says "under 1%" rather than rounding a real follow-up down to nothing', () => {
    // Sukari answered 3 of 734 cases: 0.4%, which reads as 0% rounded.
    const [acted] = kpiTiles({ kpis: { cases: 734, acted: 3, actionRate: 0 }, coverage: {} })
      .filter((t) => t.key === 'acted');
    expect(acted.sub).toBe('Under 1% of cases. Target is 70%.');
    // A genuine nothing still reads 0%.
    const [none] = kpiTiles({ kpis: { cases: 734, acted: 0, actionRate: 0 }, coverage: {} })
      .filter((t) => t.key === 'acted');
    expect(none.sub).toBe('0% of cases. Target is 70%.');
  });

  it('warns on coverage once fewer than half the fleet is sending data', () => {
    const tone = (percent) => kpiTiles({ kpis: { cases: 1, acted: 0, actionRate: 0 }, coverage: { percent } })
      .find((t) => t.key === 'coverage').tone;
    expect(tone(34)).toBe('warn');
    expect(tone(49)).toBe('warn');
    expect(tone(50)).toBe(null);
    expect(tone(72)).toBe(null);
  });
});

describe('the units that sent nothing', () => {
  const fleet = {
    coverage: { activeUnits: 644, reportingUnits: 220 },
    groups: [
      { group: 'Tractors', coverage: { active: 502, reporting: 141 } },
      { group: 'Prime Movers', coverage: { active: 90, reporting: 58 } },
    ],
  };

  it('is named once most of the fleet is invisible to the report', () => {
    const tile = attentionTiles(fleet).find((t) => t.key === 'noData');
    expect(tile.value).toBe('424');
    expect(tile.label).toBe('Units sent no data');
    expect(tile.detail).toBe('Two in three vehicles are invisible to this report, most of them tractors (361 of 502 silent).');
    expect(tile.tone).toBe('warn');
  });

  // West Kenya had 69 of 246 silent and the sample does not raise it: a fleet
  // reporting three quarters of itself is reporting.
  it('stays off where most of the fleet is reporting', () => {
    expect(attentionTiles({ coverage: { activeUnits: 246, reportingUnits: 177 }, groups: [] })
      .some((t) => t.key === 'noData')).toBe(false);
  });

  it('reads "half the fleet", never "half vehicles"', () => {
    const tile = attentionTiles({ coverage: { activeUnits: 644, reportingUnits: 322 }, groups: [] }).find((t) => t.key === 'noData');
    expect(tile.detail).toBe('Half the fleet is invisible to this report.');
  });

  it('puts a share into the fleet\'s own words', () => {
    expect(fractionWords(424, 644)).toBe('Two in three');
    expect(fractionWords(322, 644)).toBe('Half');
    expect(fractionWords(161, 644)).toBe('One in four');
    expect(fractionWords(5, 0)).toBe('');
  });
});
