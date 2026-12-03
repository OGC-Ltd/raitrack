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

import { esc } from './letterhead';
import { reportNumber } from './reportLetterhead';
import { C, n0, n1, pct, icon } from './monthlyReportDoc';
import { timeWords } from './execReportDoc';
import { KES_PER_LITRE } from '../api/analytics';

/** The design's palette (3 December 2026 sample), on our letterhead. */
const P = {
  navy: '#0b2545', ink: '#1a2233', mut: '#6b7a90', soft: '#8895a7',
  line: '#dde4ee', wash: '#f8fafd', rule: '#eef1f6',
  teal: '#0d7a6f', red: '#c0392b', amber: '#f59e0b', track: '#eef2f6',
};

const dmy = (ms) => { if (!Number.isFinite(ms)) return '–'; const s = new Date(ms + 3 * 3_600_000).toISOString(); return `${s.slice(8, 10)}/${s.slice(5, 7)}`; };
const dayWords = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : 'Before the month');
const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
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
.kpi .val span { font-size:9pt; color:rgba(255,255,255,.7); font-weight:500 }
.kpi .sub { font-size:7.3pt; color:rgba(255,255,255,.78); margin-top:.8mm; line-height:1.3 }
.sec-title { font-size:11pt; font-weight:700; color:${P.navy}; border-bottom:.8pt solid ${P.navy}; padding-bottom:1.4mm; margin:5mm 0 3mm; display:flex; justify-content:space-between; align-items:flex-end }
.sec-title:first-child { margin-top:0 }
.sec-title small { font-weight:500; font-size:7.6pt; color:${P.soft} }
.narrative { font-size:9.4pt; line-height:1.65; color:#3a475c; margin-bottom:3mm }
.narrative b, .narrative .num { font-weight:800; color:${P.navy} }
.story-grid { display:grid; grid-template-columns:1fr 1fr; gap:3mm }
.story-card { border-left:1mm solid ${P.navy}; background:${P.wash}; padding:2.8mm 3.2mm; border-radius:0 1.2mm 1.2mm 0 }
.story-card .ch { font-size:6.9pt; letter-spacing:.1em; text-transform:uppercase; color:${P.teal}; font-weight:700; margin-bottom:.6mm }
.story-card .hd { font-size:9.6pt; font-weight:700; color:${P.navy}; margin-bottom:.6mm }
.story-card .bd { font-size:8.2pt; color:#5a6b80; line-height:1.4 }
table { width:100%; border-collapse:collapse; font-size:8.6pt }
th { background:#f4f6f9; color:${P.navy}; text-align:left; padding:1.8mm 1.8mm; font-weight:700; font-size:7.3pt; text-transform:uppercase; letter-spacing:.3pt; border-bottom:.8pt solid ${P.line} }
td { padding:1.7mm 1.8mm; border-bottom:.4pt solid ${P.rule} }
tr:nth-child(even) td { background:#fafbfc }
tr.all td { font-weight:700; background:#f4f6f9 }
.r { text-align:right }
.alert { border-left:1mm solid ${P.red}; background:#fdf0ee; padding:3.2mm 3.6mm; border-radius:1.2mm; margin-bottom:3.5mm; display:flex; justify-content:space-between; align-items:center }
.alert b { color:${P.red}; font-size:7.8pt; text-transform:uppercase; letter-spacing:.4pt }
.alert .sub { font-size:8.2pt; color:${P.mut} }
.alert .big { font-size:19pt; font-weight:800; color:${P.ink}; white-space:nowrap }
.alert .big span { font-size:9pt; font-weight:500; color:${P.mut} }
.ok { border-left-color:${P.teal}; background:#e8f8f5 } .ok b { color:${P.teal} }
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
.take { background:${P.wash}; border:.5pt solid ${P.line}; border-left:1mm solid ${P.teal}; padding:2.6mm 3.2mm; border-radius:0 1.2mm 1.2mm 0; margin-top:auto }
.take .tt { font-size:7.2pt; letter-spacing:.1em; text-transform:uppercase; color:${P.teal}; font-weight:700; margin-bottom:.6mm }
.take p { font-size:9pt; line-height:1.6; color:#3a475c } .take b { color:${P.navy}; font-weight:700 }
.foot { display:flex; justify-content:space-between; gap:6mm; color:${P.soft}; font-size:7.2pt; padding:2mm 11mm 3mm; border-top:.5pt solid ${P.line}; flex:none }
.none { color:${P.soft}; font-style:italic; padding:1mm 0; font-size:8.4pt }
.note { font-size:7.3pt; color:${P.soft}; margin-top:1mm }
.trend { font-size:7.5pt; font-weight:700; margin-top:1.4mm; text-align:right }
.notes li { min-height:5.2mm; padding:0 0 1mm .6mm; margin-bottom:2mm; border-bottom:.5pt solid ${P.line}; font-size:9pt }
ol.notes { padding-left:4.4mm }
.sign { display:grid; grid-template-columns:repeat(3,1fr); gap:7mm; margin-top:4mm }
.sign div { border-top:.5pt solid ${P.ink}; padding-top:1.4mm; font-size:7.8pt; color:${P.mut} }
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
.overview { column-count:2; column-gap:9mm }
.overview .narrative { break-inside:avoid }
.sec-title { margin:3.4mm 0 2.4mm; font-size:10.4pt }
.kpis { gap:2.6mm } .kpi { min-height:19mm; padding:2.6mm 3mm }
.kpi .val { font-size:14pt }
.take p { font-size:8.6pt }
table { font-size:8.2pt } td { padding:1.3mm 1.6mm } th { padding:1.4mm 1.6mm }
.row { margin-bottom:1.8mm }
.trio { grid-template-columns:1fr 1fr 1fr; gap:7mm }
.wide2 { grid-template-columns:1fr 1fr; gap:7mm }
.ring svg { width:78px; height:78px }
` : ''}
/* Trend analysis: one little column of weeks per breach, side by side */
.wkgrid { display:grid; grid-template-columns:repeat(var(--n,4), 1fr); gap:4mm }
.wkt { font-size:7.4pt; font-weight:700; color:${P.navy}; margin-bottom:1.6mm; white-space:nowrap }
.wkt i { display:inline-block; width:2.2mm; height:2.2mm; border-radius:.4mm; margin-right:1.4mm }
.wkrow { display:flex; align-items:flex-end; gap:1.6mm; height:20mm }
.wk { flex:1; display:flex; flex-direction:column; justify-content:flex-end; align-items:center; height:100% }
.wkb { width:100%; border-radius:.6mm .6mm 0 0; min-height:.6mm }
.wk span { font-size:6.8pt; font-weight:700; color:${P.navy}; margin-top:.6mm }
.wk em { font-size:6pt; color:${P.soft}; font-style:normal }
/* The summary page carries the most: sentences, four cards and the focus table. It is set a
   little tighter so all four rows of the table stay on it. */
.tight .narrative { font-size:8.8pt; margin-bottom:2.4mm }
.tight .sec-title { margin:3.6mm 0 2.4mm }
.tight .story-card { padding:2.4mm 2.8mm }
.tight .advisory td { padding:1.5mm 1.8mm; font-size:8.2pt }
.tight .kpi .sub { font-size:7pt }
`;

/** The preview's marks: what can be corrected, and what was. Never in the PDF. */
const MARK_CSS = `
.fig, [data-fig], [data-txt] { cursor:pointer }
.fig:hover, [data-txt]:hover { outline:1px dashed ${C.gold}; outline-offset:1px }
.fig.ed, li.ed, span.ed { background:#fbecc9; box-shadow:0 0 0 1px #e6c27a }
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

function table(cols, list, all = null) {
  if (!list.length) return '<p class="none">Nothing recorded this month.</p>';
  const cell = (c, i) => `<td${cols[i][1] ? ' class="r"' : ''}>${c ?? '–'}</td>`;
  return `<table><thead><tr>${cols.map(([h, r]) => `<th${r ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${list.map((row) => `<tr>${row.map(cell).join('')}</tr>`).join('')}${all ? `<tr class="all">${all.map(cell).join('')}</tr>` : ''}</tbody></table>`;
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
  return `<div class="page">
<div class="lh"><img class="rai" src="${ctx.logos.rai}" alt="RAI Group"><span class="sec">${esc(section)}</span><img class="ogc" src="${ctx.logos.ogc}" alt="OGC Monitoring"></div>
<div class="body">${body}</div>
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
  const u = rep.use; const s = rep.safety; const f = rep.fuel; const m = rep.monitoring;
  const reporting = u.reporting ?? u.units;
  const wb = rep.weighbridge;
  const num = (x) => `<span class="num">${x}</span>`;
  const out = [];

  // 1 ── the fleet in service, the distance it covered and the fuel it drew
  const litres = f.filled?.total ?? null;
  out.push(`During the month, ${num(n0(u.worked))} of the ${num(n0(reporting))} units reporting telemetry were in active service, `
    + `covering ${num(`${n0(u.km)} km`)}`
    + `${litres != null
      ? ` and drawing ${num(`${n0(litres)} litres`)} of fuel, estimated to be ${num(`KSh ${n0(litres * KES_PER_LITRE)}`)} at a standard rate of KSh ${n0(KES_PER_LITRE)} per litre (figures estimated as per the fuel probes). `
        + 'This represents fuel dispensed into tanks rather than fuel consumed.'
      : '. Fuel dispensing was not recorded for the period.'}`);

  // 2 ── the weighbridges, for the organisations that run them
  if (wb) {
    const named = wb.byGroup.filter((g) => g.key && g.tonnes > 0).slice(0, 3);
    const off = wb.byGroup.find((g) => !g.key);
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
  const share = (b) => `${esc(b.words)} at ${num(pct(b.value / total))}`;
  out.push(`${f.cases.length
    ? `${upper(countWords(f.cases.length))} confirmed ${plural(f.cases.length, 'case')} of fuel theft ${f.cases.length === 1 ? 'was' : 'were'} recorded during the period, `
      + `totalling ${num(`${n0(f.theftL)} litres`)} across ${countWords(f.theftUnits)} ${plural(f.theftUnits, 'unit')}`
    : 'No confirmed case of fuel theft was recorded during the period'}`
    + `${total
      ? `, alongside ${num(n0(total))} policy ${plural(total, 'breach', 'breaches')}. `
        + `${upper(esc(ranked[0].words))} represented the largest share of policy breaches at ${num(pct(ranked[0].value / total))}`
        + `${ranked.length > 1 ? `, followed by ${listWords(ranked.slice(1).map(share))}` : ''}.`
      : ', and no policy breach was recorded.'}`);

  // 4 ── equipment status, worst first, closing on the probes
  const faults = [
    { n: f.probes.notReporting, probe: true, words: (n) => `fuel ${plural(n, 'probe')} returned no data` },
    { n: m.silent.length, words: (n) => `${plural(n, 'tracker')} ${n === 1 ? 'was' : 'were'} silent at month end` },
    { n: m.repairs ? Math.max(0, m.repairs.raised - m.repairs.closed) : 0, words: (n) => `repair ${plural(n, 'request')} remained open` },
    // Named in full unless the probes were already named earlier in the sentence ("107 fuel probes
    // returned no data and 35 required calibration")
    { n: f.probes.uncalibrated, probe: true, words: (n, named) => (named ? 'required calibration' : `fuel ${plural(n, 'probe')} required calibration`) },
  ].filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const faultWords = faults.map((x, i) => `${num(n0(x.n))} ${esc(x.words(x.n, x.probe && faults.slice(0, i).some((y) => y.probe)))}`);
  out.push(faults.length
    ? `On equipment status, ${listWords(faultWords)}. `
      + `${f.probes.notReporting > 0
        ? `Fuel probes are the primary control against fuel loss: a probe that is not reporting cannot detect a drain, so restoring the ${num(n0(f.probes.notReporting))} affected ${plural(f.probes.notReporting, 'unit')} is the most material step toward reliable fuel monitoring.`
        : 'Each of these limits the fleet the report can account for until it is resolved.'}`
    : `Equipment status was sound: ${num(pct(m.reportingAll))} of trackers reported in every week of the period, and every fuel probe fitted is working.`);

  // A heading over each paragraph, so the page can be read a part at a time (operator, 3 Dec 2026).
  // The weighbridge part is only there for the organisations that have scales, so the headings are
  // paired with the paragraphs as they were built, not by position.
  const heads = ['Overall', ...(wb ? ['Weighbridge activities'] : []), 'Incidents', 'Tracking system and hardware'];
  return `<div class="overview">${out.map((html, i) => `<div class="part-h">${esc(heads[i] ?? '')}</div><div class="narrative">${W(`n2.over.${i}`, html)}</div>`).join('')}</div>`;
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

/** The three policy breaches, with the words the overview uses for each. */
function breachMix(s) {
  return [
    { key: 'seatbelt', words: 'seatbelt non-compliance', short: 'No seatbelt', value: s.seatbelt?.total ?? 0, colour: P.amber },
    { key: 'phone', words: 'phone use at the wheel', short: 'Phone use', value: s.phone?.total ?? 0, colour: '#7a6a9e' },
    { key: 'overspeed', words: 'overspeeding', short: 'Overspeeding', value: s.events, colour: P.red },
    { key: 'night', words: 'night driving', short: 'Night driving', value: s.night, colour: P.navy },
  ];
}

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
    { label: 'No seatbelt', name: 'seatbelt non-compliance', colour: P.amber, values: s.weeks.map((w) => w.seatbelt) },
    { label: 'Overspeeding', name: 'overspeeding', colour: '#7b2d26', values: s.weeks.map((w) => w.events) },
    { label: 'Night driving', name: 'night driving', colour: P.navy, values: s.weeks.map((w) => w.night) },
    { label: 'Confirmed theft, L', name: 'confirmed fuel theft', unit: 'litres', colour: P.red, values: f.weeks.map((w) => w.theftL) },
  ].filter((x) => x.values.some((v) => Number.isFinite(v) && v > 0));
  if (!series.length) return '<p class="none">No policy breach and no confirmed theft was recorded in any week, so there is no trend to report.</p>';

  // The sentence the operator approved on 3 Dec 2026:
  //   "Between the first and last weeks of the period, seatbelt non-compliance increased by 132%
  //    (188 to 436), night driving by 33% (260 to 346) and confirmed fuel theft from nil to
  //    26 litres; overspeeding remained broadly unchanged."
  // A measure that moved carries its percentage and both figures, so a large percentage off a
  // small base can be checked at once. The verb is said once per direction and not repeated.
  const steady = []; const movers = [];
  const amount = (x, v) => `${n0(v)}${x.unit ? ` ${x.unit}` : ''}`;
  let saidUp = false; let saidDown = false;
  for (const x of series) {
    const read = x.values.filter(Number.isFinite);
    const first = read[0]; const last = read[read.length - 1];
    const d = direction(first, last);
    if (!d) { movers.push(`${x.name} from nil to ${amount(x, last)}`); continue; }
    if (d.word.startsWith('about the same')) { steady.push(x.name); continue; }
    const said = d.down ? saidDown : saidUp;
    if (d.down) saidDown = true; else saidUp = true;
    movers.push(`${x.name}${said ? '' : d.down ? ' declined' : ' increased'} by ${pct(Math.abs((last - first) / first))} (${amount(x, first)} to ${amount(x, last)})`);
  }
  const sentence = movers.length
    ? `Between the first and last weeks of the period, ${listWords(movers)}`
      + `${steady.length ? `; ${listWords(steady)} remained broadly unchanged.` : '.'}`
    : `${countWords(series.length).replace(/^\w/, (c) => c.toUpperCase())} ${plural(series.length, 'measure')} closed the period broadly where ${series.length === 1 ? 'it' : 'they'} opened.`;

  const rows = series.map((x) => {
    const top = Math.max(...x.values.filter(Number.isFinite), 0) || 1;
    const cells = x.values.map((v, i) => {
      const h = Number.isFinite(v) ? Math.max(v > 0 ? 6 : 1.5, (v / top) * 100) : 0;
      return `<div class="wk"><div class="wkb" style="height:${h.toFixed(0)}%;background:${x.colour}"></div><span>${Number.isFinite(v) ? n0(v) : '–'}</span><em>${esc(weeks[i])}</em></div>`;
    }).join('');
    return `<div class="wkcol"><div class="wkt"><i style="background:${x.colour}"></i>${esc(x.label)}</div><div class="wkrow">${cells}</div></div>`;
  }).join('');
  return `<div class="chart"><div class="wkgrid" style="--n:${series.length}">${rows}</div></div>
<p class="narrative">${W('n2.trend', esc(sentence))}</p>`;
}

function p1(rep, ctx) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel;
  const reporting = u.reporting ?? u.units;
  const days = Math.round((rep.period.to - rep.period.from) / 86_400_000);
  const wb = rep.weighbridge;
  const fifth = wb
    ? kpi('Cargo weighed', `${F('wb.tonnes', n0(wb.tonnes))} <span>t</span>`, `across ${n0(wb.loads)} loads`, 'box')
    : rep.ops
      ? kpi('Tanker trips', F('ops.trips', n0(rep.ops.trips)), rep.ops.avgHours != null ? `${n1(rep.ops.avgHours)} h average, depot to MORL` : 'Depot to MORL', 'drop')
      : kpi('Trackers reporting', F('mon.reportingAll', pct(rep.monitoring.reportingAll)), 'every week of the month', 'bars');
  return `<div class="tight"><div class="kick">Monthly fleet report</div><h1>${esc(rep.period.label)}</h1>
<div class="meta"><div><strong>${esc(ctx.companyName)}</strong></div><div><strong>1 – ${days} ${esc(rep.period.label)}${rep.period.complete ? '' : ' (to date)'}</strong>Reporting period</div><div><strong>${esc(ctx.reportNo)}</strong>Reference</div></div>
<div class="kpis" style="--n:5">
${kpi('Units in service', `${F('use.worked', n0(u.worked))} <span>/ ${n0(reporting)}</span>`, `${pct(reporting ? u.worked / reporting : null)} of units reporting telemetry`, 'truck')}
${kpi('Distance covered', `${F('use.km', n0(u.km))} <span>km</span>`, u.kmPerWorkingDay != null ? `${n0(u.kmPerWorkingDay)} km per unit per working day` : 'No unit moved', 'road')}
${kpi('Overspeed events', F('safety.events', n0(s.events)), `${F('safety.units', n0(s.units))} ${plural(s.units, 'unit')} · ${F('safety.hours', timeWords(s.hours))} above limit`, 'gauge')}
${kpi('Confirmed fuel theft', `${F('fuel.theftL', n0(f.theftL))} <span>L</span>`, `${n0(f.cases.length)} ${plural(f.cases.length, 'case')} across ${F('fuel.theftUnits', n0(f.theftUnits))} ${plural(f.theftUnits, 'unit')}`, 'warning')}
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
function casesTable(cases, f) {
  if (!cases.length) return '<p class="none">No case was confirmed this month.</p>';
  const row = (c, i) => {
    const value = `KSh ${n0(c.litres * KES_PER_LITRE)}`;
    return `<tr class="case"><td>${esc(dmy(c.at))}</td><td>${esc(c.plate)}</td><td>${c.driver ? esc(c.driver) : 'Not recorded'}</td><td>${esc(c.group)}</td><td>${c.where ? esc(c.where) : 'Not recorded'}</td><td class="r">${n0(c.litres)}</td></tr>
<tr class="fb"><td colspan="5"><b>Feedback and action taken:</b> ${W(`fuel.case.${i}.feedback`, c.note ? esc(c.note) : '<i>to be recorded</i>')}</td><td class="r">${esc(value)}</td></tr>`;
  };
  return `<table><thead><tr><th>Date</th><th>Unit</th><th>Driver</th><th>Group</th><th>Where</th><th class="r">Litres</th></tr></thead><tbody>
${cases.map(row).join('')}
<tr class="all"><td colspan="5">${f.cases.length > cases.length ? `${n0(cases.length)} of ${n0(f.cases.length)} cases` : 'All cases'} · value at KSh ${n0(KES_PER_LITRE)} per litre</td><td class="r">${F('fuel.theftL', n0(f.theftL))} L · KSh ${n0(f.theftL * KES_PER_LITRE)}</td></tr>
</tbody></table>`;
}

// ── Page 2 ─────────────────────────────────────────────────────────────────

function p2(rep) {
  const num = (x) => `<span class="num">${x}</span>`;
  const f = rep.fuel; const p = f.probes;
  const cases = f.cases.slice(0, 8);
  return `<h1 class="sm">Fuel</h1>
<div class="alert${f.theftL > 0 ? '' : ' ok'}">
<div><b>${f.theftL > 0 ? 'Confirmed fuel theft' : 'No confirmed fuel theft'}</b><div class="sub">${f.theftL > 0 ? 'Every case below was reviewed and confirmed' : 'No drain was confirmed as theft this month'}</div></div>
<div class="big">${F('fuel.theftL', n0(f.theftL))} L <span>/ ${n0(f.theftUnits)} ${plural(f.theftUnits, 'unit')}</span></div></div>
${secTitle('Fuel probe coverage', p.fitted ? `${n0(p.fitted)} probes fitted, ${n0(p.none)} units without one` : '')}
${p.fitted
    ? `<div class="chart"><div class="rings">
${ring(p.working / p.fitted, P.teal, 'Reporting normally', `${n0(p.working)} probes`)}
${ring(p.notReporting / p.fitted, P.red, 'No data received', `${n0(p.notReporting)} probes`)}
${ring(p.uncalibrated / p.fitted, P.amber, 'Needs calibration', `${n0(p.uncalibrated)} probes`)}
</div><p class="note">A probe that is not reporting cannot raise a drain, so theft on those units would not appear in this report at all.</p></div>`
    : '<p class="none">No fuel probes are fitted on this fleet, so no drain can be detected.</p>'}
${secTitle('Confirmed theft cases', f.theftL > 0 ? `${n0(f.theftL)} L in total` : '')}
${casesTable(cases, f)}

${takeaway('n2.take.fuel',
    `${f.theftL > 0
      ? `Confirmed losses totalled ${num(`${n0(f.theftL)} litres`)} across ${countWords(f.cases.length)} ${plural(f.cases.length, 'case')}, valued at ${num(`KSh ${n0(f.theftL * KES_PER_LITRE)}`)}. `
      : 'No fuel theft was confirmed during the period. '}`
    + `${p.notReporting > 0
      ? `Detection remains limited: ${num(`${n0(p.notReporting)} ${plural(p.notReporting, 'probe')}`)} returned no data, and a probe that is not reporting cannot detect a drain.`
      : 'Every probe fitted is reporting, so the figure is as complete as the installed hardware allows.'}`)}`;
}

// ── Page 3: Safety ──────────────────────────────────────────────────────────

function p3(rep) {
  const s = rep.safety;
  const belt = s.seatbelt; const ph = s.phone;
  const groups = s.byGroup.filter((g) => g.km > 0 || g.events > 0 || g.night > 0 || (g.seatbelt ?? 0) > 0 || (g.phone ?? 0) > 0);
  const breaches = breachMix(s).filter((b) => b.value > 0 || b.key === 'overspeed');
  const total = breaches.reduce((x, b) => x + b.value, 0);
  const worst = s.top?.[0] ?? null;
  const cam = belt && !belt.whole ? dmy(belt.from) : null;
  return `<h1 class="sm">Safety and driver conduct</h1>
<div class="kpis" style="--n:${ph ? 6 : 5}">
${kpi('Overspeed events', F('safety.events', n0(s.events)), 'over the posted limit', 'gauge')}
${kpi('Time above limit', F('safety.hours', timeWords(s.hours)), 'cumulative over the period', 'clock')}
${kpi('Units affected', F('safety.units', n0(s.units)), `of ${n0(rep.use.units)} monitored`, 'truck')}
${kpi('Night trips', F('safety.night', n0(s.night)), `on ${n0(s.nightUnits)} ${plural(s.nightUnits, 'unit')}`, 'moon')}
${belt
    ? kpi('Seatbelt alerts', F('safety.seatbelt', n0(belt.total)), belt.whole ? `on ${n0(belt.units)} ${plural(belt.units, 'unit')}` : `from ${dmy(belt.from)}, on ${n0(belt.units)} ${plural(belt.units, 'unit')}`, 'bell')
    : kpi('Seatbelt alerts', '–', 'no dashcam alarms could be read', 'bell')}
${ph ? kpi('Phone use', n0(ph.total), ph.whole ? `on ${n0(ph.units)} ${plural(ph.units, 'unit')}` : `from ${dmy(ph.from)}, on ${n0(ph.units)} ${plural(ph.units, 'unit')}`, 'bell') : ''}
</div>
${secTitle('By fleet group')}
${table([['Group'], ['Distance, km', 1], ['Overspeeds', 1], ['Units', 1], ['Time over', 1], ['Night trips', 1], ...(belt ? [['Seatbelt', 1]] : []), ...(ph ? [['Phone use', 1]] : [])],
    groups.map((g) => [esc(g.label), g.noDistance ? '–' : F(`use.g.${g.kind}.km`, n0(g.km)), F(`safety.g.${g.kind}.events`, n0(g.events)), n0(g.units), timeWords(g.hours), g.noDistance ? '–' : n0(g.night), ...(belt ? [n0(g.seatbelt ?? 0)] : []), ...(ph ? [n0(g.phone ?? 0)] : [])]),
    ['All groups', n0(rep.use.km), n0(s.events), n0(s.units), timeWords(s.hours), n0(s.night), ...(belt ? [n0(belt.total)] : []), ...(ph ? [n0(ph.total)] : [])])}
${secTitle('Policy breaches', total ? `${n0(total)} in total` : '')}
<div class="chart">${total ? bars(breaches.map((b) => ({ ...b, label: b.short, text: pct(b.value / total) })), { max: total }) : '<p class="none">No breach was recorded this month.</p>'}
${cam ? `<p class="note">Seatbelt and phone alerts counted from ${esc(cam)}, when the dashcams' alarms begin.</p>` : ''}</div>
${takeaway('n2.take.safety',
    s.events === 0
      ? `No overspeeding was recorded on any unit during the period.${s.night ? ` Night driving is the only breach the figures show, at ${n0(s.night)} ${plural(s.night, 'trip')}.` : ''}`
      : worst && worst.events / s.events >= 0.3
        ? `Exposure is concentrated rather than general: <b>${esc(worst.plate)} accounts for ${pct(worst.events / s.events)} of all ${n0(s.events)} overspeed events</b> and ${timeWords(worst.hours)} of the ${timeWords(s.hours)} recorded above the limit. Only ${n0(s.units)} of ${n0(rep.use.units)} monitored units overspeed at all, so action on that short list addresses most of the exposure.`
        : `Exposure is spread across <b>${n0(s.units)} units</b> rather than a few, at ${n0(s.events)} events and ${timeWords(s.hours)} above the limit. A fleet-wide reminder, with route checks where limits are low, will achieve more here than action on individual drivers.`)}`;
}

/**
 * The worst offenders, each with a line of its own for what was done about it (operator,
 * 3 Dec 2026). The action is typed on the page and kept with the draft, like a theft case's.
 */
function offendersTable(off, belt, phone) {
  if (!off.length) return '<p class="none">No unit recorded a policy breach during the period.</p>';
  const cols = ['Unit', 'Group', 'Overspeeds', 'Time over', 'Night trips', ...(belt ? ['Seatbelt'] : []), ...(phone ? ['Phone use'] : []), 'Total'];
  const span = cols.length - 1;
  const row = (r, i) => `<tr class="case"><td>${esc(r.plate)}</td><td>${esc(r.group)}</td><td class="r">${n0(r.overspeed)}</td><td class="r">${timeWords(r.hours)}</td><td class="r">${n0(r.night)}</td>`
    + `${belt ? `<td class="r">${n0(r.seatbelt ?? 0)}</td>` : ''}${phone ? `<td class="r">${n0(r.phone ?? 0)}</td>` : ''}<td class="r"><b>${n0(r.total)}</b></td></tr>`
    + `<tr class="fb"><td colspan="${span}"><b>Action taken:</b> ${W(`safety.off.${i}.action`, '<i>to be recorded</i>')}</td><td class="r"></td></tr>`;
  return `<table><thead><tr>${cols.map((c, i) => `<th${i > 1 ? ' class="r"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${off.map(row).join('')}</tbody></table>`;
}

/** The units with most against them, and what was done about each. */
function pOff(rep) {
  const s = rep.safety;
  const off = s.offenders ?? [];
  const num = (x) => `<span class="num">${x}</span>`;
  const theirs = off.reduce((t, r) => t + r.total, 0);
  const all = s.events + s.night + (s.seatbelt?.total ?? 0) + (s.phone?.total ?? 0);
  return `<h1 class="sm">Worst offenders</h1>
<div class="q">The units with most recorded against them over the period, counted across every breach in this report. Each carries the action taken.</div>
${offendersTable(off, Boolean(s.seatbelt), Boolean(s.phone))}
${takeaway('n2.take.off', off.length
    ? `These ${countWords(off.length)} units account for ${num(n0(theirs))} of the ${num(n0(all))} violations recorded in the period`
      + `${all ? ` (${num(pct(theirs / all))})` : ''}. `
      + `${off[0] ? `${esc(off[0].plate)} leads the list with ${num(n0(off[0].total))}. ` : ''}`
      + 'Action recorded against each unit appears beneath it; a line left blank is one where no action has yet been entered.'
    : 'No unit recorded a policy breach during the period, so there is no list to act on.')}`;
}

// ── Page 4: Fleet utilization ───────────────────────────────────────────────

function p4(rep) {
  const u = rep.use;
  const reporting = u.reporting ?? u.units;
  // Every share on this page is of the units that sent data, the fleet's and each group's alike:
  // a group reckoned against units we never heard from would read as idle when it is only unseen.
  const shareOf = workedShareOf;
  const groups = [...u.byGroup].filter((g) => g.units > 0).sort((x, y) => (shareOf(y) ?? -1) - (shareOf(x) ?? -1));
  const avg = reporting ? u.worked / reporting : 0;
  const idle = u.idle ?? [];
  const shown = idle.slice(0, 8);
  const worstGroup = [...groups].sort((a, b) => notWorking(b) - notWorking(a))[0];
  return `<h1 class="sm">Fleet utilization</h1>
<div class="kpis" style="--n:5">
${kpi('Units monitored', F('use.units', n0(u.units)), `${n0(rep.groups.length)} fleet ${plural(rep.groups.length, 'group')}`, 'truck')}
${kpi('Units in service', F('use.worked', n0(u.worked)), 'moved, or ran their engine', 'wheel')}
${kpi('Share in service', pct(avg), 'of the units reporting telemetry', 'bars')}
${kpi('Distance covered', `${F('use.km', n0(u.km))} <span>km</span>`, u.kmPerWorkingDay != null ? `${n0(u.kmPerWorkingDay)} km per working unit a day` : '', 'road')}
${kpi('No data received', F('use.glance.idleSilent', n0(u.noData ?? 0)), 'tracker silent for the period', 'nosignal')}
</div>
<div class="wide2"><div>${secTitle('Share of each group that worked', `of the units with data · fleet average ${pct(avg)}`)}
<div class="chart">${bars(groups.map((g) => ({ label: g.label, value: shareOf(g), colour: shareOf(g) < avg ? P.red : P.teal, text: `${pct(shareOf(g))} of ${n0(seen(g))}` })), { max: 1 })}
${groups.some((g) => !seen(g)) ? `<p class="note">${esc(groups.filter((g) => !seen(g)).map((x) => x.label).join(', '))}: no unit sent any data this month, so no share can be taken.</p>` : ''}</div>
</div>
<div>${secTitle('Distance by group', 'km this month')}
<div class="chart">${bars(groups.filter((g) => !g.noDistance).map((g) => ({ label: g.label, value: g.km, text: `${n0(g.km)} km` })), { colour: P.navy })}</div></div></div>
${secTitle('Units that did not work', idle.length > shown.length ? `${n0(shown.length)} of ${n0(idle.length)}, longest standing first` : 'longest standing first')}
${table([['Unit'], ['Group'], ['Last moved'], ['Tracker']], shown.map((r) => [esc(r.plate), esc(r.group), dayWords(r.lastMoved), r.silent ? 'Silent' : 'Reporting']))}
${takeaway('n2.take.use',
    avg >= 0.6
      ? `<b>${n0(u.worked)} of the ${n0(reporting)} units with data worked this month (${pct(avg)})</b>${u.km > 0 ? `, covering ${n0(u.km)} km` : ''}.${worstGroup && notWorking(worstGroup) ? ` ${esc(worstGroup.label)} is the weakest group, ${n0(notWorking(worstGroup))} of the ${n0(seen(worstGroup))} units it reported on standing.` : ''}`
      : `<b>${n0(Math.max(0, reporting - u.worked))} of the ${n0(reporting)} units with data did not work at all this month</b>${worstGroup && notWorking(worstGroup) ? `, ${n0(notWorking(worstGroup))} of them ${esc(worstGroup.label)}` : ''}. The table above starts that list, with the day each last moved. Whether that is repair, season, or simply no work asked of them is not something the trackers can say, and the ${n0(u.noData ?? 0)} units whose trackers sent nothing all month cannot be judged either way until the hardware is fixed.`)}`;
}

// ── Page 5: Cargo and weighbridge ───────────────────────────────────────────

function pW(rep) {
  const w = rep.weighbridge;
  const off = w.byGroup.find((g) => !g.key);
  const ours = w.byGroup.filter((g) => g.key);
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
${secTitle('Tonnage by group', `${n0(w.tonnes)} t in total`)}
<div class="chart">${splitBar(parts)}${off ? `<p class="note">${n0(off.tonnes)} t (${pct(off.tonnes / w.tonnes)}) was weighed on vehicles that are not on the platform, so nothing else in this report covers them.</p>` : ''}</div>
<div class="wide2"><div>${secTitle('Tonnage, week by week')}
<div class="chart">${bars(w.byWeek.map((x) => ({ label: x.label, value: x.tonnes, text: `${n0(x.tonnes)} t` })), { colour: P.navy })}</div></div>
<div>${secTitle('Tonnage by weighing point', 'busiest first')}
${table([['Weighing point'], ['Loads', 1], ['Tonnage, t', 1], ['Average load, t', 1]],
    w.byCentre.slice(0, 8).map((c) => [esc(c.label), n0(c.loads), n0(c.tonnes), n1(c.loads ? c.tonnes / c.loads : null)]),
    ['All points', n0(w.loads), n0(w.tonnes), n1(w.avgTonnes)])}</div></div>
${takeaway('n2.take.wb',
    `<b>${n0(w.tonnes)} t</b> was weighed over ${n0(w.loads)} loads this month, an average of ${n1(w.avgTonnes)} t a load${w.busiestWeek ? `, busiest in ${esc(w.busiestWeek.label)} with ${n0(w.busiestWeek.tonnes)} t` : ''}. `
    + `${off && w.tonnes ? `<b>${pct(off.tonnes / w.tonnes)} of it rode on vehicles that are not on the platform</b>, so this page is the only place those loads appear at all.` : 'Every load was carried by a vehicle on the platform.'}`)}`;
}

// ── Page 6: System health ───────────────────────────────────────────────────

function pH(rep) {
  const m = rep.monitoring; const p = rep.fuel.probes;
  const r = m.repairs;
  const open = r ? Math.max(0, r.raised - r.closed) : null;
  const silent = m.silent.slice(0, 8);
  return `<h1 class="sm">System health and maintenance</h1>
<div class="kpis" style="--n:4">
${kpi('Weekly reporting rate', F('mon.reportingAll', pct(m.reportingAll)), 'of trackers, every week of the period', 'bars')}
${kpi('Silent trackers', F('mon.silentCount', n0(m.silent.length)), 'at period end', 'nosignal')}
${kpi('Probes not reporting', F('fuel.p.notReporting', n0(p.notReporting)), `of ${n0(p.fitted)} fitted`, 'drop')}
${r
    ? kpi('Repairs outstanding', n0(open), `${F('mon.repairs.raised', n0(r.raised))} raised, ${F('mon.repairs.closed', n0(r.closed))} closed in the period`, 'pump')
    : kpi('Repairs', '–', 'no repair records could be read', 'pump')}
</div>
<div class="wide2"><div>${secTitle('Trackers reporting, week by week')}
<div class="chart">${bars(m.reportingWeeks.map((w) => ({ label: w.label, value: w.share, colour: w.share != null && w.share < 0.85 ? P.red : w.share != null && w.share < 0.95 ? P.amber : P.teal, text: pct(w.share) })), { max: 1 })}
<p class="note">Red below 85%, amber below 95%: in a week like that, every figure in this report covers fewer units.</p></div></div>
<div>${r
    ? `${secTitle('Repairs this month')}<div class="chart">${splitBar([
      { label: 'Closed', value: r.closed, colour: P.teal, text: n0(r.closed) },
      { label: 'Raised and still open', value: open, colour: P.amber, text: n0(open) },
    ])}${r.source === 'factorysuite' && r.medianHours != null ? `<p class="note">Median time in the workshop ${esc(timeWords(r.medianHours))}.</p>` : ''}
<p class="note">Counted over this month only: a request raised before it is not in these two figures.</p></div>`
    : ''}</div></div>
<div class="wide2"><div>${secTitle('Silent trackers', m.silent.length > silent.length ? `${n0(silent.length)} of ${n0(m.silent.length)}, longest silent first` : 'longest silent first')}
${table([['Unit'], ['Group'], ['Last message']], silent.map((s) => [esc(s.plate), esc(s.group), Number.isFinite(s.since) ? esc(dmy(s.since)) : 'Before the month']))}</div><div></div></div>
${takeaway('n2.take.health',
    open
      ? `<b>${n0(r.raised)} ${plural(r.raised, 'repair')} ${r.raised === 1 ? 'was' : 'were'} raised this month and ${n0(r.closed)} closed</b>, leaving ${n0(open)} open. That queue is the same thing as the ${n0(m.silent.length)} silent ${plural(m.silent.length, 'tracker')} and the ${n0(p.notReporting)} ${plural(p.notReporting, 'probe')} sending nothing: until the hardware works, a silent unit cannot be told apart from one that is simply parked, and no figure on the earlier pages can cover it.`
      : `${pct(m.reportingAll)} of trackers reported in every week of the month${m.silent.length ? `, with ${n0(m.silent.length)} silent at the end of it` : ', and none was silent at the end of it'}. ${p.notReporting ? `${n0(p.notReporting)} fuel ${plural(p.notReporting, 'probe')} still ${p.notReporting === 1 ? 'needs' : 'need'} attention.` : 'Every fuel probe fitted is reporting.'}`)}`;
}

// ── Page 7: The month week by week ──────────────────────────────────────────

/** Rising, falling or steady between the first and the last week, in plain words. */
export function direction(first, last) {
  if (!Number.isFinite(first) || !Number.isFinite(last) || !first) return null;
  const d = (last - first) / first;
  if (Math.abs(d) < 0.1) return { word: 'about the same as the first', down: null };
  return d > 0 ? { word: `up ${pct(d)} on the first`, down: false } : { word: `down ${pct(-d)} on the first`, down: true };
}

/** One week chart: the bars, and whether the last week stands above or below the first. */
function weekChart(title, items, colour, better = 'down') {
  const list = items.filter((x) => Number.isFinite(x.value));
  const dir = direction(list[0]?.value, list[list.length - 1]?.value);
  const good = dir && dir.down != null ? (better === 'down') === dir.down : null;
  const tone = good == null ? P.mut : good ? P.teal : P.red;
  const mark = good == null ? '' : dir.down ? '▼ ' : '▲ ';
  return `<div>${secTitle(title)}<div class="chart">${bars(items, { colour })}
${dir ? `<div class="trend" style="color:${tone}">${mark}${esc(`last week ${dir.word}`)}</div>` : ''}</div></div>`;
}

function p7(rep, ctx) {
  const s = rep.safety; const f = rep.fuel; const u = rep.use; const m = rep.monitoring;
  const wb = rep.weighbridge;
  const r = m.repairs;
  const intro = ctx.history?.length
    ? 'This month against the ones before it is on page 1. Here it is on its own, week by week, so a change inside the month is not lost in its total.'
    : `No earlier month is saved for ${esc(ctx.companyName)} yet, so there is nothing to set this one against. These charts are this month week by week, and they become the baseline the next report is read against.`;
  const charts = [
    wb
      ? weekChart('Tonnage weighed', wb.byWeek.map((w) => ({ label: w.label, value: w.tonnes, text: `${n0(w.tonnes)} t` })), P.navy, 'up')
      : weekChart('Distance covered', u.weeks.map((w) => ({ label: w.label, value: w.km, text: `${n0(w.km)} km` })), P.navy, 'up'),
    weekChart('Units that moved', u.weeks.map((w) => ({ label: w.label, value: w.moved ?? null })), P.teal, 'up'),
    weekChart('Overspeeds', s.weeks.map((w) => ({ label: w.label, value: w.events })), P.red, 'down'),
    r?.weeks
      ? weekChart('Repairs opened', r.weeks.map((w) => ({ label: w.label, value: w.opened, text: `${n0(w.opened)} in, ${n0(w.released)} out` })), P.amber, 'down')
      : weekChart('Confirmed theft, litres', f.weeks.map((w) => ({ label: w.label, value: w.theftL, text: `${n0(w.theftL)} L` })), P.amber, 'down'),
  ];
  const notes = (ctx.notes ?? []).map((x) => String(x).trim()).filter(Boolean);
  return `<h1 class="sm">The month week by week</h1>
<div class="narrative">${W('n2.weeks.intro', intro)}</div>
<div class="two">${charts[0]}${charts[1]}</div>
<div class="two">${charts[2]}${charts[3]}</div>
${secTitle('Key notes', notes.length ? '' : 'to be written in')}
${notes.length
    ? `<ol class="notes">${notes.map((x, i) => `<li data-txt="n2.note.${i}"${isEd(`n2.note.${i}`) ? ' class="ed"' : ''}>${esc(x)}</li>`).join('')}</ol>`
    : '<ol class="notes"><li></li><li></li><li></li></ol>'}
<div class="sign"><div>Prepared by</div><div>Reviewed by</div><div>Date</div></div>`;
}

// ── The document ────────────────────────────────────────────────────────────

/**
 * `texts`: what was typed over a generated sentence (the screen's edits.texts), so a rewritten
 * paragraph survives a reload. `marks`: show in the preview what can be corrected; never the PDF.
 *
 * The pages are fixed, one per theme, so nothing is laid out again after the fonts load the way
 * the live document does (lib/execReportDoc packPages). A page's blocks are kept few enough to fit.
 */
export function execReport2Html(rep, { companyName, orgCode, logos, now = Date.now(), notes = [], marks = false, texts = {}, history = [], landscape = false }) {
  MARK = { edited: rep.edited ?? new Set(), marks, texts: texts ?? {} };
  const ctx = { companyName, logos, reportNo: reportNumber('MR2', orgCode, now), notes, history, wide: landscape };
  const main = [
    ['Executive summary', p1],
    ['Fuel', p2],
    ['Safety performance', p3],
    ['Worst offenders', pOff],
    ['Fleet utilization', p4],
    rep.weighbridge && ['Cargo and weighbridge', pW],
    ['System health', pH],
    ['The month week by week', p7],
  ].filter(Boolean);
  const total = main.length;
  const pages = main.map(([section, build], i) => pageHtml({ n: i + 1, total, section, body: build(rep, ctx), ctx }));
  return {
    reportNo: ctx.reportNo,
    filename: `Monthly-Report-2-${String(orgCode ?? 'fleet').toUpperCase()}-${rep.period.key}.pdf`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Monthly report 2 ${esc(companyName)} ${esc(rep.period.label)}</title><style>${CSS(landscape)}${marks ? MARK_CSS : ''}</style></head><body>${pages.join('\n')}</body></html>`,
  };
}
