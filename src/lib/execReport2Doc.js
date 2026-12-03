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
import { C, n0, n1, pct } from './monthlyReportDoc';
import { timeWords } from './execReportDoc';

/** The design's palette (3 December 2026 sample), on our letterhead. */
const P = {
  navy: '#0b2545', ink: '#1a2233', mut: '#6b7a90', soft: '#8895a7',
  line: '#dde4ee', wash: '#f8fafd', rule: '#eef1f6',
  teal: '#0d7a6f', red: '#c0392b', amber: '#f59e0b', track: '#eef2f6',
};

const dmy = (ms) => { if (!Number.isFinite(ms)) return '–'; const s = new Date(ms + 3 * 3_600_000).toISOString(); return `${s.slice(8, 10)}/${s.slice(5, 7)}`; };
const dayWords = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : 'Before the month');
const monthName = (label) => String(label ?? '').split(' ')[0];
const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
/**
 * How many of a group's units did not work, counted only over the units that sent data — the
 * same footing as every share on these pages. Clamped: a corrected `worked` could otherwise
 * read as more units than reported.
 */
const seen = (g) => (g.reporting ?? g.units);
const workedShareOf = (g) => (seen(g) ? Math.min(1, g.worked / seen(g)) : null);
const notWorking = (g) => Math.max(0, seen(g) - g.worked);

const CSS = `
@page { size: A4 portrait; margin: 0 }
* { box-sizing:border-box; margin:0; padding:0 }
html, body { background:#fff; color:${P.ink}; font-family:Carlito, Calibri, "Segoe UI", Arial, sans-serif; font-size:9.2pt; line-height:1.4; font-variant-numeric:tabular-nums; -webkit-print-color-adjust:exact; print-color-adjust:exact }
@media screen { html { background:#8a8f96 } body { padding:18px 0 } .page { margin:0 auto 18px; box-shadow:0 2px 18px rgba(0,0,0,.35) } }
.page { width:210mm; height:297mm; display:flex; flex-direction:column; overflow:hidden; background:#fff; position:relative }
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
.kpi { border:.5pt solid ${P.line}; border-radius:1.4mm; padding:3mm 3.2mm; background:linear-gradient(180deg, ${P.wash}, #fff) }
.kpi .lbl { font-size:6.9pt; letter-spacing:.08em; text-transform:uppercase; color:${P.mut}; font-weight:700; margin-bottom:1mm }
.kpi .val { font-size:15pt; font-weight:800; color:${P.navy}; white-space:nowrap }
.kpi .val span { font-size:9pt; color:${P.soft}; font-weight:500 }
.kpi .sub { font-size:7.3pt; color:${P.soft}; margin-top:.8mm; line-height:1.3 }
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
.rings { display:flex; justify-content:space-around; align-items:flex-start; padding:1mm 0 }
.ring { text-align:center } .ring .rl { font-size:7.5pt; font-weight:700; color:${P.mut}; text-transform:uppercase; margin-top:1.4mm; line-height:1.35 }
.ring .rl span { font-weight:400; font-size:7.8pt; color:${P.soft}; text-transform:none }
.split { display:flex; height:7mm; border-radius:1.2mm; overflow:hidden; margin-bottom:1.6mm }
.split div { display:flex; align-items:center; justify-content:center; font-size:7.3pt; font-weight:700; color:#fff }
.keys { display:flex; flex-wrap:wrap; gap:1mm 4mm; font-size:7.5pt; color:${P.mut}; font-weight:600 }
.two { display:grid; grid-template-columns:1fr 1fr; gap:5mm }
.take { background:${P.wash}; border:.5pt solid ${P.line}; border-left:1mm solid ${P.teal}; padding:3.2mm 3.6mm; border-radius:0 1.2mm 1.2mm 0; margin-top:auto }
.take .tt { font-size:7.5pt; letter-spacing:.1em; text-transform:uppercase; color:${P.teal}; font-weight:700; margin-bottom:1mm }
.take p { font-size:9pt; line-height:1.6; color:#3a475c } .take b { color:${P.navy}; font-weight:700 }
.foot { display:flex; justify-content:space-between; gap:6mm; color:${P.soft}; font-size:7.2pt; padding:2mm 11mm 3mm; border-top:.5pt solid ${P.line}; flex:none }
.none { color:${P.soft}; font-style:italic; padding:1mm 0; font-size:8.4pt }
.note { font-size:7.3pt; color:${P.soft}; margin-top:1mm }
.trend { font-size:7.5pt; font-weight:700; margin-top:1.4mm; text-align:right }
.notes li { min-height:5.2mm; padding:0 0 1mm .6mm; margin-bottom:2mm; border-bottom:.5pt solid ${P.line}; font-size:9pt }
ol.notes { padding-left:4.4mm }
.sign { display:grid; grid-template-columns:repeat(3,1fr); gap:7mm; margin-top:4mm }
.sign div { border-top:.5pt solid ${P.ink}; padding-top:1.4mm; font-size:7.8pt; color:${P.mut} }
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

const kpi = (label, value, sub = '') => `<div class="kpi"><div class="lbl">${esc(label)}</div><div class="val">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const secTitle = (title, note = '') => `<div class="sec-title"><span>${esc(title)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
const takeaway = (what, key, html) => `<div class="take"><div class="tt">Key takeaway: ${esc(what)}</div><p>${W(key, html)}</p></div>`;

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
  return `<div class="ring"><svg width="112" height="112" viewBox="0 0 30 30">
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

/** The month in three paragraphs: what the fleet did, what it risked, what we could not see. */
function overview(rep, ctx) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel; const m = rep.monitoring;
  const reporting = u.reporting ?? u.units;
  const wb = rep.weighbridge;
  const num = (x) => `<span class="num">${x}</span>`;
  const idleGroup = [...u.byGroup].filter((g) => notWorking(g) > 0).sort((a, b) => notWorking(b) - notWorking(a))[0];
  const worst = s.top?.[0] ?? null;
  const open = m.repairs ? Math.max(0, m.repairs.raised - m.repairs.closed) : null;

  const one = `In ${esc(monthName(rep.period.label))}, ${esc(ctx.companyName)}&rsquo;s monitored fleet ran `
    + `${num(n0(u.worked))} of the ${num(n0(reporting))} units whose trackers sent data`
    + `${u.km > 0 ? `, covering ${num(`${n0(u.km)} km`)}` : ''}`
    + `${wb ? ` and weighing ${num(`${n0(wb.tonnes)} t`)} of cargo over ${n0(wb.loads)} ${plural(wb.loads, 'load')}` : ''}. `
    + `That is ${num(pct(reporting ? u.worked / reporting : null))} of the units with data`
    + `${idleGroup ? `; the group with most units standing was ${esc(idleGroup.label)}, ${num(n0(notWorking(idleGroup)))} of the ${n0(seen(idleGroup))} it reported on`  : ''}.`;

  const two = s.events > 0
    ? `Overspeeding was recorded ${num(n0(s.events))} ${plural(s.events, 'time')} on ${num(n0(s.units))} ${plural(s.units, 'unit')}, `
      + `${num(timeWords(s.hours))} above the limit in all`
      + `${worst ? `. ${esc(worst.plate)} alone accounts for ${num(n0(worst.events))} of them (${pct(s.events ? worst.events / s.events : null)})${Number.isFinite(worst.peakKmh) ? `, peaking at ${n0(worst.peakKmh)} km/h${Number.isFinite(worst.limitKmh) ? ` where the limit is ${n0(worst.limitKmh)}` : ''}` : ''}` : ''}. `
      + `${s.night > 0 ? `There were ${num(n0(s.night))} night ${plural(s.night, 'trip')}. ` : ''}`
      + `${s.seatbelt ? `Dashcams raised ${num(n0(s.seatbelt.total))} seatbelt ${plural(s.seatbelt.total, 'alert')}${s.seatbelt.whole ? '' : `, from ${esc(dmy(s.seatbelt.from))} onwards`}. ` : ''}`
      + `${f.theftL > 0 ? `Fuel theft was confirmed in ${num(n0(f.cases.length))} ${plural(f.cases.length, 'case')}, ${num(`${n0(f.theftL)} L`)} in all.` : 'No fuel theft was confirmed this month.'}`
    : `No overspeeding was recorded this month`
      + `${s.night > 0 ? `, against ${num(n0(s.night))} night ${plural(s.night, 'trip')}` : ''}. `
      + `${f.theftL > 0 ? `Fuel theft was confirmed in ${num(n0(f.cases.length))} ${plural(f.cases.length, 'case')}, ${num(`${n0(f.theftL)} L`)} in all.` : 'No fuel theft was confirmed either.'}`;

  const gaps = [];
  if (u.noData > 0) gaps.push(`${num(n0(u.noData))} trackers sent nothing at all`);
  if (f.probes.notReporting > 0) gaps.push(`${num(n0(f.probes.notReporting))} of the ${n0(f.probes.fitted)} fuel probes fitted stopped reporting`);
  if (open) gaps.push(`${num(n0(open))} repair ${plural(open, 'request')} raised this month ${open === 1 ? 'is' : 'are'} still open`);
  const three = gaps.length
    ? `What could not be seen matters as much as what could: ${gaps.join(', ')}. `
      + `${num(pct(m.reportingAll))} of trackers reported in every week of the month, and a figure can only cover the units that reported.`
    : `Coverage held up: ${num(pct(m.reportingAll))} of trackers reported in every week of the month, and every fuel probe fitted was reporting.`;

  return [one, two, three].map((html, i) => `<div class="narrative">${W(`n2.over.${i}`, html)}</div>`).join('');
}

/** Four cards: use, safety, fuel, visibility — a headline and a sentence each, from the figures. */
function storyCards(rep) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel; const m = rep.monitoring;
  const reporting = u.reporting ?? u.units;
  const share = reporting ? u.worked / reporting : null;
  const idleGroup = [...u.byGroup].filter((g) => notWorking(g) > 0).sort((a, b) => notWorking(b) - notWorking(a))[0];
  const worst = s.top?.[0] ?? null;
  const open = m.repairs ? Math.max(0, m.repairs.raised - m.repairs.closed) : null;
  const card = (i, ch, hd, bd) => `<div class="story-card"><div class="ch">${esc(`0${i} · ${ch}`)}</div><div class="hd">${W(`n2.card.${i}.hd`, esc(hd))}</div><div class="bd">${W(`n2.card.${i}.bd`, bd)}</div></div>`;
  return `<div class="story-grid">
${card(1, 'Fleet utilization', share != null && share >= 0.6 ? 'Most of the fleet was put to work' : 'Part of the fleet carried the month',
    `${n0(u.worked)} units worked (${pct(share)}), ${n0(Math.max(0, reporting - u.worked))} did not.${idleGroup ? ` ${esc(idleGroup.label)} holds the most standing units (${n0(notWorking(idleGroup))}).` : ''}`)}
${card(2, 'Safety performance', s.events === 0 ? 'No overspeeding recorded' : worst && s.events && worst.events / s.events >= 0.3 ? 'Risk sits with a few units' : 'Overspeeding spread across the fleet',
    s.events === 0 ? `No overspeed was recorded${s.night ? `, against ${n0(s.night)} night ${plural(s.night, 'trip')}` : ''}.` : `${n0(s.events)} overspeeds on ${n0(s.units)} ${plural(s.units, 'unit')}, ${timeWords(s.hours)} over the limit.${worst ? ` ${esc(worst.plate)} accounts for ${pct(worst.events / s.events)}.` : ''}`)}
${card(3, 'Fuel integrity', f.theftL > 0 ? 'Theft confirmed this month' : 'No theft confirmed this month',
    `${f.theftL > 0 ? `${n0(f.theftL)} L confirmed stolen in ${n0(f.cases.length)} ${plural(f.cases.length, 'case')}. ` : ''}${f.probes.fitted ? `${pct(f.probes.workingShare)} of the ${n0(f.probes.fitted)} probes fitted are working${f.probes.notReporting ? `; ${n0(f.probes.notReporting)} stopped reporting` : ''}.` : 'No fuel probes are fitted.'}`)}
${card(4, 'System visibility', (u.noData > 0 || open) ? 'Hardware faults are costing visibility' : 'Monitoring held up all month',
    `${u.noData ? `${n0(u.noData)} trackers silent all month. ` : ''}${open ? `${n0(open)} ${plural(open, 'repair')} raised and still open. ` : ''}${pct(m.reportingAll)} of trackers reported every week.`)}
</div>`;
}

/**
 * Recommended focus areas: the observations the figures justify, each with what to do and how
 * urgent, worst first, at most four. Nothing is suggested about anything we do not measure.
 */
export function focusAreas(rep) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel; const m = rep.monitoring;
  const reporting = u.reporting ?? u.units;
  const open = m.repairs ? Math.max(0, m.repairs.raised - m.repairs.closed) : 0;
  const worst = s.top?.[0] ?? null;
  const out = [];

  const blind = (u.noData ?? 0) + f.probes.notReporting;
  if (blind > 0 || open > 0) {
    const bits = [];
    if (u.noData) bits.push(`${n0(u.noData)} trackers sent nothing all month`);
    if (f.probes.notReporting) bits.push(`${n0(f.probes.notReporting)} fuel probes stopped reporting`);
    if (open) bits.push(`${n0(open)} repair ${plural(open, 'request')} still open`);
    out.push({
      rank: u.units && blind / u.units > 0.1 ? 0 : 1,
      what: `<b>Reduced visibility.</b> ${esc(bits.join(', '))}.`,
      act: 'Work through the open repair queue and check tracker and probe coverage across the fleet. A unit that sends nothing cannot be reported on.',
    });
  }
  if (s.events > 0) {
    const concentrated = Boolean(worst && worst.events / s.events >= 0.3);
    out.push({
      rank: concentrated || s.events >= 200 ? 0 : 2,
      what: `<b>Overspeeding.</b> ${n0(s.events)} ${plural(s.events, 'event')} on ${n0(s.units)} ${plural(s.units, 'unit')}, ${timeWords(s.hours)} over the limit${worst ? `; ${esc(worst.plate)} alone ${n0(worst.events)}` : ''}.`,
      act: concentrated
        ? `Start with ${worst.plate} and its driver: it carries ${pct(worst.events / s.events)} of the month's events. Then the rest of the ${n0(s.units)} ${plural(s.units, 'unit')} on the list.`
        : `Review the ${n0(s.units)} ${plural(s.units, 'unit')} on the overspeed list with their drivers, and check the routes they run.`,
    });
  }
  if (f.theftL > 0) {
    const where = [...new Set(f.cases.map((c) => c.where).filter(Boolean))];
    out.push({
      rank: f.theftL >= 200 ? 0 : 2,
      what: `<b>Confirmed fuel theft.</b> ${n0(f.theftL)} L in ${n0(f.cases.length)} ${plural(f.cases.length, 'case')} on ${n0(f.theftUnits)} ${plural(f.theftUnits, 'unit')}.`,
      act: `Every case is on the Fuel page with its unit, date and place. ${where.length > 1 ? 'The places differ, so the units and their drivers are the thing to look at rather than one route.' : where.length === 1 ? `All of them at ${where[0]}.` : ''} Restoring the silent probes is what finds the next one.`,
    });
  }
  const share = reporting ? u.worked / reporting : null;
  if (share != null && share < 0.6) {
    const idleGroup = [...u.byGroup].filter((g) => notWorking(g) > 0).sort((a, b) => notWorking(b) - notWorking(a))[0];
    out.push({
      rank: 2,
      what: `<b>Units not worked.</b> ${n0(Math.max(0, reporting - u.worked))} of ${n0(reporting)} units with data did not work${idleGroup ? `, ${n0(notWorking(idleGroup))} of them ${esc(idleGroup.label)}` : ''}.`,
      act: 'Whether these are down for repair, between seasons or simply not called on is not something the trackers can say. The list, with the day each last moved, is on the Fleet utilization page.',
    });
  }
  if (rep.weighbridge) {
    const off = rep.weighbridge.byGroup.find((g) => !g.key);
    if (off && rep.weighbridge.tonnes && off.tonnes / rep.weighbridge.tonnes > 0.2) {
      out.push({
        rank: 3,
        what: `<b>Cargo on vehicles we do not track.</b> ${n0(off.tonnes)} t (${pct(off.tonnes / rep.weighbridge.tonnes)}) was weighed on vehicles that are not on the platform.`,
        act: 'Worth knowing whose they are before tonnage is read as a fleet figure: nothing else in this report covers those vehicles.',
      });
    }
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, 4);
}

function p1(rep, ctx) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel;
  const reporting = u.reporting ?? u.units;
  const days = Math.round((rep.period.to - rep.period.from) / 86_400_000);
  const wb = rep.weighbridge;
  const fifth = wb
    ? kpi('Cargo weighed', `${F('wb.tonnes', n0(wb.tonnes))} <span>t</span>`, `${n0(wb.loads)} loads weighed`)
    : rep.ops
      ? kpi('Tanker trips', F('ops.trips', n0(rep.ops.trips)), rep.ops.avgHours != null ? `${n1(rep.ops.avgHours)} h average, depot to MORL` : 'Depot to MORL')
      : kpi('Trackers reporting', F('mon.reportingAll', pct(rep.monitoring.reportingAll)), 'every week of the month');
  const focus = focusAreas(rep);
  const tag = (rank) => (rank === 0 ? ['t-high', 'High'] : rank <= 2 ? ['t-med', 'Medium'] : ['t-low', 'Low']);
  return `<div class="tight"><div class="kick">Monthly fleet report</div><h1>${esc(rep.period.label)}</h1>
<div class="meta"><div><strong>${esc(ctx.companyName)}</strong>Prepared for</div><div><strong>1 – ${days} ${esc(rep.period.label)}${rep.period.complete ? '' : ' (to date)'}</strong>Reporting period</div><div><strong>${esc(ctx.reportNo)}</strong>Reference</div></div>
<div class="kpis" style="--n:5">
${kpi('Units that worked', `${F('use.worked', n0(u.worked))} <span>/ ${n0(reporting)}</span>`, `${pct(reporting ? u.worked / reporting : null)} of units with data`)}
${kpi('Distance covered', `${F('use.km', n0(u.km))} <span>km</span>`, u.kmPerWorkingDay != null ? `${n0(u.kmPerWorkingDay)} km per working unit a day` : 'No unit moved')}
${kpi('Overspeed events', F('safety.events', n0(s.events)), `on ${F('safety.units', n0(s.units))} ${plural(s.units, 'unit')} · ${F('safety.hours', timeWords(s.hours))} over`)}
${kpi('Fuel theft confirmed', `${F('fuel.theftL', n0(f.theftL))} <span>L</span>`, `${n0(f.cases.length)} ${plural(f.cases.length, 'case')} on ${F('fuel.theftUnits', n0(f.theftUnits))} ${plural(f.theftUnits, 'unit')}`)}
${fifth}
</div>
${secTitle('Overview of the month')}
${overview(rep, ctx)}
${secTitle('Strategic overview')}
${storyCards(rep)}
${secTitle('Recommended focus areas', focus.length ? 'most urgent first' : '')}
${focus.length
    ? `<table class="advisory"><thead><tr><th>Observation</th><th>What we suggest</th><th>Priority</th></tr></thead><tbody>${focus.map((x, i) => {
      const [cls, word] = tag(x.rank);
      return `<tr><td>${W(`n2.focus.${i}.what`, x.what)}</td><td>${W(`n2.focus.${i}.act`, esc(x.act))}</td><td><span class="tag ${cls}">${word}</span></td></tr>`;
    }).join('')}</tbody></table>`
    : '<p class="none">Nothing this month needs attention beyond the figures above.</p>'}</div>`;
}

// ── Page 2: Fuel integrity ──────────────────────────────────────────────────

function p2(rep, ctx) {
  const f = rep.fuel; const p = f.probes;
  const cases = f.cases.slice(0, 10);
  const where = [...new Set(f.cases.map((c) => c.where).filter(Boolean))];
  const fed = f.cases.filter((c) => c.feedback);
  return `<h1 class="sm">Fuel integrity</h1>
<div class="alert${f.theftL > 0 ? '' : ' ok'}">
<div><b>${f.theftL > 0 ? 'Confirmed fuel theft' : 'No confirmed fuel theft'}</b><div class="sub">${f.theftL > 0 ? `Every case below was reviewed and confirmed by ${esc(ctx.companyName)}` : 'No drain was confirmed as theft this month'}</div></div>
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
${table([['Date'], ['Unit'], ['Group'], ['Where'], ['Litres', 1]],
    cases.map((c) => [esc(dmy(c.at)), esc(c.plate), esc(c.group), c.where ? esc(c.where) : 'Not recorded', n0(c.litres)]),
    f.cases.length > 1 ? ['', '', '', f.cases.length > cases.length ? `${n0(cases.length)} of ${n0(f.cases.length)} cases` : 'All cases', F('fuel.theftL', n0(f.theftL))] : null)}
${fed.length ? `<p class="note">${fed.map((c) => `${esc(c.plate)}: ${esc(c.feedback)}`).join(' · ')}</p>` : ''}
${f.theftL > 0 ? `${secTitle('Confirmed theft, week by week')}<div class="chart">${bars(f.weeks.map((w) => ({ label: w.label, value: w.theftL, text: `${n0(w.theftL)} L` })), { colour: P.red })}</div>` : ''}
${takeaway('fuel integrity', 'n2.take.fuel',
    `${f.theftL > 0
      ? `<b>${n0(f.theftL)} L</b> was confirmed stolen this month, over ${n0(f.cases.length)} ${plural(f.cases.length, 'case')}${where.length === 1 ? `, all of them at ${esc(where[0])}` : where.length > 1 ? `, in ${n0(where.length)} different places` : ''}. `
      : 'No drain was confirmed as theft this month. '}`
    + `${p.notReporting > 0
      ? `What limits that figure is coverage: <b>${n0(p.notReporting)} of the ${n0(p.fitted)} probes fitted (${pct(p.notReporting / p.fitted)}) sent no data</b>, and a silent probe cannot raise a drain. Restoring them is what would make next month's figure comparable with this one.`
      : 'Every probe fitted is reporting, so this figure is as complete as the hardware allows.'}`)}`;
}

// ── Page 3: Safety ──────────────────────────────────────────────────────────

function p3(rep) {
  const s = rep.safety;
  const belt = s.seatbelt;
  const groups = s.byGroup.filter((g) => g.km > 0 || g.events > 0 || g.night > 0 || (g.seatbelt ?? 0) > 0);
  const breaches = [
    { label: 'Night driving', value: s.night, colour: P.navy },
    { label: 'Overspeeding', value: s.events, colour: P.red },
    belt ? { label: 'No seatbelt', value: belt.total, colour: P.amber } : null,
  ].filter(Boolean);
  const total = breaches.reduce((x, b) => x + b.value, 0);
  const top = (s.top ?? []).slice(0, 6);
  const worst = s.top?.[0] ?? null;
  return `<h1 class="sm">Safety and driver conduct</h1>
<div class="kpis" style="--n:5">
${kpi('Overspeed events', F('safety.events', n0(s.events)), 'over the posted limit')}
${kpi('Time above limit', F('safety.hours', timeWords(s.hours)), 'added up over the month')}
${kpi('Units affected', F('safety.units', n0(s.units)), `of ${n0(rep.use.units)} monitored`)}
${kpi('Night trips', F('safety.night', n0(s.night)), `on ${n0(s.nightUnits)} ${plural(s.nightUnits, 'unit')}`)}
${belt
    ? kpi('Seatbelt alerts', F('safety.seatbelt', n0(belt.total)), belt.whole ? `on ${n0(belt.units)} ${plural(belt.units, 'unit')}` : `from ${dmy(belt.from)}, on ${n0(belt.units)} ${plural(belt.units, 'unit')}`)
    : kpi('Seatbelt alerts', '–', 'no dashcam alarms could be read')}
</div>
${secTitle('By fleet group')}
${table([['Group'], ['Distance, km', 1], ['Overspeeds', 1], ['Units', 1], ['Time over', 1], ['Night trips', 1], ...(belt ? [['Seatbelt', 1]] : [])],
    groups.map((g) => [esc(g.label), g.noDistance ? '–' : F(`use.g.${g.kind}.km`, n0(g.km)), F(`safety.g.${g.kind}.events`, n0(g.events)), n0(g.units), timeWords(g.hours), g.noDistance ? '–' : n0(g.night), ...(belt ? [n0(g.seatbelt ?? 0)] : [])]),
    ['All groups', n0(rep.use.km), n0(s.events), n0(s.units), timeWords(s.hours), n0(s.night), ...(belt ? [n0(belt.total)] : [])])}
<div class="two">
<div>${secTitle('Policy breaches', total ? `${n0(total)} in total` : '')}
<div class="chart">${total ? bars(breaches.map((b) => ({ ...b, text: pct(b.value / total) })), { max: total }) : '<p class="none">No breach was recorded this month.</p>'}
${belt && !belt.whole ? `<p class="note">Seatbelt alerts counted from ${esc(dmy(belt.from))}, when the dashcams' alarms begin.</p>` : ''}</div>
${secTitle('Night trips by group', '22:00 to 04:00')}
<div class="chart">${bars(groups.filter((g) => !g.noDistance).map((g) => ({ label: g.label, value: g.night })), { colour: P.navy })}</div></div>
<div>${secTitle('Most overspeeds', top.length ? 'this month' : '')}
${table([['Unit'], ['Events', 1], ['Time over', 1]], top.map((r) => [esc(r.plate), n0(r.events), timeWords(r.hours)]))}</div>
</div>
${takeaway('safety', 'n2.take.safety',
    s.events === 0
      ? `No overspeeding was recorded on any unit this month.${s.night ? ` Night driving is the only policy breach the figures show, ${n0(s.night)} ${plural(s.night, 'trip')}.` : ''}`
      : worst && worst.events / s.events >= 0.3
        ? `The month's overspeeding is concentrated rather than general: <b>${esc(worst.plate)} accounts for ${pct(worst.events / s.events)} of all ${n0(s.events)} events</b> and ${timeWords(worst.hours)} of the ${timeWords(s.hours)} spent over the limit. Only ${n0(s.units)} of ${n0(rep.use.units)} monitored units overspeed at all, so attention on that short list, starting with its first name, covers most of the exposure.`
        : `Overspeeding is spread across <b>${n0(s.units)} units</b> rather than a few, ${n0(s.events)} events and ${timeWords(s.hours)} over the limit in all. A fleet-wide reminder, and route checks where the limit is low, will do more here than action on single drivers.`)}`;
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
${kpi('Units monitored', F('use.units', n0(u.units)), `${n0(rep.groups.length)} fleet ${plural(rep.groups.length, 'group')}`)}
${kpi('Units that worked', F('use.worked', n0(u.worked)), 'moved, or ran their engine')}
${kpi('Share that worked', pct(avg), 'of the units with data')}
${kpi('Distance covered', `${F('use.km', n0(u.km))} <span>km</span>`, u.kmPerWorkingDay != null ? `${n0(u.kmPerWorkingDay)} km per working unit a day` : '')}
${kpi('Sent no data', F('use.glance.idleSilent', n0(u.noData ?? 0)), 'tracker silent all month')}
</div>
${secTitle('Share of each group that worked', `of the units with data · fleet average ${pct(avg)}`)}
<div class="chart">${bars(groups.map((g) => ({ label: g.label, value: shareOf(g), colour: shareOf(g) < avg ? P.red : P.teal, text: `${pct(shareOf(g))} of ${n0(seen(g))}` })), { max: 1 })}
${groups.some((g) => !seen(g)) ? `<p class="note">${esc(groups.filter((g) => !seen(g)).map((x) => x.label).join(', '))}: no unit sent any data this month, so no share can be taken.</p>` : ''}</div>
${secTitle('Distance by group', 'km this month')}
<div class="chart">${bars(groups.filter((g) => !g.noDistance).map((g) => ({ label: g.label, value: g.km, text: `${n0(g.km)} km` })), { colour: P.navy })}</div>
${secTitle('Units that did not work', idle.length > shown.length ? `${n0(shown.length)} of ${n0(idle.length)}, longest standing first` : 'longest standing first')}
${table([['Unit'], ['Group'], ['Last moved'], ['Tracker']], shown.map((r) => [esc(r.plate), esc(r.group), dayWords(r.lastMoved), r.silent ? 'Silent' : 'Reporting']))}
${takeaway('fleet utilization', 'n2.take.use',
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
${kpi('Tonnage weighed', `${F('wb.tonnes', n0(w.tonnes))} <span>t</span>`, 'net weight this month')}
${kpi('Loads weighed', F('wb.loads', n0(w.loads)), `over ${n0(w.days)} ${plural(w.days, 'day')}`)}
${kpi('Average load', `${n1(w.avgTonnes)} <span>t</span>`, 'per load weighed')}
${kpi('Vehicles weighed', n0(w.units), 'at least one load')}
</div>
${secTitle('Tonnage by group', `${n0(w.tonnes)} t in total`)}
<div class="chart">${splitBar(parts)}${off ? `<p class="note">${n0(off.tonnes)} t (${pct(off.tonnes / w.tonnes)}) was weighed on vehicles that are not on the platform, so nothing else in this report covers them.</p>` : ''}</div>
${secTitle('Tonnage, week by week')}
<div class="chart">${bars(w.byWeek.map((x) => ({ label: x.label, value: x.tonnes, text: `${n0(x.tonnes)} t` })), { colour: P.navy })}</div>
${secTitle('Tonnage by weighing point', 'busiest first')}
${table([['Weighing point'], ['Loads', 1], ['Tonnage, t', 1], ['Average load, t', 1]],
    w.byCentre.slice(0, 8).map((c) => [esc(c.label), n0(c.loads), n0(c.tonnes), n1(c.loads ? c.tonnes / c.loads : null)]),
    ['All points', n0(w.loads), n0(w.tonnes), n1(w.avgTonnes)])}
${takeaway('cargo', 'n2.take.wb',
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
${kpi('Reported every week', F('mon.reportingAll', pct(m.reportingAll)), 'of trackers, every week of the month')}
${kpi('Silent trackers', F('mon.silentCount', n0(m.silent.length)), 'at the end of the month')}
${kpi('Probes not reporting', F('fuel.p.notReporting', n0(p.notReporting)), `of ${n0(p.fitted)} fitted`)}
${r
    ? kpi('Repairs still open', n0(open), `${F('mon.repairs.raised', n0(r.raised))} raised, ${F('mon.repairs.closed', n0(r.closed))} closed this month`)
    : kpi('Repairs', '–', 'no repair records could be read')}
</div>
${secTitle('Trackers reporting, week by week')}
<div class="chart">${bars(m.reportingWeeks.map((w) => ({ label: w.label, value: w.share, colour: w.share != null && w.share < 0.85 ? P.red : w.share != null && w.share < 0.95 ? P.amber : P.teal, text: pct(w.share) })), { max: 1 })}
<p class="note">Red below 85%, amber below 95%: in a week like that, every figure in this report covers fewer units.</p></div>
${r
    ? `${secTitle('Repairs this month')}<div class="chart">${splitBar([
      { label: 'Closed', value: r.closed, colour: P.teal, text: n0(r.closed) },
      { label: 'Raised and still open', value: open, colour: P.amber, text: n0(open) },
    ])}${r.source === 'factorysuite' && r.medianHours != null ? `<p class="note">Median time in the workshop ${esc(timeWords(r.medianHours))}.</p>` : ''}
<p class="note">Counted over this month only: a request raised before it is not in these two figures.</p></div>`
    : ''}
${secTitle('Silent trackers', m.silent.length > silent.length ? `${n0(silent.length)} of ${n0(m.silent.length)}, longest silent first` : 'longest silent first')}
${table([['Unit'], ['Group'], ['Last message']], silent.map((s) => [esc(s.plate), esc(s.group), Number.isFinite(s.since) ? esc(dmy(s.since)) : 'Before the month']))}
${takeaway('system health', 'n2.take.health',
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
export function execReport2Html(rep, { companyName, orgCode, logos, now = Date.now(), notes = [], marks = false, texts = {}, history = [] }) {
  MARK = { edited: rep.edited ?? new Set(), marks, texts: texts ?? {} };
  const ctx = { companyName, logos, reportNo: reportNumber('MR2', orgCode, now), notes, history };
  const main = [
    ['Executive summary', p1],
    ['Fuel integrity', p2],
    ['Safety performance', p3],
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
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Monthly report 2 ${esc(companyName)} ${esc(rep.period.label)}</title><style>${CSS}${marks ? MARK_CSS : ''}</style></head><body>${pages.join('\n')}</body></html>`,
  };
}
