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

// ── The director's layout (operator, 15 Dec 2026: "redesign the driver conduct
// page to the sample shared", the Supervisor Action Dashboard PDF). The page
// and its PDF are drawn from the same pieces below, so the two read alike.

/** 2026-12-14 → 14 Dec 2026, as the sample writes a date in running text. */
export function longDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric',
  }).format(d);
}

/** "Daniel Mmani Atete" → "DM": the chip beside a driver's name. */
export function initials(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter((p) => /[A-Za-z]/.test(p));
  if (!parts.length) return '';
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

/**
 * The sample's rating on an action rate: Green 90% or more, Amber 70–89%,
 * Red under 70%. No rate (no cases raised) carries no rating.
 */
export function rating(rate) {
  if (rate == null) return null;
  if (rate >= 90) return { tone: 'good', label: 'Green' };
  if (rate >= 70) return { tone: 'warn', label: 'Amber' };
  return { tone: 'bad', label: 'Red' };
}

/** Fleet groups worst first: lowest action rate, then most overdue. No rate goes last. */
export function groupsWorstFirst(groups) {
  return [...(groups ?? [])].sort((a, b) => {
    if (a.actionRate == null || b.actionRate == null) return (a.actionRate == null) - (b.actionRate == null);
    return a.actionRate - b.actionRate || b.overdue - a.overdue || a.group.localeCompare(b.group);
  });
}

/**
 * The "Summary for directors" paragraph: the page's own figures in a few
 * sentences, coverage first for the reason coverageWords gives. Nothing here
 * is a figure the page does not show elsewhere.
 */
export function summaryWords(data) {
  if (!data?.kpis || !data?.meta) return '';
  const { kpis, meta, coverage } = data;
  const out = [];
  if (coverage) {
    out.push(`${num(coverage.reportingUnits)} of ${num(coverage.activeUnits)} active units reported between ` +
      `${longDate(meta.from)} and ${longDate(meta.to)}${coverage.percent == null ? '' : ` (${coverage.percent}%)`}, ` +
      'and every figure below covers those units only.');
  }
  const change = breachChange(kpis.breaches, kpis.breachesPrev, meta.days);
  const moved = !change ? ''
    : change.tone === 'flat' ? ', level with the previous period'
      : `, ${num(Math.abs(kpis.breaches - kpis.breachesPrev))} ${change.tone === 'good' ? 'fewer' : 'more'} than the previous ${meta.days} days`;
  out.push(`${num(kpis.breaches)} breaches were recorded${moved}.`);
  if (kpis.cases) {
    out.push(`${num(kpis.cases)} cases were raised; ${percent(kpis.actionRate)} have action taken, ` +
      `and ${num(kpis.overdue)} ${kpis.overdue === 1 ? 'is' : 'are'} overdue with no action within 48 h` +
      `${overdueLead(data.groups)}.`);
    const behind = groupsWorstFirst(data.groups).filter((g) => g.actionRate != null && g.actionRate < 70);
    if (behind.length) {
      const list = behind.slice(0, 3).map((g) => `${g.group} (${g.actionRate}%)`).join(', ');
      out.push(`Follow-up is needed with ${list}, below the 70% mark for action taken.`);
    }
  } else {
    out.push('No cases were raised in this period.');
  }
  if (kpis.repeatOffenders) {
    out.push(`${num(kpis.repeatOffenders)} ${kpis.repeatOffenders === 1 ? 'driver has' : 'drivers have'} 3 or more cases in the last 30 days.`);
  }
  return out.join(' ');
}

function overdueLead(groups) {
  const top = [...(groups ?? [])].sort((a, b) => b.overdue - a.overdue)[0];
  return top && top.overdue > 0 ? `, the most in ${top.group} (${num(top.overdue)})` : '';
}

/** A round axis top at or above `max`, and its ticks (four steps). */
export function axis(max, steps = 4) {
  if (!(max > 0)) return { top: steps, ticks: Array.from({ length: steps + 1 }, (_, i) => i) };
  const raw = max / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const nice = Number.isInteger(step) ? step : Math.ceil(step);
  return { top: nice * steps, ticks: Array.from({ length: steps + 1 }, (_, i) => i * nice) };
}

const svgEsc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dayMonth = (iso) => longDate(iso).replace(/ \d{4}$/, '');

/**
 * Cases raised against those actioned, as paired bars with their values on
 * top: the sample's "reported and actioned per week". An SVG string drawn by
 * class (cdc-*), so the page colours it from its tokens and the PDF from its own.
 */
export function trendBarsSvg(trend) {
  const rows = trend ?? [];
  const W = 560; const H = 250; const L = 40; const R = 10; const T = 18; const B = 28;
  const { top, ticks } = axis(Math.max(0, ...rows.map((r) => Math.max(r.cases, r.actioned))));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / Math.max(1, rows.length);
  const bw = Math.min(34, slot * 0.28);
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('');
  const bars = rows.map((r, i) => {
    const cx = L + slot * (i + 0.5);
    const bar = (v, x, cls) => `<rect class="${cls}" x="${x}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="2"/>` +
      `<text class="cdc-val" x="${x + bw / 2}" y="${y(v) - 4}" text-anchor="middle">${num(v)}</text>`;
    return bar(r.cases, cx - bw - 2, 'cdc-bar') + bar(r.actioned, cx + 2, 'cdc-bar cdc-bar--done') +
      `<text class="cdc-tick" x="${cx}" y="${H - 9}" text-anchor="middle">${svgEsc(dayMonth(r.from))}</text>`;
  }).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cases raised and actioned, period by period">${grid}${bars}</svg>`;
}

/**
 * Breaches each day with the rolling average over it, the peak and the last
 * day labelled: the sample's line chart, for a daily series.
 */
export function dailyLineSvg(daily) {
  const rows = daily ?? [];
  if (rows.length < 2) return '';
  const W = 560; const H = 250; const L = 40; const R = 14; const T = 22; const B = 28;
  const { top, ticks } = axis(Math.max(0, ...rows.map((r) => Math.max(r.breaches, r.average ?? 0))));
  const x = (i) => L + ((W - L - R) * i) / (rows.length - 1);
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const path = (pts) => pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('');
  const line = path(rows.map((r, i) => [x(i), y(r.breaches)]));
  const avgPts = rows.map((r, i) => (r.average == null ? null : [x(i), y(r.average)])).filter(Boolean);
  const avg = avgPts.length > 1 ? `<path class="cdc-avg" d="${path(avgPts)}"/>` : '';
  const dots = rows.map((r, i) => `<circle class="cdc-dot" cx="${x(i).toFixed(1)}" cy="${y(r.breaches).toFixed(1)}" r="2.6"><title>${svgEsc(longDate(r.day))}: ${num(r.breaches)} breaches</title></circle>`).join('');
  let peak = 0;
  rows.forEach((r, i) => { if (r.breaches > rows[peak].breaches) peak = i; });
  // The last day's figure sits left of its dot, so the chart's edge never cuts it
  const label = (i) => (i === rows.length - 1
    ? `<text class="cdc-val" x="${x(i) - 5}" y="${y(rows[i].breaches) - 7}" text-anchor="end">${num(rows[i].breaches)}</text>`
    : `<text class="cdc-val" x="${x(i)}" y="${y(rows[i].breaches) - 7}" text-anchor="middle">${num(rows[i].breaches)}</text>`);
  const labels = label(peak) + (peak === rows.length - 1 ? '' : label(rows.length - 1));
  const every = Math.max(1, Math.round(rows.length / 4));
  const days = rows.map((r, i) => ((rows.length - 1 - i) % every === 0
    ? `<text class="cdc-tick" x="${x(i)}" y="${H - 9}" text-anchor="middle">${svgEsc(dayMonth(r.day))}</text>` : '')).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Breaches each day for the last four weeks">${grid}${avg}<path class="cdc-line" d="${line}"/>${dots}${labels}${days}</svg>`;
}

/**
 * The six tiles under the summary, as the page and the PDF both draw them.
 * `tone` tints the tile (the sample's red and green tiles); `bar` is a share
 * drawn under the figure; `subTone` colours only the line under it.
 */
export function kpiTiles(data) {
  const { kpis, coverage, meta } = data ?? {};
  if (!kpis) return [];
  const change = breachChange(kpis.breaches, kpis.breachesPrev, meta?.days);
  return [
    {
      key: 'coverage', label: 'Fleet coverage', value: percent(coverage?.percent),
      sub: `${num(coverage?.reportingUnits)} of ${num(coverage?.activeUnits)} active units reported`,
      bar: coverage?.percent ?? null,
    },
    {
      key: 'breaches', label: 'Breaches recorded', value: num(kpis.breaches),
      sub: change?.text ?? null, subTone: change?.tone ?? null,
    },
    {
      key: 'acted', label: 'Action taken', value: percent(kpis.actionRate),
      sub: kpis.actionRate == null ? 'No cases raised' : `${num(kpis.acted)} of ${num(kpis.cases)} cases`,
      bar: kpis.actionRate, tone: rating(kpis.actionRate)?.tone ?? null,
    },
    {
      key: 'overdue', label: 'Overdue actions', value: num(kpis.overdue),
      sub: 'No action within 48 h', tone: kpis.overdue > 0 ? 'bad' : null,
    },
    {
      key: 'repeat', label: 'Repeat offenders', value: num(kpis.repeatOffenders),
      sub: '3 or more cases in 30 days', tone: kpis.repeatOffenders > 0 ? 'warn' : null,
    },
    {
      key: 'rate', label: 'Breach rate / 1,000 km',
      value: kpis.ratePer1000 == null ? '—' : kpis.ratePer1000.toFixed(2),
      sub: `${num(kpis.km)} km driven`,
    },
  ];
}

/** The rating key under the fleet group table, in the sample's words. */
export const RATING_KEY = 'Rating on the action rate: Green 90% or more, Amber 70–89%, Red under 70%. Worst first.';
