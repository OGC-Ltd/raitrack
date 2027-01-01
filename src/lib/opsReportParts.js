/**
 * The Operations performance report's parts (lib/opsReportDoc): numbers, colours, the page's CSS,
 * cards, tables and plain SVG charts. A4 portrait, sized to read: body 10.5 pt, tables 9.4 pt,
 * notes 8.8 pt, card values 22 pt, chart text 9–9.5 pt with every chart drawn at the width it
 * prints (operator, 2 Dec 2026: "the text is quite small").
 *
 * The monthly report's colours (lib/monthlyReportDoc C, execReportDoc): navy for the figures, gold
 * for what needs attention, steel and light grey for the secondary parts, text in ink; its
 * adverse red and favourable green for planned hours run (operator, 2 Dec 2026: "color the values
 * in %"). Pure: strings out.
 */

import { esc } from './letterhead';
import { textWidth } from './calibriWidths';

export { esc, textWidth };

// ── Colours ─────────────────────────────────────────────────────────────────

export const INK = '#111111';
export const MUT = '#5f5f5f';
export const RULE = '#c8c8c8';
export const NAVY = '#1f3a56';
export const GOLD = '#c8963e';
export const STEEL = '#8fa9c2';
export const LIGHT = '#d9dde1';
export const TINT = '#c9d6e3';
/** Between STEEL and NAVY: the third part of a card's bar, apart from both on the navy card. */
export const SLATE = '#4d6680';
/** A warm red for the small part of a card's bar that needs looking at (fuel with no request). */
export const CORAL = '#e07a5f';
export const FAV = '#1e6b3a';
export const ADV = '#a33030';
/** The gold darkened for text: 5.2:1 on white, 4.7:1 on a total row (#c8963e is 2.7:1). */
export const GOLD_TEXT = '#8f6420';
const GRID = '#ececec';
const SOFT = '#f1f2f3';
export const FONT = 'Carlito, Calibri, Arial, sans-serif';
/** The page body is 184 mm wide (210 − 2 × 13): 695 CSS px. Charts are drawn at that size so their type is true to size. */
export const FULL_W = 695;
/** One of two columns 7 mm apart. */
export const HALF_W = 334;
/** The landscape page body: 271 mm wide (297 − 2 × 13), 1024 CSS px. */
export const FULL_W_LANDSCAPE = 1024;

/**
 * Planned hours run is coloured the same way wherever it appears, on the value as printed: under
 * half red (the monthly report's adverse), 50–74% gold (needs attention), 75% or more green (its
 * favourable). [lowest whole %, class, fill for charts, text colour, legend words]
 */
export const RUN_BANDS = [[75, 'fav', FAV, FAV, '75% or more'], [50, 'att', GOLD, GOLD_TEXT, '50–74%'], [0, 'adv', ADV, ADV, 'under 50%']];

// ── Numbers ─────────────────────────────────────────────────────────────────

const group3 = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/**
 * `x` to `dp` decimals, rounded on the value as stored, an exact tie to the even digit: 17,666.5 L
 * is 17,666 and 18.5% is 18%, as the approved November build printed them (toFixed would round
 * them up).
 */
export function toFixedEven(x, dp = 0) {
  const v = Number(x);
  const s = v.toFixed(dp);
  const exact = Math.abs(v).toFixed(dp + 25);
  const dot = exact.indexOf('.');
  if (!/^50*$/.test(exact.slice(dot + 1 + dp))) return s;
  const kept = exact.slice(0, dot + 1 + dp).replace(/\.$/, '');
  return Number(kept.slice(-1)) % 2 === 0 ? `${v < 0 && Number(kept) !== 0 ? '-' : ''}${kept}` : s;
}
/** A number as text with `dp` decimals and thousands commas. */
function fixed(x, dp) {
  const s = toFixedEven(x, dp);
  const neg = s.startsWith('-') && Number(s) !== 0;
  const [int, frac] = s.replace('-', '').split('.');
  return `${neg ? '-' : ''}${group3(int)}${frac ? `.${frac}` : ''}`;
}
export const n0 = (x) => (x == null || !Number.isFinite(Number(x)) ? '–' : fixed(x, 0));
export const n1 = (x) => (x == null || !Number.isFinite(Number(x)) ? '–' : fixed(x, 1));
/**
 * Whole numbers for a table's rows (or any parts) that add up to the whole number its total prints (user, 3 Dec 2026:
 * "not adding up to 88589"): each row is rounded down, then the units still to give go one each to the rows
 * with the largest remainders. A row of nothing gets none.
 */
export function footed(values, total) {
  const out = values.map((v) => Math.floor(v + 1e-6));
  let left = total - out.reduce((t, x) => t + x, 0);
  const order = values.map((_, i) => i).filter((i) => values[i] > 0).sort((a, b) => (values[b] - out[b]) - (values[a] - out[a]));
  for (const i of order) { if (left <= 0) break; out[i] += 1; left -= 1; }
  // only float noise gets here: it goes on the largest row
  if (left !== 0 && out.length) out[out.indexOf(Math.max(...out))] += left;
  return out;
}
/** A share as a whole per cent (the figure the run bands colour). */
export const pctNum = (x) => Number(toFixedEven(Number(x) * 100, 0));
export function pct(x, { signed = false, dp = 0 } = {}) {
  if (x == null || !Number.isFinite(Number(x))) return '–';
  const v = Number(x) * 100;
  const s = toFixedEven(Math.abs(v), dp);
  const neg = v < 0 && Number(s) !== 0;
  return `${neg ? '−' : signed ? '+' : ''}${s}%`;
}
/** 88,588.9 L → 88.6K L */
export const kL = (x) => (x == null ? '–' : Math.abs(x) >= 1000 ? `${fixed(x / 1000, 1)}K L` : `${fixed(x, 0)} L`);

/** The band of a share (0–1) of planned hours run: [class, chart fill, text colour]. */
export function runBand(x) {
  const v = pctNum(x);
  const b = RUN_BANDS.find(([lo]) => v >= lo) ?? RUN_BANDS[RUN_BANDS.length - 1];
  return [b[1], b[2], b[3]];
}
/** A share of planned hours run, bold and in its band's colour. */
export const runPct = (x) => (x == null ? '–' : `<b class="pc ${runBand(x)[0]}">${pct(x)}</b>`);
/** Legend entries for the run bands, worst first: dots for a dot chart, squares (kind null) for bars. */
export const runKey = (what = 'Planned hours run', kind = 'dot') => [...RUN_BANDS].reverse()
  .map(([, , fill, , label], i) => [(i === 0 ? `${what}: ` : '') + label, fill, kind]);

/** A name as entered, each word capitalised: "Elia hangaiko" → "Elia Hangaiko", "MUSSA JARED" → "Mussa Jared". */
export const proper = (name) => String(name ?? '').split(/\s+/).filter(Boolean)
  .map((w) => (w === w.toLowerCase() || w === w.toUpperCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
  .join(' ');

/** "2026-11-15" → "15 Nov" */
export const dm = (d) => (d ? `${Number(d.slice(8, 10))} ${new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}` : '–');
/** "2026-11-14", "2026-11-30" → "14–30 Nov"; across months "28 Oct–3 Nov". */
export const drange = (a, b) => (!a || !b ? '–' : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8, 10))}–${dm(b)}` : `${dm(a)}–${dm(b)}`);
/** "a", "a and b", "a, b and c" */
export const andList = (xs) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// ── Icons: Tabler's line style, as in the monthly report ──────────────────────

const ICONS = {
  shield: '<path d="M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3"/><path d="M12 11v2"/><path d="M12 17v.01"/>',
  drop: '<path d="M7.502 19.423c2.602 2.105 6.395 2.105 8.996 0c2.602 -2.105 3.262 -5.708 1.566 -8.546l-4.89 -7.26c-.42 -.625 -1.287 -.803 -1.936 -.397a1.376 1.376 0 0 0 -.41 .397l-4.893 7.26c-1.695 2.838 -1.035 6.441 1.567 8.546z"/>',
  gauge: '<path d="M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/><path d="M13.41 10.59l2.59 -2.59"/><path d="M7 12a5 5 0 0 1 5 -5"/>',
  clock: '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0"/><path d="M12 7v5l3 3"/>',
  pump: '<path d="M14 11h1a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0v-7l-3 -3"/><path d="M4 20v-14a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v14"/><path d="M3 20l12 0"/><path d="M18 7v1a1 1 0 0 0 1 1h1"/><path d="M4 11l10 0"/>',
  warning: '<path d="M12 9v4"/><path d="M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z"/><path d="M12 16h.01"/>',
  nosignal: '<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M5 13a10 10 0 0 1 5.17 -2.69"/><path d="M19 13a10 10 0 0 0 -2.007 -1.523"/><path d="M12 20h.01"/>',
  bell: '<path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6"/><path d="M9 17v1a3 3 0 0 0 6 0v-1"/>',
  sitemap: '<path d="M3 17a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2z"/><path d="M15 17a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2z"/>'
    + '<path d="M9 5a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v2a2 2 0 0 1 -2 2h-2a2 2 0 0 1 -2 -2z"/><path d="M6 15v-1a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v1"/><path d="M12 9l0 3"/>',
  tractor: '<path d="M3 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M7 15l0 .01"/><path d="M17 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M10.5 17l6.5 0"/>'
    + '<path d="M20 15.2v-4.2a1 1 0 0 0 -1 -1h-6l-2 -5h-6v6.5"/><path d="M18 5h-1a1 1 0 0 0 -1 1v4"/>',
  // The weighbridge's tonnage and the fleet's distance, for the executive summary's cards
  scale: '<path d="M7 20l10 0"/><path d="M12 3l0 17"/><path d="M9 3l6 0"/><path d="M6 9l-3 7h6z"/><path d="M18 9l-3 7h6z"/><path d="M6 9l12 0"/>',
  road: '<path d="M4 19l4 -14"/><path d="M20 19l-4 -14"/><path d="M12 5l0 2"/><path d="M12 11l0 2"/><path d="M12 17l0 2"/>',
  users: '<path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'
    + '<path d="M21 21v-2a4 4 0 0 0 -3 -3.85"/>',
};

export const icon = (name, size = 16, colour = 'currentColor') =>
  `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`;

// ── The page's CSS ────────────────────────────────────────────────────────────

export const CSS = `
@page { size: A4 portrait; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
html, body { background: #fff; color: ${INK}; font-family: Carlito, Calibri, "Segoe UI", Arial, sans-serif; font-size: 10.5pt; line-height: 1.38;
  font-variant-numeric: tabular-nums; -webkit-print-color-adjust: exact; print-color-adjust: exact }
@media screen { html { background: #8a8f96 } body { padding: 18px 0 } .page { margin: 0 auto 18px; box-shadow: 0 2px 18px rgba(0,0,0,.35) } }
.page { width: 210mm; height: 297mm; display: flex; flex-direction: column; overflow: hidden; background: #fff; position: relative; break-after: page }
.lh { background: #212121; height: 16mm; display: flex; align-items: center; justify-content: space-between; padding: 0 12mm; flex: none; border-bottom: 1.1mm solid #b5b5b5 }
.lh .rai { height: 12mm } .lh .ogc { height: 6.6mm; opacity: .85 }
.lh .sec { color: #e8e8e8; font-family: Lora, Georgia, serif; font-size: 10pt; letter-spacing: .08em; text-transform: uppercase; flex: 1; text-align: right; padding-right: 7mm }
.body { padding: 6mm 13mm 0; flex: 1; min-height: 0; overflow: hidden }
.foot { display: flex; justify-content: space-between; gap: 6mm; color: ${MUT}; font-size: 8pt; padding: 2.2mm 13mm 4mm; border-top: .6pt solid ${RULE}; flex: none }
.blk { display: flow-root } .blk + .blk { margin-top: 5mm }
#flow { position: absolute; left: -10000px; top: 0; width: 184mm }
#flow .src { display: flow-root; width: 184mm; background: #fff }
.kick { font-size: 8.8pt; letter-spacing: .14em; text-transform: uppercase; color: ${MUT}; font-weight: 700; margin-bottom: 1.2mm }
h1 { font-family: Lora, Georgia, serif; font-weight: 400; font-size: 21pt; line-height: 1.16; margin-bottom: 1.8mm }
.lede { font-size: 11.5pt; color: #262626; line-height: 1.42 }
h2 { font-family: Lora, Georgia, serif; font-weight: 400; font-size: 14pt; line-height: 1.25; border-bottom: .7pt solid ${INK}; padding-bottom: 1mm; margin: 0 0 2mm;
  display: flex; align-items: center; gap: 2mm }
h2 .ic { flex: none }
h2 .contd { font-family: Carlito, Calibri, Arial, sans-serif; font-size: 10pt; color: ${MUT}; font-style: italic; margin-left: 2.5mm }
h3 { font-size: 10.5pt; font-weight: 700; margin: 0 0 1.4mm }
.sub { font-size: 9.2pt; color: ${MUT}; margin: 0 0 2.4mm; line-height: 1.38 }
.cards { display: grid; grid-template-columns: repeat(var(--n, 4), 1fr); gap: 3mm }
.card { background: ${NAVY}; color: #fff; border-radius: 1.2mm; padding: 2.7mm 3.4mm 2.8mm; position: relative; min-height: 30mm }
.card-ic { position: absolute; right: 2.8mm; top: 2.8mm; width: 8.6mm; height: 8.6mm; border-radius: 50%; background: rgba(255,255,255,.14);
  display: flex; align-items: center; justify-content: center }
.card-l { font-size: 8pt; letter-spacing: .08em; text-transform: uppercase; font-weight: 700; opacity: .9; padding-right: 10mm; line-height: 1.25; min-height: 7mm }
.card-v { font-family: Lora, Georgia, serif; font-size: 22pt; line-height: 1.1; margin: 1.1mm 0 .9mm; white-space: nowrap }
.card-v small { font-size: 11pt; opacity: .9 }
.card-s { font-size: 9pt; opacity: .92; line-height: 1.27 }
.card-w { grid-column: span 2 }
.card-bar { display: flex; height: 6mm; border-radius: .8mm; overflow: hidden; margin: 3.2mm 0 1.6mm; background: rgba(255,255,255,.14) }
.card-bar div { height: 100% }
.card-bar { position: relative }
.card-bar span { position: absolute; top: 0; height: 100%; display: flex; align-items: center; justify-content: center; font-size: 7.6pt; font-weight: 700; white-space: nowrap }
.card-mini { display: flex; height: 2.2mm; border-radius: 1.1mm; overflow: hidden; margin: 1.4mm 0 1.6mm; background: rgba(255,255,255,.14) }
.card-mini div { height: 100% }
/* planned and actual output (user, 1 Jan 2027): six cards, and bars inside tables */
.cards.out .card { min-height: 25mm } .cards.out .card-l { min-height: 0; padding-right: 0 } .cards.out .card-v { font-size: 19pt }
.cards.out.six .card-v { font-size: 16pt } .cards.out.six .card-v small { font-size: 9pt }
.obar { background: ${LIGHT}; height: 2.4mm; border-radius: .5mm; overflow: hidden; margin-top: 1.1mm } .obar div { height: 100% }
.oseg { display: flex; height: 4.6mm; border-radius: .5mm; overflow: hidden }
.oseg div { display: flex; align-items: center; justify-content: center; font-size: 8.6pt; font-weight: 700 }
.nw { white-space: nowrap }
.nil { display: grid; grid-template-columns: repeat(var(--n, 3), 1fr); gap: 0 7mm; font-size: 9.4pt }
.nil div { display: flex; justify-content: space-between; border-bottom: .4pt solid #e2e2e2; padding: 1mm 0 }
.card-key { display: flex; flex-wrap: wrap; gap: 1mm 4.5mm; font-size: 8.6pt; margin-bottom: 1.4mm }
.card-key i { display: inline-block; width: 2.6mm; height: 2.6mm; margin-right: 1.3mm; vertical-align: -.25mm }
.card-cmp { display: grid; grid-template-columns: auto 1fr; gap: 1.2mm 3.5mm; align-items: center; font-size: 9pt; margin: 1.8mm 0 1.6mm }
.card-cmp div { height: 4.2mm; border-radius: .6mm }
.s1-grid { display: grid; grid-template-columns: 1.55fr 1fr; gap: 6mm; align-items: start }
.notes { background: ${SOFT}; border-left: 1.3mm solid ${GOLD}; padding: 3.2mm 4.2mm; font-size: 9.6pt; line-height: 1.45 }
.notes b.h { display: block; font-size: 9pt; letter-spacing: .1em; text-transform: uppercase; color: ${NAVY}; margin-bottom: 2mm }
.notes p { margin: 0 0 2.4mm }
.notes p:last-child { margin-bottom: 0 }
.bd-total { font-size: 10.5pt; margin: 1mm 0 1.6mm }
.bd-total b { font-size: 14pt }
.bd-bar { display: flex; height: 8.5mm; border-radius: .8mm; overflow: hidden }
.bd-bar span { display: flex; align-items: center; justify-content: center; color: #fff; font-size: 8pt; font-weight: 700; white-space: nowrap; overflow: hidden }
.bd-brace { display: flex; gap: 1mm; font-size: 8.4pt; color: ${MUT}; margin: 1.2mm 0 3.5mm }
.bd-brace div { border-top: .6mm solid ${NAVY}; padding-top: .8mm; text-align: center }
.bd-brace div.n { border-color: ${LIGHT} }
table.bd { width: 100%; border-collapse: collapse; font-size: 9.6pt; margin-bottom: 3.5mm }
table.bd th { text-align: left; font-size: 8.6pt; color: ${MUT}; border-bottom: .8pt solid ${INK}; padding: 1mm 1.2mm }
table.bd td { padding: 1.3mm 1.2mm; border-bottom: .3pt solid ${LIGHT} }
table.bd .r { text-align: right }
table.bd tr.g td { font-weight: 700; background: ${SOFT} }
table.bd tr.all td { font-weight: 700; border-top: .8pt solid ${INK}; border-bottom: none }
table.bd td.i { padding-left: 6mm }
.bd-cols { display: flex; gap: 6mm; align-items: flex-start }
.bd-cols > .l { flex: 0 0 52% } .bd-cols > .r { flex: 1; min-width: 0 }
.bd-cols .notes { font-size: 8.8pt }
.bd-key { font-size: 8pt; color: ${INK}; margin-bottom: 1.5mm }
.bd-key span { margin-right: 4mm } .bd-key i { display: inline-block; width: 5mm; border-top: .6mm solid; vertical-align: middle; margin-right: 1.5mm } .bd-key i.d { border-top-style: dashed }
.bd-ch { margin-bottom: 3mm } .bd-ch .t { font-size: 9pt; font-weight: 700; color: ${INK}; margin-bottom: .5mm }
table.bd td.i i { display: inline-block; width: 2.6mm; height: 2.6mm; border-radius: .4mm; margin-right: 1.8mm; vertical-align: -.3mm }
table.t { width: 100%; border-collapse: collapse; font-size: 9.4pt; line-height: 1.3 }
table.t th { text-align: left; font-weight: 700; font-size: 8.6pt; color: ${MUT}; border-bottom: .8pt solid ${INK}; padding: 1mm 1.2mm 1mm 0; vertical-align: bottom; line-height: 1.22;
  white-space: nowrap }
table.t tr.over th { border-bottom: 0; padding-bottom: .4mm }
/* each label's rule stops short of the next, so the groups read apart (user, 30 Dec 2026: "a straight line defies its purpose") */
table.t tr.over th.c { text-align: center }
table.t tr.over th.c span { display: block; border-bottom: .6pt solid ${MUT}; margin: 0 2.5mm; padding-bottom: .6mm }
/* two blocks of columns that answer different questions, each under its own bar (user, 31 Dec 2026: "so that they dont conflict") */
table.t tr.band th { border: 0; padding: 1.1mm 1mm; text-align: center; color: #fff; line-height: 1.25 }
table.t tr.band th small { display: block; font-weight: 400; font-size: 7.8pt }
table.t tr.band th.gap { border-left: 2mm solid #fff }
table.t tr.band th.b0 { background: #fff; padding: 0 } table.t tr.band th.b1 { background: #5b7f99 } table.t tr.band th.b2 { background: #4a4a4a }
table.t th.sh, table.t td.sh, table.t tr.all td.sh { background: #eef3f7 }
table.t.banded td:first-child { white-space: nowrap }
table.t th.gap, table.t td.gap { border-left: 2mm solid #fff }
table.t td { padding: 1.15mm 1.2mm 1.15mm 0; border-bottom: .4pt solid #e2e2e2; vertical-align: top }
table.t td + td, table.t th + th { padding-left: 1.8mm }
table.t.dense td + td, table.t.dense th + th { padding-left: 1.2mm }
table.t .r { text-align: right } table.t .c { text-align: center }
table.t tr.all td { font-weight: 700; border-top: .8pt solid ${INK}; border-bottom: 0; background: ${SOFT} }
table.t tr.grp td { font-weight: 700; font-size: 8.4pt; letter-spacing: .08em; text-transform: uppercase; background: ${SOFT}; color: ${NAVY} }
.pc.fav { color: ${FAV} } .pc.att { color: ${GOLD_TEXT} } .pc.adv { color: ${ADV} }
.tag { display: inline-block; background: ${ADV}; color: #fff; font-size: 7.6pt; font-weight: 700; padding: .15mm 1.1mm; border-radius: .6mm; letter-spacing: .03em; vertical-align: .2mm }
.box { background: ${SOFT}; border-left: 1.3mm solid ${NAVY}; padding: 2.8mm 3.8mm; font-size: 10pt; line-height: 1.42 }
.box.alert { border-left-color: ${GOLD} }
.box b.h { display: block; font-size: 10.5pt; margin-bottom: .8mm; color: ${NAVY} }
.note { font-size: 8.8pt; color: ${MUT}; margin-top: 1.6mm; line-height: 1.38 }
.note.mid { text-align: center }
.note.pt-says { font-size: 9.4pt; color: ${INK}; margin-top: 2mm }
ul.says { list-style: none; margin: 0 } ul.says li { position: relative; padding-left: 4.4mm; margin-bottom: 1.4mm; font-size: 10.5pt; line-height: 1.42 }
ul.says li:last-child { margin-bottom: 0 }
ul.says li:before { content: ''; position: absolute; left: .4mm; top: 1.75mm; width: 1.7mm; height: 1.7mm; background: ${NAVY} }
ol.dec { padding-left: 5mm } ol.dec li { margin-bottom: 1.1mm } ol.dec li:last-child { margin-bottom: 0 }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 7mm }
.legend { display: flex; flex-wrap: wrap; gap: 1mm 5mm; font-size: 9pt; color: #333; margin: 0 0 1.6mm }
.legend.stack { flex-direction: column; gap: 1.2mm; margin: 2.4mm 0 0 }
.legend i { display: inline-block; width: 3.2mm; height: 3.2mm; margin-right: 1.4mm; vertical-align: -.45mm; border-radius: .4mm }
.legend i.line { height: 0; border-top: .7mm solid; border-radius: 0; vertical-align: .8mm; width: 5mm }
.legend i.dash { height: 0; border-top: .7mm dashed; border-radius: 0; vertical-align: .8mm; width: 5mm; background: none !important }
.legend i.dot { border-radius: 50% }
.legend i.bar { width: 6mm; height: 2mm; border-radius: 1mm; vertical-align: .1mm }
.cover-top { background: #212121; color: #fff; flex: 1; padding: 16mm 16mm 0; position: relative }
.cover-top .rai { height: 21mm; position: absolute; right: 16mm; top: 14mm }
.cover-top .k { font-size: 9.2pt; letter-spacing: .14em; text-transform: uppercase; color: #bdbdbd; font-weight: 700 }
.cover-top h1 { font-size: 32pt; color: #fff; margin: 70mm 0 4.5mm; line-height: 1.12 }
.cover-top .org { font-family: Lora, Georgia, serif; font-size: 16pt; color: #e6e6e6 }
.cover-top .per { font-size: 12pt; margin-top: 4mm; color: #fff; font-weight: 700 }
.cover-top .gen { font-size: 9.2pt; margin-top: 1.2mm; color: #bdbdbd }
.cover-rule { height: 1.2mm; width: 60mm; background: #b5b5b5; margin: 0 16mm 6mm; flex: none }
/* the cover is dark to every edge, its footer too (user, 28 Dec 2026) */
.page.cover { background: #212121 }
.page.cover .foot { color: #bdbdbd; border-top-color: rgba(255,255,255,.22) }
.cover-map { margin-top: 6.5mm }
.cm-h { display: flex; justify-content: space-between; align-items: baseline; gap: 4mm; margin-bottom: 1.8mm }
.cm-h b { letter-spacing: .1em; text-transform: uppercase; font-size: 8.6pt; color: ${NAVY} }
.cm-h span { font-size: 9pt; color: ${MUT} }
/* the Scope line at the foot of the executive summary: a page with a pinned block lays out as a column */
.body.pinned { display: flex; flex-direction: column }
.body.pinned > .blk.pin { margin-top: auto }
.scope-line { font-size: 10.5pt; color: ${INK}; line-height: 1.42; margin: 0 }
.cm-empty { font-size: 10pt; color: ${MUT}; margin: 1mm 0 0 }
.muted { color: ${MUT} }
.none { color: ${MUT}; font-style: italic }
`;

/**
 * A4 landscape (operator, 28 Dec 2026: an option to have the report in landscape): the same blocks on
 * pages 297 × 210 mm, drawn to the wider body; the cover is the title alone, as in portrait. Laid
 * over CSS.
 */
export const LANDSCAPE_CSS = `
@page { size: A4 landscape; margin: 0 }
.page { width: 297mm; height: 210mm }
#flow, #flow .src { width: 271mm }
.cover-top { padding-top: 12mm }
.cover-top .rai { top: 11mm; height: 18mm }
.cover-top h1 { margin: 52mm 0 4mm }
`;

// ── Cards and tables ──────────────────────────────────────────────────────────

/** A card as in the monthly report: navy, white text, a line icon in a faint circle. */
export const card = (label, value, sub, ic = null) =>
  `<div class="card">${ic ? `<div class="card-ic">${icon(ic, 17, '#fff')}</div>` : ''}<div class="card-l">${esc(label)}</div><div class="card-v">${value}</div><div class="card-s">${sub}</div></div>`;

/**
 * A card two columns wide whose bar splits a whole into parts that add up to it, each named with its figure under
 * the bar (user, 29 Dec 2026, Sample 2: "really liked how sample 2 uses the graphics to display the information").
 * `parts`: [name, value, its text, colour]; a part of 0 keeps its name but no width.
 */
// `zones`: words written on the bar, [text, first part, last part, colour], each centred over the parts it names; a zone
// under a fifth of the bar is too narrow for its words and has none (user, 29 Dec 2026: monitored and not monitored
// shifts on the planned hours bar)
export const barCard = (label, parts, sub, ic = null, zones = []) => {
  const total = parts.reduce((t, [, v]) => t + Math.max(v, 0), 0);
  const share = (i) => (total > 0 ? Math.max(parts[i][1], 0) / total : 0);
  const words = zones.map(([t, a, b, c]) => {
    let from = 0; for (let i = 0; i < a; i += 1) from += share(i);
    let w = 0; for (let i = a; i <= b; i += 1) w += share(i);
    return w >= 0.2 ? `<span style="left:${(from * 100).toFixed(2)}%;width:${(w * 100).toFixed(2)}%;color:${c}">${t}</span>` : '';
  }).join('');
  const segs = parts.filter(([, v]) => v > 0).map(([, v, , c]) => `<div style="width:${((v / total) * 100).toFixed(2)}%;background:${c}"></div>`).join('') + words;
  const key = parts.map(([n, , t, c]) => `<span><i style="background:${c}"></i>${esc(n)} ${t}</span>`).join('');
  return `<div class="card card-w">${ic ? `<div class="card-ic">${icon(ic, 17, '#fff')}</div>` : ''}<div class="card-l">${esc(label)}</div>`
    + `<div class="card-bar">${segs}</div><div class="card-key">${key}</div>${sub ? `<div class="card-s">${sub}</div>` : ''}</div>`;
};

/**
 * A wide card comparing amounts on one scale, a bar each with its words to its left (user, 29 Dec 2026: Section 1's
 * requested against issued). `rows`: [text, value, colour].
 */
export const compareCard = (label, rows, sub) => {
  const mx = Math.max(0, ...rows.map(([, v]) => v || 0));
  const bars = rows.map(([t, v, c]) => `<span>${t}</span><div style="width:${mx > 0 ? ((Math.max(v, 0) / mx) * 100).toFixed(2) : 0}%;background:${c}"></div>`).join('');
  return `<div class="card card-w"><div class="card-l">${esc(label)}</div><div class="card-cmp">${bars}</div>${sub ? `<div class="card-s">${sub}</div>` : ''}</div>`;
};

/**
 * A card of the usual size whose figure is split by a thin bar under it, each part named in the key (user, 29 Dec
 * 2026: the machines on approved plans as 122 with trackers and 97 without, not "122 of the 188 monitored units").
 * `parts`: [text, value, colour].
 */
export const splitCard = (label, value, parts, ic = null) => {
  const total = parts.reduce((t, [, v]) => t + Math.max(v, 0), 0);
  const segs = total > 0 ? parts.filter(([, v]) => v > 0).map(([, v, c]) => `<div style="width:${((v / total) * 100).toFixed(2)}%;background:${c}"></div>`).join('') : '';
  const key = parts.map(([t, , c]) => `<span><i style="background:${c}"></i>${t}</span>`).join('');
  return `<div class="card">${ic ? `<div class="card-ic">${icon(ic, 17, '#fff')}</div>` : ''}<div class="card-l">${esc(label)}</div><div class="card-v">${value}</div>`
    + `<div class="card-mini">${segs}</div><div class="card-key">${key}</div></div>`;
};

const plain = (c) => String(c ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const isBold = (s) => /<b[\s>]/.test(s) || s.includes('class="b');

/**
 * Column widths for a dense table (10 or more columns), as percentages: every title and every
 * figure gets its one-line width, and the first column, the row labels, takes the rest. Its labels
 * wrap only when the figures leave too little room (operator, 2 Dec 2026: a column title never
 * wraps or is cut). `even`: spare width is shared by every column alike, so short row labels leave no gap after them.
 */
export function fitWidths(head, rows, total = null, width = FULL_W, even = false) {
  const mm = 96 / 25.4;
  const n = head.length;
  const pad = [1.2 * mm, ...Array(n - 1).fill(2.4 * mm)];
  const need = head.map((h) => textWidth(plain(h), (8.6 * 96) / 72, true));
  const body = [...rows.filter((r) => Array.isArray(r)).map((r) => [r, false]), ...(total ? [[total, true]] : [])];
  for (const [r, all] of body) {
    r.slice(0, n).forEach((c, i) => {
      const s = String(c ?? '');
      const bold = all || isBold(s);
      const tag = /<span class="tag">(.*?)<\/span>/.exec(s);
      let w = textWidth(plain(s.replace(/<span class="tag">.*?<\/span>/g, '')), (9.4 * 96) / 72, bold);
      if (tag) w += textWidth(` ${plain(tag[1])}`, (7.6 * 96) / 72, true) + 2.2 * mm;
      need[i] = Math.max(need[i], w);
    });
  }
  const want = need.map((x, i) => x + pad[i] + 2);
  const rest = want.slice(1).reduce((s, x) => s + x, 0);
  const free = width - rest - want[0];
  let ws;
  if (free >= 0 && even) {
    ws = want.map((x) => x + free / n);
  } else if (free >= 0) {
    ws = [want[0] + free / 2, ...want.slice(1).map((x) => x + ((free / 2) * x) / rest)];
  } else {
    // The row labels wrap: their column still holds its title and each label's longest unbreakable
    // piece (words split at plain spaces only, so a &nbsp; keeps "Logistics 1" together)
    let least = textWidth(plain(head[0]), (8.6 * 96) / 72, true);
    for (const [r, all] of body) {
      const s = String(r[0] ?? '');
      const bold = all || isBold(s);
      for (const w of plain(s).split(' ')) least = Math.max(least, textWidth(w, (9.4 * 96) / 72, bold));
    }
    const first = Math.max(width - rest, least + pad[0] + 2);
    const cut = Math.min(first - (width - rest), 1.6 * (n - 1));
    ws = [first, ...want.slice(1).map((x) => x - cut / (n - 1))];
  }
  return ws.map((w) => `${((w / width) * 100).toFixed(2)}%`);
}

const cls = (a) => (a === 'r' ? 'r' : a === 'c' ? 'c' : '');

/**
 * A table: rows are arrays of cells (HTML), or { group } for a heading row; over, titles spanning columns above theirs. Column titles never
 * wrap (CSS nowrap); bands, coloured bars over blocks of columns, [title, words under it, columns, class], and marks, a class
 * for a column's every cell (sh: shaded, gap: a space before it). A table of 10 or more columns closes its column gaps so they still fit.
 */
export function table(head, rows, { total = null, align = null, widths = null, split = false, over = null, bands = null, marks = {} } = {}) {
  const cl = (...x) => x.filter(Boolean).join(' ');
  const al = align ?? ['l', ...Array(head.length - 1).fill('r')];
  const klass = `t${head.length >= 10 ? ' dense' : ''}${split ? ' split' : ''}${bands ? ' banded' : ''}`;
  const cols = widths ? `<colgroup>${widths.map((w) => `<col style="width:${w}">`).join('')}</colgroup>` : '';
  const th = head.map((h, i) => `<th class="${cl(cls(al[i]), marks[i])}">${h}</th>`).join('');
  const body = rows.map((r) => (!Array.isArray(r)
    ? `<tr class="grp"><td colspan="${head.length}">${esc(r.group)}</td></tr>`
    : `<tr>${r.map((c, i) => `<td class="${cl(cls(al[i]), marks[i])}">${c}</td>`).join('')}</tr>`)).join('');
  const all = total ? `<tr class="all">${total.map((c, i) => `<td class="${cl(al[i] === 'r' ? 'r' : '', marks[i])}">${c}</td>`).join('')}</tr>` : '';
  // over: a row of titles above the column titles, [title, columns spanned] each ('' for none)
  const band = bands ? `<tr class="band">${bands.map(([h, sub, n, k]) => `<th colspan="${n}" class="${k}">${h}${sub ? `<small>${sub}</small>` : ''}</th>`).join('')}</tr>` : '';
  let at = 0;
  const markAt = (n) => { const m = marks[at]; at += n; return m; };
  const top = over ? `<tr class="over">${over.map(([h, n]) => `<th colspan="${n}" class="${cl(h ? 'c' : '', markAt(n))}">${h ? `<span>${h}</span>` : ''}</th>`).join('')}</tr>` : '';
  return `<table class="${klass}">${cols}<thead>${band}${top}<tr>${th}</tr></thead><tbody>${body}${all}</tbody></table>`;
}

/** items: [name, colour] or [name, colour, 'line' | 'dash' | 'dot' | 'bar']. */
export function legend(items, { stack = false } = {}) {
  return `<div class="legend${stack ? ' stack' : ''}">${items.map(([name, colour, kind]) => (kind === 'line' || kind === 'dash'
    ? `<span><i class="${kind}" style="border-color:${colour}"></i>${esc(name)}</span>`
    : `<span><i${kind === 'dot' || kind === 'bar' ? ` class="${kind}"` : ''} style="background:${colour}"></i>${esc(name)}</span>`)).join('')}</div>`;
}

// ── Charts: one scale each, from zero; navy figures, gold for what needs attention ─────────

/** A round top a little over `mx`, and its ticks. */
function nice(mx) {
  if (!(mx > 0)) return [1, [0, 1]];
  const raw = mx / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const top = step * Math.ceil(mx / step - 1e-9);
  const ticks = [];
  for (let i = 0; i <= Math.round(top / step); i++) ticks.push(Number((step * i).toFixed(6)));
  return [top, ticks];
}

const g = (v) => String(Number(Number(v).toPrecision(12)));
const tickLabel = (v, unit = '') => (v >= 1000 ? `${g(v / 1000)}K` : g(v)) + unit;
const f1 = (x) => Number(x).toFixed(1);
const svg = (w, h, inner) => `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}" font-size="12.5" style="display:block">${inner}</svg>`;

/** cats: names; series: [{ name, values, fill }]; labels: text over each group. */
export function groupedBars(cats, series, { w = FULL_W, h = 250, unit = ' L', labels = null } = {}) {
  // A name wider than its group goes on two lines, split at the space nearest its middle (user, 28 Dec 2026: in
  // portrait "Roads" and "No department" ran into each other); 12.5 px text, about 6.9 px a character
  const gw0 = (w - 58 - 6) / Math.max(1, cats.length);
  const lines = cats.map((c) => {
    const t = String(c);
    if (t.length * 6.9 <= gw0 - 6 || !t.includes(' ')) return [t];
    const sp = [...t.matchAll(/ /g)].map((m) => m.index);
    const at = sp.reduce((b, i) => (Math.abs(i - t.length / 2) < Math.abs(b - t.length / 2) ? i : b), sp[0]);
    return [t.slice(0, at), t.slice(at + 1)];
  });
  const wrapped = lines.some((l) => l.length > 1);
  const left = 58; const right = 6; const top = 22; const bottom = wrapped ? 48 : 34;
  const pw = w - left - right; const ph = h - top - bottom;
  const mx = Math.max(0, ...series.flatMap((s) => s.values.map((v) => v || 0)));
  const [topv, ticks] = nice(mx);
  const u = unit.trim() ? ` ${unit.trim()}` : '';
  const out = [];
  for (const t of ticks) {
    const y = top + ph - (ph * t) / topv;
    out.push(`<line x1="${left}" x2="${w - right}" y1="${f1(y)}" y2="${f1(y)}" stroke="${t ? GRID : MUT}" stroke-width="${t ? 0.8 : 1}"/>`);
    out.push(`<text x="${left - 7}" y="${f1(y + 4)}" text-anchor="end" fill="${MUT}" font-size="12">${tickLabel(t, u)}</text>`);
  }
  const n = cats.length; const k = series.length;
  const gw = pw / Math.max(1, n);
  const bw = Math.min(19, (gw * 0.74) / k);
  cats.forEach((c, i) => {
    const gx = left + gw * i + (gw - bw * k) / 2;
    series.forEach((s, j) => {
      const v = s.values[i] || 0;
      const bh = (ph * v) / topv;
      out.push(`<rect x="${f1(gx + j * bw)}" y="${f1(top + ph - bh)}" width="${f1(bw - 1.6)}" height="${f1(bh)}" fill="${s.fill}"/>`);
    });
    if (labels?.[i]) {
      const v = Math.max(...series.map((s) => s.values[i] || 0));
      out.push(`<text x="${f1(gx + (bw * k - 1.6) / 2)}" y="${f1(top + ph - (ph * v) / topv - 6)}" text-anchor="middle" font-weight="700" fill="${INK}" font-size="12">${esc(labels[i])}</text>`);
    }
    lines[i].forEach((ln, j) => out.push(`<text x="${f1(left + gw * i + gw / 2)}" y="${h - bottom + 19 + 14 * j}" text-anchor="middle" fill="${INK}" font-size="12.5">${esc(ln)}</text>`));
  });
  return svg(w, h, out.join(''));
}

/**
 * Grouped bars lying down: a row a category, a thin bar a series, its label in a column at the right (user, 29 Dec
 * 2026: Section 1's used, requested and issued on requests by department). series: [{ name, values, fill }].
 */
/** Section 1's chart column, 1.55 of 2.55 of the body less the 6 mm gap: drawn to it, its type stays true to size. */
export const s1ChartW = (w) => Math.round(((w - 6 * (96 / 25.4)) * 1.55) / 2.55);

export function groupedHbars(cats, series, { w = FULL_W, labelW = 110, right = 52, bar = 5, labels = null } = {}) {
  const k = series.length;
  // 25 px a row of three: twelve departments in 300 px, so the chart and the cards share the section's first page,
  // landscape too
  const row = bar * k + 1.5 * (k - 1) + 7;
  const top = 2; const bodyH = row * cats.length;
  // no axis under it, as the approved design (user, 29 Dec 2026): the table on the next page gives every figure, and
  // the page keeps room for the cards and the chart together
  const h = top + bodyH + 4;
  const pw = w - labelW - right;
  const topv = Math.max(0, ...series.flatMap((s) => s.values.map((v) => v || 0))) || 1;
  const out = [`<line x1="${labelW}" x2="${labelW}" y1="${top}" y2="${top + bodyH}" stroke="${MUT}" stroke-width="1"/>`];
  cats.forEach((c, i) => {
    const y = top + row * i + 3.5;
    out.push(`<text x="${labelW - 8}" y="${f1(y + (row - 7) / 2 + 4.5)}" text-anchor="end" fill="${INK}" font-size="12.5">${esc(c)}</text>`);
    series.forEach((s, j) => {
      const v = s.values[i] || 0;
      if (v > 0) out.push(`<rect x="${labelW}" y="${f1(y + j * (bar + 1.5))}" width="${f1(Math.max((pw * v) / topv, 1))}" height="${bar}" fill="${s.fill}"/>`);
    });
    if (labels?.[i]) out.push(`<text x="${w - 4}" y="${f1(y + (row - 7) / 2 + 4.5)}" text-anchor="end" font-weight="700" fill="${INK}" font-size="12">${esc(labels[i])}</text>`);
  });
  return svg(w, h, out.join(''));
}

/** items: [{ label, value, note, alt, fill }]: the value as a bar, its note after it; alt draws it gold. */
export function hbars(items, { w = FULL_W, row = 26, labelW = 150, right = 190, unit = '', mx = null, fmt = null, ref = null, refLabel = null, fill = NAVY, altFill = GOLD } = {}) {
  const fmtV = fmt ?? ((v) => `${n0(v)}${unit}`);
  const top = 4;
  const bodyH = row * items.length;
  const h = top + bodyH + (refLabel ? 40 : 24);
  const pw = w - labelW - right;
  const [topv, ticks] = nice(mx ?? (Math.max(0, ...items.map((it) => it.value || 0)) || 1));
  const out = [];
  for (const t of ticks) {
    const x = labelW + (pw * t) / topv;
    out.push(`<line x1="${f1(x)}" x2="${f1(x)}" y1="${top}" y2="${top + bodyH}" stroke="${t ? GRID : MUT}" stroke-width="${t ? 0.8 : 1}"/>`);
    out.push(`<text x="${f1(x)}" y="${top + bodyH + 16}" text-anchor="middle" fill="${MUT}" font-size="11.5">${esc(fmtV(t))}</text>`);
  }
  if (ref != null) {
    const x = labelW + (pw * ref) / topv;
    out.push(`<line x1="${f1(x)}" x2="${f1(x)}" y1="${top - 2}" y2="${top + bodyH + 2}" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 3"/>`);
    if (refLabel) out.push(`<text x="${f1(x + 4)}" y="${top + bodyH + 34}" fill="${INK}" font-size="12" font-weight="700">${esc(refLabel)}</text>`);
  }
  items.forEach((it, i) => {
    const y = top + row * i;
    const bw = (pw * (it.value || 0)) / topv;
    const f = it.fill ?? (it.alt ? altFill : fill);
    out.push(`<text x="${labelW - 8}" y="${f1(y + row / 2 + 4.5)}" text-anchor="end" fill="${INK}" font-size="12.5">${esc(it.label)}</text>`);
    out.push(`<rect x="${labelW}" y="${f1(y + 4)}" width="${f1(Math.max(bw, 1))}" height="${f1(row - 8)}" fill="${f}"/>`);
    if (it.note) out.push(`<text x="${f1(labelW + bw + 6)}" y="${f1(y + row / 2 + 4.5)}" fill="${INK}" font-size="12" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(it.note)}</text>`);
  });
  return svg(w, h, out.join(''));
}

/**
 * Two shares (0–1) a row on one 0–100% scale, joined by a light bar: Section 4's chart, which the
 * operator calls the Gantt chart (2 Dec 2026). items: [{ label, a, b, aWord, bWord, bFill, bText }],
 * or [{ label, empty: text }] for a row with no figures. a is a steel dot, b a dot in bFill; each
 * is labelled on its outer side, the lower one on its left and the higher on its right.
 */
export function dumbbell(items, { w = FULL_W, row = 26, labelW = 96, right = 84, ref = null, refLabel = null } = {}) {
  const top = 6;
  const bodyH = row * items.length;
  const h = top + bodyH + (refLabel ? 40 : 24);
  const pw = w - labelW - right;
  const X = (v) => labelW + pw * v;
  const out = [];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const x = X(t);
    out.push(`<line x1="${f1(x)}" x2="${f1(x)}" y1="${top}" y2="${top + bodyH}" stroke="${t ? GRID : MUT}" stroke-width="${t ? 0.8 : 1}"/>`);
    out.push(`<text x="${f1(x)}" y="${top + bodyH + 16}" text-anchor="middle" fill="${MUT}" font-size="11.5">${g(t * 100)}%</text>`);
  }
  if (ref != null) {
    const x = X(ref);
    out.push(`<line x1="${f1(x)}" x2="${f1(x)}" y1="${top - 2}" y2="${top + bodyH + 2}" stroke="${INK}" stroke-width="1.2" stroke-dasharray="4 3"/>`);
    if (refLabel) out.push(`<text x="${f1(x + 4)}" y="${top + bodyH + 34}" fill="${INK}" font-size="12" font-weight="700">${esc(refLabel)}</text>`);
  }
  items.forEach((it, i) => {
    const cy = top + row * i + row / 2;
    out.push(`<text x="${labelW - 10}" y="${f1(cy + 4.5)}" text-anchor="end" fill="${INK}" font-size="12.5">${esc(it.label)}</text>`);
    if (it.empty) {
      // on a white backing, so the grid and the dashed line stop at the text
      out.push(`<rect x="${labelW + 5}" y="${f1(cy - 8)}" width="${f1(textWidth(it.empty, 12) + 6)}" height="16" fill="#fff"/>`);
      out.push(`<text x="${labelW + 8}" y="${f1(cy + 4.3)}" fill="${MUT}" font-size="12" font-style="italic">${esc(it.empty)}</text>`);
      return;
    }
    const dots = [[it.a, STEEL, MUT, false, it.aWord], [it.b, it.bFill, it.bText, true, it.bWord]];
    const [lo, hi] = [...dots].sort((p, q) => p[0] - q[0]);
    out.push(`<rect x="${f1(X(lo[0]))}" y="${f1(cy - 3.5)}" width="${f1(X(hi[0]) - X(lo[0]))}" height="7" rx="3.5" fill="${LIGHT}"/>`);
    for (const [v, fill] of dots) out.push(`<circle cx="${f1(X(v))}" cy="${f1(cy)}" r="6" fill="${fill}" stroke="#fff" stroke-width="1.6"/>`);
    for (const [[v, , colour, bold, word], side] of [[lo, -1], [hi, 1]]) {
      const txt = pct(v) + (word ? ` ${word}` : '');
      const tx = X(v) + side * 10;
      const tw = textWidth(txt, 12, bold);
      out.push(`<rect x="${f1((side < 0 ? tx - tw : tx) - 2)}" y="${f1(cy - 8)}" width="${f1(tw + 4)}" height="16" fill="#fff"/>`);
      out.push(`<text x="${f1(tx)}" y="${f1(cy + 4.3)}" text-anchor="${side < 0 ? 'end' : 'start'}" fill="${colour}" font-size="12"${bold ? ' font-weight="700"' : ''}>${esc(txt)}</text>`);
    }
  });
  return svg(w, h, out.join(''));
}

/**
 * series: [{ name, values, dash, width, stroke, end }]; fillBetween [i, j] shades between two series. A series' `end`
 * is printed beside its last point, in its colour (user, 29 Dec 2026: each line ends with its total), the labels
 * kept apart so none sits on another.
 */
export function linesChart(xlabels, series, { w = FULL_W, h = 210, unit = ' L', fillBetween = null, endLabel = null, xticksEvery = 7 } = {}) {
  const ends = series.filter((s) => s.end);
  const left = 62; const top = 22; const bottom = 28;
  const right = ends.length ? Math.ceil(Math.max(...ends.map((s) => textWidth(s.end, 12, true)))) + 16 : 30;
  const pw = w - left - right; const ph = h - top - bottom;
  const mx = Math.max(0, ...series.flatMap((s) => s.values.filter((v) => v != null)));
  const [topv, ticks] = nice(mx);
  const n = xlabels.length;
  const X = (i) => left + (n > 1 ? (pw * i) / (n - 1) : pw / 2);
  const Y = (v) => top + ph - (ph * v) / topv;
  const u = unit.trim() ? ` ${unit.trim()}` : '';
  const out = [];
  for (const t of ticks) {
    out.push(`<line x1="${left}" x2="${w - right}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" stroke="${t ? GRID : MUT}" stroke-width="${t ? 0.8 : 1}"/>`);
    out.push(`<text x="${left - 7}" y="${f1(Y(t) + 4)}" text-anchor="end" fill="${MUT}" font-size="12">${tickLabel(t, u)}</text>`);
  }
  if (fillBetween) {
    const [a, b] = fillBetween.map((i) => series[i].values);
    const pts = [...a.map((v, i) => `${f1(X(i))},${f1(Y(v))}`), ...b.map((v, i) => [i, v]).reverse().map(([i, v]) => `${f1(X(i))},${f1(Y(v))}`)];
    out.push(`<polygon points="${pts.join(' ')}" fill="${TINT}" fill-opacity=".55" stroke="none"/>`);
  }
  for (const s of series) {
    const pts = s.values.map((v, i) => (v == null ? null : `${f1(X(i))},${f1(Y(v))}`)).filter(Boolean).join(' ');
    out.push(`<polyline points="${pts}" fill="none" stroke="${s.stroke ?? NAVY}" stroke-width="${s.width ?? 2.4}" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`);
  }
  // A date label too close to the last one is left out, so the two never run together ("28 Dec29 Dec")
  const lastW = n ? textWidth(String(xlabels[n - 1]), 12) : 0;
  const clear = (i) => i === n - 1 || X(n - 1) - X(i) >= (textWidth(String(xlabels[i]), 12) + lastW) / 2 + 8;
  xlabels.forEach((lab, i) => {
    if ((i % xticksEvery === 0 || i === n - 1) && clear(i)) {
      out.push(`<line x1="${f1(X(i))}" x2="${f1(X(i))}" y1="${top + ph}" y2="${top + ph + 4}" stroke="${MUT}"/>`);
      out.push(`<text x="${f1(X(i))}" y="${top + ph + 18}" text-anchor="middle" fill="${INK}" font-size="12">${esc(lab)}</text>`);
    }
  });
  if (ends.length) {
    const at = ends.map((s) => {
      const vals = s.values.filter((v) => v != null);
      return { s, y: Y(vals.length ? vals[vals.length - 1] : 0) };
    }).sort((a, b) => a.y - b.y);
    // 14 px apart at least, top down, then pulled back up if the last went below the plot
    for (let i = 1; i < at.length; i++) at[i].y = Math.max(at[i].y, at[i - 1].y + 14);
    const over = at.length ? at[at.length - 1].y - (top + ph) : 0;
    if (over > 0) for (const a of at) a.y -= over;
    for (const { s, y } of at) {
      out.push(`<text x="${f1(X(n - 1) + 8)}" y="${f1(y + 4)}" fill="${s.endFill ?? s.stroke ?? NAVY}" font-size="12" font-weight="700">${esc(s.end)}</text>`);
    }
  }
  if (endLabel) {
    const [txt, v] = endLabel;
    out.push(`<text x="${f1(X(n - 1) - 4)}" y="${f1(Y(v) - 8)}" text-anchor="end" font-weight="700" fill="${INK}" font-size="12.5">${esc(txt)}</text>`);
  }
  return svg(w, h, out.join(''));
}
