// Menengai's Fuel Consumption Rate sheet, as their own (operator, 13 Nov 2026: "can we make the template
// look exactly like this for Menengai? even the colours"): Reg to Comment in their columns, the "With
// Thefts" pair under an orange head, the "Minus Thefts" pair under a green one, the rest light blue; the
// last rate shaded green (best) to yellow (worst) as Excel's colour scale does; best rate first.
//
// Read off the server's rows (reports/fuel-consumption-rate): the tank at the start and end, the refills
// and the distance. Missed fillings, fuel MORL recorded but the tracker did not, and return pipe theft
// are MORL's own figures, not the tracker's: blank here, typed in with Edit.
//
// Since 11 Dec 2026 the two pairs are worked out from POSSIBLE theft, not the platform's adjudicated
// siphons - see morlFcrRows for why, and for which way round the subtraction goes.
//
// Pure: no React, no network.

import { reportNumber } from './reportLetterhead';

export const MORL_ORG = 'MENENGAI';
/** Menengai's own template, for its organisation only. */
export const isMorlFcr = (orgCode) => String(orgCode ?? '').toUpperCase() === MORL_ORG;

const BLUE = '#9dc3e6';
const ORANGE = '#ffc000';
const GREEN = '#00b050';
/** "Above expected" (operator, 2026-11-25: "units above should be highlighted in red"). */
export const ABOVE_FILL = '#ff6b6b';

export const PROBE_OK = 'PROBE OK';
export const PROBE_ISSUE = 'PROBE ISSUE';
export const WITHIN = 'Within expected';
export const ABOVE = 'Above expected';
/** Without the unit's own target, more km to the litre than this and the probe is not following the tank (as the TAT report's check). */
export const MAX_KM_PER_L = 15;
/** With one, more than this many times the target cannot be real. */
export const TARGET_MULTIPLE = 2;
/**
 * Above expected only when clearly over the standard (operator, 2026-11-25): more than this share over
 * the expected litres AND at least OVER_MIN_L over. A probe misreads a litre or two over a week (slosh,
 * a slope where it parked): KCB 234J's 0.9 L over 13.4 L expected is not overconsumption.
 */
export const OVER_SHARE = 0.10;
export const OVER_MIN_L = 5;

/**
 * Missing (Recorded by MORL, Missing on Track3): fuel MORL recorded as filled
 * that the probe did not see — the actual fill over the probe's, shown in full
 * when it is more than this (operator, 21 Dec 2026: "where filled actual is
 * more than filled probe, we can give it a margin of 10 litres"). Shown only:
 * no other figure is worked out from it, and a figure typed in with Edit
 * replaces it.
 */
export const MISSING_MARGIN_L = 10;

/** The Missing cell's litres, or null: the actual fill less the probe's, past the margin. */
export function missingOnTrackL(r) {
  const actual = num(r?.actualFilledL);
  const probe = num(r?.filledL);
  if (actual == null || probe == null) return null;
  const gap = actual - probe;
  return gap > MISSING_MARGIN_L ? gap : null;
}

/** Their heads, in their order, with each head's fill. */
export const MORL_FCR_COLUMNS = [
  { head: 'Reg', fill: BLUE },
  { head: 'Target Consumption', fill: BLUE },
  { head: 'Missed Fillings', fill: BLUE },
  { head: 'Missing (Recorded by MORL, Missing on Track3)', fill: BLUE },
  // Possible theft, in the place Actual Theft held (operator, 11 Dec 2026).
  // It is what the two consumption pairs are now worked out from.
  // Renamed from Possible Theft (L) (operator, 21 Dec 2026)
  { head: 'Possible Return Pipe Theft (L)', fill: BLUE },
  // MORL's own figure, typed in with Edit; renamed from Return Pipe Theft (operator, 21 Dec 2026)
  { head: 'Confirmed Return Pipe Theft', fill: BLUE },
  { head: 'Total Distance Covered', fill: BLUE },
  { head: 'Initial Level', fill: BLUE },
  { head: 'Amount Filled (Probe reading)', pdfHead: 'Filled (probe)', fill: BLUE },
  { head: 'Amount Filled (Actual Fill)', pdfHead: 'Filled (actual)', fill: BLUE },
  { head: 'Variance', fill: BLUE },
  { head: 'Final Level', fill: BLUE },
  { head: 'Amnt Consumed (With Thefts)', fill: ORANGE },
  { head: 'Consumption Rate (With Thefts)', fill: ORANGE },
  { head: 'Amnt Consumed (Minus Thefts)', fill: GREEN },
  { head: 'Consumption Rate (Minus Thefts)', fill: GREEN },
  // Against the unit's target (operator, 2026-11-25): what it should have used, whether it used clearly
  // more ("Above expected", red), and the litres over as possible theft (red)
  { head: 'Expected Consumption (L)', fill: BLUE },
  { head: 'Expected', fill: BLUE },
  // The probe's status, not a formality (operator, 2026-11-25)
  { head: 'Comment', fill: null },
];
export const MORL_FCR_HEADS = MORL_FCR_COLUMNS.map((c) => c.head);
export const MORL_FCR_HEAD_FILLS = MORL_FCR_COLUMNS.map((c) => c.fill);
/** The column the colour scale runs down. */
export const RATE_COL = 15;
/** The expected litres at the target. */
export const EXPECTED_L_COL = 16;
/** The column that says Within or Above expected. */
export const EXPECT_COL = 17;
/** The litres used over the expected, where Above expected. */
export const THEFT_COL = 4;
/** The probe's status. */
export const COMMENT_COL = 18;

const num = (n) => (n == null || !Number.isFinite(Number(n)) ? null : Number(n));
const r2 = (n) => Math.round(n * 100) / 100;
/** 57.57, 125, 0: as their sheet writes figures. */
export const fig = (n) => (num(n) == null ? '' : String(r2(num(n))));
const oneDecimal = (n) => (num(n) == null ? '—' : Number(n).toFixed(1));
const signedOneDecimal = (n) => (num(n) == null ? '—' : `${Number(n) >= 0 ? '+' : ''}${Number(n).toFixed(1)}`);

/**
 * Each row with their figures; best rate (minus thefts) first, those without one last.
 *
 * ## What the two pairs mean, since 11 Dec 2026
 *
 * The pairs used to be built around ACTUAL theft — the siphons the platform
 * adjudicated — and `withL` added those litres back onto the ledger's
 * consumption, because the balance had already taken them out. On this fleet
 * that column is almost always 0, so both pairs printed the same number
 * (operator: "why are some columns have the same values throughout yet we
 * have some rows with thefts?" — the rows in question were flagged on
 * POSSIBLE theft, which never entered the arithmetic).
 *
 * So the pairs are now built around POSSIBLE theft, and the direction is the
 * other way round. Suspected litres are not a separate event the ledger
 * removed: they are litres the tank really lost, already sitting INSIDE
 * `consumedL`. So:
 *
 *   With Thefts   the ledger's consumption, untouched — the suspected litres
 *                 are in it
 *   Minus Thefts  that less the possible theft — what the unit would have
 *                 used had it burned only what its target explains
 *
 * "Minus" stays the smaller litres and so the better km/L, exactly as before,
 * which is what the green shading and the ordering assume.
 *
 * ## The one trap here
 *
 * Possible theft is DERIVED from consumption against the target, so it must
 * be worked out from the ledger figure and never from the figure it has
 * already been taken out of. Hence one pass: used → possible → minus. Feeding
 * `minusL` back in would move the answer every time it was recalculated.
 */
export function morlFcrRows(rows) {
  return (rows ?? []).map((r) => {
    const km = num(r.distanceKm);
    const rateOf = (l) => (l != null && l > 0 && km != null && km >= 1 ? km / l : null);
    const targetKmPerL = num(r.target?.kmPerL);
    // What the tank actually lost, as the ledger has it.
    const usedL = num(r.consumedL);
    const usedRate = num(r.kmPerL) ?? rateOf(usedL);
    const words = probeStatus({ note: r.note, usedRate, usedL, distanceKm: r.distanceKm, targetKmPerL });
    const { expectedL, expected, possibleTheftL } =
      expectedFigures({ words, usedL, distanceKm: r.distanceKm, targetKmPerL });
    // Never below zero: the suspected litres are a part of what was used.
    const minusL = usedL != null ? Math.max(0, usedL - (num(possibleTheftL) ?? 0)) : null;
    return {
      ...r,
      targetKmPerL,
      words,
      expectedL,
      expected,
      possibleTheftL,
      withL: usedL,
      withRate: usedRate,
      minusL,
      minusRate: rateOf(minusL),
    };
  })
    // Believed rates first, best first; a probe issue after them, then the rest (operator, 2026-11-25)
    .sort((a, b) => rankOf(a) - rankOf(b) || (b.minusRate ?? -Infinity) - (a.minusRate ?? -Infinity) || String(a.plate).localeCompare(String(b.plate)));
}

/**
 * Whether the probe can be believed (operator, 2026-11-25: "that should be the status of the probe,
 * if it's working or not"). The server's own reason first (No fuel probe, No fuel readings, Tank rose
 * without a recorded refill, Did not move). Then PROBE ISSUE where the rate cannot be real: above
 * TARGET_MULTIPLE times the unit's target, or above MAX_KM_PER_L without one, or moved and used none.
 * PROBE OK only where the figure stands. Pure.
 */
export function probeStatus({ note, usedRate, usedL, distanceKm, targetKmPerL }) {
  if (note) return note;
  const km = num(distanceKm) ?? 0;
  if (km >= 1 && usedL != null && usedL <= 0) return PROBE_ISSUE;
  if (usedRate == null) return '';
  const limit = targetKmPerL != null && targetKmPerL > 0 ? targetKmPerL * TARGET_MULTIPLE : MAX_KM_PER_L;
  return usedRate > limit ? PROBE_ISSUE : PROBE_OK;
}

/**
 * Against the unit's target (operator, 2026-11-25). Expected litres = distance / target. Above expected
 * where the litres the LEDGER says were used are over the expected by more than OVER_SHARE and by at
 * least OVER_MIN_L; then the litres over are the possible theft. Only where the probe is believed;
 * blank without a target or a distance. Pure.
 *
 * `usedL` is deliberately the ledger's consumption and not the Minus Thefts figure, which is itself
 * this answer taken away from it — reading that would chase its own tail.
 */
export function expectedFigures({ words, usedL, distanceKm, targetKmPerL }) {
  const km = num(distanceKm);
  const expectedL = targetKmPerL != null && targetKmPerL > 0 && km != null && km >= 1 ? km / targetKmPerL : null;
  if (expectedL == null || words !== PROBE_OK || usedL == null) return { expectedL, expected: '', possibleTheftL: null };
  const overL = usedL - expectedL;
  const above = overL > OVER_MIN_L && overL > expectedL * OVER_SHARE;
  return { expectedL, expected: above ? ABOVE : WITHIN, possibleTheftL: above ? overL : null };
}

/** A probe issue, ours or the server's with the tracker's reason ("PROBE ISSUE: Lost Contact with Tubes …"). */
export const isProbeIssue = (words) => String(words ?? '').startsWith(PROBE_ISSUE);
const rankOf = (r) => (r.words === PROBE_OK ? 0 : isProbeIssue(r.words) ? 1 : 2);

/** A row's nineteen cells, as MORL_FCR_HEADS. */
export function morlFcrCells(r) {
  const variance = signedOneDecimal(r.varianceL);
  return [
    r.plate ?? '',
    r.targetKmPerL != null ? fig(r.targetKmPerL) : (r.target?.words ?? ''),
    '',                                      // Missed fillings: MORL's figure
    oneDecimal(missingOnTrackL(r)).replace('—', ''),  // Missing: actual fill over the probe's, past the margin
    fig(r.possibleTheftL),
    '',                                      // Return pipe theft: MORL's figure
    fig(r.distanceKm), fig(r.startL), fig(r.filledL), oneDecimal(r.actualFilledL), variance, fig(r.endL),
    fig(r.withL), r.withRate != null ? r.withRate.toFixed(2) : '',
    fig(r.minusL), r.minusRate != null ? r.minusRate.toFixed(2) : '',
    fig(r.expectedL),
    r.expected,
    r.words,
  ];
}

const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const SCALE_TOP = [0x63, 0xbe, 0x7b];     // Excel's green
const SCALE_LOW = [0xff, 0xeb, 0x84];     // Excel's yellow
/** The colour scale over these rates: the best green, the worst yellow, between in step; null for no rate. */
export function rateScale(values) {
  const v = values.filter((x) => x != null && Number.isFinite(x));
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  return (x) => {
    if (x == null || !Number.isFinite(x) || !v.length) return null;
    const t = hi > lo ? (x - lo) / (hi - lo) : 1;
    return hex(SCALE_LOW.map((c, i) => c + (SCALE_TOP[i] - c) * t));
  };
}

/** The table as cells with their fills: their head row first, then the rows. */
export function morlFcrTable(rows) {
  const list = morlFcrRows(rows);
  // The scale runs over believed rates only: one stuck probe at 480 km/L would turn every other unit yellow
  const believed = (r) => r.words === PROBE_OK;
  const shade = rateScale(list.filter(believed).map((r) => r.minusRate));
  const body = list.map((r) => morlFcrCells(r).map((text, i) => ({
    text,
    ...(i === RATE_COL && believed(r) && shade(r.minusRate) ? { fill: shade(r.minusRate) } : {}),
    ...((i === EXPECT_COL || i === THEFT_COL) && r.expected === ABOVE ? { fill: ABOVE_FILL } : {}),
  })));
  return { list, body };
}

const OFFSET = 3 * 3_600_000;
const dmy = (day) => { const [y, m, d] = String(day).split('-'); return `${Number(d)}.${m}.${y}`; };
const dmyOf = (ms) => { const s = new Date(ms + OFFSET).toISOString(); return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`; };

/** Widths in mm on a landscape page (271 mm), their columns' proportions. */
const WIDTHS = [26, 13, 13, 22, 15, 12, 15, 13, 14, 13, 13, 12, 13, 16, 16, 18, 17, 17, 24];

/**
 * The PDF (POST reports/document.pdf). Its table heads cannot be coloured there, so their head row is
 * the table's first row, each cell filled as theirs.
 */
export function fcrMorlDoc(rows, { from, to, fleet, orgCode, now = Date.now() }) {
  const { list, body } = morlFcrTable(rows);
  const used = WIDTHS.reduce((a, x) => a + x, 0);
  const cols = WIDTHS.map((w, i) => ({ w: Math.round(((w * 271) / used) * 100) / 100, wrap: true, ...(i > 0 && i < COMMENT_COL && i !== EXPECT_COL ? { align: 'right' } : {}) }));
  const headRow = MORL_FCR_COLUMNS.map((c) => ({ text: c.pdfHead ?? c.head, bold: true, ...(c.fill ? { fill: c.fill } : {}) }));
  const range = `${dmy(from)} TO ${dmy(to)}`;
  return {
    title: 'FUEL CONSUMPTION RATE REPORT',
    docName: `Fuel Consumption Rate Report ${fleet}`,
    filename: `Fuel Consumption Rate Report ${fleet} ${from}${from !== to ? ` to ${to}` : ''}`,
    reportNo: reportNumber('FC', orgCode, now),
    date: dmyOf(now),
    meta: [['Fleet', fleet], [from !== to ? 'Days' : 'Day', from !== to ? `${from} – ${to}` : from], ['Vehicles', String(list.length)]]
      .map(([label, value]) => ({ label, value: String(value) })),
    blocks: [
      { kind: 'bar', title: range, aside: `${list.length} vehicle${list.length === 1 ? '' : 's'}` },
      list.length ? { kind: 'table', cols, head: [], size: 6.6, rows: [headRow, ...body] } : { kind: 'none', text: 'No units to report in this period.' },
      { kind: 'note', text: 'Missed Fillings and Confirmed Return Pipe Theft are MORL\'s own figures: type them in with Edit. Missing (Recorded by MORL, Missing on Track3) is the actual fill less the probe\'s, where it is more than 10 L; a figure typed in with Edit replaces it. Expected Consumption is the distance divided by the unit\'s target (km/L). Expected: Above expected (red) where the fuel used is more than 10% and at least 5 L over the expected, and the litres over are the Possible Return Pipe Theft (red). Amnt Consumed (With Thefts) is the fuel the tank lost, the possible theft included; Amnt Consumed (Minus Thefts) is that less the possible theft, which is what the unit would have used at its target. Consumption Rate is km per litre; shaded green (best) to yellow (lowest) among units whose probe reads true. Comment is the probe\'s status: PROBE ISSUE where the rate cannot be real (over twice the target, over 15 km/L without one, or moved and used none).' },
    ],
    footer: `${fleet} · Fuel Consumption Rate · ${range}`,
    landscape: true,
  };
}

/** For the CSV and the Excel file: their heads with their fills, the rows with the scale. */
export function morlFcrSheet(rows) {
  const { body } = morlFcrTable(rows);
  return { head: MORL_FCR_HEADS, headFills: MORL_FCR_HEAD_FILLS, body };
}
