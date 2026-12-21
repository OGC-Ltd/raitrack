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
    // Rephrased on 16 Dec 2026 to say WHY the name is missing: a unit is given
    // a driver only at the gate, so a case with no name is one that happened
    // on site. Without that, the line read as a recording failure.
    out.push(`${num(integrity.casesWithoutDriver)} cases carry no driver name. A unit is assigned a driver only ` +
      'when it is signed out at the gate, so these are incidents that happened within the premises and cannot ' +
      'be attributed to an individual.');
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
  const { meta } = data ?? {};
  if (!meta) return [];
  const out = [];
  /* Four notes came off on 16 Dec 2026 with the feeds they described: the
     dashcam's 14-day reach, cornering over a day or less, alarms with no type,
     and operator entries counted once. Every figure is counted from the cases
     now, so none of them limits what a period shows. The one left is about the
     fleet, not about how anything was read. */
  if (meta.dashcams === false) {
    out.push('This fleet has no dashcams: no seatbelt, on phone and camera covered are zero.');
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
  const by = new Map(rows.map((r) => [r.type, r]));
  const sub = new Map((data?.breachFamilies ?? []).map((f) => [f.family, f]));
  /* The six kinds under the two families the cards count, each family with its
     own subtotal (operator, 16 Dec 2026). The VEHICLES subtotal comes from the
     server, never from adding the rows: one truck with a seatbelt alarm and a
     phone alarm is two rows and one vehicle. */
  const groups = [
    { family: 'Dashcam alarms', kinds: DASHCAM_KINDS },
    { family: 'System incidents', kinds: SYSTEM_KINDS },
  ].map(({ family, kinds }) => {
    const found = kinds.map((type) => by.get(type) ?? { type, count: 0, vehicles: 0 });
    const known = sub.get(family);
    return {
      family,
      rows: found,
      subtotal: {
        count: known?.count ?? found.reduce((n, r) => n + r.count, 0),
        vehicles: known?.vehicles ?? null,
      },
    };
  });
  return { rows, groups, total: { count: data?.kpis?.breaches ?? 0, vehicles: data?.kpis?.vehicles ?? null } };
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
  if (kpis.cases && kpis.dashcamCases != null) {
    // What goes on WhatsApp is the dashcam cases, so sharing is read over
    // those and feedback over the shared ones, 70% target for both (operator,
    // 21 Dec 2026). A case with system incidents only goes by email report.
    out.push(sharingWords(kpis));
    const behind = sharingBehindWords(data.groups);
    if (behind) out.push(behind);
  } else if (kpis.cases && kpis.shared != null) {
    // Feedback as a share of the cases shared on WhatsApp, as the card has it
    // (operator, 21 Dec 2026): "There were 34 cases reported and 12 shared on
    // WhatsApp, but feedback was recorded on only 8% of those shared."
    const rate = kpis.sharedActionRate;
    const low = rate != null && rate < TARGET;
    const reported = `There ${kpis.cases === 1 ? 'was 1 case' : `were ${num(kpis.cases)} cases`} reported`;
    out.push(!kpis.shared
      ? `${reported}, and none was shared on WhatsApp.`
      : `${reported} and ${num(kpis.shared)} shared on WhatsApp` +
        (rate == null ? '.' : `, ${low ? 'but' : 'and'} feedback was recorded on ${low ? 'only ' : ''}${rate}% of those shared.`));
  } else if (kpis.cases) {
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
    // A group with no cases at all is not behind on anything: saying "no
    // feedback was recorded on any case in Saloons" of a group that had
    // none reads as a failure where there was nothing to answer.
    const behind = groupsWorstFirst(data.groups)
      .filter((g) => g.cases > 0 && g.actionRate != null && g.actionRate < TARGET).slice(0, 3);
    if (behind.length) {
      /* Rephrased on 16 Dec 2026. It read "on only 0%, 0% and 0% of reported
         cases, respectively", which made the reader map three figures back
         onto three names and repeated a zero that says more in words. A rate
         is now given once where it is shared, not at all where it is nil, and
         beside each group only where the three differ. */
      const names = behind.map((g) => g.group);
      const rates = behind.map((g) => g.actionRate);
      const same = rates.every((r) => r === rates[0]);
      const every = behind.length === 1 ? 'it' : behind.length === 2 ? 'both' : 'all';
      // A rate of 0% is a ROUNDED rate: Trucks answered 1 case of 218 and
      // still reads 0%. Only say "no feedback at all" where not one case was
      // answered; where some were, give the count, which is the honest figure
      // and reads better than a row of zeroes (operator, 16 Dec 2026).
      const acted = behind.reduce((n, g) => n + (g.acted ?? 0), 0);
      const cases = behind.reduce((n, g) => n + (g.cases ?? 0), 0);
      if (same && rates[0] === 0 && acted === 0) {
        out.push(`No feedback was recorded on any case in ${listWords(names, 'or')}, against the ${TARGET}% target.`);
      } else if (same && rates[0] === 0 && cases) {
        out.push(`More follow-up is needed in ${listWords(names)}, where feedback was recorded on ` +
          `${acted === 1 ? 'just 1' : `only ${num(acted)}`} of ${num(cases)} cases, far below the ${TARGET}% target.`);
      } else if (same) {
        out.push(`More follow-up is needed in ${listWords(names)}, where feedback was recorded on only ` +
          `${rates[0]}% of cases${behind.length > 1 ? ' in each' : ''}, ${every === 'it' ? '' : `${every} `}below the ${TARGET}% target.`);
      } else {
        out.push(`More follow-up is needed in ${listWords(behind.map((g) => `${g.group} (${g.actionRate}%)`))}, ` +
          `${every} below the ${TARGET}% target.`);
      }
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

/**
 * "There were 210 cases reported, 136 with dashcam incidents. 21 of those
 * were shared on WhatsApp (15%), and feedback was recorded on 3 of the shared
 * cases (14%), against a 70% target for both." (approved 21 Dec 2026)
 */
export function sharingWords(kpis) {
  const reported = `There ${kpis.cases === 1 ? 'was 1 case' : `were ${num(kpis.cases)} cases`} reported`;
  if (!kpis.dashcamCases) return `${reported}, none with dashcam incidents.`;
  const first = `${reported}, ${num(kpis.dashcamCases)} with dashcam incidents.`;
  if (!kpis.shared) {
    return `${first} ${kpis.dashcamCases === 1 ? 'It was not' : 'None of those was'} shared on WhatsApp, against the ${TARGET}% target.`;
  }
  return `${first} ${num(kpis.shared)} of those ${kpis.shared === 1 ? 'was' : 'were'} shared on WhatsApp (${kpis.sharedRate}%), ` +
    `and feedback was recorded on ${num(kpis.sharedActed)} of the shared ${kpis.shared === 1 ? 'case' : 'cases'} ` +
    `(${kpis.sharedActionRate}%), against a ${TARGET}% target for both.`;
}

/**
 * "Sharing is behind in Trucks (40%) and Plant (0%); feedback is behind in
 * Prime Movers (30%), all below the 70% target." Up to three groups each,
 * furthest behind first; a part with no group behind is left out, and so is
 * the sentence where neither has one. Sharing is judged only where a group
 * had dashcam cases, and feedback only where it shared some.
 */
export function sharingBehindWords(groups) {
  const worst = (key, has) => (groups ?? [])
    .filter((g) => has(g) && g[key] != null && g[key] < TARGET)
    .sort((a, b) => a[key] - b[key] || (b.dashcamCases || 0) - (a.dashcamCases || 0) || a.group.localeCompare(b.group))
    .slice(0, 3);
  const sharing = worst('sharedRate', (g) => g.dashcamCases > 0);
  const feedback = worst('sharedActionRate', (g) => g.shared > 0);
  if (!sharing.length && !feedback.length) return '';
  const named = (list, key) => listWords(list.map((g) => `${g.group} (${g[key]}%)`));
  const parts = [
    sharing.length ? `sharing is behind in ${named(sharing, 'sharedRate')}` : null,
    feedback.length ? `feedback is behind in ${named(feedback, 'sharedActionRate')}` : null,
  ].filter(Boolean);
  const n = sharing.length + feedback.length;
  const every = n === 1 ? '' : n === 2 ? 'both ' : 'all ';
  return `${capital(parts.join('; '))}, ${every}below the ${TARGET}% target.`;
}

/**
 * One group's follow-up card, for the page and the PDF alike: the shared
 * count over the group's dashcam cases, what came back, and a chip each for
 * the two shares against the target (approved 21 Dec 2026). A server that
 * does not send the sharing figures yet keeps the card as it was.
 */
export function groupFollowUp(g) {
  const tone = (rate) => (rate >= TARGET ? 'good' : 'bad');
  const card = (c) => ({ ...c, bad: c.chips.some((x) => x.tone === 'bad') });
  if (!g.cases) {
    return card({ value: num(0), unit: 'cases', line: 'No incidents this period', bar: 0, chips: [{ text: 'Clean', tone: 'good' }] });
  }
  if (g.dashcamCases == null) {
    return card({
      value: num(g.cases), unit: 'cases', line: `${num(g.acted)} actioned`, rest: ` · ${num(g.open)} with no feedback`, lineBad: !g.acted,
      bar: g.actionRate, chips: [{ text: `${percent(g.actionRate)} actioned`, tone: tone(g.actionRate) }],
    });
  }
  if (!g.dashcamCases) {
    return card({
      value: num(g.cases), unit: 'cases', line: `No dashcam cases · ${num(g.systemOnlyCases)} system incidents only`,
      bar: 0, chips: [{ text: 'Email report', tone: 'mut' }],
    });
  }
  const unit = `shared · of ${num(g.dashcamCases)} dashcam ${g.dashcamCases === 1 ? 'case' : 'cases'}`;
  if (!g.shared) {
    return card({ value: num(0), unit, line: 'None shared yet', lineBad: true, bar: 0, chips: [{ text: '0% shared', tone: 'bad' }] });
  }
  const open = g.shared - g.sharedActed;
  return card({
    value: num(g.shared), unit, line: `${num(g.sharedActed)} actioned`, rest: ` · ${num(open)} shared with no feedback`, lineBad: !g.sharedActed,
    bar: g.sharedRate,
    chips: [
      { text: `${percent(g.sharedRate)} shared`, tone: tone(g.sharedRate) },
      { text: `${percent(g.sharedActionRate)} actioned`, tone: tone(g.sharedActionRate) },
    ],
  });
}
/** Coverage below this and the fleet-coverage tile warns. */
const HALF = 50;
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
function listWords(xs, join = 'and') {
  return xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} ${join} ${xs[xs.length - 1]}`;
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
/** "16 Nov" - short enough to sit under a bar. */
const shortDay = (iso) => {
  const t = Date.parse(`${String(iso ?? '').slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`;
};
/** The Sunday that ends the week a Monday opens. */
export const weekEnd = (weekStart) => {
  const t = Date.parse(`${String(weekStart ?? '').slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t + 6 * 86400000).toISOString().slice(0, 10) : weekStart;
};
/**
 * A week named by both its ends (operator, 16 Dec 2026: "week should show in
 * full say 16Nov to where the week ends"). Two lines, because "16 Nov - 22
 * Nov" on one line is wider than a bar group at this chart's width.
 */
export function weekLabel(from, to) {
  return to && to !== from ? [`${shortDay(from)} \u2013`, shortDay(to)] : [dayMonth(from)];
}

/**
 * Cases raised against those actioned, as paired bars with their values on
 * top: the sample's "reported and actioned per week". An SVG string drawn by
 * class (cdc-*), so the page colours it from its tokens and the PDF from its own.
 */
/**
 * Three bars a period: dashcam incidents, system incidents, and the cases
 * somebody came back on (operator, 16 Dec 2026: "each with their own bar
 * charts plus the actioned on").
 *
 * Actioned counts CASES, the other two count INCIDENTS, so the third bar is
 * nearly always the short one. That is the point of it - it is how much of
 * what the first two measure was answered - and the legend names the unit so
 * nobody reads it as a fourth kind of incident.
 */
export function trendBarsSvg(trend, { height = 250 } = {}) {
  const rows = trend ?? [];
  const W = 560; const H = height; const L = 40; const R = 10; const T = 18;
  // Room for a two-line week label.
  const B = rows.some((r) => r.to) ? 38 : 28;
  const { top, ticks } = axis(Math.max(0, ...rows.map((r) => Math.max(r.dashcam ?? 0, r.system ?? 0, r.actioned ?? 0))));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / Math.max(1, rows.length);
  // Three bars in the slot now, not two, so each is narrower and the gap
  // between groups stays wider than the gap inside one.
  const bw = Math.min(22, slot * 0.2);
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('');
  const bars = rows.map((r, i) => {
    const cx = L + slot * (i + 0.5);
    const bar = (v, x, cls, what) => `<rect class="${cls}" x="${x}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="2">` +
      `<title>${svgEsc(weekLabel(r.from, r.to).join(' ').replace(' \u2013 ', ' \u2013 '))}: ${num(v)} ${what}</title></rect>` +
      `<text class="cdc-val" x="${x + bw / 2}" y="${y(v) - 4}" text-anchor="middle">${num(v)}</text>`;
    return bar(r.dashcam ?? 0, cx - bw * 1.5 - 2, 'cdc-bar', 'dashcam incidents')
      + bar(r.system ?? 0, cx - bw / 2, 'cdc-bar cdc-bar--sys', 'system incidents')
      + bar(r.actioned ?? 0, cx + bw / 2 + 2, 'cdc-bar cdc-bar--done', 'cases actioned')
      + weekLabel(r.from, r.to).map((part, n, all) =>
        `<text class="cdc-tick" x="${cx}" y="${H - 9 - (all.length - 1 - n) * 10}" text-anchor="middle">${svgEsc(part)}</text>`).join('');
  }).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dashcam incidents, system incidents and cases actioned, period by period">${grid}${bars}</svg>`;
}

/**
 * The same three series a day, as bars (operator, 16 Dec 2026). It was one
 * line of total incidents with a 7-day average over it; a single line could
 * not answer "was that day the cameras or the driving?", which is the whole
 * reason the two are now counted apart.
 */
export function dailyLineSvg(daily, { height = 250 } = {}) {
  const rows = daily ?? [];
  if (rows.length < 2) return '';
  const W = 560; const H = height; const L = 40; const R = 14; const T = 22; const B = 28;
  const { top, ticks } = axis(Math.max(0, ...rows.map((r) => Math.max(r.dashcam ?? 0, r.system ?? 0, r.actioned ?? 0))));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / Math.max(1, rows.length);
  const bw = Math.max(1.5, Math.min(10, slot * 0.26));
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('');
  const bars = rows.map((r, i) => {
    const cx = L + slot * (i + 0.5);
    const bar = (v, x, cls, what) => `<rect class="${cls}" x="${x.toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, y(0) - y(v)).toFixed(1)}" rx="1">` +
      `<title>${svgEsc(longDate(r.day))}: ${num(v)} ${what}</title></rect>`;
    return bar(r.dashcam ?? 0, cx - bw * 1.5 - 1, 'cdc-bar', 'dashcam incidents')
      + bar(r.system ?? 0, cx - bw / 2, 'cdc-bar cdc-bar--sys', 'system incidents')
      + bar(r.actioned ?? 0, cx + bw / 2 + 1, 'cdc-bar cdc-bar--done', 'cases actioned');
  }).join('');
  // Only the busiest day is labelled: a number over every bar of three series
  // is unreadable at this width.
  let peak = 0;
  rows.forEach((r, i) => { if ((r.dashcam ?? 0) + (r.system ?? 0) > (rows[peak].dashcam ?? 0) + (rows[peak].system ?? 0)) peak = i; });
  const pk = rows[peak];
  const top2 = Math.max(pk.dashcam ?? 0, pk.system ?? 0);
  const labels = top2 > 0
    ? `<text class="cdc-val" x="${(L + slot * (peak + 0.5)).toFixed(1)}" y="${(y(top2) - 6).toFixed(1)}" text-anchor="middle">${num(top2)}</text>`
    : '';
  const every = Math.max(1, Math.round(rows.length / 4));
  const days = rows.map((r, i) => ((rows.length - 1 - i) % every === 0
    ? `<text class="cdc-tick" x="${(L + slot * (i + 0.5)).toFixed(1)}" y="${H - 9}" text-anchor="middle">${svgEsc(dayMonth(r.day))}</text>` : '')).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dashcam incidents, system incidents and cases actioned each day">${grid}${bars}${labels}${days}</svg>`;
}

/** Hours as the sample writes them: "17.1 h", or "3.2 days" from two days on. */
export function hoursText(h) {
  if (h == null || !Number.isFinite(h)) return '—';
  return h < 48 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} days`;
}

/**
 * The two families the six kinds fall into, by the names the report gives them
 * (`breachesByType[].type`, from the server's KIND_NAMES).
 *
 *   · a DASHCAM alarm is something a camera saw inside the cab
 *   · a SYSTEM incident is something the tracker measured about the driving
 *
 * They are counted from different feeds and mean different things to whoever
 * acts on them, so the tiles state them apart (operator, 16 Dec 2026).
 */
export const DASHCAM_KINDS = ['No seatbelt', 'On phone', 'Camera covered'];
export const SYSTEM_KINDS  = ['Harsh acceleration', 'Harsh braking', 'Harsh cornering'];

/**
 * The period's incidents split into those two families, each with the kinds
 * behind it so a tile can say what it counted. A kind the payload does not
 * carry counts zero rather than being left out, so the sub-line reads the
 * same every period.
 */
export function kindSplit(data) {
  const by = new Map((data?.breachesByType ?? []).map((k) => [k.type, Number(k.count) || 0]));
  const family = (kinds) => {
    const parts = kinds.map((type) => ({ type, count: by.get(type) ?? 0 }));
    return { count: parts.reduce((n, k) => n + k.count, 0), parts };
  };
  return { dashcam: family(DASHCAM_KINDS), system: family(SYSTEM_KINDS) };
}

/** "Harsh acceleration 1,100, Harsh braking 400, Harsh cornering 0" - a family's kinds, each with its count. */
export function kindWords(parts) {
  return parts.map((k) => `${k.type} ${num(k.count)}`).join(' \u00b7 ');
}

/**
 * The five tiles under the summary, as the page and the PDF both draw them.
 *
 * They state the two incident families apart rather than as one count
 * (operator, 16 Dec 2026: "this card should just show the number of Dashcam
 * alarms, we also add another card of system incidents"). "Cases reported"
 * and the combined "Incidents recorded" both came off to make room: with the
 * families drawn separately, a tile holding their sum repeats the row. The
 * case count has not gone - it is the denominator the Action taken and
 * Overdue tiles now name, which is where it is read anyway.
 *
 * `tone` tints the tile; `bar` is a share drawn under the figure; `subTone`
 * colours only the line under it.
 */
export function kpiTiles(data) {
  const { kpis, coverage, meta } = data ?? {};
  if (!kpis) return [];
  const split = kindSplit(data);
  const change = breachChange(kpis.breaches, kpis.breachesPrev, meta?.days);
  // Separate days are compared with the same days one span earlier, not with
  // "the previous N days", and the tile says so.
  if (change && meta?.dates?.length) change.text = change.text.replace(/previous \d+ days/, 'the same days earlier');
  return [
    // What the other figures are about, and the denominator Action taken is a
    // share of (operator, 16 Dec 2026: "can we have a card for cases here ...
    // state that a case is a combination of dashcam and system incidents of a
    // particular unit in a particular day. we should be brief and clear").
    {
      key: 'cases', label: 'Cases reported', value: num(kpis.cases),
      // Split by what the case carries (operator, 21 Dec 2026): any dashcam
      // incident makes it a dashcam case; the rest are system incidents only.
      ...(kpis.dashcamCases != null
        ? {
          sub: `${num(kpis.dashcamCases)} with dashcam incidents · ${num(kpis.systemOnlyCases)} system incidents only`,
          sub2: "A case is one vehicle's incidents on a single day",
        }
        : { sub: "A case is one vehicle's incidents on a single day" }),
    },
    // The count leads and the share sits under it (operator, 16 Dec 2026:
    // "the 7 should be up and the percentage go down"): seven cases answered
    // is the fact a supervisor acts on; 1% is how bad that is.
    // Shared on WhatsApp leads, Action taken beside it, and the share is of the
    // shared cases (operator, 21 Dec 2026, "option B"). A case with feedback
    // counts as shared, so the share never passes 100%. Kept as it was below
    // where the server does not send the shared count yet.
    // Shared over the dashcam cases, Action taken over the shared, 70% for
    // both, and red where either is short (operator, 21 Dec 2026).
    kpis.dashcamCases != null ? {
      key: 'acted', label: 'Shared on WhatsApp', value: num(kpis.shared),
      unit: `shared of ${num(kpis.dashcamCases)} dashcam ${kpis.dashcamCases === 1 ? 'case' : 'cases'}`,
      aside: { label: 'Action taken', value: num(kpis.sharedActed) },
      sub: !kpis.dashcamCases
        ? 'No dashcam cases'
        : kpis.sharedActionRate == null
          ? `${percent(kpis.sharedRate)} shared. Target is ${TARGET}%.`
          : `${percent(kpis.sharedRate)} shared · ${percent(kpis.sharedActionRate)} actioned. Target is ${TARGET}% for both.`,
      bar: kpis.sharedRate, target: TARGET,
      tone: !kpis.dashcamCases ? null
        : [kpis.sharedRate, kpis.sharedActionRate].some((r) => r != null && r < TARGET) ? 'bad' : 'good',
    } : kpis.shared != null ? {
      key: 'acted', label: 'Shared on WhatsApp', value: num(kpis.shared),
      aside: { label: 'Action taken', value: num(kpis.acted) },
      sub: kpis.sharedActionRate == null
        ? 'None shared yet'
        : `${kpis.acted > 0 && kpis.sharedActionRate < 1 ? 'Under 1%' : percent(kpis.sharedActionRate)} actioned. Target is ${TARGET}%.`,
      bar: kpis.sharedActionRate, target: TARGET, tone: rating(kpis.sharedActionRate)?.tone ?? null,
    } : {
      key: 'acted', label: 'Action taken', value: num(kpis.acted),
      // "Under 1%" where a real follow-up would otherwise round away to 0%,
      // and the target named beside the share, as the sample has it: a bare
      // percentage says nothing about whether it is good.
      sub: kpis.actionRate == null
        ? 'No cases reported'
        : `${kpis.acted > 0 && kpis.actionRate < 1 ? 'Under 1%' : percent(kpis.actionRate)} of cases. Target is ${TARGET}%.`,
      bar: kpis.actionRate, target: TARGET, tone: rating(kpis.actionRate)?.tone ?? null,
    },
    // The camera kinds the cases carry, counted like the System incidents tile
    // beside it, so the two add up to the period's total (operator, 16 Dec
    // 2026: "if we have 6,390, and system incidents were 5,601, then the
    // other figure is what we want to put under dashcam alarms").
    //
    // It read the CASE COUNT earlier the same day. That was right while the
    // camera kinds still came off the dashcam feed, which reached back only
    // 14 days and so showed a fortnight of a month. They come from the cases
    // now, with the period's own dates on them, so the honest figure is the
    // incidents themselves and the row reconciles.
    {
      key: 'dashcam', label: 'Dashcam alarms', value: num(split.dashcam.count),
      sub: kindWords(split.dashcam.parts),
    },
    // The tracker's own measures of the driving. Harsh cornering is counted
    // for a period of a day or less (CORNER_MAX_MS on the server), so over a
    // longer period this tile is acceleration and braking alone - the
    // sub-line shows the zero rather than hiding the kind.
    {
      key: 'system', label: 'System incidents', value: num(split.system.count),
      // No tone: the line lists the three kinds, and tinting a list of counts
      // red or green reads as a verdict on them. The period-on-period change
      // is in the summary, in words.
      sub: kindWords(split.system.parts),
    },
    {
      key: 'coverage', label: 'Fleet coverage', value: percent(coverage?.percent),
      sub: `${num(coverage?.reportingUnits)} of ${num(coverage?.activeUnits)} units reported`,
      bar: coverage?.percent ?? null,
      // Amber once fewer than half the fleet is sending data: every figure on
      // the report is then about a minority of the vehicles, and the tile is
      // where the reader should see that.
      tone: coverage?.percent != null && coverage.percent < HALF ? 'warn' : null,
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
  // The tail naming how many drivers qualified came off on 16 Dec 2026
  // ("remove the wording - , of 70 with three or more in the last 30 days").
  const head = all.length > shown
    ? `The ${num(shown)} drivers with the most cases.`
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
  return trendBarsSvg((weekly ?? []).map((w) => ({
    from: w.weekStart, to: weekEnd(w.weekStart), dashcam: w.dashcam, system: w.system, actioned: w.actioned,
  })), opts)
    .replace('period by period', 'week by week');
}

/** The line under the weekly chart: what "actioned" counts, and the weeks shown. */
export function weeklyWords(weekly) {
  if (!weekly?.length) return '';
  return `Actioned = cases reported that week with feedback recorded, so the two bars are the same cases. Weeks start on Monday; the last is the week of ${longDate(weekly[weekly.length - 1].weekStart)}.`;
}

/** The rating key under the fleet group table, in the sample's words. */
export const RATING_KEY = 'Rating on the share of cases with feedback recorded: Green 90% or more, Amber 70–89%, Red under 70%. Worst first.';

/*
 * ─── the 17 December 2026 sample ────────────────────────────────────────────
 *
 * The three sections below are what that sample added over the report we were
 * printing: the attention band on page 1, the share of incidents each fleet
 * group carries on page 3, and the week spans that tell the reader a bar is
 * short because the week was cut by the period, not because the fleet behaved.
 *
 * Every figure is worked out from the payload the report already fetches. No
 * new server call, and nothing here invents a number: each is a count or a
 * share of counts the other sections print in full.
 */

/**
 * Each week of the trend with the days of it the period actually covers.
 *
 * The first and last bars are usually part weeks — a period of three weeks and
 * a bit starts mid-week — and without this the reader sees a short bar and
 * reads a quiet week. The sample labels those two "4 days" and "3 days".
 */
export function weekSpans(weekly, meta) {
  const from = fleetDayOf(meta?.from);
  const to = meta?.to ? fleetDayOf(new Date(new Date(meta.to).getTime() - 1).toISOString()) : null;
  const span = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;
  return (weekly ?? []).map((w) => {
    const ws = w.weekStart; const we = weekEnd(ws);
    // The part of the week the period actually covers. Clamped at BOTH ends
    // together: clamping the start alone turned a week that ends before the
    // period starts into "8 Dec - 1 Nov", a label that runs backwards.
    const start = from && from > ws ? from : ws;
    const end = to && to < we ? to : we;
    const days = start <= end ? span(start, end) : 0;
    // A week with no overlap at all keeps its own dates: the period never
    // touched it, so there is nothing to clamp it to.
    return days > 0
      ? { ...w, from: start, to: end, days, partial: days < 7 }
      : { ...w, from: ws, to: we, days: 7, partial: false };
  });
}

/** "4 days" under a bar whose week the period only partly covers; nothing under a whole one. */
export const weekSpanNote = (w) => (w?.partial ? `${w.days} ${w.days === 1 ? 'day' : 'days'}` : '');

/**
 * Each fleet group's share of the period's incidents, biggest first.
 *
 * A share, not a new count: `breaches` is the figure the group table prints,
 * over the fleet total the card row prints.
 */
export function groupShares(data) {
  const total = data?.kpis?.breaches ?? 0;
  return [...(data?.groups ?? [])]
    .map((g) => ({ ...g, share: total ? Math.round((g.breaches / total) * 100) : 0 }))
    .sort((a, b) => b.breaches - a.breaches);
}

/**
 * "Two in three" rather than "66%", as the sample puts it: a share of a fleet
 * reads better as a fraction of vehicles than as a percentage.
 *
 * Snapped to the nearest plain fraction, never invented: the exact counts sit
 * beside it in the same sentence.
 */
const FRACTIONS = [
  [1 / 5, 'One in five'], [1 / 4, 'One in four'], [1 / 3, 'One in three'], [2 / 5, 'Two in five'],
  [1 / 2, 'Half'], [3 / 5, 'Three in five'], [2 / 3, 'Two in three'], [3 / 4, 'Three in four'],
  [4 / 5, 'Four in five'], [9 / 10, 'Nine in ten'],
];
export function fractionWords(part, whole) {
  if (!whole) return '';
  const share = part / whole;
  return FRACTIONS.reduce((best, f) => (Math.abs(f[0] - share) < Math.abs(best[0] - share) ? f : best))[1];
}

/** "Trucks" -> "truck", for "Non-truck cases with no action". */
const singular = (s) => String(s ?? '').replace(/s$/i, '').toLowerCase();

/**
 * The band under the card row: what a supervisor should look at first.
 *
 * Fixed tests, the same for every fleet, each shown only when it fires — never
 * a hand-picked observation. At most three, worst first:
 *
 *  1. Whole fleet groups with cases and not one follow-up, while some other
 *     group was followed up. That is the one that says the attention went
 *     somewhere and these were passed over.
 *  2. A kind of incident piled on very few vehicles. A camera covered 420
 *     times across three vehicles is not driving, it is someone covering a
 *     camera, and it wants a visit rather than a warning letter.
 *  3. Cases that cannot be pinned on a driver at all.
 */
export function attentionTiles(data) {
  const out = [];
  const groups = (data?.groups ?? []).filter((g) => g.cases > 0);
  const none = groups.filter((g) => !g.acted);
  const some = groups.filter((g) => g.acted > 0);
  if (none.length && some.length) {
    const cases = none.reduce((n, g) => n + g.cases, 0);
    const named = [...none].sort((a, b) => b.cases - a.cases);
    out.push({
      key: 'groupsWithNoAction',
      tone: 'bad',
      value: `0 / ${num(cases)}`,
      // "Non-truck cases" reads better than listing three groups, but only
      // where one group holds every follow-up; otherwise name them.
      label: some.length === 1
        ? `Non-${singular(some[0].group)} cases with no action`
        : `${listWords(named.map((g) => g.group))} cases with no action`,
      detail: `${named.map((g) => `${g.group} ${num(g.cases)}`).join(', ')}. None has any feedback recorded.`,
    });
  }

  // Units that sent nothing at all. Every figure on the report is about the
  // vehicles that did, so a fleet reporting a third of itself is reporting a
  // third of its conduct, and the reader has to be told (operator, 17 Dec
  // 2026: "why did we leave the centre card").
  const active = data?.coverage?.activeUnits ?? 0;
  const reporting = data?.coverage?.reportingUnits ?? 0;
  const silent = Math.max(0, active - reporting);
  if (active && silent / active >= HALF / 100) {
    const worst = (data?.groups ?? [])
      .map((g) => ({ group: g.group, silent: Math.max(0, (g.coverage?.active ?? 0) - (g.coverage?.reporting ?? 0)), active: g.coverage?.active ?? 0 }))
      .sort((a, b) => b.silent - a.silent)[0];
    out.push({
      key: 'noData',
      tone: 'warn',
      value: num(silent),
      label: 'Units sent no data',
      // "Two in three vehicles are invisible", but "Half the fleet is": the
      // one fraction that does not take a noun after it.
      detail: `${fractionWords(silent, active)}${fractionWords(silent, active) === 'Half' ? ' the fleet is' : ' vehicles are'} invisible to this report` +
        `${worst?.silent ? `, most of them ${worst.group.toLowerCase()} (${num(worst.silent)} of ${num(worst.active)} silent)` : ''}.`,
    });
  }

  const kinds = [...(data?.breachesByType ?? [])]
    .filter((k) => k.count >= 100 && k.vehicles > 0 && k.vehicles <= 3)
    .sort((a, b) => b.count - a.count);
  if (kinds.length) {
    const k = kinds[0];
    const each = Math.round(k.count / k.vehicles);
    out.push({
      key: 'concentrated',
      tone: 'warn',
      value: num(k.count),
      label: `${k.type}, on just ${num(k.vehicles)} ${k.vehicles === 1 ? 'vehicle' : 'vehicles'}`,
      // Only a covered camera is called deliberate: it is an act, where harsh
      // braking on three vehicles is three drivers.
      detail: `About ${num(each)} times each over the period.${k.type === 'Camera covered' ? ' That looks deliberate.' : ''}`,
    });
  }

  if (data?.integrity?.casesWithoutDriver) {
    out.push({
      key: 'noDriver',
      tone: 'warn',
      value: num(data.integrity.casesWithoutDriver),
      label: 'Cases with no driver name',
      detail: 'Drivers are only assigned at the gate, so yard incidents can\u2019t be traced to a person.',
    });
  }
  return out.slice(0, 3);
}

/**
 * "Incidents per week": the two families side by side, a week to a slot.
 *
 * Split out of the three-series chart for the 17 December sample, which puts
 * the actioned count in its own chart beside this one. Cases actioned ran two
 * orders of magnitude below the incidents — 22 against 3,533 — so on a shared
 * axis its bars were a line of pixels along the floor and told the reader
 * nothing. Two charts, each on its own scale, is the same data readable.
 */
export function incidentsPerWeekSvg(weeks, { height = 250 } = {}) {
  const rows = weeks ?? [];
  const W = 560; const H = height; const L = 42; const R = 10; const T = 22;
  const B = rows.some((w) => weekSpanNote(w)) ? 46 : 36;
  const { top, ticks } = axis(Math.max(0, ...rows.map((r) => Math.max(r.dashcam ?? 0, r.system ?? 0))));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / Math.max(1, rows.length);
  const bw = Math.min(26, slot * 0.26);
  const grid = ticks.map((t) => `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>` +
    `<text class="cdc-tick" x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${num(t)}</text>`).join('');
  const bars = rows.map((r, i) => {
    const cx = L + slot * (i + 0.5);
    const label = weekLabel(r.from, r.to).join(' ');
    const bar = (v, x, cls, what) => `<rect class="${cls}" x="${x}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="2">` +
      `<title>${svgEsc(label)}: ${num(v)} ${what}</title></rect>` +
      `<text class="cdc-val cdc-val--big" x="${x + bw / 2}" y="${y(v) - 5}" text-anchor="middle">${num(v)}</text>`;
    const note = weekSpanNote(r);
    // Two lines, as the sample sets them: "16 Nov -" over "22 Nov". On one
    // line, eight weeks across 560 units ran into each other ("16 Nov - 22
    // No23 Nov - 29 No30 Nov").
    const lines = weekLabel(r.from, r.to);
    const base = H - (note ? 16 : 6);
    return bar(r.dashcam ?? 0, cx - bw - 2, 'cdc-bar', 'dashcam alarms')
      + bar(r.system ?? 0, cx + 2, 'cdc-bar cdc-bar--sys', 'system incidents')
      + lines.map((part, n, all) =>
        `<text class="cdc-tick cdc-tick--wk" x="${cx}" y="${base - (all.length - 1 - n) * 10}" text-anchor="middle">${svgEsc(part)}</text>`).join('')
      + (note ? `<text class="cdc-tick cdc-part" x="${cx}" y="${H - 4}" text-anchor="middle">${svgEsc(note)}</text>` : '');
  }).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dashcam alarms and system incidents, week by week">${grid}${bars}</svg>`;
}

/**
 * "Cases actioned per week": one bar a week, on its own scale.
 *
 * Weeks are numbered rather than dated — the chart beside it carries the dates
 * for both, and repeating them twice across one spread crowds the labels.
 */
export function actionedPerWeekSvg(weeks, { height = 250, width = 320 } = {}) {
  const rows = weeks ?? [];
  // `width` is the viewBox, not the drawn size: the page gives both charts the
  // same one so that side by side they draw their labels and bars at a single
  // scale, where the PDF keeps this chart narrower beside the wider one.
  const W = width; const H = height; const L = 12; const R = 12; const T = 24; const B = 26;
  const top = Math.max(1, ...rows.map((r) => r.actioned ?? 0));
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / Math.max(1, rows.length);
  const bw = Math.min(46, slot * 0.52);
  const bars = rows.map((r, i) => {
    const cx = L + slot * (i + 0.5);
    const v = r.actioned ?? 0;
    const label = weekLabel(r.from, r.to).join(' ');
    return `<rect class="cdc-bar cdc-bar--done" x="${cx - bw / 2}" y="${y(v)}" width="${bw}" height="${Math.max(0, y(0) - y(v))}" rx="2">` +
      `<title>${svgEsc(label)}: ${num(v)} cases actioned</title></rect>` +
      `<text class="cdc-val cdc-val--big" x="${cx}" y="${y(v) - 6}" text-anchor="middle">${num(v)}</text>` +
      `<text class="cdc-tick" x="${cx}" y="${H - 8}" text-anchor="middle">Wk ${i + 1}</text>`;
  }).join('');
  return `<svg class="cdc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Cases actioned, week by week">` +
    `<line class="cdc-grid" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>${bars}</svg>`;
}

/** "22 in total, all on trucks" — the note under the actioned chart. */
export function actionedWords(data) {
  const total = data?.kpis?.acted ?? 0;
  if (!total) return 'No case was actioned in this period';
  const did = (data?.groups ?? []).filter((g) => g.acted > 0);
  if (did.length === 1) return `${num(total)} in total, all on ${did[0].group.toLowerCase()}`;
  return `${num(total)} in total, across ${did.length} fleet groups`;
}

/*
 * ─── the drivers behind the numbers ─────────────────────────────────────────
 *
 * The sample gives the two driver tables a spread of their own: what happened
 * to the drivers somebody acted on, beside the drivers with the most cases,
 * and one sentence under them saying whether the action worked.
 */

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** "Six" rather than "6" in a sentence; digits once past ten. */
export const words = (n) => (n >= 0 && n <= 10 ? WORDS[n] : num(n));
const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "13 Nov" — a date in a crowded table, where the year is in the heading anyway. */
export const dayShort = (iso) => longDate(iso).replace(/ \d{4}$/, '');

/** "Drivers actioned between 18 Oct and 17 Nov 2026" — the cohort's own window. */
export function cohortWindowWords(meta) {
  if (!meta?.to) return '';
  const at = (days) => longDate(new Date(new Date(meta.to).getTime() - days * 86_400_000).toISOString());
  return `Drivers actioned between ${at(60)} and ${at(30)}, and their cases in the 30 days after`;
}

/**
 * The band under the cohort table: did the action work?
 *
 * Three sentences at most, each from a count the table above prints: the share
 * that reoffended, who did not, and whether they all got the same action. No
 * sentence is written unless its figures are there.
 */
export function actionEffectWords(effect) {
  if (!effect?.cohort) return [];
  const out = [`${percent(effect.rate)} reoffended within 30 days.`];
  const clean = (effect.drivers ?? []).filter((d) => !d.since);
  if (clean.length === 1) out.push(`Only ${clean[0].driver} has had a clean month since.`);
  else if (clean.length > 1) out.push(`${capitalise(words(clean.length))} of them have had a clean month since.`);
  const top = [...(effect.byAction ?? [])].sort((a, b) => b.drivers - a.drivers)[0];
  if (top && top.drivers > 1) {
    out.push(top.drivers >= effect.cohort
      ? `All ${words(effect.cohort)} got the same action, \u201c${top.action}\u201d.`
      : `${capitalise(words(top.drivers))} of the ${words(effect.cohort)} got the same action, \u201c${top.action}\u201d.`);
  }
  return out;
}

/**
 * The repeat-offender rows the sample draws: a bar against the worst driver,
 * and a mark on anyone already spoken to in the cohort window.
 *
 * "Actioned" is read off the cohort, not off the case columns: it means a
 * supervisor sat down with this driver, which is exactly the question the
 * table beside it is asking.
 */
export function repeatRows(repeat, effect, limit = TOP_REPEAT) {
  const spokenTo = new Set((effect?.drivers ?? []).map((d) => d.driver));
  const rows = [...(repeat ?? [])].sort((a, b) => b.cases - a.cases).slice(0, limit);
  const top = Math.max(1, ...rows.map((r) => r.cases));
  return rows.map((r) => ({ ...r, share: Math.round((r.cases / top) * 100), actioned: spokenTo.has(r.driver) }));
}
