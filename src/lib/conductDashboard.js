// Wording and shaping for the Driver Conduct dashboard. Pure: no React, no
// fetching, so every sentence the page says can be tested on its own.
//
// The wording here was approved line by line on 14 Dec 2026. The rule it was
// settled on: a subtitle says what the reader is looking at, never how the
// page was built. "Four weeks" and "this week against last week", not "28
// whole days" and "7-day moving average".
//
// Its incidents are the Driver conduct report's, counted on the server as the
// report counts them (operator, 15 Dec 2026: "make sure that the conduct
// report reflect what is on the driver conduct"), and its notes on how they
// were counted are the report's own words (lib/reportTables).

import { dashcamFromWords, DASHCAM_NONE_WORDS, CORNER_SKIPPED_WORDS } from './reportTables';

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
 * Only a third of Sukari's units report. Without this line, "incidents down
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
 * The change in incidents against the period before, as the tile said it.
 * Fewer incidents is good news and reads as such; the direction is never left
 * to a bare minus sign.
 *
 * Nothing draws this now: the "Incidents recorded" tile it was written for was
 * taken off the page (operator, 15 Dec 2026). Kept because it is the only
 * place that knows how to word a change, and the server still sends
 * `breachesPrev` for a short period.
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
 * The subtitle under the daily chart: the whole days it shows. The line ends
 * yesterday, today not being over, and goes back no further than the
 * dashcam's alarms do, so every day on it is counted alike.
 */
export function dailyWords(daily) {
  const rows = daily ?? [];
  if (!rows.length) return 'Incidents each day.';
  return `Incidents each day, ${rangeWords(rows[0].day, rows[rows.length - 1].day)}.`;
}

/**
 * The re-offence headline. The cohort size is stated inside the sentence
 * rather than in a footnote: a rate over seven drivers is not a fleet-wide
 * rate, and the reader has to be able to see that without hunting.
 */
export function reoffenceWords(effect, meta) {
  if (!effect || !effect.cohort) return null;
  const from = longDate(new Date(new Date(meta.to).getTime() - 60 * 86_400_000).toISOString());
  const to = longDate(new Date(new Date(meta.to).getTime() - 30 * 86_400_000).toISOString());
  return `${num(effect.reoffended)} of ${num(effect.cohort)} drivers actioned between ${from} and ${to} ` +
    `(${percent(effect.rate)}) recorded a further case within 30 days of action.`;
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
      'Those cases cannot be attributed to an individual.');
  }
  if (integrity.casesOnOtherFleets) {
    out.push(`${num(integrity.casesOnOtherFleets)} cases stored against this organisation carry vehicles belonging ` +
      'to another company, and are excluded. The records themselves need correcting.');
  }
  return out;
}

/**
 * How the incidents were counted, in the Driver conduct report's own words
 * (lib/reportTables, lib/reportLetterhead), so the page and the report carry
 * the same caveats: cornering over a day or less only, the dashcam's 14 days,
 * alarms with no type, an operator's entry counted once.
 */
export function countingNotes(data) {
  const { meta, kpis, integrity } = data ?? {};
  if (!meta) return [];
  const out = [];
  if (meta.cornerCounted === false) out.push(`${CORNER_SKIPPED_WORDS}.`);
  if (meta.dashcamFailed) {
    out.push('The dashcam alarms could not be read: no seatbelt, on phone and camera covered count only what operators logged.');
  } else if (meta.dashcams === false) {
    out.push('This fleet has no dashcams: no seatbelt, on phone and camera covered count only what operators logged.');
  } else if (meta.dashcamFrom) {
    const from = Date.parse(meta.dashcamFrom);
    out.push(`${from >= Date.parse(meta.to) ? DASHCAM_NONE_WORDS : dashcamFromWords(from)}.`);
  }
  if (integrity?.untypedAlarms) {
    out.push(`${num(integrity.untypedAlarms)} dashcam alarms had no type from the dashcam system and are not counted.`);
  }
  if (kpis?.logged) {
    out.push('Operator entries are counted once: one within 5 minutes of a dashcam alarm of the same kind on the same vehicle is that alarm.');
  }
  return out;
}

/**
 * The incidents by kind as the report's strip gives them: its six kinds in
 * its order, each with the vehicles behind it, and the period's total over
 * the vehicles in it (a vehicle with two kinds is one vehicle, so the total is
 * not the sum of the column).
 */
export function kindTable(data) {
  const rows = (data?.breachesByType ?? []).map((k) => ({ type: k.type, count: k.count, vehicles: k.vehicles ?? null }));
  return { rows, total: { count: data?.kpis?.breaches ?? 0, vehicles: data?.kpis?.vehicles ?? null } };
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
  const when = periodWords(meta);
  if (coverage) {
    const few = coverage.percent != null && coverage.percent < TARGET ? 'only ' : '';
    out.push(`${capital(when)}, ${few}${num(coverage.reportingUnits)} out of ${num(coverage.activeUnits)} active units` +
      `${coverage.percent == null ? '' : ` (${coverage.percent}%)`} reported data.`);
  }
  const before = previousWords(meta);
  const delta = kpis.breachesPrev == null ? null : kpis.breaches - kpis.breachesPrev;
  const moved = delta == null ? ''
    : delta === 0 ? `, level with ${before}`
      : `, ${num(Math.abs(delta))} ${delta < 0 ? 'fewer' : 'more'} than ${before}`;
  const on = kpis.vehicles == null ? '' : ` on ${num(kpis.vehicles)} ${kpis.vehicles === 1 ? 'vehicle' : 'vehicles'}`;
  out.push(`A total of ${num(kpis.breaches)} driver conduct ${kpis.breaches === 1 ? 'incident was' : 'incidents were'} recorded${on}${moved}.`);
  if (kpis.cases) {
    const rate = kpis.actionRate;
    const low = rate != null && rate < TARGET;
    // Every case raised in the period, handled or not; actioned means the
    // feedback column names someone (15 Dec 2026). The sentence says which,
    // so the rate cannot be read as "nothing was done".
    out.push(`There ${kpis.cases === 1 ? 'was 1 case' : `were ${num(kpis.cases)} cases`} reported` +
      (rate == null ? '.' : low
        ? `, but feedback was recorded on only ${rate}% of ${kpis.cases === 1 ? 'it' : 'them'}.`
        : `, and feedback was recorded on ${rate}% of ${kpis.cases === 1 ? 'it' : 'them'}.`));
    // Cases nobody has touched are on the report and are named here. This
    // sentence was dropped for an hour on 15 Dec, while the report covered
    // closed cases only; it then read "none left unattended" purely because
    // the unattended ones had been filtered out.
    if (kpis.overdue) {
      const top = [...(data.groups ?? [])].sort((a, b) => b.overdue - a.overdue)[0];
      out.push(`${kpis.overdue === 1 ? '1 case has' : `${num(kpis.overdue)} cases have`} remained unattended for more than 48 hours` +
        (top && top.overdue > 0 ? `, with ${top.group} accounting for the highest number (${num(top.overdue)}).` : '.'));
    } else {
      out.push('No case has been left unattended for more than 48 hours.');
    }
    const behind = groupsWorstFirst(data.groups).filter((g) => g.actionRate != null && g.actionRate < TARGET).slice(0, 3);
    if (behind.length) {
      const names = listWords(behind.map((g) => g.group));
      const rates = listWords(behind.map((g) => `${g.actionRate}%`));
      out.push(`More follow-up is needed in ${names}, where feedback was recorded on only ${rates} of reported cases` +
        (behind.length === 1 ? `, below the ${TARGET}% target.`
          : `, respectively, ${behind.length === 2 ? 'both' : 'all'} below the ${TARGET}% target.`));
    }
  } else {
    out.push('No cases were reported in this period.');
  }
  // The summary ends on the groups behind target (operator, 15 Dec 2026:
  // "remove the text all below the 70% target"); repeat offenders have their own table.
  return out.join(' ');
}

/** The action-taken mark a group or the fleet is held to. */
const TARGET = 70;
/*
 * There was a MEDIAN_TARGET_HOURS here, one hour, held on the page rather
 * than the server (15 Dec 2026, "our target should be 1hr or less"). The tile
 * it judged - Median time to first action - came off the page the same
 * evening ("remove this card"), so the constant went with it. The server
 * still counts "Actioned within target" against its own FIRST_ACTION_HOURS,
 * which is 24: that column, and the sentence under it, are unaffected.
 */

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "A", "A and B", "A, B and C". */
function listWords(xs) {
  return xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

const NAIROBI_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayParts = (key) => ({ y: key.slice(0, 4), m: MONTHS[Number(key.slice(5, 7)) - 1], d: String(Number(key.slice(8, 10))) });

/** The fleet day ('YYYY-MM-DD', Nairobi) an instant falls on. */
export function fleetDayOf(iso) {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? '' : NAIROBI_DAY.format(t);
}

/**
 * The period in words: "from 8–15 December 2026", "from 28 November –
 * 5 December 2026", "on 8 December 2026", or for separate days "on 2, 4 and
 * 10 December 2026". The last day is the one the period's end falls in.
 */
export function periodWords(meta) {
  if (!meta) return '';
  if (meta.dates?.length) {
    const ds = [...meta.dates].sort();
    const groups = [];
    for (const k of ds) {
      const p = dayParts(k);
      const g = groups[groups.length - 1];
      if (g && g.m === p.m && g.y === p.y) g.d.push(p.d);
      else groups.push({ m: p.m, y: p.y, d: [p.d] });
    }
    const sameYear = groups.every((g) => g.y === groups[groups.length - 1].y);
    const parts = groups.map((g, i) => `${listWords(g.d)} ${g.m}${!sameYear || i === groups.length - 1 ? ` ${g.y}` : ''}`);
    return `on ${parts.join(', ')}`;
  }
  const first = fleetDayOf(meta.from);
  const last = fleetDayOf(new Date(new Date(meta.to).getTime() - 1).toISOString());
  if (!first || !last) return '';
  return `${first === last ? 'on' : 'from'} ${rangeWords(first, last)}`;
}

/** Two fleet days as a stretch: "8–15 December 2026", "28 November – 5 December 2026", or one day. */
function rangeWords(first, last) {
  const a = dayParts(first); const b = dayParts(last);
  if (first === last) return `${a.d} ${a.m} ${a.y}`;
  if (a.y !== b.y) return `${a.d} ${a.m} ${a.y} – ${b.d} ${b.m} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${a.m} – ${b.d} ${b.m} ${b.y}`;
  return `${a.d}–${b.d} ${b.m} ${b.y}`;
}

/** The length of each bar in the cases trend, in days (the period's span). */
export function trendStepDays(data) {
  const t = data?.trend?.[0];
  const ms = t ? new Date(t.to).getTime() - new Date(t.from).getTime() : NaN;
  return Number.isFinite(ms) && ms > 0 ? Math.round(ms / 86_400_000) : data?.meta?.days;
}

/** What the incident count is compared with: the same length just before. */
function previousWords(meta) {
  if (meta.dates?.length) {
    // The server moves every picked day back by the span, first to last.
    const span = Math.round((new Date(meta.to).getTime() - new Date(meta.from).getTime()) / 86_400_000);
    return span > 0 ? `the same days ${span} ${span === 1 ? 'day' : 'days'} earlier` : 'the same days before';
  }
  if (meta.days === 7) return 'the previous week';
  if (meta.days === 14) return 'the previous two weeks';
  return `the previous ${meta.days} days`;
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
export function trendBarsSvg(trend, { height = 250 } = {}) {
  const rows = trend ?? [];
  const W = 560; const H = height; const L = 40; const R = 10; const T = 18; const B = 28;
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
 * Incidents each day with the rolling average over it, the peak and the last
 * day labelled: the sample's line chart, for a daily series.
 */
export function dailyLineSvg(daily, { height = 250 } = {}) {
  const rows = daily ?? [];
  if (rows.length < 2) return '';
  const W = 560; const H = height; const L = 40; const R = 14; const T = 22; const B = 28;
  const { top, ticks } = axis(Math.max(0, ...rows.map((r) => Math.max(r.breaches, r.average ?? 0))));
  const x = (i) => L + ((W - L - R) * i) / (rows.length - 1);
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const path = (pts) => pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ');
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('');
  const line = path(rows.map((r, i) => [x(i), y(r.breaches)]));
  const avgPts = rows.map((r, i) => (r.average == null ? null : [x(i), y(r.average)])).filter(Boolean);
  const avg = avgPts.length > 1 ? `<path class="cdc-avg" d="${path(avgPts)}"/>` : '';
  const dots = rows.map((r, i) => `<circle class="cdc-dot" cx="${x(i).toFixed(1)}" cy="${y(r.breaches).toFixed(1)}" r="2.6"><title>${svgEsc(longDate(r.day))}: ${num(r.breaches)} ${r.breaches === 1 ? 'incident' : 'incidents'}</title></circle>`).join('');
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
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Incidents each day">${grid}${avg}<path class="cdc-line" d="${line}"/>${dots}${labels}${days}</svg>`;
}

/** Hours as the sample writes them: "17.1 h", or "3.2 days" from two days on. */
export function hoursText(h) {
  if (h == null || !Number.isFinite(h)) return '—';
  return h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`;
}

/**
 * The six tiles under the summary, as the page and the PDF both draw them:
 * the sample's four on cases (operator, 15 Dec 2026), then fleet coverage.
 * Incidents recorded was the sixth and came off the page the same evening
 * ("remove this card"). `tone` tints the tile; `bar` is a share drawn under
 * the figure; `subTone` colours only the line under it.
 */
export function kpiTiles(data) {
  const { kpis, coverage, meta, handling } = data ?? {};
  if (!kpis) return [];
  const change = breachChange(kpis.breaches, kpis.breachesPrev, meta?.days);
  // Separate days are compared with the same days one span earlier, not with
  // "the previous N days", and the tile says so.
  if (change && meta?.dates?.length) change.text = change.text.replace(/previous \d+ days/, 'the same days earlier');
  return [
    {
      key: 'cases', label: 'Cases reported', value: num(kpis.cases),
      sub: kpis.cases ? `${num(kpis.stillOpen)} still open` : 'None in this period',
    },
    {
      key: 'acted', label: 'Action taken', value: percent(kpis.actionRate),
      // Actioned counts cases with a value in the feedback column (operator,
      // 15 Dec 2026), and the line under the figure says which.
      sub: kpis.actionRate == null ? 'No cases reported' : `${num(kpis.acted)} with feedback recorded`,
      bar: kpis.actionRate, tone: rating(kpis.actionRate)?.tone ?? null,
    },
    {
      key: 'overdue', label: 'Overdue', value: num(kpis.overdue),
      sub: `Open past ${handling?.overdueHours ?? 48} h`, tone: kpis.overdue > 0 ? 'bad' : null,
      bar: kpis.stillOpen ? Math.round((kpis.overdue / kpis.stillOpen) * 100) : null,
    },
    {
      key: 'coverage', label: 'Fleet coverage', value: percent(coverage?.percent),
      sub: `${num(coverage?.reportingUnits)} of ${num(coverage?.activeUnits)} active units reported`,
      bar: coverage?.percent ?? null,
    },
    // Taken off on 15 Dec 2026 and asked back the same evening ("bring back
    // the incidents card"). It counts incidents as the Driver conduct report
    // counts them, which is events from the feeds, not cases - the two are
    // different measures and do not reconcile with one another.
    {
      key: 'incidents', label: 'Incidents recorded', value: num(kpis.breaches),
      sub: change?.text ?? null,
      subTone: change?.tone ?? null,
    },
  ];
}

/**
 * Fleet groups worst first on the share actioned. No rate goes last.
 *
 * It sorted on "Actioned within target" until 15 December 2026, when that
 * column came off the table ("remove what i have circled"). Sorting a table
 * by a figure it no longer shows reads as an arbitrary order, so both the
 * order and the Rating beside it now follow the actioned rate, which is on
 * the table in the two columns either side of it.
 */
export function groupsByActionRate(groups) {
  return [...(groups ?? [])].sort((a, b) => {
    if (a.actionRate == null || b.actionRate == null) return (a.actionRate == null) - (b.actionRate == null);
    return a.actionRate - b.actionRate || b.overdue - a.overdue || a.group.localeCompare(b.group);
  });
}

/** The sample's rating line over the supervisor table. */
export function onTimeKey(handling) {
  return `On time = first action within ${handling?.targetHours ?? 24} h of the case being reported. ` +
    'Rating: Green 90% or more, Amber 70–89%, Red under 70%. Worst first.';
}

/** How many repeat offenders the report lists (operator, 15 Dec 2026: "it should be top ten"). */
export const TOP_REPEAT = 10;

/** The worst TOP_REPEAT of them. The server sends them worst first. */
export function topRepeat(rows) {
  return (rows ?? []).slice(0, TOP_REPEAT);
}

/**
 * The line under Repeat offenders: how many are listed against how many there
 * are, and which fleet group most of them drive for (operator, 15 Dec 2026:
 * "maybe have a note showing the fleet group dominating"). The group is
 * counted over ALL of them, not the ten shown, so the note is about the
 * problem and not about the top of a list.
 */
export function repeatWords(rows) {
  const all = rows ?? [];
  if (!all.length) return '';
  const shown = Math.min(all.length, TOP_REPEAT);
  const head = all.length > shown
    ? `The ${num(shown)} drivers with the most cases, of ${num(all.length)} with three or more in the last 30 days.`
    : `${all.length === 1 ? '1 driver' : `${num(all.length)} drivers`} with three or more cases in the last 30 days.`;
  const byGroup = new Map();
  for (const r of all) {
    const g = r.group ?? null;
    if (g) byGroup.set(g, (byGroup.get(g) ?? 0) + 1);
  }
  if (!byGroup.size) return head;
  const [group, n] = [...byGroup].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  // Only worth saying where one group actually stands out.
  if (byGroup.size === 1) return `${head} All of them drive for ${group}.`;
  if (n * 2 <= all.length) return head;
  return `${head} ${group} accounts for most of them (${num(n)} of ${num(all.length)}).`;
}

/** The status matrix's columns, in the sample's order. */
export const STATUS_COLUMNS = [
  { key: 'closedOnTime', label: 'Closed on time', tone: 'good' },
  { key: 'closedLate', label: 'Closed late', tone: 'warn' },
  { key: 'openWithin', label: 'Open, within target', tone: 'calm' },
  { key: 'overdue', label: 'Overdue', tone: 'bad' },
];

/**
 * Cases by fleet group and status, with a shade 0–4 per cell (darker = more,
 * as a share of the largest cell) and a total row. Groups with no cases are
 * left out; most cases first.
 */
export function statusMatrix(groups) {
  const rows = (groups ?? []).filter((g) => g.cases > 0)
    .map((g) => ({ group: g.group, total: g.cases, ...Object.fromEntries(STATUS_COLUMNS.map((c) => [c.key, g[c.key] ?? 0])) }))
    .sort((a, b) => b.total - a.total || a.group.localeCompare(b.group));
  const max = Math.max(1, ...rows.flatMap((r) => STATUS_COLUMNS.map((c) => r[c.key])));
  const shade = (v) => (v <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 4)));
  const total = { group: 'Total', total: rows.reduce((s, r) => s + r.total, 0) };
  for (const c of STATUS_COLUMNS) total[c.key] = rows.reduce((s, r) => s + r[c.key], 0);
  return {
    rows: rows.map((r) => ({ ...r, shades: Object.fromEntries(STATUS_COLUMNS.map((c) => [c.key, shade(r[c.key])])) })),
    total,
  };
}

/** The line over the action quality table. */
export function qualityWords(quality) {
  if (!quality?.cases) return 'No cases were reported in this period.';
  if (!quality.flagged) return `None of the ${num(quality.cases)} cases was closed with a blank or vague note, or with no action or no reason given.`;
  return `${num(quality.flagged)} of ${num(quality.cases)} cases (${percent(Math.round((quality.flagged / quality.cases) * 100))}) ` +
    'were closed with a blank or vague action note, with no action, or as no action needed with no reason given.';
}

/**
 * The median hours to a first action, week by week (by the week the case was
 * reported), with the target drawn across. A week far above the scale sits on
 * its top edge with its figure said, as the sample does.
 */
// Nothing draws this since 15 December 2026, when the operator took the chart off
// the page and the PDF. Kept, with its tests, so putting it back is one line.
export function medianLineSvg(weekly, target = 24, { height = 250 } = {}) {
  const rows = (weekly ?? []);
  const pts = rows.map((r, i) => ({ i, v: r.medianHours, week: r.weekStart })).filter((p) => p.v != null);
  if (!pts.length) return '';
  const W = 560; const H = height; const L = 44; const R = 18; const T = 26; const B = 28;
  const highest = Math.max(...pts.map((p) => p.v));
  const { top, ticks } = axis(Math.max(target * 1.25, Math.min(highest, target * 1.5)));
  const x = (i) => L + ((W - L - R) * i) / Math.max(1, rows.length - 1);
  const y = (v) => T + (H - T - B) * (1 - Math.min(v, top) / top);
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)} h</text>`).join('');
  const goal = `<line class="cdc-target" x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}"/>` +
    `<text class="cdc-tick" x="${W - R}" y="${y(target) - 5}" text-anchor="end">Target ${target} h</text>`;
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle class="cdc-dot" cx="${x(p.i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3"><title>Week of ${svgEsc(longDate(p.week))}: ${svgEsc(hoursText(p.v))}</title></circle>`).join('');
  const labels = pts.map((p) => {
    const anchor = p.i === rows.length - 1 ? 'end' : p.i === 0 ? 'start' : 'middle';
    const words = p.v > top ? `${hoursText(p.v)}, off scale` : hoursText(p.v);
    const above = p.v > top || p.i === 0 || pts.find((q) => q.i === p.i - 1)?.v <= p.v;
    return `<text class="cdc-val" x="${x(p.i)}" y="${y(p.v) + (above ? -8 : 15)}" text-anchor="${anchor}">${svgEsc(words)}</text>`;
  }).join('');
  const weeks = rows.map((r, i) => `<text class="cdc-tick" x="${x(i)}" y="${H - 9}" text-anchor="middle">${svgEsc(dayMonth(r.weekStart))}</text>`).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Median time to first action, by week reported">${grid}${goal}<path class="cdc-line" d="${line}"/>${dots}${labels}${weeks}</svg>`;
}

/** The weekly bars: cases reported against first actions recorded, week by week. */
export function weeklyBarsSvg(weekly, opts) {
  return trendBarsSvg((weekly ?? []).map((w) => ({ from: w.weekStart, cases: w.reported, actioned: w.actioned })), opts)
    .replace('Cases raised and actioned, period by period', 'Cases reported and actioned per week');
}

/** The line under the weekly chart: what "actioned" counts, and the weeks shown. */
export function weeklyWords(weekly) {
  if (!weekly?.length) return '';
  return `Actioned = cases reported that week with feedback recorded, so the two bars are the same cases. Weeks start on Monday; the last is the week of ${longDate(weekly[weekly.length - 1].weekStart)}.`;
}

/** The rating key under the fleet group table, in the sample's words. */
export const RATING_KEY = 'Rating on the share of cases with feedback recorded: Green 90% or more, Amber 70–89%, Red under 70%. Worst first.';
