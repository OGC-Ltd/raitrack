/**
 * Monthly report 2: the SAME month's figures as the Monthly report (lib/execReport builds them,
 * one `rep` object, from the same endpoints) laid out as the design the operator brought on
 * 3 December 2026 — A4 portrait, a page per theme, each page closing with what the figures mean.
 *
 * Why a second document and not a rewrite: the live Monthly report (lib/execReportDoc) is in use.
 * This one is read by the same screen (screens/MonthlyReport with variant="v2"), so the two can
 * never drift apart on data: change a figure in lib/execReport and both move.
 *
 * What the design asked for that the live document does not have:
 *   · an "Overview of the month" in sentences, and a "Key takeaway" closing every page
 *   · four strategic cards and a recommended-focus table with a priority on each row
 *   · a last page showing the month week by week
 * Every sentence here is built from the figures and carries a data-txt key, so the screen's Edit
 * can rewrite any of it before the PDF. Nothing is asserted that the figures do not carry: where
 * the design's own sample guessed a chart (its "~195" active vehicles, its repair backlog), this
 * counts the real thing or shows what we do have instead.
 *
 * Letterhead: ours, the one every other report uses (api/letterheadPdf gives the logos).
 *
 * Pure: figures in, HTML out.
 */

import { SENSOR_MAX } from './fuelProbeIssues';
import { esc, withoutPhones } from './letterhead';
import { reportNumber } from './reportLetterhead';
import { C, n0, n1, pct, icon } from './monthlyReportDoc';
import { timeWords } from './execReportDoc';
import { KES_PER_LITRE } from '../api/analytics';
import { whenLabel } from '../api/incidents';
import { weekDays } from './execReport';

/** The design's palette (3 December 2026 sample), on our letterhead. */
const P = {
  navy: '#0b2545', ink: '#1a2233', mut: '#6b7a90', soft: '#8895a7',
  line: '#dde4ee', wash: '#f8fafd', rule: '#eef1f6',
  teal: '#0d7a6f', red: '#c0392b', amber: '#f59e0b', track: '#eef2f6',
};
const dmy = (ms) => { if (!Number.isFinite(ms)) return '–'; const s = new Date(ms + 3 * 3_600_000).toISOString(); return `${s.slice(8, 10)}/${s.slice(5, 7)}`; };
const dayWords = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : 'Before the month');
const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
/** A number plate, never broken over two lines. */
const plate = (p) => `<span class="pl">${esc(p)}</span>`;
/**
 * Parts rounded so that they add up to the rounded total: whole numbers down, then the units still
 * missing to the largest remainders. Left as they round where the parts are not the whole of it.
 */
export function roundParts(values, total = values.reduce((t, v) => t + v, 0)) {
  const out = values.map(Math.floor);
  const short = Math.round(total) - out.reduce((t, v) => t + v, 0);
  if (short < 0 || short > values.length) return values.map(Math.round);
  [...values.keys()].sort((a, b) => (values[b] - out[b]) - (values[a] - out[a])).slice(0, short).forEach((i) => { out[i] += 1; });
  return out;
}
const visibleTheftCases = (fuel) => fuel.cases.filter((c) => !c.hidden);
/**
 * How many of a group's units did not work, counted only over the units that sent data — the
 * same footing as every share on these pages. Clamped: a corrected `worked` could otherwise
 * read as more units than reported.
 */
const seen = (g) => (g.reporting ?? g.units);
const workedShareOf = (g) => (seen(g) ? Math.min(1, g.worked / seen(g)) : null);
const notWorking = (g) => Math.max(0, seen(g) - g.worked);

/**
 * The page box. Portrait is the default; landscape is offered on the screen (operator,
 * 3 Dec 2026) and carries the same blocks on a wider, shorter page: the sentences run in two
 * columns, because a line 27 cm wide is hard to follow, and a row holds six cards rather than five.
 */
const CSS = (wide) => `
@page { size: A4 ${wide ? 'landscape' : 'portrait'}; margin: 0 }
* { box-sizing:border-box; margin:0; padding:0 }
html, body { background:#fff; color:${P.ink}; font-family:Carlito, Calibri, "Segoe UI", Arial, sans-serif; font-size:9.2pt; line-height:1.4; font-variant-numeric:tabular-nums; -webkit-print-color-adjust:exact; print-color-adjust:exact }
@media screen { html { background:#8a8f96 } body { padding:18px 0 } .page { margin:0 auto 18px; box-shadow:0 2px 18px rgba(0,0,0,.35) } }
.page { width:${wide ? '297mm' : '210mm'}; height:${wide ? '210mm' : '297mm'}; display:flex; flex-direction:column; overflow:hidden; background:#fff; position:relative }
.lh { background:#212121; height:16mm; display:flex; align-items:center; justify-content:space-between; padding:0 11mm; flex:none; border-bottom:1mm solid #b5b5b5 }
.lh .rai { height:11.5mm } .lh .ogc { height:7mm; opacity:.85 }
.lh .sec { color:#e8e8e8; font-family:Lora, Georgia, serif; font-size:10pt; letter-spacing:.08em; text-transform:uppercase }
.body { padding:6mm 11mm 0; flex:1; min-height:0; overflow:hidden; display:flex; flex-direction:column }
.kick { font-size:7pt; letter-spacing:.14em; text-transform:uppercase; color:${P.soft}; font-weight:700 }
h1 { font-size:24pt; font-weight:800; letter-spacing:-.4pt; color:${P.navy}; line-height:1.05 }
h1.sm { font-size:19pt; margin-bottom:4mm }
.meta { display:flex; gap:9mm; margin:1.6mm 0 4mm }
.meta div { font-size:7.6pt; color:${P.mut} } .meta strong { display:block; color:${P.navy}; font-size:9.6pt; font-weight:700; letter-spacing:.2pt }
.kpis { display:grid; grid-template-columns:repeat(var(--n,5), 1fr); gap:2.8mm; margin-bottom:4.5mm }
.kpi { border-radius:1.4mm; padding:3mm 3.2mm; background:${P.navy}; color:#fff; position:relative; min-height:21mm }
.kpi-ic { position:absolute; right:2.6mm; top:2.6mm; width:7.6mm; height:7.6mm; border-radius:50%; background:rgba(255,255,255,.13); display:flex; align-items:center; justify-content:center }
.kpi .lbl { font-size:6.9pt; letter-spacing:.08em; text-transform:uppercase; color:rgba(255,255,255,.82); font-weight:700; margin-bottom:1mm; padding-right:9mm }
.kpi .val { font-size:15pt; font-weight:800; color:#fff; white-space:nowrap }
.kpi .val span:not(.fig) { font-size:9pt; color:rgba(255,255,255,.7); font-weight:500 }
.kpi .sub { font-size:7.3pt; color:rgba(255,255,255,.78); margin-top:.8mm; line-height:1.3 }
.sec-title { font-size:11pt; font-weight:700; color:${P.navy}; border-bottom:.8pt solid ${P.navy}; padding-bottom:1.4mm; margin:5mm 0 3mm; display:flex; justify-content:space-between; align-items:flex-end }
.sec-title:first-child { margin-top:0 }
.sec-title small { font-weight:500; font-size:7.6pt; color:${P.soft} }
.narrative { font-size:9.4pt; line-height:1.65; color:#3a475c; margin-bottom:3mm }
.narrative b, .narrative .num { font-weight:800; color:${P.navy} }
.story-grid { display:grid; grid-template-columns:1fr; gap:3mm }
.story-card { min-width:0; break-inside:avoid; background:#F3F4F5; border:1.5px solid #C0C8CB; border-radius:2px; padding:2.8mm 3.2mm }
.story-card .hd { font-family:"Space Grotesk","Segoe UI",Arial,sans-serif; font-size:9pt; font-weight:600; color:#003441; margin-bottom:.8mm }
.story-card .bd { font-size:8.2pt; color:#40484B; line-height:1.4 }
.story-card .bd b, .story-card .bd .num { font-weight:700; color:#191C1D }
table { width:100%; border-collapse:collapse; font-size:8.6pt }
th { background:#f4f6f9; color:${P.navy}; text-align:left; padding:1.8mm 1.8mm; font-weight:700; font-size:7.3pt; text-transform:uppercase; letter-spacing:.3pt; border-bottom:.8pt solid ${P.line} }
td { padding:1.7mm 1.8mm; border-bottom:.4pt solid ${P.rule} }
tr:nth-child(even) td { background:#fafbfc }
tr.all td { font-weight:700; background:#f4f6f9 }
.day-band-table { margin-bottom:1mm }
.day-band-table th:first-child { width:48mm }
.group-day-table { font-size:6.2pt }
.group-day-table th:nth-child(1) { width:28mm }
.group-day-table th:nth-child(2) { width:38mm }
.group-day-table th:nth-child(4) { width:35mm }
.group-top-unit { color:${P.navy}; font-weight:700 }
.r { text-align:right }
.pl { white-space:nowrap }
.advisory th { background:${P.navy}; color:#fff; border-bottom:0 }
.advisory td { font-size:8.4pt; vertical-align:top; padding:2mm }
.tag { display:inline-block; padding:.7mm 1.8mm; border-radius:2mm; font-size:7.1pt; font-weight:700; text-transform:uppercase; letter-spacing:.3pt; white-space:nowrap }
.t-high { background:#fdf0ee; color:${P.red}; border:.4pt solid #f5b7b1 }
.t-med { background:#fef9e7; color:#b7950b; border:.4pt solid #f7dc6f }
.t-low { background:#e8f8f5; color:#117864; border:.4pt solid #a3e4d7 }
.chart { background:#fff; border:.5pt solid ${P.line}; border-radius:1.4mm; padding:3.2mm 3.6mm; margin-bottom:3.5mm }
.chart .ct { font-size:6.6pt; font-weight:700; color:${P.mut}; text-transform:uppercase; letter-spacing:.3pt; margin-bottom:2mm }
.row { display:flex; align-items:center; margin-bottom:2.2mm; font-size:8.4pt }
.row:last-child { margin-bottom:0 }
.row .lb { width:32mm; font-weight:500; color:${P.ink}; flex:none; overflow:hidden; white-space:nowrap }
.row .tr { flex:1; background:${P.track}; height:4.2mm; border-radius:.8mm; overflow:hidden }
.row .fl { height:100%; border-radius:.8mm }
.row .vl { width:21mm; text-align:right; font-weight:700; color:${P.navy}; flex:none }
.rings { display:flex; justify-content:space-around; align-items:flex-start; padding:0 }
.ring { text-align:center } .ring .rl { font-size:7.5pt; font-weight:700; color:${P.mut}; text-transform:uppercase; margin-top:1.4mm; line-height:1.35 }
.ring .rl span { font-weight:400; font-size:7.8pt; color:${P.soft}; text-transform:none }
.split { display:flex; height:7mm; border-radius:1.2mm; overflow:hidden; margin-bottom:1.6mm }
.split div { display:flex; align-items:center; justify-content:center; font-size:7.3pt; font-weight:700; color:#fff }
.keys { display:flex; flex-wrap:wrap; gap:1mm 4mm; font-size:7.5pt; color:${P.mut}; font-weight:600 }
.two { display:grid; grid-template-columns:1fr 1fr; gap:5mm }
/* Three blocks: two to a row on the tall page, all three in a row on the wide one, which is
   short enough that stacking them would push the takeaway off the foot */
.trio { display:grid; grid-template-columns:1fr 1fr; gap:5mm; align-items:start }
.wide2 { display:grid; grid-template-columns:1fr; align-items:start }
.take { background:${P.wash}; border:.5pt solid ${P.line}; border-left:1mm solid ${P.teal}; padding:2.6mm 3.2mm; border-radius:0 1.2mm 1.2mm 0; margin-top:auto; flex:none }
.take .tt { font-size:7.2pt; letter-spacing:.1em; text-transform:uppercase; color:${P.teal}; font-weight:700; margin-bottom:.6mm }
.take p { font-size:9pt; line-height:1.6; color:#3a475c } .take b { color:${P.navy}; font-weight:700 }
.foot { display:flex; justify-content:space-between; gap:6mm; color:${P.soft}; font-size:7.2pt; padding:2mm 11mm 3mm; border-top:.5pt solid ${P.line}; flex:none }
.none { color:${P.soft}; font-style:italic; padding:1mm 0; font-size:8.4pt }
.note { font-size:7.3pt; color:${P.soft}; margin-top:1mm }
.trend { font-size:7.5pt; font-weight:700; margin-top:1.4mm; text-align:right }
.trend-cards { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:2mm }
.trend-card { min-width:0; background:#fff; border:1.5px solid #C0C8CB; border-radius:2px; padding:1.8mm 2mm }
.trend-card-title { display:flex; align-items:center; gap:1.2mm; min-width:0; font-size:7.4pt; font-weight:700; color:${P.navy}; margin-bottom:1.6mm; white-space:nowrap }
.trend-card-title i { width:2.2mm; height:2.2mm; flex:none }
.wkrow { display:flex; align-items:flex-end; gap:1.6mm; height:20mm }
.wk { flex:1; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; height:100% }
/* The bar's own space, above its two labels: the height is a share of this, so 100% never has to
   shrink to fit them (which drew every bar above about 82% of the top at one height). */
.wkz { flex:1; width:100%; min-height:0; display:flex; align-items:flex-end }
.wkb { width:100%; border-radius:.6mm .6mm 0 0; min-height:.6mm }
.wk span { font-size:6.8pt; font-weight:700; color:${P.navy}; margin-top:.6mm }
.wk em { font-size:6pt; color:${P.soft}; font-style:normal }
tr.case td { border-bottom:0; padding-bottom:.3mm; padding-top:1.2mm }
tr.fb td { padding-top:0; padding-bottom:1.2mm; color:${P.mut}; font-size:7.6pt; white-space:normal; border-bottom:.4pt solid ${P.rule} }
tr.fb b { color:${P.ink}; font-weight:700 }
tr.fb i { color:${P.soft} }
tr.case td, tr.fb td { background:#fff }
.part-h { font-size:8.6pt; font-weight:700; color:${P.navy}; margin:0 0 1mm; break-after:avoid }
.narrative + .part-h { margin-top:2.6mm }
ol.findings { padding-left:5mm; margin-top:1mm }
ol.findings li { font-size:9pt; line-height:1.55; color:#3a475c; margin-bottom:1.8mm; padding-left:1mm }
ol.findings li::marker { color:${P.navy}; font-weight:700 }
ol.findings .num { font-weight:800; color:${P.navy} }
${wide ? `
/* Landscape: a shorter page, so the sentences run in columns and the blocks sit side by side */
.body { padding:5mm 12mm 0 }
h1 { font-size:22pt } h1.sm { font-size:17pt; margin-bottom:3mm }
.narrative { font-size:8.8pt; line-height:1.5; margin-bottom:2.4mm }
.story-grid { grid-template-columns:1fr 1fr; gap:3mm }
.sec-title { margin:3.4mm 0 2.4mm; font-size:10.4pt }
.kpis { gap:2.6mm } .kpi { min-height:19mm; padding:2.6mm 3mm }
.kpi .val { font-size:14pt }
.take p { font-size:8.6pt }
table { font-size:8.2pt } td { padding:1.3mm 1.6mm } th { padding:1.4mm 1.6mm }
.row { margin-bottom:1.8mm }
.trio { grid-template-columns:1fr 1fr 1fr; gap:7mm }
.two { align-items:start }
.report-body-cargo-and-weighbridge td { padding:1.1mm 1.6mm }
.wide2 { grid-template-columns:1fr 1fr; gap:7mm }
.ring svg { width:78px; height:78px }
.trend-cards { grid-template-columns:repeat(var(--n,4),minmax(0,1fr)); gap:2mm }
` : ''}
/* The summary page carries the most: sentences, four cards and the focus table. It is set a
   little tighter so all four rows of the table stay on it. */
.tight .narrative { font-size:8.8pt; margin-bottom:2.4mm }
.tight .sec-title { margin:3.6mm 0 2.4mm }
.tight .story-card { padding:2.4mm 2.8mm }
.tight .advisory td { padding:1.5mm 1.8mm; font-size:8.2pt }
.tight .kpi .sub { font-size:7pt }
.body[class*="report-body-"] { padding:4mm 9mm 3mm }
.body > .take { margin-top:auto; flex:none }
.report-body-executive-summary .tight .kpis { gap:1.8mm; margin-bottom:2mm }
.report-body-executive-summary .tight .kpi { min-height:17mm; padding:2mm 2.4mm }
.report-body-executive-summary .sec-title { margin:2mm 0 1.4mm; padding-bottom:1mm }
.report-body-executive-summary .story-grid { gap:1.6mm }
.report-body-executive-summary .story-card { padding:2mm 2.4mm }
.report-body-executive-summary .story-card .bd { font-size:7.8pt; line-height:1.3 }
.report-body-executive-summary .trend-cards { gap:1.6mm }
.report-body-executive-summary .trend-card { padding:1.5mm 1.8mm }
.report-body-executive-summary .trend-card-title { font-size:6.8pt; margin-bottom:1mm }
.report-body-executive-summary .wkrow { height:${wide ? '34mm' : '16mm'} }
.report-body-executive-summary .wk span { font-size:6pt; margin-top:.4mm }
.report-body-executive-summary .wk em { font-size:5.5pt }
.report-body-executive-summary > .tight > .narrative { font-size:7.8pt; line-height:1.3; margin:0 }
.report-body-executive-summary > .tight > .trend-line { margin-top:2.5mm }
.report-body-safety-performance .kpis, .report-body-fleet-utilization .kpis { gap:1.5mm; margin-bottom:1.5mm }
.report-body-safety-performance .kpi, .report-body-fleet-utilization .kpi { min-height:16mm; padding:1.8mm 2mm }
.report-body-safety-performance .kpi .lbl, .report-body-fleet-utilization .kpi .lbl { font-size:6.2pt; padding-right:6mm }
.report-body-safety-performance .kpi .val, .report-body-fleet-utilization .kpi .val { font-size:12pt }
.report-body-safety-performance .kpi .sub, .report-body-fleet-utilization .kpi .sub { font-size:6.5pt; margin-top:.4mm }
.report-body-safety-performance .sec-title, .report-body-fleet-utilization .sec-title { margin:2mm 0 1mm; padding-bottom:.8mm }
.report-body-safety-performance table, .report-body-fleet-utilization table { font-size:6.8pt; line-height:1.15 }
.report-body-safety-performance th, .report-body-safety-performance td,
.report-body-fleet-utilization th, .report-body-fleet-utilization td { padding:.65mm 1mm }
.report-body-safety-performance .chart, .report-body-fleet-utilization .chart { padding:1.5mm 2mm; margin-bottom:1.2mm }
.report-body-safety-performance .row, .report-body-fleet-utilization .row { font-size:7pt; margin-bottom:1mm }
.report-body-safety-performance .row .tr, .report-body-fleet-utilization .row .tr { height:2.8mm }
.report-body-safety-performance .take, .report-body-fleet-utilization .take { padding:1.7mm 2mm }
.report-body-safety-performance .take p, .report-body-fleet-utilization .take p { font-size:7.2pt; line-height:1.25 }
.report-body-system-health .kpis { gap:1.8mm; margin-bottom:2mm }
.report-body-system-health .kpi { min-height:17mm; padding:2mm 2.2mm }
.report-body-system-health .kpi .lbl { font-size:6.4pt; padding-right:6mm }
.report-body-system-health .kpi .val { font-size:13pt }
.report-body-system-health .kpi .sub { font-size:6.8pt; margin-top:.5mm }
.report-body-system-health .sec-title { margin:2.2mm 0 1.2mm; padding-bottom:1mm }
.report-body-system-health table { font-size:7pt; line-height:1.2 }
.report-body-system-health th, .report-body-system-health td { padding:.75mm 1.1mm }
.report-body-system-health th { white-space:nowrap }
.report-body-system-health .chart { padding:1.7mm 2.2mm; margin-bottom:1.2mm }
.report-body-system-health .row { font-size:7.2pt; margin-bottom:1.1mm }
.report-body-system-health .row .tr { height:3mm }
.report-body-system-health .take { padding:1.8mm 2.2mm }
.report-body-system-health .take p { font-size:7.4pt; line-height:1.25 }
.report-body-the-month-in-detail .narrative { font-size:8pt; line-height:1.35; margin-bottom:1.5mm }
.report-body-the-month-in-detail .two { gap:2mm }
.report-body-the-month-in-detail .chart { padding:2mm; margin-bottom:1.5mm }
`;

/** The preview's marks: what can be corrected, and what was. Never in the PDF. */
const MARK_CSS = `
.fig, [data-fig], [data-txt] { cursor:pointer }
.fig:hover, [data-txt]:hover { outline:1px dashed ${C.gold}; outline-offset:1px }
.fig.ed, li.ed, span.ed { background:#fbecc9; box-shadow:0 0 0 1px #e6c27a }
button.del-case { background:none; border:none; cursor:pointer; color:${P.soft}; font-size:10pt; padding:0 1mm; vertical-align:middle }
button.del-case:hover { color:${P.red} }
tr.case-hidden td { color:${P.soft}; font-style:italic }
`;

let MARK = { edited: new Set(), marks: false, texts: {} };
const isEd = (key) => MARK.marks && MARK.edited.has(key);
/** A figure the screen can correct: its key (lib/execEdits) on it. */
const F = (key, text) => `<span class="fig${isEd(key) ? ' ed' : ''}" data-fig="${esc(key)}">${text}</span>`;
/**
 * A sentence the screen can rewrite. Written from the figures unless it was rewritten, and what
 * was typed is kept with the draft (execReport2Html takes the texts).
 */
const W = (key, html) => {
  const typed = MARK.texts?.[key];
  const body = typed != null && String(typed).trim() ? esc(String(typed)) : html;
  return `<span data-txt="${esc(key)}"${isEd(key) ? ' class="ed"' : ''}>${body}</span>`;
};

const kpi = (label, value, sub = '', ic = null) => `<div class="kpi">${ic ? `<div class="kpi-ic">${icon(ic, 15, '#fff')}</div>` : ''}<div class="lbl">${esc(label)}</div><div class="val">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const secTitle = (title, note = '') => `<div class="sec-title"><span>${esc(title)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
const takeaway = (key, html) => `<div class="take"><div class="tt">Key insight</div><p>${W(key, html)}</p></div>`;

function table(cols, list, all = null, className = '') {
  if (!list.length) return '<p class="none">Nothing recorded this month.</p>';
  const cell = (c, i) => `<td${cols[i][1] ? ' class="r"' : ''}>${c ?? '–'}</td>`;
  return `<table${className ? ` class="${esc(className)}"` : ''}><thead><tr>${cols.map(([h, r]) => `<th${r ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${list.map((row) => `<tr>${row.map(cell).join('')}</tr>`).join('')}${all ? `<tr class="all">${all.map(cell).join('')}</tr>` : ''}</tbody></table>`;
}

/** The design's bar rows: a label, a track, a value. `colour` per row, or one for all. */
function bars(items, { colour = P.navy, fmt = n0, max = null } = {}) {
  const list = items.filter((x) => Number.isFinite(x.value));
  if (!list.length) return '<p class="none">Nothing recorded this month.</p>';
  const top = max ?? (Math.max(...list.map((x) => x.value), 0) || 1);
  return list.map((x) => {
    const w = Math.max(x.value > 0 ? 1 : 0, (x.value / top) * 100);
    return `<div class="row"><div class="lb">${esc(x.label)}</div><div class="tr"><div class="fl" style="width:${w.toFixed(1)}%;background:${x.colour ?? colour}"></div></div><div class="vl">${x.text ?? fmt(x.value)}</div></div>`;
  }).join('');
}

/** A donut, drawn as SVG so it comes out the same in the PDF (a conic gradient does not). */
function ring(share, colour, label, sub) {
  const r = 11; const circ = 2 * Math.PI * r;
  const on = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 0;
  return `<div class="ring"><svg width="86" height="86" viewBox="0 0 30 30">
<circle cx="15" cy="15" r="${r}" fill="none" stroke="${P.track}" stroke-width="4"/>
${on > 0 ? `<circle cx="15" cy="15" r="${r}" fill="none" stroke="${colour}" stroke-width="4" stroke-dasharray="${(on * circ).toFixed(2)} ${circ.toFixed(2)}" transform="rotate(-90 15 15)"/>` : ''}
<text x="15" y="16.6" text-anchor="middle" font-size="6.4" font-weight="700" fill="${P.navy}">${pct(share)}</text></svg>
<div class="rl">${esc(label)}<br><span>${esc(sub)}</span></div></div>`;
}

/** The design's stacked strip: [{ label, value, colour, light }]. */
function splitBar(parts) {
  const total = parts.reduce((s, p) => s + (Number(p.value) || 0), 0);
  if (!total) return '<p class="none">Nothing recorded this month.</p>';
  const seg = parts.filter((p) => p.value > 0).map((p) => {
    const share = p.value / total;
    return `<div style="width:${(share * 100).toFixed(1)}%;background:${p.colour}${p.light ? `;color:${P.navy}` : ''}">${share >= 0.08 ? pct(share) : ''}</div>`;
  }).join('');
  return `<div class="split">${seg}</div><div class="keys">${parts.filter((p) => p.value > 0).map((p) => `<span>${esc(p.label)} (${p.text ?? n0(p.value)})</span>`).join('')}</div>`;
}

function pageHtml({ n, total, section, body, ctx }) {
  const sectionClass = section.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `<div class="page">
<div class="lh"><img class="rai" src="${ctx.logos.rai}" alt="RAI Group"><span class="sec">${esc(section)}</span><img class="ogc" src="${ctx.logos.ogc}" alt="OGC Monitoring"></div>
<div class="body report-body report-body-${sectionClass}">${body}</div>
<div class="foot"><span>${esc(ctx.companyName)} · ${esc(ctx.reportNo)}</span><span>Page ${n} of ${total}</span></div>
</div>`;
}

// ── Page 1: Executive summary ───────────────────────────────────────────────

/**
 * The month in the operator's own four paragraphs (3 Dec 2026): what the fleet did and what its
 * fuel cost, what crossed the weighbridges where there are any, what was reported against it, and
 * what broke. Each is built from the figures and can be rewritten on the page.
 *
 * Two cautions kept in the words themselves: the litres are fuel FILLED, which is what we can read
 * for a whole month, and the shillings are those litres at a standing price, said on the page.
 */
function overview(rep) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel;
  const reporting = u.reporting ?? u.units;
  const wb = rep.weighbridge;
  const num = (x) => `<span class="num">${x}</span>`;
  const out = [];

  // 1 ── the fleet in service, the distance it covered and the fuel it drew
  const litres = f.filled?.total ?? null;
  out.push(`During the month, ${num(n0(reporting))} of the ${num(n0(u.units))} units integrated into the platform reported telemetry, `
    + `with ${num(n0(u.worked))} in active service (moved or ran their engine), `
    + `covering ${num(`${n0(u.km)} km`)}`
    + `${litres != null
      ? ` and drawing ${num(`${n0(litres)} litres`)} of fuel${f.filled.units > 0 ? ` across ${num(n0(f.filled.units))} ${plural(f.filled.units, 'unit')}` : ''}, estimated to be ${num(`KSh ${n0(litres * KES_PER_LITRE)}`)} at a standard rate of KSh ${n0(KES_PER_LITRE)} per litre (figures estimated as per the fuel probes). `
        + `This represents fuel dispensed into tanks rather than fuel consumed.${leftOutNote(f.leftOut)}`
      : '. Fuel dispensing was not recorded for the period.'}`);

  // 2 ── the weighbridges, for the organisations that run them
  if (wb?.flow && !rep.group) {
    out.push(caneSentence(wb.flow, num));
  } else if (wb) {
    const groups = wholeTonnes(wb.byGroup, wb.tonnes);
    const named = groups.filter((g) => g.key && g.tonnes > 0).slice(0, 3);
    const off = groups.find((g) => !g.key);
    // "Tractors delivered 32,837 tonnes across 276 units and trucks 22,711 tonnes across 35 units"
    const delivered = named.map((g, i) => `${i === 0 ? esc(g.label) : esc(String(g.label).toLowerCase())}${i === 0 ? ' delivered' : ''} ${num(`${n0(g.tonnes)} tonnes`)} across ${num(n0(g.units))} units`);
    out.push(`Weighbridge activity accounted for ${num(n0(wb.loads))} loads totalling ${num(`${n0(wb.tonnes)} tonnes`)}, `
      + `an average of ${num(`${n1(wb.avgTonnes)} tonnes`)} per load over ${num(n0(wb.days))} operating days. `
      + `${delivered.length ? `${listWords(delivered)}. ` : ''}`
      + `${off && off.tonnes > 0 ? `A further ${num(`${n0(off.tonnes)} tonnes`)} were carried by vehicles not registered on the tracking platform. ` : ''}`
      + `${busiestCentre(wb) ? `${esc(busiestCentre(wb).label)} was the busiest weighing point over the period, taking ${num(`${n0(busiestCentre(wb).tonnes)} tonnes`)} across ${num(n0(busiestCentre(wb).loads))} loads.` : ''}`);
  }

  // 3 ── confirmed cases and policy breaches, by share
  const breaches = breachMix(s);
  const total = breaches.reduce((t, b) => t + b.value, 0);
  const ranked = [...breaches].filter((b) => b.value > 0).sort((a, b) => b.value - a.value);
  const upper = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  const share = (b) => `${esc(b.words)} at ${num(b.share)}`;
  const theftCases = visibleTheftCases(f);
  out.push(`${theftCases.length
    ? `${upper(countWords(theftCases.length))} confirmed ${plural(theftCases.length, 'case')} of fuel theft ${theftCases.length === 1 ? 'was' : 'were'} recorded during the period, `
      + `totalling ${num(`${n0(f.theftL)} litres`)} across ${countWords(f.theftUnits)} ${plural(f.theftUnits, 'unit')}`
    : 'No confirmed case of fuel theft was recorded during the period'}`
    + `${total
      ? `, alongside ${num(n0(total))} policy ${plural(total, 'breach', 'breaches')}. `
        + `${upper(esc(ranked[0].words))} represented the largest share of policy breaches at ${num(ranked[0].share)}`
        + `${ranked.length > 1 ? `, followed by ${listWords(ranked.slice(1).map(share))}` : ''}.`
        + `${s.seatbelt?.stoppedAt != null ? ` Seatbelt alarms were not received ${beltMissing(s.seatbelt)}, so the total is incomplete.` : ''}`
      : ', and no policy breach was recorded.'}`);

  // 4 ── current fuel coverage beside the selected month's Wialon sensor health
  const w = rep.wialon;
  const statusesAvailable = Array.isArray(w?.openDetails) && Array.isArray(w?.resolvedDetails);
  const resolvedEpisodes = w?.resolvedEpisodes ?? (w?.resolvedDetails ?? []).reduce((total, row) => total + (Number(row.episodes) || 0), 0);
  const unresolvedEpisodes = w?.unresolvedEpisodes ?? (w?.openDetails ?? []).reduce((total, row) => total + (Number(row.episodes) || 0), 0);
  const hasWialonSummary = Number.isFinite(w?.insights?.episodes) && Number.isFinite(w?.insights?.units);
  const wialonSummary = !hasWialonSummary
    ? `Wialon fault data was unavailable for ${esc(rep.period.label)}.`
    : `${num(n0(w.insights.episodes))} fault ${plural(w.insights.episodes, 'episode')} ${w.insights.episodes === 1 ? 'was' : 'were'} active across ${num(n0(w.insights.units))} ${plural(w.insights.units, 'unit')} during ${esc(rep.period.label)}`
      + (statusesAvailable
        ? `; ${num(n0(resolvedEpisodes))} were resolved and ${num(n0(unresolvedEpisodes))} ${unresolvedEpisodes === 1 ? 'remains' : 'remain'} open.`
        : '; resolved/open status is unavailable.');
  const probeCoverage = f.probes.fitted > 0
    ? `Current fuel-probe coverage: ${num(n0(f.probes.working))} of ${num(n0(f.probes.fitted))} probes sending readings, ${num(n0(f.probes.notReporting))} with no data, and ${num(n0(f.probes.uncalibrated))} needing calibration; ${num(n0(f.probes.none))} ${plural(f.probes.none, 'unit')} have no probe fitted.`
    : f.probes.none > 0
      ? `No fuel probes are recorded as fitted; ${num(n0(f.probes.none))} ${plural(f.probes.none, 'unit')} have no probe fitted.`
      : 'Current fuel-probe coverage data is unavailable.';
  out.push(`${wialonSummary} ${probeCoverage}`);

  // The weighbridge card is only present for organisations that have scales.
  const heads = ['Overall', ...(wb ? ['Weighbridge activities'] : []), 'Incidents', 'Tracking system and hardware'];
  return `<div class="overview story-grid">${out.map((html, i) => `<article class="story-card"><div class="hd">${esc(heads[i])}</div><div class="bd">${W(`n2.over.${i}`, html)}</div></article>`).join('')}</div>`;
}

/** "NAITIRI YARD" as a sentence writes it: "Naitiri Yard". */
const pointName = (s) => esc(String(s).toLowerCase().replace(/(^|[^a-z'])([a-z])/g, (m, a, b) => a + b.toUpperCase()));

/**
 * What the weighbridges took in and sent on, never added together. The operator's wording (31 Dec 2026):
 *   "The weighbridges received 151,912 tonnes of sugarcane throughout the month: 110,929 at the
 *    outstations and 40,983 at Naitiri. The outstations sent 97,969 tonnes on to the factory.
 *    Misikhu Yard was the busiest, with 20,021 tonnes in and 20,516 tonnes out."
 */
function caneSentence(flow, num) {
  const { received, transferred, outstations, factories, busiest } = flow;
  const place = (p) => (factoryName(p) === 'Factory' ? 'the factory' : factoryName(p));
  const atFactories = factories.map((p) => ({ at: place(p), tonnes: p.received.tonnes }));
  const parts = [...(outstations.tonnes > 0 ? [{ at: 'the outstations', tonnes: outstations.tonnes }] : []), ...atFactories];
  const split = parts.length > 1
    ? `: ${listWords(parts.map((p) => `${num(n0(p.tonnes))} at ${p.at}`))}`
    : parts.length ? `, all at ${parts[0].at}` : '';
  const out = [`The weighbridges received ${num(`${n0(received.tonnes)} tonnes`)} of sugarcane throughout the month${split}.`];
  if (transferred.tonnes > 0) out.push(`The outstations sent ${num(`${n0(transferred.tonnes)} tonnes`)} on to the factory.`);
  if (busiest) {
    out.push(`${pointName(busiest.label)} was the busiest${transferred.tonnes > 0 ? '' : ' outstation'}, with ${num(`${n0(busiest.received.tonnes)} tonnes`)} in${busiest.transferred.tonnes > 0 ? ` and ${num(`${n0(busiest.transferred.tonnes)} tonnes`)} out` : ''}.`);
  }
  return out.join(' ');
}

/** "Factory" for a factory's own yard, else the yard's name: "Naitiri". */
const factoryName = (p) => (/factory|mill/i.test(p.label) ? 'Factory' : pointName(p.label).replace(/ Yard$/, ''));

/** Groups with their tonnes in whole figures that add up to the total printed beside them. */
function wholeTonnes(groups, total) {
  const whole = roundParts(groups.map((g) => g.tonnes), total);
  return groups.map((g, i) => ({ ...g, tonnes: whole[i] }));
}

/** Where the cane received came in, adding up to the card's figure; the loads where there is one yard only. */
function caneFrom(flow) {
  const parts = [
    ...(flow.outstations.tonnes > 0 ? [`Outstations ${n0(flow.outstations.tonnes)} t`] : []),
    ...flow.factories.map((p) => `${factoryName(p)} ${n0(p.received.tonnes)} t`),
  ];
  return parts.length > 1 ? parts.map((x) => x.replace(/ /g, '&nbsp;')).join(' · ') : `${n0(flow.received.loads)} ${plural(flow.received.loads, 'load')}`;
}

/** The fuel sentence's last words: the units its litres leave out, by name up to six. */
function leftOutNote(list) {
  const n = list?.length ?? 0;
  if (!n) return '';
  const who = n <= 6 ? listWords(list.map((x) => esc(x.plate))) : `${n0(n)} units, listed on the Fuel page`;
  return ` Fuel excludes ${who}, whose probe readings were not reliable during the month.`;
}

/**
 * The busiest weighing point of the month, the factory's own scale aside: the operator asked for
 * the busiest OUTSTATION, since the factory weighs most of what the fleet brings in anyway
 * (3 Dec 2026). Null where the only point is the factory, or where there is just one.
 */
function busiestCentre(wb) {
  const out = (wb.byCentre ?? []).filter((c) => c.tonnes > 0 && !/factory|mill/i.test(String(c.label)));
  return out.length ? out.reduce((b, c) => (c.tonnes > b.tonnes ? c : b)) : null;
}

/** One to nine in words, as the narrative writes a small count; ten and over stay in figures. */
function countWords(n) {
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  return Number.isInteger(n) && n >= 0 && n < words.length ? words[n] : n0(n);
}

/** "a", "a and b", "a, b and c". */
function listWords(list) {
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** "18 December", in the fleet's own time. */
const beltDay = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Nairobi' });

/** The days no seatbelt alarm came from the cameras, as the report says them. */
const beltMissing = (b) => {
  const from = beltDay(b.stoppedAt);
  if (b.resumedAt == null) return `after ${from}`;
  const to = beltDay(b.resumedAt);
  return `between ${from.split(' ')[1] === to.split(' ')[1] ? from.split(' ')[0] : from} and ${to}`;
};

/** The policy breaches, with the words the overview uses for each and shares that add up to 100%. */
function breachMix(s) {
  const mix = [
    { key: 'seatbelt', words: 'seatbelt non-compliance', short: 'No seatbelt', value: s.seatbelt?.total ?? 0, colour: P.amber },
    { key: 'phone', words: 'phone use at the wheel', short: 'Phone use', value: s.phone?.total ?? 0, colour: '#7a6a9e' },
    { key: 'overspeed', words: 'overspeeding', short: 'Overspeeding', value: s.events, colour: P.red },
    { key: 'night', words: 'night driving', short: 'Night driving', value: s.night, colour: P.navy },
  ];
  const total = mix.reduce((t, b) => t + b.value, 0);
  const shares = total ? roundParts(mix.map((b) => (b.value / total) * 100), 100) : null;
  return mix.map((b, i) => ({ ...b, share: shares ? `${shares[i]}%` : '–' }));
}

/** The days of a week the cameras must have covered for it to be compared with another. */
const CAMERA_MIN_DAYS = 3;

/**
 * Trend analysis: how the month went from its first week to its last, for the breaches and the
 * confirmed theft (operator, 3 Dec 2026). Each line says what it did, in its own direction: fewer
 * is better for every one of them.
 */
function trendAnalysis(rep) {
  const s = rep.safety; const f = rep.fuel;
  const weeks = rep.weeks.map((w) => w.label);
  // `label` heads the chart column, `name` is what the sentence calls it (the narrative uses the
  // formal term, the chart the short one, as on the Safety page)
  const series = [
    { label: 'No seatbelt', name: 'seatbelt non-compliance', camera: true, untold: s.seatbelt?.stoppedAt != null, colour: P.amber, values: s.weeks.map((w) => w.seatbelt) },
    { label: 'Overspeeding', name: 'overspeeding', colour: '#7b2d26', values: s.weeks.map((w) => w.events) },
    { label: 'Night driving', name: 'night driving', colour: P.navy, values: s.weeks.map((w) => w.night) },
    { label: 'Phone use', name: 'phone use at the wheel', camera: true, untold: true, colour: '#7a6a9e', values: s.weeks.map((w) => w.phone) },
    { label: 'Confirmed theft, L', name: 'confirmed fuel theft', unit: 'litres', colour: P.red, values: f.weeks.map((w) => w.theftL) },
  ].filter((x) => x.values.some((v) => Number.isFinite(v) && v > 0));
  if (!series.length) return '<p class="none">No policy breach and no confirmed theft was recorded in any week, so there is no trend to report.</p>';

  // The sentence the operator approved on 3 Dec 2026, on daily averages since 31 Dec 2026, because
  // the last week has 8 to 10 days (or the few a running month has had) against the first's seven:
  //   "On a daily average, overspeeding declined by 48% (24.9 to 13.0 a day) and night driving by
  //    68% (13.0 to 4.2 a day)."
  // Seatbelt is left out of it where the cameras stopped sending that alarm, and the line says so.
  // Phone use has its chart only: few of its alarms reach the platform and the cameras sending
  // them change, so its percentage does not tell how the driving went (operator, 31 Dec 2026).
  // A measure that moved carries its percentage and both figures, so a large percentage off a
  // small base can be checked at once. The verb is said once per direction and not repeated.
  // One with nothing in its first week or its last has not moved, and is not mentioned.
  const steady = []; const movers = [];
  const amount = (x, v) => `${n1(v)}${x.unit ? ` ${x.unit}` : ''}`;
  // The days a week's figure covers: none it has not reached, and none before the cameras' first
  const camFrom = s.seatbelt?.from ?? s.phone?.from ?? null;
  const daysIn = (x, w) => Math.ceil((Math.min(w.to, rep.period.to) - (x.camera && camFrom != null ? Math.max(w.from, camFrom) : w.from)) / 86_400_000);
  // A week the cameras reached for a day or two says little of it, so it is not compared (Mufindi's
  // first: 13 alarms in one day read as the start of an 869% rise)
  const enough = (x, w) => daysIn(x, w) >= (x.camera && camFrom != null && camFrom > w.from ? CAMERA_MIN_DAYS : 1);
  let saidUp = false; let saidDown = false;
  const told = series.filter((x) => !x.untold);
  for (const x of told) {
    const read = x.values.map((v, i) => (Number.isFinite(v) && enough(x, rep.weeks[i]) ? v / daysIn(x, rep.weeks[i]) : null)).filter(Number.isFinite);
    if (!read.length || (x.camera && read.length < 2)) continue;
    const first = read[0]; const last = read[read.length - 1];
    if (!(first > 0) && !(last > 0)) continue;
    const d = direction(first, last);
    if (!d) { movers.push(`${x.name} from nil to ${amount(x, last)} a day`); continue; }
    if (d.word.startsWith('about the same')) { steady.push(x.name); continue; }
    const said = d.down ? saidDown : saidUp;
    if (d.down) saidDown = true; else saidUp = true;
    movers.push(`${x.name}${said ? '' : d.down ? ' declined' : ' increased'} by ${pct(Math.abs((last - first) / first))} (${amount(x, first)} to ${amount(x, last)} a day)`);
  }
  const sentence = movers.length
    ? `On a daily average, ${listWords(movers)}`
      + `${steady.length ? `; ${listWords(steady)} remained broadly unchanged.` : '.'}`
    : steady.length
      ? `${countWords(steady.length).replace(/^\w/, (c) => c.toUpperCase())} ${plural(steady.length, 'measure')} closed the period broadly where ${steady.length === 1 ? 'it' : 'they'} opened.`
      : '';
  const stopped = s.seatbelt?.stoppedAt != null
    ? `Seatbelt alarms were not received from the cameras ${beltMissing(s.seatbelt)}.` : '';

  const cards = series.map((x) => {
    const top = Math.max(...x.values.filter(Number.isFinite), 0) || 1;
    const cells = x.values.map((value, i) => {
      const height = Number.isFinite(value) ? Math.max(value > 0 ? 6 : 1.5, (value / top) * 100) : 0;
      return `<div class="wk"><div class="wkz"><div class="wkb" style="height:${height.toFixed(1)}%;background:${x.colour}"></div></div><span>${Number.isFinite(value) ? n0(value) : '–'}</span><em>${esc(weeks[i])}</em></div>`;
    }).join('');
    return `<article class="trend-card"><div class="trend-card-title"><i style="background:${x.colour}"></i>${esc(x.label)}</div><div class="wkrow">${cells}</div></article>`;
  }).join('');
  return `<div class="trend-cards" style="--n:${series.length}">${cards}</div>
<p class="narrative trend-line">${W('n2.trend', esc([sentence, stopped].filter(Boolean).join(' ')))}</p>`;
}

function p1(rep, ctx) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel;
  const theftCases = visibleTheftCases(f);
  const days = Math.round((rep.period.to - rep.period.from) / 86_400_000);
  const wb = rep.weighbridge;
  const platformShare = wb?.tonnes > 0 ? wb.byGroup.filter((g) => g.key).reduce((t, g) => t + g.tonnes, 0) / wb.tonnes : null;
  const cane = rep.group ? null : wb?.flow;
  const fifth = cane
    ? kpi('Sugarcane received', `${n0(cane.received.tonnes)} <span>t</span>`, caneFrom(cane), 'box')
    : wb
    ? kpi('Cargo weighed', `${F('wb.tonnes', n0(wb.tonnes))} <span>t</span>`, `${n0(wb.loads)} loads${platformShare != null ? ` · ${pct(platformShare)} on platform vehicles` : ''}`, 'box')
    : rep.ops
      ? kpi('Tanker trips', F('ops.trips', n0(rep.ops.trips)), rep.ops.avgHours != null ? `${n1(rep.ops.avgHours)} h average, depot to MORL` : 'Depot to MORL', 'drop')
      : kpi('Trackers reporting', F('mon.reportingAll', pct(rep.monitoring.reportingAll)), 'every week of the month', 'bars');
  return `<div class="tight"><div class="kick">Monthly fleet report</div><h1>${esc(rep.period.label)}${rep.group ? ` · ${esc(rep.group.label)}` : ''}</h1>
<div class="meta"><div><strong>${esc(ctx.companyName)}</strong></div><div><strong>1 – ${days} ${esc(rep.period.label)}${rep.period.complete ? '' : ' (to date)'}</strong>Reporting period</div><div><strong>${esc(ctx.reportNo)}</strong>Reference</div></div>
<div class="kpis" style="--n:5">
${kpi('Units in platform', F('use.units', n0(u.units)), `${n0(u.worked)} active · ${rep.group ? esc(rep.group.label) : `${n0(rep.groups.length)} fleet ${plural(rep.groups.length, 'group')}`}`, 'truck')}
${kpi('Distance covered', `${F('use.km', n0(u.km))} <span>km</span>`, u.kmPerWorkingDay != null ? `${n0(u.kmPerWorkingDay)} km per unit per working day` : 'No unit moved', 'road')}
${kpi('Overspeed events', F('safety.events', n0(s.events)), `${F('safety.units', n0(s.units))} ${plural(s.units, 'unit')} · ${F('safety.hours', timeWords(s.hours))} above limit`, 'gauge')}
${kpi('Confirmed fuel theft', `${F('fuel.theftL', n0(f.theftL))} <span>L</span>`, `${n0(theftCases.length)} ${plural(theftCases.length, 'case')} · ${f.probes.fitted > 0 ? `${n0(f.probes.working)} of ${n0(u.units)} ${plural(u.units, 'unit')} with a working probe` : 'no fuel probes fitted'}`, 'warning')}
${fifth}
</div>
${secTitle('Overview of the month')}
${overview(rep)}
${secTitle('Trend analysis')}
${trendAnalysis(rep)}</div>`;
}

// ── Page 2: Fuel ───────────────────────────────────────────────────────────

/**
 * The confirmed cases, each followed by a line of its own: what the control room recorded and
 * what was done about it, and what the fuel was worth (operator, 3 Dec 2026). The feedback line
 * can be typed on the page, so a case reviewed after the report was read still carries its action.
 */
function casesTable(f) {
  const entries = f.cases.map((c, i) => ({ c, i }));
  const visible = entries.filter(({ c }) => !c.hidden);
  const shown = visible.slice(0, 8);
  const removed = MARK.marks ? entries.filter(({ c }) => c.hidden) : [];
  if (!visible.length && !removed.length) return '<p class="none">No case was confirmed this month.</p>';
  const rows = shown.map(({ c, i }) => {
    const value = `KSh ${n0(c.litres * KES_PER_LITRE)}`;
    const remove = MARK.marks ? `<button type="button" class="del-case" data-del-case="${i}" title="Remove from report" aria-label="Remove ${esc(c.plate)} theft case">×</button> ` : '';
    return `<tr class="case"><td>${remove}${esc(dmy(c.at))}</td><td>${plate(c.plate)}</td><td>${c.driver ? esc(c.driver) : 'Not recorded'}</td><td>${esc(c.group)}</td><td>${c.where ? esc(c.where) : 'Not recorded'}</td><td class="r">${n0(c.litres)}</td></tr>
<tr class="fb"><td colspan="5"><b>Feedback and action taken:</b> ${W(`fuel.case.${i}.feedback`, c.note ? esc(withoutPhones(c.note)) : '<i>to be recorded</i>')}</td><td class="r">${esc(value)}</td></tr>`;
  });
  rows.push(...removed.map(({ c, i }) => `<tr class="case case-hidden"><td colspan="5"><em>${esc(c.plate)} — removed from report</em></td><td class="r"><button type="button" class="del-case" data-restore-case="${i}" title="Restore case">Restore</button></td></tr>`));
  const caseCount = visible.length > shown.length ? `${n0(shown.length)} of ${n0(visible.length)} included cases` : `${n0(visible.length)} ${plural(visible.length, 'case')} included`;
  return `<table><thead><tr><th>Date</th><th>Unit</th><th>Driver</th><th>Group</th><th>Where</th><th class="r">Litres</th></tr></thead><tbody>
${rows.join('')}
<tr class="all"><td colspan="5">${caseCount} · value at KSh ${n0(KES_PER_LITRE)} per litre</td><td class="r">${F('fuel.theftL', n0(f.theftL))} L · KSh ${n0(f.theftL * KES_PER_LITRE)}</td></tr>
</tbody></table>`;
}

/** Rows the Fuel page has room for beside the rings and the theft cases. */
const LEFT_OUT_ROWS = 10;

/** What a unit's probe got wrong, in words. */
function probeIssue(x) {
  const out = [];
  if (x.reasons.includes('overTank')) out.push(`${n0(x.overTank)} ${plural(x.overTank, 'refill')} larger than the tank, the largest ${n0(x.largestL)} litres`);
  if (x.reasons.includes('level')) out.push(x.topLevelL >= SENSOR_MAX ? 'The probe read 4,095, the highest value the sensor can send' : `The probe read up to ${n0(x.topLevelL)} litres, more than the unit can hold`);
  if (x.reasons.includes('fromEmpty')) out.push(`The level fell to zero and returned ${n0(x.fromEmpty)} times, each return recorded as a refill`);
  return `${out.join('. ')}.`;
}

/** The units left out of the fuel total and why (operator, 31 Dec 2026). Nothing where there are none. */
function leftOutTable(list) {
  if (!list?.length) return '';
  const rows = list.slice(0, LEFT_OUT_ROWS).map((x) => `<tr><td>${plate(x.plate)}</td><td class="r">${n0(x.litres)}</td><td class="r">${x.capacityL ? n0(x.capacityL) : 'Not recorded'}</td><td>${esc(probeIssue(x))}</td></tr>`);
  const total = list.reduce((t, x) => t + x.litres, 0);
  return `${secTitle('Units with fuel reading issues', `${n0(list.length)} ${plural(list.length, 'unit')}, excluded from the fuel total`)}
<table><thead><tr><th>Unit</th><th class="r">Litres recorded</th><th class="r">Tank capacity, L</th><th>Issue</th></tr></thead><tbody>
${rows.join('')}
<tr class="all"><td>${list.length > LEFT_OUT_ROWS ? `All ${n0(list.length)}, the ${n0(LEFT_OUT_ROWS)} largest shown` : 'Total'}</td><td class="r">${n0(total)}</td><td></td><td></td></tr>
</tbody></table>
`;
}

// ── Page 2 ─────────────────────────────────────────────────────────────────

function p2(rep) {
  const num = (x) => `<span class="num">${x}</span>`;
  const f = rep.fuel; const p = f.probes;
  const cases = visibleTheftCases(f);
  return `${secTitle('Fuel probe coverage', p.fitted ? `${n0(p.fitted)} probes fitted, ${n0(p.none)} units without one` : '')}
${p.fitted
    ? `<div class="chart"><div class="rings">
${ring(p.working / p.fitted, P.teal, 'Sending readings', `${n0(p.working)} probes`)}
${ring(p.notReporting / p.fitted, P.red, 'No data received', `${n0(p.notReporting)} probes`)}
${ring(p.uncalibrated / p.fitted, P.amber, 'Needs calibration', `${n0(p.uncalibrated)} probes`)}
</div><p class="note">A probe that is not reporting cannot raise a drain, so theft on those units would not appear in this report at all.</p></div>`
    : '<p class="none">No fuel probes are fitted on this fleet, so no drain can be detected.</p>'}
${leftOutTable(f.leftOut)}
${secTitle('Confirmed theft cases', f.theftL > 0 ? `${n0(f.theftL)} L in total` : '')}
${casesTable(f)}

${takeaway('n2.take.fuel',
    `${f.theftL > 0
      ? `Confirmed losses totalled ${num(`${n0(f.theftL)} litres`)} across ${countWords(cases.length)} ${plural(cases.length, 'case')}, valued at ${num(`KSh ${n0(f.theftL * KES_PER_LITRE)}`)}. `
      : 'No fuel theft was confirmed during the period. '}`
    + `${f.unreviewed?.drops > 0
      ? `${f.theftL > 0 ? 'A further ' : ''}${num(`${n0(f.unreviewed.drops)} fuel ${plural(f.unreviewed.drops, 'drop')}`)} on ${n0(f.unreviewed.units)} ${plural(f.unreviewed.units, 'unit')} ${f.unreviewed.drops === 1 ? 'has' : 'have'} not been reviewed. `
      : ''}`
    + `${p.notReporting > 0
      ? `Detection remains limited: ${num(`${n0(p.notReporting)} ${plural(p.notReporting, 'probe')}`)} returned no data, and a probe that is not reporting cannot detect a drain.`
      : 'Every probe fitted is reporting, so the figure is as complete as the installed hardware allows.'}`)}`;
}

// ── Page 3: Safety ──────────────────────────────────────────────────────────

/** At most this many units are named as the ones to act on. */
const FEW_UNITS = 5;

/**
 * The few units most of the overspeeding is on: the fewest that hold 70% of the events, or the first
 * five where those hold half. Null where it is spread over the fleet.
 */
export function fewUnits(s) {
  const top = (s.top ?? []).slice(0, FEW_UNITS);
  let sum = 0;
  for (let i = 0; i < top.length; i++) {
    sum += top[i].events;
    if (sum / s.events >= 0.7) return top.slice(0, i + 1);
  }
  return top.length === FEW_UNITS && sum / s.events >= 0.5 ? top : null;
}

/** "Five units account for 75% of overspeed events and 85% of the time above the limit: …". */
function fewUnitsSentence(s, few) {
  const events = few.reduce((t, x) => t + x.events, 0);
  const hours = few.reduce((t, x) => t + x.hours, 0);
  const n = few.length;
  const names = listWords(few.map((x) => plate(x.plate)));
  const word = countWords(n);
  return `<b>${n === 1 ? `${names} accounts` : `${word.charAt(0).toUpperCase()}${word.slice(1)} units account`} for ${pct(events / s.events)} of overspeed events</b>`
    + `${s.hours > 0 ? ` and ${pct(Math.min(1, hours / s.hours))} of the time above the limit` : ''}${n === 1 ? '' : `: ${names}`}. `
    + `Action should begin with ${n === 1 ? 'this unit' : 'these units'}.`;
}

function p3(rep) {
  const s = rep.safety;
  const belt = s.seatbelt; const ph = s.phone;
  const groups = s.byGroup.filter((g) => g.km > 0 || g.events > 0 || g.night > 0 || (g.seatbelt ?? 0) > 0 || (g.phone ?? 0) > 0);
  const breaches = breachMix(s).filter((b) => b.value > 0 || b.key === 'overspeed');
  const total = breaches.reduce((x, b) => x + b.value, 0);
  const few = s.events > 0 ? fewUnits(s) : null;
  const beltOn = belt ? `${belt.whole ? '' : `from ${dmy(belt.from)}, `}on ${n0(belt.units)} ${plural(belt.units, 'unit')}${belt.stoppedAt != null ? `, none received ${beltMissing(belt)}` : ''}` : '';
  // A group no camera alarm of any kind came from has no count to give, which is not a nought
  const seenByCamera = (g) => g.camera || (g.seatbelt ?? 0) + (g.phone ?? 0) > 0;
  const cam = (g, x) => (seenByCamera(g) ? n0(x ?? 0) : '–');
  return `<h1 class="sm">Safety and driver conduct</h1>
<div class="kpis" style="--n:${ph ? 6 : 5}">
${kpi('Overspeed events', F('safety.events', n0(s.events)), s.limitKmh ? `above the ${n0(s.limitKmh)} km/h limit` : 'above the set speed limit', 'gauge')}
${kpi('Time above limit', F('safety.hours', timeWords(s.hours)), 'cumulative over the period', 'clock')}
${kpi('Units affected', F('safety.units', n0(s.units)), `of ${n0(rep.use.units)} monitored`, 'truck')}
${kpi('Nights driven', F('safety.night', n0(s.night)), `22:00 to 04:00, on ${n0(s.nightUnits)} ${plural(s.nightUnits, 'unit')}`, 'moon')}
${belt
    ? kpi('Seatbelt alerts', F('safety.seatbelt', n0(belt.total)), beltOn, 'bell')
    : kpi('Seatbelt alerts', '–', 'no dashcam alarms could be read', 'bell')}
${ph ? kpi('Phone use', n0(ph.total), ph.whole ? `on ${n0(ph.units)} ${plural(ph.units, 'unit')}` : `from ${dmy(ph.from)}, on ${n0(ph.units)} ${plural(ph.units, 'unit')}`, 'bell') : ''}
</div>
${rep.group ? '' : `${secTitle('By fleet group')}
${table([['Group'], ['Distance, km', 1], ['Overspeeds', 1], ['Units', 1], ['Time over', 1], ['Nights driven', 1], ...(belt ? [['Seatbelt', 1]] : []), ...(ph ? [['Phone use', 1]] : [])],
    groups.map((g) => [esc(g.label), g.noDistance ? '–' : F(`use.g.${g.kind}.km`, n0(g.km)), F(`safety.g.${g.kind}.events`, n0(g.events)), n0(g.units), timeWords(g.hours), g.noDistance ? '–' : n0(g.night), ...(belt ? [cam(g, g.seatbelt)] : []), ...(ph ? [cam(g, g.phone)] : [])]),
    ['All groups', n0(rep.use.km), n0(s.events), n0(s.units), timeWords(s.hours), n0(s.night), ...(belt ? [n0(belt.total)] : []), ...(ph ? [n0(ph.total)] : [])])}`}
${secTitle('Policy breaches', total ? `${n0(total)} in total` : '')}
<div class="chart">${total ? bars(breaches.map((b) => ({ ...b, label: b.short, text: b.share })), { max: total }) : '<p class="none">No breach was recorded this month.</p>'}
</div>
${takeaway('n2.take.safety',
    s.events === 0
      ? `No overspeeding was recorded on any unit during the period.${s.night ? ` Night driving is the only breach the figures show, at ${n0(s.night)} ${plural(s.night, 'night')}.` : ''}`
      : few
        ? fewUnitsSentence(s, few)
        : `Exposure is spread across <b>${n0(s.units)} units</b> rather than a few, at ${n0(s.events)} events and ${timeWords(s.hours)} above the limit. A fleet-wide reminder, with route checks where limits are low, will achieve more here than action on individual drivers.`)}`;
}

/**
 * The worst offenders, each with a line of its own for what was done about it (operator,
 * 3 Dec 2026). The action is typed on the page and kept with the draft, like a theft case's.
 */
function offendersTable(off, belt, phone) {
  if (!off.length) return '<p class="none">No unit recorded a policy breach during the period.</p>';
  const cols = ['Unit', 'Driver', 'Group', 'Overspeeds', 'Time over', 'Nights driven', ...(belt ? ['Seatbelt'] : []), ...(phone ? ['Phone use'] : []), 'Total'];
  const span = cols.length - 1;
  const row = (r, i) => `<tr class="case"><td>${plate(r.plate)}</td><td>${r.driver ? esc(r.driver) : 'Not assigned'}</td><td>${esc(r.group)}</td><td class="r">${n0(r.overspeed)}</td><td class="r">${timeWords(r.hours)}</td><td class="r">${n0(r.night)}</td>`
    + `${belt ? `<td class="r">${n0(r.seatbelt ?? 0)}</td>` : ''}${phone ? `<td class="r">${n0(r.phone ?? 0)}</td>` : ''}<td class="r"><b>${n0(r.total)}</b></td></tr>`
    + `<tr class="fb"><td colspan="${span}"><b>Action taken:</b> ${W(`safety.off.${i}.action`, '<i>to be recorded</i>')}</td><td class="r"></td></tr>`;
  return `<table><thead><tr>${cols.map((c, i) => `<th${i > 2 ? ' class="r"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${off.map(row).join('')}</tbody></table>`;
}

/** The units with most against them, and what was done about each. */
function pOff(rep) {
  const s = rep.safety;
  const off = s.offenders ?? [];
  const num = (x) => `<span class="num">${x}</span>`;
  const theirs = off.reduce((t, r) => t + r.total, 0);
  const all = s.events + s.night + (s.seatbelt?.total ?? 0) + (s.phone?.total ?? 0);
  return `<h1 class="sm">Top 10 units with most policy breaches</h1>
${offendersTable(off, Boolean(s.seatbelt), Boolean(s.phone))}
${takeaway('n2.take.off', off.length
    ? `These ${countWords(off.length)} units account for ${num(n0(theirs))} of the ${num(n0(all))} policy breaches recorded in the period`
      + `${all ? ` (${num(pct(theirs / all))})` : ''}. `
      + `${off[0] ? `${esc(off[0].plate)} leads the list with ${num(n0(off[0].total))}. ` : ''}`
    : 'No unit recorded a policy breach during the period, so there is no list to act on.')}`;
}

// ── Page 4: Fleet utilization ───────────────────────────────────────────────

/** Units listed as not having worked. */
const IDLE_ROWS = 15;
/** A group is called the weakest when this far below the fleet's share. */
const CLEARLY_BEHIND = 0.05;

function p4(rep, ctx) {
  const u = rep.use;
  const reporting = u.reporting ?? u.units;
  // Every share on this page is of the units that sent data, the fleet's and each group's alike:
  // a group reckoned against units we never heard from would read as idle when it is only unseen.
  const shareOf = workedShareOf;
  const groups = [...u.byGroup].filter((g) => g.units > 0).sort((x, y) => (shareOf(y) ?? -1) - (shareOf(x) ?? -1));
  const avg = reporting ? u.worked / reporting : 0;
  // Only the units that sent data: nothing can be said of the work of one that did not (a report
  // saved before 1 Jan 2027 does not say which those are, and keeps its list)
  const idle = (u.idle ?? []).filter((r) => !r.noData);
  const shown = idle.slice(0, IDLE_ROWS);
  const worstGroup = [...groups].sort((a, b) => notWorking(b) - notWorking(a))[0];
  const weakest = groups.filter((g) => shareOf(g) != null).pop();
  const behind = weakest && avg - shareOf(weakest) >= CLEARLY_BEHIND ? weakest : null;
  const bandCols = [['Activity'], ['25+ days', true], ['21+ days', true], ['15+ days', true]];
  const bandDataCurrent = (bands) => ['twentyFivePlus', 'twentyOnePlus', 'fifteenPlus'].every((key) => Number.isFinite(bands?.[key]));
  const bandsCurrent = u.split
    ? bandDataCurrent(u.split.dayBands?.machinery) && bandDataCurrent(u.split.dayBands?.vehicles)
    : bandDataCurrent(u.dayBands);
  const bandRow = (label, bands, key) => [
    esc(label),
    ...['twentyFivePlus', 'twentyOnePlus', 'fifteenPlus'].map((band) => (
      bandsCurrent && Number.isFinite(bands?.[band]) ? F(`${key}.${band}`, n0(bands[band])) : '–'
    )),
  ];
  const bandRows = u.split
    ? [
      bandRow('Machinery and equipment (engine days)', u.split.dayBands?.machinery, 'use.split.dayBands.machinery'),
      bandRow('Other vehicles (moved days)', u.split.dayBands?.vehicles, 'use.split.dayBands.vehicles'),
    ]
    : [bandRow('Units (active days)', u.dayBands, 'use.bands')];
  const dayGroupCols = [['Group'], ['Units reaching 25+ days', true], ['Most worked unit'], ['Days active / month', true]];
  const dayGroupRows = (u.dayGroups ?? []).map((g) => {
    const key = `use.dayGroups.${g.kind}`;
    const share = g.share25Plus == null ? '–' : F(`${key}.share25Plus`, pct(g.share25Plus));
    const top = g.topUnit;
    return [
      esc(g.label),
      `${F(`${key}.units25Plus`, n0(g.units25Plus))} / ${n0(g.reporting ?? g.units)} (${share})`,
      top ? `<span class="group-top-unit">${esc(top.plate)}</span>` : '–',
      top ? `${F(`${key}.topUnit.days`, n0(top.days))} days (${F(`${key}.topUnit.share`, pct(top.share))})` : '–',
    ];
  });
  // In service + these + no data = units in platform, so the cards add up (operator, 31 Dec 2026)
  const idleReporting = u.glance?.idleReporting ?? 0;
  const byDays = rep.group ? '' : `${secTitle('Units worked more than 25 days', 'group share; each group’s most-worked unit')}
${u.dayGroups ? table(dayGroupCols, dayGroupRows, null, 'group-day-table') : '<p class="none">Run the report again to calculate group activity.</p>'}
<p class="note">Group % is units reaching 25+ days ÷ the group’s units with data; top-unit % is qualifying days ÷ ${rep.period.complete ? 'calendar days in the month' : 'days in the month so far'}.</p>`;
  // What the page holds, in table rows: where the groups are many, the 25+ days table and the
  // insight go on a page of their own rather than off the foot of this one
  const chartRows = rep.group ? 0 : ctx.wide ? groups.length + 2.5 : groups.length + groups.filter((g) => !g.noDistance).length + 5;
  // On the wide page a longer list stands in two columns, so the page need not turn for it
  const idleCols = ctx.wide && shown.length > 6 ? 2 : 1;
  const idleDeep = Math.ceil(shown.length / idleCols);
  const rowsUsed = bandRows.length + 3 + chartRows + (idleReporting > 0 ? 1 : 0) + idleDeep + 3 + (byDays ? dayGroupRows.length + 4 : 0);
  const splits = Boolean(byDays) && rowsUsed > (ctx.wide ? 30 : 46);
  const insight = takeaway('n2.take.use',
    avg >= 0.6
      ? `<b>${n0(u.worked)} of the ${n0(reporting)} units with data worked this month (${pct(avg)})</b>${u.km > 0 ? `, covering ${n0(u.km)} km` : ''}.${behind ? ` ${esc(behind.label)} is the weakest group: ${n0(notWorking(behind))} of its ${n0(seen(behind))} units with data did not work.` : ''}`
      : `<b>${n0(Math.max(0, reporting - u.worked))} of the ${n0(reporting)} units with data did not work at all this month</b>${worstGroup && notWorking(worstGroup) ? `, ${n0(notWorking(worstGroup))} of them ${esc(worstGroup.label)}` : ''}. The ${splits ? 'table on the previous page' : 'table above'} starts that list, with the day each last moved. Whether that is repair, season, or simply no work asked of them is not something the trackers can say, and the ${n0(u.noData ?? 0)} units whose trackers sent nothing all month cannot be judged either way until the hardware is fixed.`);
  const idleTable = (list) => table([['Unit'], ['Group'], ['Last moved'], ['Tracker']], list.map((r) => [plate(r.plate), esc(r.group), dayWords(r.lastMoved), r.silent ? 'Silent' : 'Reporting']));
  const first = `<h1 class="sm">Fleet utilization</h1>
<div class="kpis" style="--n:5">
${kpi('Units in platform', F('use.units', n0(u.units)), rep.group ? esc(rep.group.label) : `${n0(rep.groups.length)} fleet ${plural(rep.groups.length, 'group')}`, 'truck')}
${kpi('Units in service', F('use.worked', n0(u.worked)), idleReporting > 0 ? `${F('use.glance.idleReporting', n0(idleReporting))} ${plural(idleReporting, 'other')} reported but did not work` : 'moved, or ran their engine', 'wheel')}
${kpi('Share of serviceable units', pct(avg), 'of the units reporting telemetry', 'bars')}
${kpi('Distance covered', `${F('use.km', n0(u.km))} <span>km</span>`, u.kmPerWorkingDay != null ? `${n0(u.kmPerWorkingDay)} km per working unit a day` : '', 'road')}
${kpi('No data received', F('use.glance.idleSilent', n0(u.noData ?? 0)), 'tracker silent for the period', 'nosignal')}
</div>
${idleReporting > 0 ? '<p class="note">In service: a vehicle moved 1 km or more in a day, or a machine ran its engine.</p>' : ''}
${secTitle('Active days by unit')}
${table(bandCols, bandRows, null, 'day-band-table')}
${!bandsCurrent ? '<p class="note">This saved report predates the current cumulative day bands. Run the report again to refresh these figures.</p>' : ''}
${rep.group ? '' : `<div class="wide2"><div>${secTitle('Share of each group that worked', `of the units with data · fleet average ${pct(avg)}`)}
<div class="chart">${bars(groups.map((g) => ({ label: g.label, value: shareOf(g), colour: shareOf(g) < avg ? P.red : P.teal, text: `${pct(shareOf(g))} of ${n0(seen(g))}` })), { max: 1 })}
${groups.some((g) => !seen(g)) ? `<p class="note">${esc(groups.filter((g) => !seen(g)).map((x) => x.label).join(', '))}: no unit sent any data this month, so no share can be taken.</p>` : ''}</div>
</div>
<div>${secTitle('Distance by group', 'km this month')}
<div class="chart">${bars(groups.filter((g) => !g.noDistance).map((g) => ({ label: g.label, value: g.km, text: `${n0(g.km)} km` })), { colour: P.navy })}</div></div></div>`}
${secTitle('Units that did not work', idle.length > shown.length ? `${n0(shown.length)} of ${n0(idle.length)} units that sent data` : idle.length ? `${n0(idle.length)} ${plural(idle.length, 'unit')} that sent data` : '')}
${!idle.length ? '<p class="none">Every unit that sent data worked.</p>' : idleCols === 1 ? idleTable(shown) : `<div class="two">${idleTable(shown.slice(0, idleDeep))}${idleTable(shown.slice(idleDeep))}</div>`}
${splits ? '' : `${byDays}
${insight}`}`;
  return splits ? [first, `<h1 class="sm">Fleet utilization (continued)</h1>
${byDays}
${insight}`] : first;
}

// ── Page 5: Cargo and weighbridge ───────────────────────────────────────────

/** Cane received and cane sent on, each with its own total: the two are the same cane weighed twice. */
function caneWeighed(w) {
  const f = w.flow;
  const sent = f.transferred.tonnes > 0;
  const avg = (x) => (x.loads ? x.tonnes / x.loads : null);
  // The busiest points by name and the rest on one line, so that the rows add up to the total
  const points = f.points.slice(0, 8);
  const rest = f.points.slice(8);
  const restOf = (kind, x) => rest.reduce((t, c) => t + c[kind][x], 0);
  const leftOver = (kind, x) => n0(Math.round(f[kind][x]) - points.reduce((t, c) => t + Math.round(c[kind][x]), 0));
  const restRow = rest.length ? [[`${n0(rest.length)} other ${plural(rest.length, 'point')}`, leftOver('received', 'loads'), leftOver('received', 'tonnes'), n1(avg({ loads: restOf('received', 'loads'), tonnes: restOf('received', 'tonnes') })), ...(sent ? [leftOver('transferred', 'tonnes')] : [])]] : [];
  const split = (list, total) => { const groups = wholeTonnes(list, total); return splitBar([
    ...groups.filter((g) => g.key).slice(0, 4).map((g, i) => ({ label: g.label, value: g.tonnes, colour: [P.navy, P.teal, '#5a7c9e', P.amber][i], text: `${n0(g.tonnes)} t` })),
    ...groups.filter((g) => !g.key).map((g) => ({ label: g.label, value: g.tonnes, colour: P.track, light: true, text: `${n0(g.tonnes)} t` })),
  ]); };
  return `<h1 class="sm">Cargo and weighbridge</h1>
<div class="kpis" style="--n:${sent ? 5 : 4}">
${kpi('Cane received', `${n0(f.received.tonnes)} <span>t</span>`, 'net weight this month', 'box')}
${sent ? kpi('Sent to the factory', `${n0(f.transferred.tonnes)} <span>t</span>`, `${n0(f.transferred.loads)} loads from the outstations`, 'box') : ''}
${kpi('Loads received', n0(f.received.loads), `over ${n0(f.days)} ${plural(f.days, 'day')}`, 'truck')}
${kpi('Average load', `${n1(avg(f.received))} <span>t</span>`, 'per load received', 'bars')}
${kpi('Vehicles weighed', n0(w.units), 'at least one load', 'wheel')}
</div>
<div${sent ? ' class="two"' : ''}><div>${secTitle('Cane received by group', `${n0(f.received.tonnes)} t in total`)}
<div class="chart">${split(f.byGroup, f.received.tonnes)}</div></div>
${sent ? `<div>${secTitle('Cane sent to the factory by group', `${n0(f.transferred.tonnes)} t in total`)}
<div class="chart">${split(f.transferredByGroup, f.transferred.tonnes)}</div></div>` : ''}</div>
<div class="wide2"><div>${secTitle('Cane received by week')}
<div class="chart">${bars(f.byWeek.map((x) => ({ label: x.label, value: x.tonnes, text: `${n0(x.tonnes)} t` })), { colour: P.navy })}</div></div>
<div>${secTitle('Cane by weighing point', 'busiest first')}
${table([['Weighing point'], ['Loads received', 1], ['Received, t', 1], ['Average load, t', 1], ...(sent ? [['Sent on, t', 1]] : [])],
    [...points.map((c) => [esc(c.label), n0(c.received.loads), n0(c.received.tonnes), n1(avg(c.received)), ...(sent ? [n0(c.transferred.tonnes)] : [])]), ...restRow],
    ['All points', n0(f.received.loads), n0(f.received.tonnes), n1(avg(f.received)), ...(sent ? [n0(f.transferred.tonnes)] : [])])}</div></div>
${takeaway('n2.take.wb',
    `<b>${n0(f.received.tonnes)} t</b> of sugarcane was received over ${n0(f.received.loads)} loads, an average of ${n1(avg(f.received))} t a load${f.busiestWeek ? `, busiest in ${esc(f.busiestWeek.label)} with ${n0(f.busiestWeek.tonnes)} t` : ''}.`
    + `${sent ? ` The outstations sent <b>${n0(f.transferred.tonnes)} t</b> on to the factory.` : ''}`)}`;
}

function pW(rep) {
  const w = rep.weighbridge;
  if (w.flow?.byWeek && !rep.group) return caneWeighed(w);
  const byGroup = wholeTonnes(w.byGroup, w.tonnes);
  const off = byGroup.find((g) => !g.key);
  const ours = byGroup.filter((g) => g.key);
  const points = w.byCentre.slice(0, 8);
  const rest = w.byCentre.slice(8);
  const restLoads = rest.reduce((t, c) => t + c.loads, 0);
  const restRow = rest.length ? [[`${n0(rest.length)} other ${plural(rest.length, 'point')}`, n0(restLoads), n0(Math.round(w.tonnes) - points.reduce((t, c) => t + Math.round(c.tonnes), 0)), n1(restLoads ? rest.reduce((t, c) => t + c.tonnes, 0) / restLoads : null)]] : [];
  const parts = [
    ...ours.slice(0, 4).map((g, i) => ({ label: g.label, value: g.tonnes, colour: [P.navy, P.teal, '#5a7c9e', P.amber][i], text: `${n0(g.tonnes)} t` })),
    ...(off ? [{ label: 'Not on the platform', value: off.tonnes, colour: P.track, light: true, text: `${n0(off.tonnes)} t` }] : []),
  ];
  return `<h1 class="sm">Cargo and weighbridge</h1>
<div class="kpis" style="--n:4">
${kpi('Tonnage weighed', `${F('wb.tonnes', n0(w.tonnes))} <span>t</span>`, 'net weight this month', 'box')}
${kpi('Loads weighed', F('wb.loads', n0(w.loads)), `over ${n0(w.days)} ${plural(w.days, 'day')}`, 'truck')}
${kpi('Average load', `${n1(w.avgTonnes)} <span>t</span>`, 'per load weighed', 'bars')}
${kpi('Vehicles weighed', n0(w.units), 'at least one load', 'wheel')}
</div>
${rep.group ? '' : `${secTitle('Tonnage by group', `${n0(w.tonnes)} t in total`)}
<div class="chart">${splitBar(parts)}${off ? `<p class="note">${n0(off.tonnes)} t (${pct(off.tonnes / w.tonnes)}) was weighed on vehicles that are not on the platform, so nothing else in this report covers them.</p>` : ''}</div>`}
<div class="wide2"><div>${secTitle('Tonnage by week')}
<div class="chart">${bars(w.byWeek.map((x) => ({ label: x.label, value: x.tonnes, text: `${n0(x.tonnes)} t` })), { colour: P.navy })}</div></div>
<div>${secTitle('Tonnage by weighing point', 'busiest first')}
${table([['Weighing point'], ['Loads', 1], ['Tonnage, t', 1], ['Average load, t', 1]],
    [...points.map((c) => [esc(c.label), n0(c.loads), n0(c.tonnes), n1(c.loads ? c.tonnes / c.loads : null)]), ...restRow],
    ['All points', n0(w.loads), n0(w.tonnes), n1(w.avgTonnes)])}</div></div>
${takeaway('n2.take.wb',
    `<b>${n0(w.tonnes)} t</b> was weighed over ${n0(w.loads)} loads this month, an average of ${n1(w.avgTonnes)} t a load${w.busiestWeek ? `, busiest in ${esc(w.busiestWeek.label)} with ${n0(w.busiestWeek.tonnes)} t` : ''}. `
    + `${off && w.tonnes ? `<b>${pct(off.tonnes / w.tonnes)} of it rode on vehicles that are not on the platform</b>, so this page is the only place those loads appear at all.` : 'Every load was carried by a vehicle on the platform.'}`)}`;
}

// ── Page 6: System health ───────────────────────────────────────────────────

const FAULT_KIND_LABELS = {
  gnss_fault: 'GNSS fault',
  // The vehicle battery feeding the tracker, not the probe's own cell.
  power_cut: 'Vehicle battery disconnected',
  fuel_probe_status: 'Probe status',
  fuel_probe_battery: 'Probe battery',
  fuel_probe_fault: 'Probe fault',
};
const faultKindLabel = (kind) => FAULT_KIND_LABELS[kind] ?? kind;
/** The kind and its message, said once where the message opens with the kind's own words. */
const faultText = ({ kind, detail }) => (!detail ? faultKindLabel(kind) : detail.startsWith(faultKindLabel(kind)) ? detail : `${faultKindLabel(kind)} — ${detail}`);

/** Table rows a System health page has room for: under the cards and the chart, and on a page of its own. */
const HEALTH_ROWS = { wide: { first: 21, next: 31, columns: 2 }, tall: { first: 39, next: 49, columns: 1 } };

/** A row's height in lines of the table: a long error type folds, sooner in a half-width column. */
const rowLines = (row, half) => {
  const longest = Math.max(...row.map((c) => String(c).replace(/<[^>]*>/g, '').length));
  return 1 + 0.65 * (Math.ceil(longest / (half ? 73 : 120)) - 1);
};

/**
 * The page's tables dealt over as many pages as they need, the insight closing the last: a fleet with
 * many faults had its last rows, its open cases and the insight cut off at the foot (December 2026).
 * @param {{ title: string, cols: any[], rows: any[], none: string }[]} blocks
 */
function healthPages(head, blocks, insight, room) {
  const pages = [head]; let left = room.first;
  const turn = () => { pages.push('<h1 class="sm">System health and maintenance (continued)</h1>'); left = room.next; };
  const add = (html, rows) => { pages[pages.length - 1] += html; left -= rows; };
  for (const b of blocks) {
    if (!b.rows.length) { if (left < 3) turn(); add(`<div>${secTitle(b.title)}${b.none}</div>`, 3); continue; }
    for (let i = 0; i < b.rows.length;) {
      if (left < 3 + Math.min(3, b.rows.length - i)) turn();
      // On the wide page a long list runs in two columns, which halves its pages
      const columns = room.columns > 1 && b.rows.length - i > left - 3 ? room.columns : 1;
      const lines = (list) => list.reduce((n, row) => n + rowLines(row, columns > 1), 0);
      // The first column takes its rows up to the foot, or half of what is left where all of it fits
      const fit = (from, most) => { let n = from, used = 0; while (n < b.rows.length && (n === from || used + rowLines(b.rows[n], columns > 1) <= most)) used += rowLines(b.rows[n++], columns > 1); return n; };
      const mid = fit(i, columns > 1 ? Math.min(left - 3, lines(b.rows.slice(i)) / 2 + 1) : left - 3);
      const end = columns > 1 ? fit(mid, left - 3) : mid;
      const one = b.rows.slice(i, mid), two = b.rows.slice(mid, end);
      const body = columns === 1 ? table(b.cols, one) : `<div class="two">${table(b.cols, one)}${table(b.cols, two)}</div>`;
      add(`<div>${secTitle(i ? `${b.title} (continued)` : b.title)}${body}</div>`, Math.max(lines(one), lines(two)) + 3);
      i = end;
    }
  }
  if (left < 4) turn();
  add(insight, 4);
  return pages;
}

function pH(rep, ctx) {
  const w = rep.wialon;
  const s = w?.insights;
  const available = Boolean(s && Array.isArray(s.byKind));
  const byKind = (s?.byKind ?? []).slice().sort((a, b) => b.episodes - a.episodes || a.kind.localeCompare(b.kind));
  const probeFaults = byKind.filter((row) => row.kind.startsWith('fuel_probe'));
  const gnss = byKind.find((row) => row.kind === 'gnss_fault');
  const gnssEpisodes = w?.gnssEpisodes ?? gnss?.episodes ?? 0;
  // One unit with half the GNSS faults or more is named: it is one repair, not a fleet's problem
  const gnssTop = gnss?.top && gnss.units > 1 && gnss.top.episodes / gnss.episodes >= 0.5 ? `, ${n0(gnss.top.episodes)} of the faults on ${plate(gnss.top.plate)}` : '';
  const gnssHours = w?.gnssHours ?? Math.round((gnss?.seconds ?? 0) / 3600);
  const probeEpisodes = w?.probeEpisodes ?? probeFaults.reduce((sum, row) => sum + row.episodes, 0);
  const probeUnits = Number.isFinite(w?.probeUnits) ? w.probeUnits : null;
  const statusesAvailable = Array.isArray(w?.openDetails) && Array.isArray(w?.resolvedDetails);
  const resolvedEpisodes = w?.resolvedEpisodes ?? (w?.resolvedDetails ?? []).reduce((sum, row) => sum + row.episodes, 0);
  const unresolvedEpisodes = w?.unresolvedEpisodes ?? (w?.openDetails ?? []).reduce((sum, row) => sum + row.episodes, 0);
  const faultRows = [
    ...(w?.openDetails ?? []).map((row) => ({ ...row, status: 'Open' })),
    ...(w?.resolvedDetails ?? []).map((row) => ({ ...row, status: 'Resolved' })),
  ].map((row) => [
    esc(faultText(row)),
    row.status,
    n0(row.episodes),
    n0(row.units),
  ]);
  const openCaseRows = (w?.openCases ?? []).map((row) => [
    plate(row.plate),
    esc(faultText(row)),
    esc(whenLabel(row.startedAt)),
  ]);
  const openCasesAvailable = Array.isArray(w?.openCases);
  const openNow = s?.openNow ?? 0;
  const resolvedInsight = unresolvedEpisodes === 0
    ? `<b>${F('wialon.resolvedEpisodes', n0(resolvedEpisodes))} resolved; no tracker faults remain open.</b>`
    : `<b>${F('wialon.resolvedEpisodes', n0(resolvedEpisodes))} resolved; ${F('wialon.unresolvedEpisodes', n0(unresolvedEpisodes))} remain open.</b>`;
  const takeawayText = !available
    ? 'Wialon fault data is unavailable for this report.'
    : statusesAvailable
      ? `${resolvedInsight} ${F('wialon.insights.episodes', n0(s.episodes))} recorded in ${esc(rep.period.label)} across ${F('wialon.insights.units', n0(s.units))} ${plural(s.units, 'unit')}.`
      : openNow === 0
      ? `All tracker faults recorded in ${esc(rep.period.label)} are resolved. ${n0(s.episodes)} episodes across ${n0(s.units)} ${plural(s.units, 'unit')}.`
      : `<b>${n0(openNow)} tracker ${plural(openNow, 'fault')} still open.</b> ${n0(s.episodes)} recorded in ${esc(rep.period.label)} across ${n0(s.units)} ${plural(s.units, 'unit')}.`;
  const unavailable = '<p class="none">Wialon fault data is unavailable for this report.</p>';
  const blocks = [
    { title: 'Faults by error type and status', cols: [['Error type'], ['Status'], ['Episodes', 1], ['Units affected', 1]],
      rows: available && statusesAvailable ? faultRows : [],
      none: !available ? unavailable : !statusesAvailable ? '<p class="none">Run the report again to include resolved fault statuses.</p>' : '<p class="none">No fault cases recorded this month.</p>' },
    { title: 'Open cases by unit', cols: [['Unit'], ['Error type'], ['Opened (EAT)']],
      rows: available && openCasesAvailable ? openCaseRows : [],
      none: !available ? unavailable : !openCasesAvailable ? '<p class="none">Run the report again to load unit-level open cases.</p>' : '<p class="none">No open cases.</p>' },
  ];
  const head = `<h1 class="sm">System health and maintenance</h1>
    <div class="kpis" style="--n:3">
    ${kpi('Units with faults', available ? F('wialon.insights.units', n0(s.units)) : '–', available ? `${F('wialon.insights.episodes', n0(s.episodes))} episodes${statusesAvailable ? `, <b>${F('wialon.resolvedEpisodes', n0(resolvedEpisodes))} resolved</b>, <b>${F('wialon.unresolvedEpisodes', n0(unresolvedEpisodes))} unresolved</b>` : ', fault status unavailable'}` : 'Wialon data unavailable', 'nosignal')}
${kpi('GNSS faults', available ? F('wialon.gnssEpisodes', n0(gnssEpisodes)) : '–', available ? `${F('wialon.gnssHours', n0(gnssHours))} ${plural(gnssHours, 'hour')} total${gnssTop}` : 'Wialon data unavailable', 'gauge')}
${kpi('Probe faults', available ? F('wialon.probeEpisodes', n0(probeEpisodes)) : '–', available ? probeUnits == null ? 'Unit count unavailable' : `${F('wialon.probeUnits', n0(probeUnits))} ${plural(probeUnits, 'unit')} affected` : 'Wialon data unavailable', 'drop')}
</div>
    <div>${secTitle('Fault episodes by type')}
    <div class="chart">${available ? bars(byKind.map((row) => ({ label: faultKindLabel(row.kind), value: row.episodes, text: n0(row.episodes) }))) : '<p class="none">Wialon fault data is unavailable for this report.</p>'}</div></div>`;
  const room = HEALTH_ROWS[ctx.wide ? 'wide' : 'tall'];
  return healthPages(head, blocks, takeaway('n2.take.health', takeawayText), { ...room, first: room.first - Math.max(0, byKind.length - 5) });
}

// ── Page 7: The month week by week ──────────────────────────────────────────

/** Rising, falling or steady between the first and the last week, in plain words. */
export function direction(first, last) {
  if (!Number.isFinite(first) || !Number.isFinite(last) || !first) return null;
  const d = (last - first) / first;
  if (Math.abs(d) < 0.1) return { word: 'about the same as the first', down: null };
  return d > 0 ? { word: `up ${pct(d)} on the first`, down: false } : { word: `down ${pct(-d)} on the first`, down: true };
}

/**
 * One week chart: the bars, and whether the last week stands above or below the first. The two are
 * compared on a daily average, as on page 1: the last week has 8 to 10 days against the first's
 * seven. `perDay`: an item's own daily figure, where its value over its days is not one.
 */
function weekChart(rep, title, items, colour, better = 'down', what = 'per day, ') {
  const list = items.map((x, i) => {
    const days = weekDays(rep.weeks[i], rep.period);
    return 'perDay' in x ? x.perDay : Number.isFinite(x.value) && days > 0 ? x.value / days : null;
  }).filter(Number.isFinite);
  const dir = direction(list[0], list[list.length - 1]);
  const good = dir && dir.down != null ? (better === 'down') === dir.down : null;
  const tone = good == null ? P.mut : good ? P.teal : P.red;
  const mark = good == null ? '' : dir.down ? '▼ ' : '▲ ';
  return `<div>${secTitle(title)}<div class="chart">${bars(items, { colour })}
${dir ? `<div class="trend" style="color:${tone}">${mark}${esc(`${what}last week ${dir.word}`)}</div>` : ''}</div></div>`;
}

function p7(rep, ctx) {
  const s = rep.safety; const f = rep.fuel; const u = rep.use; const m = rep.monitoring;
  const wb = rep.weighbridge;
  const r = m.repairs;
  const intro = ctx.history?.length
    ? 'The charts below break the month down by week, so a change inside the month is not lost in its total.'
    : `No previous reporting period is available for ${esc(ctx.companyName)}, so there is no historical data for comparison. The charts provide a weekly breakdown of this month's performance and will establish the baseline for comparison in subsequent reports.`;
  const cane = rep.group ? null : wb?.flow?.byWeek;
  const charts = [
    cane
      ? weekChart(rep, 'Cane received', cane.map((w) => ({ label: w.label, value: w.tonnes, text: `${n0(w.tonnes)} t` })), P.navy, 'up')
      : wb
      ? weekChart(rep, 'Tonnage weighed', wb.byWeek.map((w) => ({ label: w.label, value: w.tonnes, text: `${n0(w.tonnes)} t` })), P.navy, 'up')
      : weekChart(rep, 'Distance covered', u.weeks.map((w) => ({ label: w.label, value: w.km, text: `${n0(w.km)} km` })), P.navy, 'up'),
    weekChart(rep, 'Units that moved', u.weeks.map((w) => ({ label: w.label, value: w.moved ?? null, perDay: w.movedPerDay ?? null })), P.teal, 'up', 'units moving per day, '),
    weekChart(rep, 'Overspeeds', s.weeks.map((w) => ({ label: w.label, value: w.events })), P.red, 'down'),
    r?.weeks
      ? weekChart(rep, 'Repairs opened', r.weeks.map((w) => ({ label: w.label, value: w.opened, text: `${n0(w.opened)} in, ${n0(w.released)} out` })), P.amber, 'down')
      : weekChart(rep, 'Confirmed theft, litres', f.weeks.map((w) => ({ label: w.label, value: w.theftL, text: `${n0(w.theftL)} L` })), P.amber, 'down'),
  ];
  return `<h1 class="sm">The month in detail</h1>
<div class="narrative">${W('n2.weeks.intro', intro)}</div>
<div class="two">${charts[0]}${charts[1]}</div>
<div class="two">${charts[2]}${charts[3]}</div>`;
}

// ── The document ────────────────────────────────────────────────────────────

/**
 * `texts`: what was typed over a generated sentence (the screen's edits.texts), so a rewritten
 * paragraph survives a reload. `marks`: show in the preview what can be corrected; never the PDF.
 *
 * The pages are fixed, one per theme, so nothing is laid out again after the fonts load the way
 * the live document does (lib/execReportDoc packPages). A page's blocks are kept few enough to fit.
 */
export function execReport2Html(rep, { companyName, orgCode, logos, now = Date.now(), marks = false, texts = {}, history = [], landscape = false }) {
  MARK = { edited: rep.edited ?? new Set(), marks, texts: texts ?? {} };
  // A fleet group's report names the group in its reference and its file (operator, 23 Dec 2026)
  const groupSlug = rep.group ? String(rep.group.label).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') : '';
  const baseNo = reportNumber('MR2', orgCode, now);
  // "MR2-SUKARI-TRACTORS-20261223-1005"
  const reportNo = groupSlug ? baseNo.replace(/^(MR2-[A-Z0-9]+)-/, `$1-${groupSlug.replace(/-/g, '').slice(0, 12).toUpperCase()}-`) : baseNo;
  const ctx = { companyName, logos, reportNo, history, wide: landscape };
  const main = [
    ['Executive summary', p1],
    ['Fuel', p2],
    ['Safety performance', p3],
    ['Worst offenders', pOff],
    ['Fleet utilization', p4],
    rep.weighbridge && ['Cargo and weighbridge', pW],
    ['System health', pH],
    ['The month in detail', p7],
  ].filter(Boolean);
  // A theme with more rows than a page holds comes back as several
  const bodies = main.flatMap(([section, build]) => [build(rep, ctx)].flat().map((body) => ({ section, body })));
  const total = bodies.length;
  const pages = bodies.map(({ section, body }, i) => pageHtml({ n: i + 1, total, section, body, ctx }));
  return {
    reportNo: ctx.reportNo,
    filename: `Monthly-Report-2-${String(orgCode ?? 'fleet').toUpperCase()}${groupSlug ? `-${groupSlug}` : ''}-${rep.period.key}.pdf`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Monthly report 2 ${esc(companyName)} ${esc(rep.period.label)}${rep.group ? ` ${esc(rep.group.label)}` : ''}</title><style>${CSS(landscape)}${marks ? MARK_CSS : ''}</style></head><body>${pages.join('\n')}</body></html>`,
  };
}
