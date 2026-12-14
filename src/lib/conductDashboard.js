// Wording and shaping for the Driver Conduct dashboard. Pure: no React, no
// fetching, so every sentence the page says can be tested on its own.
//
// The wording here was approved line by line on 14 Dec 2026. The rule it was
// settled on: a subtitle says what the reader is looking at, never how the
// page was built. "Four weeks" and "this week against last week", not "28
// whole days" and "7-day moving average".

/** A count with thousands separators; an absent figure reads as a dash. */
export const num = (n) => (n == null || Number.isNaN(n) ? '—' : Math.round(n).toLocaleString('en-GB'));

/** A percentage, or a dash where there was nothing to divide by. */
export const percent = (n) => (n == null ? '—' : `${n}%`);

/** 2026-12-14 → 14/12/2026, the format used across the reports. */
export function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', day: '2-digit', month: '2-digit', year: 'numeric',
  }).format(d);
}

/**
 * The coverage statement, which sits above every count on the page.
 *
 * Only a third of Sukari's units report. Without this line, "breaches down
 * 359" cannot be told apart from "forty fewer trackers reported", and a
 * director who later discovers the report covered a third of the fleet stops
 * trusting all of it.
 */
export function coverageWords(coverage) {
  if (!coverage) return '';
  const { reportingUnits = 0, activeUnits = 0, percent: pc, reportingUnitsPrev = 0 } = coverage;
  const silent = Math.max(0, activeUnits - reportingUnits);
  const parts = [
    `${num(reportingUnits)} of ${num(activeUnits)} active units reported during this period${pc == null ? '' : ` (${pc}%)`}.`,
    silent > 0
      ? `The remaining ${num(silent)} units transmitted no data and are excluded from all figures below.`
      : 'All active units transmitted data during this period.',
  ];
  if (reportingUnitsPrev > 0) parts.push(`Coverage in the preceding period was ${num(reportingUnitsPrev)} units.`);
  return parts.join(' ');
}

/**
 * The change in breaches against the period before, as the tile says it.
 * Fewer breaches is good news and reads as such; the direction is never left
 * to a bare minus sign.
 */
export function breachChange(now, before, days) {
  if (before == null || now == null) return null;
  const delta = now - before;
  if (delta === 0) return { tone: 'flat', text: `Level with previous ${days} days` };
  return {
    tone: delta < 0 ? 'good' : 'bad',
    text: `${delta < 0 ? '▼' : '▲'} ${num(Math.abs(delta))} vs previous ${days} days`,
  };
}

/**
 * The subtitle under the daily chart. Three forms, and the direction word
 * follows the data: this week lower, higher, or level with last week.
 */
export function dailyWords(daily, window = 7) {
  const base = 'Breaches each day for the last four weeks.';
  const withAvg = (daily ?? []).filter((d) => d.average != null);
  if (withAvg.length < window + 1) return base;
  const now = withAvg[withAvg.length - 1].average;
  const then = withAvg[withAvg.length - 1 - window]?.average;
  if (!then) return base;
  const change = Math.round(((now - then) / then) * 100);
  if (change === 0) return `${base} This week is level with last week.`;
  return `${base} This week is ${Math.abs(change)}% ${change < 0 ? 'lower' : 'higher'} than last week.`;
}

/**
 * The re-offence headline. The cohort size is stated inside the sentence
 * rather than in a footnote: a rate over seven drivers is not a fleet-wide
 * rate, and the reader has to be able to see that without hunting.
 */
export function reoffenceWords(effect, meta) {
  if (!effect || !effect.cohort) return null;
  const from = shortDate(new Date(new Date(meta.to).getTime() - 60 * 86_400_000).toISOString());
  const to = shortDate(new Date(new Date(meta.to).getTime() - 30 * 86_400_000).toISOString());
  return `Of ${num(effect.cohort)} drivers subject to action between ${from} and ${to}, ` +
    `${num(effect.reoffended)} recorded a further breach after action was taken.`;
}

/**
 * What the page cannot show, in words rather than as a silent gap.
 *
 * Honest blanks are the point: where a figure cannot be produced the page
 * says so. 78% of cases over 90 days carry no driver name, so everything
 * driver-level is limited by it, and the reader is told.
 */
export function thingsUnderReview(integrity) {
  if (!integrity) return [];
  const out = [];
  if (integrity.casesWithoutDriver) {
    out.push(`${num(integrity.casesWithoutDriver)} cases were recorded without a driver name during this period. ` +
      'Those breaches cannot be attributed to an individual.');
  }
  if (integrity.casesOnOtherFleets) {
    out.push(`${num(integrity.casesOnOtherFleets)} cases stored against this organisation carry vehicles belonging ` +
      'to another company, and are excluded. The records themselves need correcting.');
  }
  return out;
}

/** Bars drawn as a share of the largest value, never of the total. */
export function barShares(rows, value = (r) => r.count) {
  const max = Math.max(1, ...rows.map(value));
  return rows.map((r) => ({ ...r, share: Math.round((value(r) / max) * 100) }));
}

/**
 * The daily series as points to draw: x by position, y as a share of the
 * tallest day. Returned in one pass so the chart does no arithmetic.
 */
export function chartPoints(daily) {
  const rows = daily ?? [];
  if (rows.length < 2) return { points: [], average: [], max: 0 };
  const max = Math.max(1, ...rows.map((r) => r.breaches));
  const at = (i, v) => ({ x: (i / (rows.length - 1)) * 100, y: 100 - (v / max) * 100 });
  return {
    max,
    points: rows.map((r, i) => ({ ...at(i, r.breaches), day: r.day, value: r.breaches })),
    average: rows.map((r, i) => (r.average == null ? null : at(i, r.average))).filter(Boolean),
  };
}
