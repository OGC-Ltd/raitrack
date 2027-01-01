/**
 * The Monthly report (built as Monthly report 2) as a document: five A4 landscape pages of HTML with plain SVG charts, from
 * lib/execReport's figures (the layout of the executive design sample, 30 Nov 2026). The screen
 * shows it in a frame and the PDF is drawn from the same HTML (api/letterheadPdf).
 *
 * A block whose data does not cover the month keeps its place and says why (a "hold").
 *
 * Pure: figures in, HTML out.
 */

import { esc, withoutPhones } from './letterhead';
import { reportNumber } from './reportLetterhead';
import { C, n0, n1, icon } from './monthlyReportDoc';
import { dayMonth, trendPoint, trendMonths } from './execReport';

/** Time over the limit: "18 min" under an hour, else "2 h 15 min" (operator, 30 Nov 2026: minutes, not decimal hours). */
export function timeWords(hours) {
  const m = Math.round((Number(hours) || 0) * 60);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}
const pct = (x) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : '–');
const dmy = (ms) => { if (!Number.isFinite(ms)) return '–'; const s = new Date(ms + 3 * 3_600_000).toISOString(); return `${s.slice(8, 10)}/${s.slice(5, 7)}`; };
const dayWords = (key) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : 'Before the month');

const CSS = `
@page { size: A4 landscape; margin: 0 }
* { box-sizing:border-box; margin:0; padding:0 }
html, body { background:#fff; color:${C.ink}; font-family:Carlito, Calibri, "Segoe UI", Arial, sans-serif; font-size:8.4pt; line-height:1.3; font-variant-numeric: tabular-nums; -webkit-print-color-adjust:exact; print-color-adjust:exact }
@media screen { html { background:#8a8f96 } body { padding:18px 0 } .page { margin:0 auto 18px; box-shadow:0 2px 18px rgba(0,0,0,.35) } }
.page { width:297mm; height:210mm; display:flex; flex-direction:column; overflow:hidden; background:#fff; position:relative }
.lh { background:#212121; height:17mm; display:flex; align-items:center; justify-content:space-between; padding:0 12mm; flex:none; border-bottom:1.2mm solid #b5b5b5 }
.lh .rai { height:12.5mm } .lh .ogc { height:7.5mm; opacity:.85 }
.lh .sec { color:#e8e8e8; font-family:Lora, Georgia, serif; font-size:11pt; letter-spacing:.08em; text-transform:uppercase }
.body { padding:4.5mm 13mm 0; flex:1; min-height:0; overflow:hidden }
.top { display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:3.5mm }
.kick { font-size:7.4pt; letter-spacing:.14em; text-transform:uppercase; color:${C.mut}; font-weight:700 }
h1 { font-family:Lora, Georgia, serif; font-weight:400; font-size:23pt; line-height:1.1 }
.ph { font-family:Lora, Georgia, serif; font-weight:400; font-size:15pt; margin-bottom:.6mm }
.q { color:${C.mut}; font-size:8.6pt; margin-bottom:3mm }
.facts { display:flex; gap:9mm } .facts div { font-size:8pt } .facts span { display:block; font-size:6.6pt; letter-spacing:.1em; text-transform:uppercase; color:${C.mut} }
.cards { display:grid; grid-template-columns:repeat(var(--n,5), 1fr); gap:3.2mm; margin-bottom:4mm }
.card { background:${C.navy}; color:#fff; border-radius:1.2mm; padding:2.6mm 3.2mm 2.6mm; position:relative; min-height:23mm }
.card.off { background:#fff; color:${C.mut}; border:.7pt dashed ${C.grey} }
.card-ic { position:absolute; right:3mm; top:2.6mm; width:8.5mm; height:8.5mm; border-radius:50%; background:rgba(255,255,255,.14); display:flex; align-items:center; justify-content:center }
.card.off .card-ic { background:#f1f2f3 }
.card-l { font-size:6.6pt; letter-spacing:.1em; text-transform:uppercase; opacity:.9; padding-right:10mm }
.card-v { font-family:Lora, Georgia, serif; font-size:16pt; margin:1mm 0 .4mm; white-space:nowrap }
.card-v small { font-size:9pt }
.card-s { font-size:6.9pt; opacity:.92 }
.strip { display:grid; grid-template-columns:repeat(var(--n,6), 1fr); border-top:.7pt solid ${C.ink}; border-bottom:.6pt solid ${C.rule}; margin-bottom:4mm }
.strip div { padding:1.8mm 2mm 1.8mm 0 } .strip b { display:block; font-family:Lora, Georgia, serif; font-weight:400; font-size:13pt } .strip div > span { font-size:7pt; color:${C.mut} }
.cols { display:grid; grid-template-columns:1fr 1fr; gap:8mm } .cols.w { grid-template-columns:1.35fr 1fr } .cols.three { grid-template-columns:1fr 1fr 1fr; gap:6mm }
.bh { display:flex; justify-content:space-between; align-items:baseline; border-bottom:.7pt solid ${C.ink}; padding-bottom:.9mm; margin:0 0 2mm }
.bh h2 { font-family:Lora, Georgia, serif; font-weight:400; font-size:11.5pt; display:flex; align-items:center; gap:1.6mm }
.bh span { font-size:6.8pt; color:${C.mut} }
.blk { margin-bottom:3.6mm }
table.t { width:100%; border-collapse:collapse; font-size:7.8pt }
table.t th { text-align:left; font-weight:700; font-size:7pt; color:${C.mut}; border-bottom:.6pt solid ${C.rule}; padding:.7mm 1.2mm .7mm 0 }
table.t td { padding:.75mm 1.2mm .75mm 0; border-bottom:.4pt solid #e6e6e6 }
table.t td + td, table.t th + th { padding-left:2mm }
table.t .r { text-align:right } table.t tr.all td { font-weight:700; border-top:.7pt solid ${C.ink}; border-bottom:0 }
.note { font-size:6.8pt; color:${C.mut}; margin-top:1mm }
.none { color:${C.mut}; font-style:italic; padding:1mm 0 }
.hold { border:.7pt dashed ${C.grey}; border-radius:1mm; padding:3mm 3.5mm; color:${C.mut}; font-size:7.8pt; margin-bottom:3.6mm }
.hold b { color:${C.ink}; display:flex; gap:1.4mm; align-items:center; margin-bottom:.6mm }
ol.pts { padding-left:4.2mm } ol.pts li { margin-bottom:1.5mm; font-size:8.4pt }
.trust { display:flex; gap:6mm; align-items:center; border:.6pt solid ${C.rule}; border-radius:1mm; padding:2mm 3mm; font-size:7.8pt }
.trust b { font-family:Lora, Georgia, serif; font-weight:400; font-size:12pt; margin-right:1mm }
.legend { display:flex; gap:4mm; font-size:7pt; margin-top:.8mm } .legend i { display:inline-block; width:2.6mm; height:2.6mm; margin-right:1.2mm; vertical-align:-.3mm }
.sign { display:grid; grid-template-columns:repeat(3,1fr); gap:8mm; margin-top:4mm } .sign div { border-top:.6pt solid ${C.ink}; padding-top:1mm; font-size:7.4pt; color:${C.mut} }
.foot { display:flex; justify-content:space-between; gap:6mm; color:${C.mut}; font-size:6.8pt; padding:2mm 13mm 3.5mm; border-top:.6pt solid ${C.rule}; flex:none }
.ic { flex:none }
.part + .part { margin-top:5mm }
.tight .blk { margin-bottom:2.4mm } .tight .strip { margin-bottom:2.6mm } .tight .strip div { padding:1.2mm 2mm 1.2mm 0 }
.tight table.t td { padding:.42mm 1.2mm .42mm 0 } .tight table.t th { padding:.42mm 1.2mm .42mm 0 }
.tight .part + .part { margin-top:3mm } .tight .cols { gap:6mm } .tight .bh { margin-bottom:1.4mm }
table.t tr.case td { border-bottom:0; padding-bottom:.2mm }
table.t tr.fb td { padding-top:0; color:${C.mut}; font-size:7.2pt; font-style:italic; white-space:normal }
table.t tr.case-hidden td { color:${C.mut}; font-style:italic; border-bottom:0 }
button.del-case { background:none; border:none; cursor:pointer; color:${C.mut}; font-size:8pt; padding:0 2px; vertical-align:middle }
button.del-case:hover { color:#c0392b }
.notes-blank li { min-height:5mm; padding:0 0 .8mm .6mm; margin-bottom:2mm; border-bottom:.5pt solid ${C.rule} }
.chip { display:inline-block; width:2.4mm; height:2.4mm; border-radius:.5mm; margin-right:1.4mm; vertical-align:-.2mm }
.lg { display:flex; flex-wrap:wrap; gap:1mm 3.6mm; font-size:6.9pt; color:${C.ink}; margin-top:1mm }
.lg span { white-space:nowrap }
.mini h3 { font-size:7.8pt; font-weight:700; margin-bottom:1mm; display:flex; align-items:center; gap:1.2mm }
`;

/** The preview's marks: what can be corrected, and what was. Never in the PDF. */
const MARK_CSS = `
.fig, [data-fig], [data-txt] { cursor:pointer }
.fig:hover, [data-txt]:hover { outline:1px dashed ${C.gold}; outline-offset:1px }
text[data-fig]:hover { text-decoration:underline }
.fig.ed, li.ed { background:#fbecc9; box-shadow:0 0 0 1px #e6c27a }
text.ed { fill:#8a5a00; text-decoration:underline }
`;

// ── Parts ───────────────────────────────────────────────────────────────────

/**
 * Which figures were corrected, and whether to mark them (the preview marks them; the PDF never
 * does). Set by execReportHtml for the one document it is building.
 */
let MARK = { edited: new Set(), marks: false };
const isEd = (key) => MARK.marks && MARK.edited.has(key);
/** A figure the screen can correct: its key (lib/execEdits) on it. */
const F = (key, text) => `<span class="fig${isEd(key) ? ' ed' : ''}" data-fig="${esc(key)}">${text}</span>`;
/** The same for a figure drawn in a chart: attributes for its <text>. */
const FA = (key) => (key ? ` data-fig="${esc(key)}"${isEd(key) ? ' class="ed"' : ''}` : '');
/** Words inside a line the screen can correct; `empty` shows what to click in the preview, and – in the PDF. */
const TS = (key, text) => `<span data-txt="${esc(key)}"${isEd(key) ? ' class="ed"' : ''}${text ? '' : ' data-empty="1"'}>${text ? esc(text) : MARK.marks ? '<i>click to add</i>' : '–'}</span>`;
/** A line of words the screen can correct. */
const T = (key, text) => `<li data-txt="${esc(key)}"${isEd(key) ? ' class="ed"' : ''}>${esc(text)}</li>`;


const card = (label, value, sub, ic) => `<div class="card"><div class="card-ic">${icon(ic, 17, '#fff')}</div><div class="card-l">${esc(label)}</div><div class="card-v">${value}</div><div class="card-s">${sub}</div></div>`;
const head = (title, note = '', ic = null) => `<div class="bh"><h2>${ic ? icon(ic, 15, C.navy) : ''}${esc(title)}</h2>${note ? `<span>${esc(note)}</span>` : ''}</div>`;
const strip = (items) => `<div class="strip" style="--n:${items.length}">${items.map(([v, l]) => `<div><b>${v}</b><span>${esc(l)}</span></div>`).join('')}</div>`;
const hold = (title, why, ic = 'clock') => `<div class="hold"><b>${icon(ic, 13, C.grey)}${esc(title)}</b>${esc(why)}</div>`;
function table(cols, rows, all = null) {
  if (!rows.length) return '<p class="none">None this month.</p>';
  const cell = (c, i) => `<td${cols[i][1] ? ' class="r"' : ''}>${c ?? '–'}</td>`;
  return `<table class="t"><thead><tr>${cols.map(([h, r]) => `<th${r ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map(cell).join('')}</tr>`).join('')}${all ? `<tr class="all">${all.map(cell).join('')}</tr>` : ''}</tbody></table>`;
}

function page({ n, total, section, body, ctx, pack = false }) {
  return `<div class="page"${pack ? ` data-pack data-section="${esc(section)}"` : ''}>
<div class="lh"><img class="rai" src="${ctx.logos.rai}" alt="RAI Group"><span class="sec">${esc(section)}</span><img class="ogc" src="${ctx.logos.ogc}" alt="OGC Monitoring"></div>
<div class="body"><div class="part"${pack ? ` data-section="${esc(section)}"` : ''}>${body}</div></div>
<div class="foot"><span>${esc(ctx.companyName)} · ${esc(ctx.reportNo)}</span><span class="pn">Page ${n} of ${total}</span></div>
</div>`;
}

/**
 * Pages without the empty half (operator, 1 Dec 2026: "all the whitespace is not needed"): a
 * section whose data is thin (one group, no theft) used to leave half its page blank. Once the
 * fonts and pictures are in, the sections after the summary are laid onto pages again, block by
 * block: each page takes the next blocks while they fit, a two-column grid carries on at the top
 * of the next page (its remaining blocks into whichever column is shorter), a section heading never
 * sits alone at the foot of a page, and the pages are numbered again. A page that was too full
 * (Menengai's Fuel page, cut off at the foot until now) moves its last blocks on rather than
 * hiding them. Nzoia, November 2026: five pages became four, every page but the last full. It runs in the document itself, so the screen and the PDF
 * (api/letterheadPdf waits for body[data-pages]) get the same pages. The summary and the appendix
 * keep their own pages. Self-contained: it is written into the page as source.
 */
export function packPages(doc) {
  const win = doc.defaultView;
  const bodyOf = (pg) => pg.querySelector('.body');
  const fits = (pg) => {
    const body = bodyOf(pg);
    const last = body.lastElementChild;
    if (!last) return true;
    const pad = parseFloat(win.getComputedStyle(body).paddingBottom) || 0;
    return last.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom - pad + 0.5;
  };
  // "Fuel and safety", "Fuel, safety and fleet utilization"
  const words = (names) => {
    const [first, ...rest] = names;
    const low = rest.map((x) => x.toLowerCase());
    return low.length ? `${[first, ...low.slice(0, -1)].join(', ')} and ${low[low.length - 1]}` : first;
  };
  const isHead = (el) => el.matches('.ph, .strip');
  // How far a grid column's own blocks reach (the column itself stretches to its row)
  const used = (c) => (c.lastElementChild ? c.lastElementChild.getBoundingClientRect().bottom - c.getBoundingClientRect().top : 0);
  const lay = () => {
    const old = [...doc.querySelectorAll('.page[data-pack]')];
    if (!old.length) return;
    const tpl = old[0].cloneNode(true);
    bodyOf(tpl).replaceChildren();
    const parts = old.flatMap((pg) => [...bodyOf(pg).children]);
    const anchor = old[0];
    let page = null;
    let target = null;
    const fresh = () => { page = tpl.cloneNode(true); anchor.parentNode.insertBefore(page, anchor); };
    // An element is placed when it fits, or when the page is new and nothing else is on it (too tall
    // for any page: it goes in as before, rather than nowhere)
    const place = (shell, el, force) => {
      shell.appendChild(el);
      if (force || fits(page)) return true;
      el.remove();
      return false;
    };
    fresh();
    for (const part of parts) {
      const open = () => { target = part.cloneNode(false); bodyOf(page).appendChild(target); };
      // A new page; a section heading left alone at the foot of the last one goes with it
      const turn = () => {
        const kids = [...target.children];
        const orphans = kids.length && kids.every(isHead) ? kids : [];
        if (!kids.length || orphans.length) target.remove();
        fresh();
        open();
        orphans.forEach((h) => target.appendChild(h));
      };
      open();
      for (const child of [...part.children]) {
        if (!child.matches('.cols')) {
          if (!place(target, child, false)) { turn(); place(target, child, true); }
          continue;
        }
        // Two or three columns: each column's blocks go on in order, and the rest of the grid
        // carries on at the top of the next page
        const queues = [...child.children].map((c) => [...c.children]);
        const shell = () => {
          const g = child.cloneNode(false);
          const cs = [...child.children].map((c) => c.cloneNode(false));
          cs.forEach((c) => g.appendChild(c));
          target.appendChild(g);
          return cs;
        };
        let cols = shell();
        const blocks = queues.reduce((s, q) => s + q.length, 0);
        const inOrder = () => queues.forEach((q, k) => { while (q.length && place(cols[k], q[0], false)) q.shift(); });
        inOrder();
        const rest = queues.flat();
        const empty = () => cols.every((c) => !c.children.length);
        // Each block left over goes into the shorter column: first into the room still free on
        // this page (a long left column must not push its last chart onto a page of its own while
        // the right column has space), then on the next page
        const fill = (onNewPage) => {
          while (rest.length) {
            const k = cols.reduce((best, c, i) => (used(c) < used(cols[best]) ? i : best), 0);
            if (!place(cols[k], rest[0], onNewPage && empty())) break;
            rest.shift();
          }
        };
        fill(false);
        let carried = false;
        while (rest.length) {
          if (empty()) cols[0].parentNode.remove();
          // Nothing of the grid found room on the last page: it starts here as written, each column
          // in its own order, rather than block by block into whichever column is shorter (which put
          // the other units' table under machinery's, 1 Dec 2026)
          const whole = rest.length === blocks;
          turn();
          cols = shell();
          if (whole) { inOrder(); rest.splice(0, rest.length, ...queues.flat()); }
          fill(true);
          carried = true;
        }
        // A carried column alone on its page takes the full width rather than leave the rest of
        // the row empty beside it (a table, a list). It stays in its column when, wider, it would
        // grow taller (charts scale with their width) or no longer fit
        const alone = cols.filter((c) => c.children.length);
        if (carried && cols.length > 1 && alone.length === 1) {
          const grid = alone[0].parentNode;
          const was = used(alone[0]);
          // Charts keep the size they were drawn at: the row spreads out, it does not grow
          const charts = [...alone[0].querySelectorAll('svg:not(.ic)')].map((s) => [s, s.getBoundingClientRect().width]);
          cols.forEach((c) => { if (c !== alone[0]) c.style.display = 'none'; });
          grid.style.gridTemplateColumns = 'minmax(0, 1fr)';
          charts.forEach(([s, w]) => { s.style.maxWidth = `${w}px`; });
          if (used(alone[0]) > was + 1 || !fits(page)) {
            cols.forEach((c) => { c.style.display = ''; });
            grid.style.gridTemplateColumns = '';
            charts.forEach(([s]) => { s.style.maxWidth = ''; });
          }
        }
      }
      if (!target.children.length) target.remove();
    }
    old.forEach((pg) => pg.remove());
    for (const pg of doc.querySelectorAll('.page[data-pack]')) {
      const names = [...new Set([...bodyOf(pg).children].map((x) => x.getAttribute('data-section')).filter(Boolean))];
      if (names.length) pg.querySelector('.lh .sec').textContent = words(names);
    }
  };
  // At most five pages (operator, 1 Dec 2026: "the report should not be more then 5 pages"): a
  // report that runs over is laid out again from the sections as written, with less space between
  // blocks and table rows (body.tight)
  // Six where machinery is reported apart (Mufindi, 1 Dec 2026: machinery and the other units side by side on Fuel and Fleet utilization, and the work plan page)
  const MAX_PAGES = Number(doc.body.getAttribute('data-max-pages')) || 5;
  const done = () => {
    const written = [...doc.querySelectorAll('.page[data-pack]')].map((pg) => pg.cloneNode(true));
    try {
      lay();
      if (doc.querySelectorAll('.page').length > MAX_PAGES && written.length) {
        const laid = [...doc.querySelectorAll('.page[data-pack]')];
        written.forEach((pg) => laid[0].parentNode.insertBefore(pg, laid[0]));
        laid.forEach((pg) => pg.remove());
        doc.body.classList.add('tight');
        lay();
      }
    } finally {
      const all = [...doc.querySelectorAll('.page')];
      all.forEach((pg, i) => { const pn = pg.querySelector('.foot .pn'); if (pn) pn.textContent = `Page ${i + 1} of ${all.length}`; });
      doc.body.setAttribute('data-pages', String(all.length));
    }
  };
  const images = [...doc.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = r; img.onerror = r; })));
  Promise.all([doc.fonts ? doc.fonts.ready : null, ...images]).then(() => win.setTimeout(done, 0), () => win.setTimeout(done, 0));
}

// ── Colour (operator, 30 Nov 2026: "more visuals but corporate") ─────────────────────────────
//
// The brief's palette: navy for the figures, gold to pick out what needs attention (the worst
// group, a week below the mark, what is still open), light steel and grey for the secondary
// parts. A group is named beside its bar, never told by colour: eight muted colours cannot be
// told apart (checked), and a corporate page does not need them. Text stays in ink.

const NAVY = C.navy;
const GOLD = C.gold;
const STEEL = '#8fa9c2';
const LIGHT = '#d9dde1';
/** A single series (one figure over the weeks, or by group). */
const ONE = NAVY;
/** States, each always with its label: the main part navy, the part to act on gold. */
const STATUS = { good: NAVY, warning: STEEL, serious: GOLD, critical: GOLD, none: LIGHT };

/** Every group in navy: kept as a map so a chart can still ask for a group's colour. */
export function groupColours(groups) {
  return new Map(groups.map((g) => [g.kind, NAVY]));
}

const swatch = (colour) => `<span class="chip" style="background:${colour}"></span>`;
const legend = (items) => `<div class="lg">${items.map(([label, colour, key, count]) => `<span>${swatch(colour)}${esc(label)}${count != null ? ` ${key ? F(key, n0(count)) : n0(count)}` : ''}</span>`).join('')}</div>`;
/** In tables a group is its name alone, and a state its word. */
const chip = () => '';
const named = (label) => esc(label);

/** Horizontal bars, each in its own colour, its value written beside it. items: [{ label, value, text?, colour }] */
function bars(items, { width = 400, row = 18, labelW = 116, fmt = n0, size = 9, emph = false } = {}) {
  const list = items.filter((x) => x.value != null);
  const top = emph ? list.reduce((m, x) => (x.value > (m?.value ?? 0) ? x : m), null) : null;
  if (!list.length) return '<p class="none">None this month.</p>';
  const max = Math.max(...list.map((x) => x.value), 0) || 1;
  const barW = width - labelW - 52;
  const out = list.map((x, i) => {
    const y = i * row;
    const w = x.value > 0 ? Math.max(2, (x.value / max) * barW) : 0;
    return `<text x="${labelW - 6}" y="${y + row / 2 + 3}" text-anchor="end" font-size="${size}" fill="${C.ink}">${esc(x.label)}</text>`
      + (w ? `<rect x="${labelW}" y="${y + 3}" width="${w.toFixed(1)}" height="${row - 6}" rx="2" fill="${x === top ? GOLD : ONE}"/>` : '')
      + `<text x="${labelW + w + 5}" y="${y + row / 2 + 3}" font-size="${size}" font-weight="700" fill="${C.ink}"${FA(x.key)}>${esc(x.text ?? fmt(x.value))}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${list.length * row}" width="100%" preserveAspectRatio="xMinYMin meet">${out}</svg>`;
}

/** Columns over the weeks, stacked by series with a gap between parts; the total on top, a legend under. */
function stackCols(cols, series, { width = 260, height = 130, fmt = n0, legendOn = true } = {}) {
  const totals = cols.map((c) => series.reduce((t, k) => t + (c.parts[k.key] || 0), 0));
  const max = Math.max(...totals, 0);
  const step = max > 0 ? 10 ** Math.floor(Math.log10(max / 4)) * [1, 2, 2.5, 5, 10].find((m) => m * 10 ** Math.floor(Math.log10(max / 4)) >= max / 4) : 1;
  const top = max > 0 ? Math.ceil(max / step) * step : 1;
  const left = 36; const bottom = 16; const pad = 12;
  const plotH = height - bottom - pad; const slot = (width - left - 4) / cols.length; const bw = Math.min(30, slot * 0.58);
  const y = (v) => pad + plotH - (v / top) * plotH;
  let out = '';
  for (let t = 0; t <= top + 1e-9; t += step) {
    out += `<text x="${left - 5}" y="${y(t) + 3}" text-anchor="end" font-size="7" fill="${C.mut}">${esc(fmt(t))}</text>`
      + `<line x1="${left}" x2="${width - 4}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0 ? C.mut : '#ececec'}" stroke-width="${t === 0 ? 0.8 : 0.5}"/>`;
  }
  cols.forEach((c, i) => {
    const x = left + slot * i + (slot - bw) / 2;
    let base = 0;
    for (const k of series) {
      const v = c.parts[k.key] || 0;
      if (v <= 0) continue;
      const h = y(base) - y(base + v);
      out += `<rect x="${x.toFixed(1)}" y="${(y(base + v) + 0.6).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.6, h - 1.2).toFixed(1)}" rx="1.5" fill="${k.colour}"/>`;
      base += v;
    }
    out += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y(totals[i]) - 3).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="700" fill="${C.ink}"${FA(c.key)}>${esc(c.text ?? fmt(totals[i]))}</text>`
      + `<text x="${(x + bw / 2).toFixed(1)}" y="${height - 4}" text-anchor="middle" font-size="7" fill="${C.mut}">${esc(c.label)}</text>`;
  });
  const key = legendOn && series.length > 1 ? legend(series.filter((k) => cols.some((c) => c.parts[k.key] > 0)).map((k) => [k.label, k.colour])) : '';
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="xMinYMin meet">${out}</svg>${key}`;
}

/** One bar split into states (status colours), each part's count under it in the legend. parts: [{ label, value, colour }] */
function split(parts, { width = 400, height = 16 } = {}) {
  const total = parts.reduce((t, x) => t + (x.value || 0), 0);
  if (!total) return '<p class="none">None.</p>';
  let at = 0;
  const rects = parts.filter((x) => x.value > 0).map((x) => {
    const w = (x.value / total) * width;
    const r = `<rect x="${(at + 0.6).toFixed(1)}" y="0" width="${Math.max(0.8, w - 1.2).toFixed(1)}" height="${height}" rx="2" fill="${x.colour}"/>`
      + (w > 26 ? `<text x="${(at + w / 2).toFixed(1)}" y="${height / 2 + 3.2}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#fff">${pct(x.value / total)}</text>` : '');
    at += w;
    return r;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="none" style="height:${height * 0.27}mm">${rects}</svg>${legend(parts.map((x) => [x.label, x.colour, x.key, x.value]))}`;
}

/**
 * One figure as a line over a few points (months or weeks): navy line and markers, each point's
 * value written above it, the scale from zero. The last point is picked out in gold. Pure.
 */
function line(points, { width = 170, height = 92, fmt = n0 } = {}) {
  const vals = points.map((p) => (Number.isFinite(p.value) ? p.value : null));
  const max = Math.max(...vals.filter((x) => x != null), 0) || 1;
  const left = 10; const right = 10; const top = 14; const bottom = 16;
  const x = (i) => left + (points.length === 1 ? (width - left - right) / 2 : (i / (points.length - 1)) * (width - left - right));
  const y = (v) => top + (height - top - bottom) * (1 - v / max);
  let out = `<line x1="${left}" x2="${width - right}" y1="${y(0)}" y2="${y(0)}" stroke="${C.mut}" stroke-width="0.8"/>`;
  const drawn = points.map((p, i) => (vals[i] == null ? null : [x(i), y(vals[i])])).filter(Boolean);
  if (drawn.length > 1) out += `<polyline points="${drawn.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')}" fill="none" stroke="${NAVY}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  points.forEach((p, i) => {
    if (vals[i] == null) return;
    const last = i === points.length - 1;
    out += `<circle cx="${x(i).toFixed(1)}" cy="${y(vals[i]).toFixed(1)}" r="3" fill="${last ? GOLD : NAVY}" stroke="#fff" stroke-width="1"/>`
      + `<text x="${x(i).toFixed(1)}" y="${(y(vals[i]) - 6).toFixed(1)}" text-anchor="middle" font-size="8" font-weight="700" fill="${C.ink}">${esc(fmt(vals[i]))}</text>`;
  });
  points.forEach((p, i) => { out += `<text x="${x(i).toFixed(1)}" y="${height - 3}" text-anchor="middle" font-size="7" fill="${C.mut}">${esc(p.label)}</text>`; });
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" preserveAspectRatio="xMinYMin meet">${out}</svg>`;
}

/**
 * Is it getting better? Month by month from the saved months (ctx.history, from 1 November 2026)
 * once there are two to compare; until then the month's own weeks. One figure a chart, one scale.
 */
function trendBlock(rep, ctx) {
  const months = trendMonths(trendPoint(rep), ctx.history);
  const mini = (title, ic, points, size = {}) => `<div class="mini"><h3>${icon(ic, 12, C.navy)}${esc(title)}</h3>${line(points, size)}</div>`;
  const big = { width: 128, height: 104 };
  if (months.length >= 2) {
    const of = (k) => months.map((m) => ({ label: m.label, value: m[k] }));
    return `<div class="blk">${head('Month by month', `${months[0].label} – ${months[months.length - 1].label}`)}<div class="cols" style="grid-template-columns:repeat(4,1fr);gap:4mm">
      ${mini('Overspeeds', 'gauge', of('overspeeds'), big)}${mini('Night trips', 'moon', of('night'), big)}${mini('No seatbelt', 'bell', of('seatbelt'), big)}${mini('Confirmed theft, L', 'warning', of('theftL'), big)}</div></div>`;
  }
  const s = rep.safety; const f = rep.fuel;
  const weeks = (pick) => rep.weeks.map((w, i) => ({ label: w.label, value: pick(i) }));
  return `<div class="blk">${head('The month week by week', `last week ${rep.weeks[3].days} days`)}<div class="cols three">
    ${mini('Overspeeds', 'gauge', weeks((i) => s.weeks[i].events))}${mini('Night trips', 'moon', weeks((i) => s.weeks[i].night))}${mini('Confirmed theft, L', 'warning', weeks((i) => f.weeks[i].theftL))}</div></div>`;
}

// ── Page 1: Executive summary ───────────────────────────────────────────────

/**
 * Where each source starts in the month, said once on the first page (the November review: plans from
 * 14 November, pump records from 15, seatbelt alarms from 17, all read against a whole month).
 */
function coverageNote(rep) {
  const c = rep.coverage;
  if (!c) return '';
  const days = Math.round((rep.period.to - rep.period.from) / 86_400_000);
  const parts = [`trackers 1–${days} ${esc(rep.period.label.split(' ')[0])} (${n0(c.reporting)} of ${n0(c.units)} sent data)`];
  if (c.plansFrom) parts.push(`work plans from ${dayMonthOf(c.plansFrom)}`);
  if (c.pumpFrom) parts.push(`pump records from ${dayMonthOf(c.pumpFrom)}`);
  if (c.beltFrom) parts.push(`seatbelt alarms from ${dayMonth(c.beltFrom)}`);
  return `<p class="note" style="margin-top:2mm">Data: ${parts.join(' · ')}. A figure from a source that starts later covers only its part of the month.</p>`;
}

function p1(rep, ctx) {
  const u = rep.use; const s = rep.safety; const f = rep.fuel; const m = rep.monitoring; const col = ctx.colours;
  const theftCases = f.cases.filter((c) => !c.hidden);
  const days = Math.round((rep.period.to - rep.period.from) / 86_400_000);
  // Overspeeds by group takes the place of the month in brief, which only repeated the cards
  // (operator, 1 Dec 2026); distance by group only when there are groups to compare
  const kmGroups = u.byGroup.filter((g) => g.km > 0).sort((a, b) => b.km - a.km);
  const speedGroups = s.byGroup.filter((g) => g.events > 0).sort((a, b) => b.events - a.events);
  const groupCharts = kmGroups.length > 1;
  // Units whose trackers sent nothing all month are not counted idle (a report kept before 1 Dec 2026 has no such count)
  const reporting = u.reporting ?? u.units;
  const noData = u.noData ?? 0;
  const vehiclesOnly = u.byGroup.some((g) => g.noDistance);
  const mach = rep.machinery;
  return `
<div class="top"><div><div class="kick">Monthly fleet report</div><h1>${esc(rep.period.label)}</h1></div>
<div class="facts"><div><span>Organisation</span>${esc(ctx.companyName)}</div><div><span>Period</span>1 – ${days} ${esc(rep.period.label)}${rep.period.complete ? '' : ' (to date)'}</div><div><span>Reference</span>${esc(ctx.reportNo)}</div></div></div>
<div class="cards" style="--n:${4 + (rep.ops || rep.machinery ? 1 : 0) + (rep.weighbridge ? 1 : 0)}">
${card('Units that worked', `${F('use.worked', n0(u.worked))} <small>of ${n0(reporting)}</small>`, `${pct(reporting ? u.worked / reporting : null)} of the units with data${noData ? ` · ${n0(noData)} sent none` : ''}`, 'truck')}
${card(vehiclesOnly ? 'Vehicle distance' : 'Distance', `${F('use.km', n0(u.km))} km`, u.kmPerWorkingDay != null ? `${F('use.kmPerWorkingDay', n0(u.kmPerWorkingDay))} km per working ${vehiclesOnly ? 'vehicle' : 'unit'} a day` : 'No unit moved', 'road')}
${card('Overspeeds', F('safety.events', n0(s.events)), `on ${F('safety.units', n0(s.units))} unit${s.units === 1 ? '' : 's'} · ${F('safety.hours', timeWords(s.hours))} over the limit`, 'gauge')}
${card('Confirmed theft', `${F('fuel.theftL', n0(f.theftL))} L`, `${n0(theftCases.length)} case${theftCases.length === 1 ? '' : 's'} on ${F('fuel.theftUnits', n0(f.theftUnits))} unit${f.theftUnits === 1 ? '' : 's'}`, 'warning')}
${rep.ops ? card('Tanker trips', F('ops.trips', n0(rep.ops.trips)), rep.ops.avgHours != null ? `${F('ops.avgHours', n1(rep.ops.avgHours))} h average, depot to MORL` : 'Depot to MORL', 'drop') : ''}
${rep.weighbridge ? card('Tonnage weighed', `${F('wb.tonnes', n0(rep.weighbridge.tonnes))} t`, `${F('wb.loads', n0(rep.weighbridge.loads))} loads · ${n1(rep.weighbridge.avgTonnes)} t average`, 'scale') : ''}
${mach ? card('Planned hours run', F('mach.runShare', pct(mach.runShare)), mach.hoursTracked != null ? `${F('mach.hoursRun', n0(mach.hoursRun))} of ${n0(mach.hoursTracked)} h tracked · ${F('mach.hoursPlanned', n0(mach.hoursPlanned))} h planned` : `${F('mach.hoursRun', n0(mach.hoursRun))} h run · ${F('mach.hoursPlanned', n0(mach.hoursPlanned))} h planned`, 'clock') : ''}
</div>
<div class="cols w">
  <div>
    <div class="blk">${head('The fleet this month', `${n0(u.units)} units`, 'truck')}${split([
      { label: 'Worked', value: u.glance.worked, colour: STATUS.good, key: 'use.worked' },
      { label: u.noData != null ? 'Did not work' : 'Did not work, tracker reporting', value: u.glance.idleReporting, colour: STATUS.warning, key: 'use.glance.idleReporting' },
      { label: u.noData != null ? 'No data all month' : 'Did not work, tracker silent', value: u.glance.idleSilent, colour: STATUS.critical, key: 'use.glance.idleSilent' },
    ], { width: 560 })}</div>
    <div class="blk">${head('For your attention', '', 'warning')}${rep.attention.length ? `<ol class="pts">${rep.attention.map((x, i) => T(`att.${i}`, x)).join('')}</ol>` : '<p class="none">Nothing stands out this month.</p>'}</div>
    <div class="blk">${head('Overspeeds by group', '', 'gauge')}${speedGroups.length ? bars(speedGroups.map((g) => ({ label: g.label, value: g.events, colour: col.get(g.kind), key: `safety.g.${g.kind}.events` })), { width: 560, row: 15, labelW: 116, emph: speedGroups.length > 1 }) : '<p class="none">No overspeeding was recorded this month.</p>'}</div>
    ${groupCharts ? trendBlock(rep, ctx) : ''}
  </div>
  <div>
    ${groupCharts ? `<div class="blk">${head('Distance by group, km', '', 'road')}${bars(kmGroups.map((g) => ({ label: g.label, value: g.km, colour: col.get(g.kind), key: `use.g.${g.kind}.km` })), { width: 400, row: 16 })}</div>` : ''}
    ${groupCharts ? '' : trendBlock(rep, ctx)}
    <div class="trust"><span><b>${F('mon.reportingAll', pct(m.reportingAll))}</b>of trackers reported every week</span><span><b>${F('fuel.p.workingShare', pct(f.probes.workingShare))}</b>of fuel probes working</span></div>
    ${coverageNote(rep)}
  </div>
</div>`;
}

// ── Page 4: Fleet utilization ───────────────────────────────────────────────────────

/** Fleet utilization where the organisation keeps machinery on FactorySuite: machinery in hours, the rest in km. */
function p2Split(rep) {
  const { machinery: m, others: o } = rep.use.split;
  // A report kept from before 1 Dec 2026 has no machines apart from the register's
  const x = rep.use.split.offRegister ?? { units: 0, worked: 0, byGroup: [], idle: [] };
  const lastDay = (r) => r.last ?? r.lastMoved ?? null;
  const idleRows = (list) => list.slice(0, 6).map((r) => [esc(r.plate), esc(r.group), dayWords(lastDay(r)), r.silent ? 'Silent' : 'Reporting']);
  const idleHead = (list, what) => head(what, list.length > 6 ? `6 of ${n0(list.length)}, longest idle first` : 'longest idle first', 'nosignal');
  const hoursRow = (label, g) => [label, n0(g.units), n0(g.worked), pct(g.share), n0(g.engineH), g.perDay != null ? n1(g.perDay) : '–', n0(g.idle)];
  const mAll = ['All machinery', n0(m.units), n0(m.worked), pct(m.share), n0(m.plannedH), n0(m.engineH), m.perDay != null ? n1(m.perDay) : '–', n0(m.idle)];
  const oAll = [x.units ? 'All other vehicles' : 'All other units', n0(o.units), n0(o.worked), pct(o.share), n0(o.km), o.perDay != null ? n0(o.perDay) : '–', n0(o.idle)];
  // Machines not on the register are judged on their engines too, never on distance (operator, 1 Dec 2026: "how can generators do distance")
  const offBlock = x.units ? `<div class="blk">${head('Other machines, engine hours', 'not on the machine register, so no planned hours', 'clock')}${table([['Group'], ['Machines', 1], ['Ran', 1], ['% ran', 1], ['Engine hours', 1], ['h per working day', 1], ['Did not run', 1]],
      x.byGroup.map((g) => hoursRow(esc(g.label), g)), hoursRow('All other machines', x))}</div>` : '';
  // The machines' own table takes room: the weekly charts give a little back, so the page keeps its last list
  const weekH = x.units ? 62 : 82;
  const idleRest = [...x.idle, ...o.idle].sort((a, b) => (lastDay(a) ?? '').localeCompare(lastDay(b) ?? '') || a.plate.localeCompare(b.plate, 'en', { numeric: true }));
  return `
<div class="ph">Fleet utilization</div>
${strip([[n0(rep.use.units), 'units monitored'], [`${n0(m.worked)} <small>of ${n0(m.units)}</small>`, 'machines on the register ran (engine 15 min a day or more)'], [`${n0(m.engineH)} h`, `their engine hours${m.whole === false ? ` from ${dayMonthOf(m.planFrom)}` : ''}, of ${n0(m.plannedH)} h planned`], [`${n0(x.worked + o.worked)} <small>of ${n0(x.units + o.units)}</small>`, x.units ? 'other units worked (a machine’s engine ran, a vehicle moved 1 km)' : 'other units worked (moved 1 km or more)'], [`${n0(o.km)} km`, x.units ? 'other vehicles’ distance' : 'other units’ distance'], [F('use.silent', n0(rep.use.silent)), 'trackers silent at month end']])}
<div class="cols">
  <div>
    <div class="blk">${head('Machinery, engine hours', `on FactorySuite’s machine register; planned hours from its work plans${m.whole === false ? `, engine hours from ${dayMonthOf(m.planFrom)} when they start` : ''}`, 'clock')}${table([['Group'], ['Machines', 1], ['Ran', 1], ['% ran', 1], ['Hours planned', 1], ['Engine hours', 1], ['h per working day', 1], ['Did not run', 1]],
      m.byGroup.map((g) => [esc(g.label), n0(g.units), n0(g.worked), pct(g.share), n0(g.plannedH), n0(g.engineH), g.perDay != null ? n1(g.perDay) : '–', n0(g.idle)]), mAll)}</div>
    <div class="blk">${head('Machinery engine hours a day, by week', 'the whole month; a week’s hours over its days')}${stackCols(m.weeks.map((w, i) => ({ label: w.label, parts: { v: w.engineH / rep.weeks[i].days } })), [{ key: 'v', label: 'Engine hours', colour: ONE }], { width: 400, height: weekH })}</div>
    <div class="blk">${idleHead(m.idle, 'Machinery that did not run')}${table([['Unit'], ['Group'], ['Engine last on'], ['Tracker']], idleRows(m.idle))}</div>
  </div>
  <div>
    ${offBlock}
    <div class="blk">${head(x.units ? 'Other vehicles, distance' : 'Other units, distance', 'not on the machine register; from their GPS trackers', 'road')}${table([['Group'], ['Units', 1], ['Worked', 1], ['% worked', 1], ['Distance, km', 1], ['km per working day', 1], ['Did not work', 1]],
      o.byGroup.map((g) => [esc(g.label), n0(g.units), n0(g.worked), pct(g.share), n0(g.km), g.perDay != null ? n0(g.perDay) : '–', n0(g.idle)]), oAll)}</div>
    <div class="blk">${head(x.units ? 'Other vehicles’ km a day, by week' : 'Other units’ km a day, by week', 'a week’s distance over its days')}${stackCols(o.weeks.map((w, i) => ({ label: w.label, parts: { v: w.km / rep.weeks[i].days } })), [{ key: 'v', label: 'Distance', colour: ONE }], { width: 400, height: weekH })}</div>
    <div class="blk">${idleHead(idleRest, 'Other units that did not work')}${table([['Unit'], ['Group'], [x.units ? 'Last active' : 'Last moved'], ['Tracker']], idleRows(idleRest))}</div>
  </div>
</div>`;
}

function p2(rep, ctx) {
  if (rep.use.split) return p2Split(rep);
  const u = rep.use; const col = ctx.colours;
  const all = ['All groups', F('use.units', n0(u.units)), F('use.worked', n0(u.worked)), pct(u.workedShare), F('use.km', n0(u.km)), u.kmPerWorkingDay != null ? F('use.kmPerWorkingDay', n0(u.kmPerWorkingDay)) : '–', n0(u.units - u.worked)];
  return `
<div class="ph">Fleet utilization</div>
${strip([[F('use.units', n0(u.units)), 'units monitored'], [F('use.worked', n0(u.worked)), 'worked (moved 1 km or more, or a machine’s engine ran)'], [pct(u.workedShare), 'of the fleet worked'], [`${F('use.km', n0(u.km))} km`, 'distance'], [u.kmPerWorkingDay != null ? `${F('use.kmPerWorkingDay', n0(u.kmPerWorkingDay))} km` : '–', 'per working unit a day'], [F('use.silent', n0(u.silent)), 'trackers silent at month end']])}
<div class="cols w">
  <div>
    <div class="blk">${head('By fleet group', '', 'clock')}${table([['Group'], ['Units', 1], ['Worked', 1], ['% worked', 1], ['Distance, km', 1], ['km per working unit a day', 1], ['Did not work', 1]],
      u.byGroup.map((g) => { const k = `use.g.${g.kind}`; return [named(g.label, col.get(g.kind)), F(`${k}.units`, n0(g.units)), F(`${k}.worked`, n0(g.worked)), pct(g.share), F(`${k}.km`, n0(g.km)), g.kmPerWorkingDay != null ? F(`${k}.kmPerWorkingDay`, n0(g.kmPerWorkingDay)) : '–', n0(g.idle)]; }), all)}</div>
    <div class="blk">${head('Distance by week, km', `last week ${rep.weeks[3].days} days`)}${stackCols(u.weeks.map((w, i) => ({ label: w.label, parts: { v: w.km }, key: `use.w.${i}.km` })), [{ key: 'v', label: 'Distance', colour: ONE }], { width: 560, height: 110 })}</div>
  </div>
  <div>
    <div class="blk">${head('Did not work all month', u.idle.length > 10 ? `10 of ${n0(u.idle.length)}, longest idle first` : 'longest idle first', 'nosignal')}${table([['Unit'], ['Group'], ['Last moved'], ['Tracker']],
      u.idle.slice(0, 10).map((x) => [esc(x.plate), named(x.group, colourOfLabel(rep, col, x.group)), dayWords(x.lastMoved), x.silent ? `${chip(STATUS.critical)}Silent` : `${chip(STATUS.good)}Reporting`]))}</div>
    <div class="cols">
      <div class="blk">${head('Most used, km')}${bars(u.most.map((x, i) => ({ label: x.plate, value: x.km, colour: colourOfLabel(rep, col, x.group), key: `use.most.${i}.km` })), { width: 190, row: 15, labelW: 62, size: 8.5 })}</div>
      <div class="blk">${head('Least used that worked, km')}${bars(u.least.map((x, i) => ({ label: x.plate, value: x.km, colour: colourOfLabel(rep, col, x.group), key: `use.least.${i}.km` })), { width: 190, row: 15, labelW: 62, size: 8.5 })}</div>
    </div>
  </div>
</div>`;
}

/** A group's colour by its label (rows that carry the label, not the kind). */
function colourOfLabel(rep, col, label) {
  const g = rep.groups.find((x) => x.label === label);
  return g ? col.get(g.kind) : NAVY;
}

/**
 * The three policy breaches as parts of the whole (operator, 30 Nov 2026: "a pie chart ... to
 * show the composition of the policy breaches"): a donut, the total in its middle, each part
 * named with its count and share. Navy, gold and steel; every part labelled.
 */
function breachMix(s, since) {
  const parts = [
    { label: 'Overspeeding', value: s.events, colour: NAVY, key: 'safety.events' },
    { label: 'Night driving', value: s.night, colour: GOLD, key: 'safety.night' },
    ...(s.seatbelt ? [{ label: `No seatbelt${since}`, value: s.seatbelt.total, colour: STEEL, key: 'safety.seatbelt' }] : []),
  ];
  const total = parts.reduce((t, x) => t + x.value, 0);
  if (!total) return `<div class="blk">${head('Policy breaches', '', 'shield')}<p class="none">No policy breaches this month.</p></div>`;
  const cx = 60; const cy = 60; const r = 54; const r0 = 32;
  let a = -Math.PI / 2;
  const pt = (rad, ang) => `${(cx + rad * Math.cos(ang)).toFixed(2)} ${(cy + rad * Math.sin(ang)).toFixed(2)}`;
  const arcs = parts.filter((x) => x.value > 0).map((x) => {
    const sweep = (x.value / total) * Math.PI * 2;
    const b = a + sweep;
    const big = sweep > Math.PI ? 1 : 0;
    const path = sweep >= Math.PI * 2 - 1e-6
      ? `<circle cx="${cx}" cy="${cy}" r="${(r + r0) / 2}" fill="none" stroke="${x.colour}" stroke-width="${r - r0}"/>`
      : `<path d="M ${pt(r, a)} A ${r} ${r} 0 ${big} 1 ${pt(r, b)} L ${pt(r0, b)} A ${r0} ${r0} 0 ${big} 0 ${pt(r0, a)} Z" fill="${x.colour}" stroke="#fff" stroke-width="1.5"/>`;
    a = b;
    return path;
  }).join('');
  const svg = `<svg viewBox="0 0 120 120" width="100%" style="max-width:34mm">${arcs}`
    + `<text x="${cx}" y="${cy + 1}" text-anchor="middle" font-family="Lora, Georgia, serif" font-size="17" fill="${C.ink}">${n0(total)}</text>`
    + `<text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="7.5" fill="${C.mut}">breaches</text></svg>`;
  const rows = parts.map((x) => `<tr><td>${swatch(x.colour)}${esc(x.label)}</td><td class="r">${F(x.key, n0(x.value))}</td><td class="r">${pct(x.value / total)}</td></tr>`).join('');
  return `<div class="blk">${head('Policy breaches', 'share of all breaches', 'shield')}
    <div style="display:grid;grid-template-columns:36mm 1fr;gap:6mm;align-items:center">${svg}
      <table class="t"><thead><tr><th>Breach</th><th class="r">Count</th><th class="r">Share</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

// ── Page 3: Safety ──────────────────────────────────────────────────────────

function p3(rep, ctx) {
  const s = rep.safety; const col = ctx.colours;
  const b = s.seatbelt;
  const since = b && !b.whole ? ` from ${dayMonth(b.from)}` : '';
  const cols = [['Group'], ['Distance, km', 1], ['Overspeeds', 1], ['Units', 1], ['Time over', 1], ['Night trips', 1], [`No seatbelt${since}`, 1]];
  const beltCell = (key, x) => (b ? F(key, n0(x)) : '–');
  // A standing machine has no distance and no night trip (Mufindi, 1 Dec 2026): a dash, not a nought
  const rows = s.byGroup.map((g) => { const k = `safety.g.${g.kind}`; return [named(g.label, col.get(g.kind)), g.noDistance ? '–' : F(`use.g.${g.kind}.km`, n0(g.km)), F(`${k}.events`, n0(g.events)), F(`${k}.units`, n0(g.units)), F(`${k}.hours`, timeWords(g.hours)), g.noDistance ? '–' : F(`${k}.night`, n0(g.night)), beltCell(`${k}.seatbelt`, g.seatbelt)]; });
  const vehiclesOnly = s.byGroup.some((g) => g.noDistance);
  const all = ['All groups', F('use.km', n0(rep.use.km)), F('safety.events', n0(s.events)), F('safety.units', n0(s.units)), F('safety.hours', timeWords(s.hours)), F('safety.night', n0(s.night)), beltCell('safety.seatbelt', b?.total)];
  const belt = b
    ? `<div class="blk">${head('No seatbelt, top units', since ? `dashcam alarms${since}` : 'dashcam alarms', 'bell')}${b.top.length ? bars(b.top.map((x, i) => ({ label: x.plate, value: x.alerts, colour: colourOfLabel(rep, col, x.group), key: `safety.belt.${i}.alerts` })), { width: 400, row: 15, labelW: 80, emph: true }) : '<p class="none">None this month.</p>'}</div>`
    : hold('No seatbelt', 'No dashcam alarms could be read for this month.', 'bell');
  return `
<div class="ph">Safety and driver conduct</div>
${strip([[F('safety.events', n0(s.events)), 'overspeeds over 5 seconds'], [F('safety.hours', timeWords(s.hours)), 'driven over the limit'], [F('safety.units', n0(s.units)), 'units overspeeding'], [F('safety.night', n0(s.night)), vehiclesOnly ? 'vehicle night trips (22:00–04:00)' : 'night trips (22:00–04:00)'], [b ? F('safety.seatbelt', n0(b.total)) : '–', `no-seatbelt alerts${since}`]])}
<div class="cols w">
  <div>
    <div class="blk">${head('The three breaches by group', '', 'gauge')}${table(cols, rows, all)}</div>
    ${breachMix(s, since)}
  </div>
  <div>
    <div class="blk">${head('Top 8 overspeeding units')}${table([['Unit'], ['Group'], ['Driver'], ['Events', 1], ['Time over', 1], ['Top speed', 1]],
      s.top.slice(0, 8).map((x, i) => [esc(x.plate), named(x.group, colourOfLabel(rep, col, x.group)), esc(x.driver ?? '–'), F(`safety.top.${i}.events`, n0(x.events)), F(`safety.top.${i}.hours`, timeWords(x.hours)), Number.isFinite(x.peakKmh) ? `${Math.round(x.peakKmh)} / ${Math.round(x.limitKmh)}` : '–']))}</div>
    <div class="cols">
      <div class="blk">${head('Overspeeds', `by week · last week ${rep.weeks[3].days} days`)}${stackCols(s.weeks.map((w, i) => ({ label: w.label, parts: { v: w.events }, key: `safety.w.${i}.events` })), [{ key: 'v', label: 'Overspeeds', colour: ONE }], { width: 220, height: 105 })}</div>
      <div class="blk">${head('Night trips', 'by week')}${stackCols(s.weeks.map((w, i) => ({ label: w.label, parts: { v: w.night }, key: `safety.w.${i}.night` })), [{ key: 'v', label: 'Night trips', colour: ONE }], { width: 220, height: 105 })}</div>
    </div>
    ${belt}
  </div>
</div>`;
}

// ── Page 4: Fuel ────────────────────────────────────────────────────────────

/**
 * Fuel where machinery is fuelled through FactorySuite (operator, 1 Dec 2026): two columns, machinery
 * from FactorySuite's pump issues and the other units from their probes; confirmed theft under both.
 */
function p4Split(rep, ctx) {
  const f = rep.fuel; const col = ctx.colours;
  const { machinery: m, others: o } = f.split;
  const p = o.probes;
  const visibleCaseCount = f.cases.filter((c) => !c.hidden).length;
  const hasCasesToRestore = MARK.marks && f.cases.some((c) => c.hidden);
  // Theft goes in at the foot of the two columns, where they end unevenly, rather than in a row of its
  // own below them that the page has no room left for (operator, 1 Dec 2026: "move this section up to
  // cover the white space"): the groups under machinery's shorter list, each case under the other units
  const theftGroups = f.theftL > 0
    ? `<div class="blk">${head('Confirmed theft by group, L', 'probes, all units', 'warning')}${bars(f.theftByGroup.filter((g) => g.value > 0).sort((a, b) => b.value - a.value).map((g) => ({ label: g.label, value: g.value, colour: col.get(g.kind), key: `fuel.g.${g.kind}.theft` })), { width: 400, row: 16, emph: true })}</div>`
    : '';
  const theftCases = f.theftL > 0 || visibleCaseCount > 0 || hasCasesToRestore
    ? `<div class="blk">${head('Confirmed theft, each case', 'with the feedback given', f.theftL > 0 ? '' : 'warning')}${casesTable(f, rep, col)}</div>`
    : `<div class="blk">${head('Confirmed theft', '', 'warning')}<p class="none">No theft was confirmed this month.</p></div>`;
  return `
<div class="ph">Fuel</div>
${strip([[`${n1(m.litres)} L`, `machinery, issued at the pump (FactorySuite)`], [n0(m.fuellings), `fuellings, ${n0(m.flagged)} flagged`], [o.filled != null ? `${n0(o.filled)} L` : '–', `other units, filled (probes)`], [`${F('fuel.theftL', n0(f.theftL))} L`, `confirmed theft, ${n0(visibleCaseCount)} case${visibleCaseCount === 1 ? '' : 's'}`], [pct(p.workingShare), 'of other units’ probes working']])}
<div class="cols">
  <div>
    <div class="blk">${head('Machinery: litres issued by department', `FactorySuite, ${n0(m.machines)} machines`, 'pump')}${bars(m.byDept.map((d) => ({ label: d.label, value: d.value, text: `${n0(d.value)}${d.flagged ? ` · ${n0(d.flagged)} flagged` : ''}` })), { width: 400, row: 15, labelW: 96, size: 8.5 })}</div>
    <div class="blk">${head('Machinery: litres issued a day, by week', m.firstDay && rep.coverage?.pumpFrom ? `pump records from ${dayMonthOf(m.firstDay)}` : 'a week’s litres over its days')}${stackCols(m.weeks.map((w, i) => ({ label: w.label, parts: { v: w.litres / rep.weeks[i].days } })), [{ key: 'v', label: 'Issued', colour: ONE }], { width: 400, height: 80 })}</div>
    ${theftGroups}
  </div>
  <div>
    <div class="blk">${head('Other units: fuel probes', `${n0(p.fitted ?? p.working + p.notReporting + p.uncalibrated)} fitted on ${n0(o.units)} units, as they stand now`, 'drop')}${split([
      { label: 'Working', value: p.working, colour: STATUS.good },
      { label: 'Not reporting', value: p.notReporting, colour: STATUS.serious },
      { label: 'Uncalibrated', value: p.uncalibrated, colour: STATUS.warning },
    ], { width: 560 })}</div>
    ${o.filled == null ? hold('Other units: fuel filled', 'Not read: your account cannot see the fuelling records.', 'pump')
      : `<div class="blk">${head('Other units: fuel filled by group, L', 'probes', 'pump')}${bars(o.byGroup.map((g) => ({ label: g.label, value: g.value, colour: col.get(g.kind) })), { width: 400, row: 15, size: 8.5 })}</div>
    <div class="blk">${head('Other units: litres filled a day, by week', 'a week’s litres over its days')}${stackCols(o.weeks.map((v, i) => ({ label: rep.weeks[i].label, parts: { v: v / rep.weeks[i].days } })), [{ key: 'v', label: 'Filled', colour: ONE }], { width: 400, height: 80 })}</div>`}
    ${theftCases}
  </div>
</div>`;
}

function p4(rep, ctx) {
  if (rep.fuel.split) return p4Split(rep, ctx);
  const f = rep.fuel; const col = ctx.colours;
  const p = f.probes;
  const visibleCaseCount = f.cases.filter((c) => !c.hidden).length;
  const hasCasesToRestore = MARK.marks && f.cases.some((c) => c.hidden);
  // Over the probes fitted, as the share of probes working is (units with none said in the heading)
  const measurement = `<div class="blk">${head('Fuel probes', `${n0(p.fitted ?? p.working + p.notReporting + p.uncalibrated)} fitted on ${n0(rep.use.units)} units, as they stand at the time of the report`, 'drop')}${split([
      { label: 'Working', value: p.working, colour: STATUS.good, key: 'fuel.p.working' },
      { label: 'Not reporting', value: p.notReporting, colour: STATUS.serious, key: 'fuel.p.notReporting' },
      { label: 'Uncalibrated', value: p.uncalibrated, colour: STATUS.warning, key: 'fuel.p.uncalibrated' },
    ], { width: 560 })}</div>`;
  // A chart of one bar repeats the strip's total: by group only when there are groups to compare
  const fillGroups = f.filled ? f.filled.byGroup.filter((g) => g.value > 0).sort((a, b) => b.value - a.value) : [];
  const filledByGroup = !f.filled
    ? hold('Fuel filled by group', 'Not read: your account cannot see the fuelling records.', 'pump')
    : fillGroups.length > 1 ? `<div class="blk">${head('Fuel filled by group, L', '', 'pump')}${bars(fillGroups.map((g) => ({ label: g.label, value: g.value, colour: col.get(g.kind), key: `fuel.fill.${g.kind}` })), { width: 400, row: 16 })}</div>` : '';
  const filledByWeek = f.filled ? `<div class="blk">${head('Fuel filled by week, L', `last week ${rep.weeks[3].days} days`)}${stackCols(f.weeks.map((w, i) => ({ label: w.label, parts: { v: w.filledL ?? 0 }, key: `fuel.w.${i}.filledL` })), [{ key: 'v', label: 'Filled', colour: ONE }], { width: 400, height: 100 })}</div>` : '';
  const strip_ = strip([[`${F('fuel.theftL', n0(f.theftL))} L`, 'confirmed theft'], [n0(visibleCaseCount), 'cases, confirmed by the control room'], [F('fuel.theftUnits', n0(f.theftUnits)), 'units'], [f.filled ? `${F('fuel.filled', n0(f.filled.total))} L` : '–', 'fuel filled'], [F('fuel.p.workingShare', pct(p.workingShare)), 'of fuel probes working']]);
  // No theft and no case to restore: one line, not two empty blocks and an empty table
  if (!(f.theftL > 0) && !visibleCaseCount && !hasCasesToRestore) {
    return `
<div class="ph">Fuel</div>
${strip_}
<div class="cols">
  <div>
    ${measurement}
    ${filledByGroup}
    <div class="blk">${head('Confirmed theft', '', 'warning')}<p class="none">No theft was confirmed this month.</p></div>
  </div>
  <div>${filledByWeek}</div>
</div>`;
  }
  return `
<div class="ph">Fuel</div>
${strip_}
<div class="cols">
  <div>
    ${measurement}
    ${filledByGroup}
    ${filledByWeek}
    ${f.theftL > 0 ? `<div class="blk">${head('Confirmed theft by week, L')}${stackCols(f.weeks.map((w, i) => ({ label: w.label, parts: { v: w.theftL }, key: `fuel.w.${i}.theftL` })), [{ key: 'v', label: 'Theft', colour: GOLD }], { width: 400, height: 100 })}</div>` : ''}
  </div>
  <div>
    <div class="blk">${head('Confirmed theft by group, L', '', 'warning')}${f.theftL > 0 ? bars(f.theftByGroup.filter((g) => g.value > 0).sort((a, b) => b.value - a.value).map((g) => ({ label: g.label, value: g.value, colour: col.get(g.kind), key: `fuel.g.${g.kind}.theft` })), { width: 400, row: 16, emph: true }) : '<p class="none">No theft was confirmed this month.</p>'}</div>
    <div class="blk">${head('Confirmed theft, each case', 'with the feedback given')}${casesTable(f, rep, col)}</div>
  </div>
</div>`;
}

/**
 * Each confirmed theft case with the feedback under it (operator, 30 Nov 2026: "below each row of an
 * incident ... the feedback that was provided ... part of the pdf editing"): the control room's own
 * note where it gave one, else blank; the line is corrected like any other.
 */
const CASES_SHOWN = 8;
function casesTable(f, rep, col) {
  const editing = MARK.marks;
  const entries = f.cases.map((c, i) => ({ c, i }));
  const visible = entries.filter(({ c }) => !c.hidden);
  const shown = visible.slice(0, CASES_SHOWN);
  const removed = editing ? entries.filter(({ c }) => c.hidden) : [];
  if (!visible.length && !editing) return '<p class="none">No theft was confirmed this month.</p>';
  const rows = shown.map(({ c, i }) => {
    const delBtn = editing ? `<button class="del-case" data-del-case="${i}" title="Remove from report">×</button> ` : '';
    return `<tr class="case"><td>${delBtn}${dmy(c.at)}</td><td>${esc(c.plate)}</td><td>${named(c.group, colourOfLabel(rep, col, c.group))}</td><td>${esc(c.where ?? '–')}</td><td class="r">${F(`fuel.case.${i}.litres`, n0(c.litres))}</td></tr>`
      + `<tr class="fb"><td></td><td colspan="4">Feedback: ${TS(`fuel.case.${i}.feedback`, withoutPhones(c.feedback))}</td></tr>`;
  });
  rows.push(...removed.map(({ c, i }) => `<tr class="case case-hidden"><td colspan="4"><em>${esc(c.plate)} – removed from report</em></td><td class="r"><button class="del-case" data-restore-case="${i}" title="Restore case">Restore</button></td></tr>`));
  const totalLabel = visible.length > shown.length
    ? `Total, all ${n0(visible.length)} included cases`
    : removed.length ? `Total, ${n0(visible.length)} included cases` : 'Total';
  const total = `<tr class="all"><td></td><td></td><td></td><td>${totalLabel}</td><td class="r">${F('fuel.theftL', n0(f.theftL))}</td></tr>`;
  return `<table class="t"><thead><tr><th>Date</th><th>Unit</th><th>Group</th><th>Where</th><th class="r">Litres</th></tr></thead><tbody>${rows}${total}</tbody></table>`;
}

/** Page 5's tankers: trips by week and their time, depot to MORL. */
function tankersBlock(o) {
  const hours = (x) => (x == null ? '–' : n1(x));
  return `<div class="blk">${head('Tanker trips', 'Mombasa depot → MORL, by week reached', 'truck')}${stackCols(o.byWeek.map((w, i) => ({ label: w.label, parts: { v: w.trips }, key: `ops.w.${i}.trips` })), [{ key: 'v', label: 'Trips', colour: ONE }], { width: 240, height: 105 })}
    ${table([['Time, depot to MORL'], ['Hours', 1]], [
      ['Average, the month', F('ops.avgHours', hours(o.avgHours))],
      ...(o.fastest ? [[`${chip(STATUS.good)}Fastest week (${esc(o.fastest.label)})`, hours(o.fastest.avgHours)]] : []),
      ...(o.slowest ? [[`${chip(STATUS.serious)}Slowest week (${esc(o.slowest.label)})`, hours(o.slowest.avgHours)]] : []),
      ...(o.longest ? [[`${chip(STATUS.critical)}Longest trip, ${esc(o.longest.plate)}`, hours(o.longest.hours)]] : []),
    ])}
    <p class="note">${F('ops.tankersWithTrip', n0(o.tankersWithTrip))} of ${n0(o.tankers)} tankers made a trip.</p></div>`;
}

// ── Machinery against the work plan ─────────────────────────────────────────

/** "11 November": a plan day in words. */
const dayMonthOf = (key) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/**
 * FactorySuite's work plans against what the machines did (operator, 1 Dec 2026: "on mufindi, we
 * have the job plan, and fuel plan that we can use for machinery"): one table by department, the
 * hours by week, and the two lists to act on. Only where the organisation keeps work plans.
 */
function pM(rep) {
  const m = rep.machinery;
  const from = m.whole ? '' : ` from ${dayMonthOf(m.planFrom)}`;
  // Engine hours and hours run told together, so page 4's engine hours and the run share agree (the November review)
  const u = rep.use.split?.machinery;
  const engineNote = u?.engineH != null && m.hoursRun != null ? ` The register’s tracked machines ran ${n0(u.engineH)} engine hours${from}; ${n0(m.hoursRun)} h of them inside planned operations, the rest before or after them, or on days they had no plan.` : '';
  const cols = [['Department'], ['Machines', 1], ['Operations', 1], ['Not run', 1], ['Hours planned', 1], ['Hours run', 1], ['Run', 1], ['Fuel planned, L', 1], ['Fuel issued, L', 1]];
  const rows = m.byDept.map((d, i) => {
    const k = `mach.d.${i}`;
    if (d.noPlan) return [`${esc(d.label)} <i style="color:${C.mut}">no plan</i>`, '–', '–', '–', '–', '–', '–', '–', F(`${k}.fuelIssuedL`, n0(d.fuelIssuedL))];
    return [esc(d.label), n0(d.machines), F(`${k}.shifts`, n0(d.shifts)), F(`${k}.notRun`, n0(d.notRun)), F(`${k}.hoursPlanned`, n0(d.hoursPlanned)), F(`${k}.hoursRun`, n0(d.hoursRun)), pct(d.runShare), F(`${k}.fuelPlannedL`, n0(d.fuelPlannedL)), F(`${k}.fuelIssuedL`, n0(d.fuelIssuedL))];
  });
  const all = ['All departments', n0(m.machines), F('mach.shifts', n0(m.shifts)), F('mach.notRun', n0(m.notRun)), F('mach.hoursPlanned', n0(m.hoursPlanned)), F('mach.hoursRun', n0(m.hoursRun)), F('mach.runShare', pct(m.runShare)), F('mach.fuelPlannedL', n0(m.fuelPlannedL)), F('mach.fuelIssuedL', n1(m.fuelIssuedL))];
  // The weeks: FactorySuite's planned hours on top, the part the trackers measured as run in navy
  const weeks = stackCols(m.weeks.map((w, i) => ({ label: w.label, parts: { run: w.hoursRun, short: Math.max(0, w.hoursPlanned - w.hoursRun) }, key: `mach.w.${i}.hoursPlanned`, text: n0(w.hoursPlanned) })),
    [{ key: 'run', label: 'Run (tracker)', colour: NAVY }, { key: 'short', label: 'Planned, not run or not tracked', colour: LIGHT }], { width: 240, height: 105 });
  return `
<div class="ph">Machinery against the work plan</div>
${strip([[F('mach.shifts', n0(m.shifts)), `operations planned${from}${m.machineShifts != null && m.machineShifts !== m.shifts ? `, on ${n0(m.machineShifts)} machine-shifts` : ''}`], [`${F('mach.hoursPlanned', n0(m.hoursPlanned))} h`, 'hours planned (FactorySuite)'], [F('mach.runShare', pct(m.runShare)), 'of tracked planned hours run'], [F('mach.notRun', n0(m.notRun)), 'operations not run, tracker reporting'], [`${F('mach.fuelIssuedL', n1(m.fuelIssuedL))} L`, `issued at the pump, ${n0(m.fuellings ?? 0)} fuellings`], [F('mach.noPlanCount', n0(m.noPlanCount)), 'machines ran with no plan']])}
<div class="blk">${head('By department', 'approved work plans; fuel issued is every fuelling at the pump', 'clock')}${table(cols, rows, all)}
  <p class="note">Hours planned and fuel are FactorySuite’s own figures; a shift can hold two operations, each counted. Hours run are measured by the trackers on ${n0(m.judged)} of ${n0(m.shifts)} operations (${n0(m.hoursTracked)} h planned on them), and Run is the share of those hours: the other operations were on machines with no tracker or a silent one, or planned no hours.${engineNote}</p></div>
<div class="cols three">
  <div><div class="blk">${head('Planned hours, by week', 'run of planned')}${weeks}</div></div>
  <div><div class="blk">${head('Planned, never ran', m.neverRanCount > 8 ? `8 of ${n0(m.neverRanCount)}` : '', 'nosignal')}${table([['Machine'], ['Department'], ['Operations', 1]],
    m.neverRan.map((x) => [esc(x.machine), esc(x.department), n0(x.judged)]))}</div></div>
  <div><div class="blk">${head('Ran with no plan', m.noPlanCount > 8 ? `8 of ${n0(m.noPlanCount)}, engine hours` : 'engine hours', 'truck')}${table([['Machine'], ['Group'], ['Days', 1], ['Engine h', 1]],
    m.noPlan.map((x) => [esc(x.machine), esc(x.group), n0(x.days), n1(x.hours)]))}</div></div>
</div>`;
}

/**
 * Key notes (operator, 30 Nov 2026: "a section Key notes, where one can put them in a number list
 * before printing the PDF"): the notes typed on the screen, numbered; none, and three numbered
 * lines to write on.
 */
function keyNotes(notes) {
  const list = (notes ?? []).map((x) => String(x).trim()).filter(Boolean);
  const body = list.length
    ? `<ol class="pts">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`
    // Each line is its own item, ruled under: text typed on it in Edit sits on the line and the line grows with it
    : `<ol class="pts notes-blank">${[1, 2, 3].map(() => '<li><br></li>').join('')}</ol>`;
  return `<div class="blk" style="margin-top:2mm">${head('Key notes')}${body}</div>`;
}

// ── Weighbridge ─────────────────────────────────────────────────────────────

/**
 * What the scales weighed this month, for the organisations that have them (operator, 3 Dec 2026).
 *
 * A page of its own rather than a block squeezed onto another: the operations and utilisation pages
 * are already full, and an organisation without scales gets no page at all, so the report every
 * other fleet already receives is left exactly as it was.
 *
 * Tonnage is the net weight the scale recorded — the mill's own where it took one, the outstation's
 * otherwise (lib/weighbridgeTonnage ticketLoad), so no load is counted twice.
 */
function pW(rep, ctx) {
  const w = rep.weighbridge; const col = ctx.colours;
  const onPlatform = w.byGroup.filter((g) => g.key);
  const offPlatform = w.byGroup.find((g) => !g.key) ?? null;
  const perDay = w.days ? w.tonnes / w.days : null;
  return `
<div class="ph">Weighbridge</div>
${strip([
    [`${F('wb.tonnes', n0(w.tonnes))} t`, 'net weight weighed this month'],
    [F('wb.loads', n0(w.loads)), `loads weighed over ${n0(w.days)} day${w.days === 1 ? '' : 's'}`],
    [`${n1(w.avgTonnes)} t`, 'average load'],
    [n0(w.units), 'units weighed at least one load'],
    [perDay != null ? `${n0(perDay)} t` : '–', 'a day, over the days the scales ran'],
  ])}
<div class="cols">
  <div>
    <div class="blk">${head('Tonnage by week', `the whole month; busiest week ${esc(w.busiestWeek.label)}`, 'bars')}${stackCols(
    w.byWeek.map((x) => ({ label: x.label, parts: { v: x.tonnes } })), [{ key: 'v', label: 'Tonnes weighed', colour: ONE }], { width: 400, height: 92 })}</div>
    <div class="blk">${head('Tonnage by fleet group', 'each load credited to the unit the scale weighed', 'truck')}${table(
    [['Group'], ['Loads', 1], ['Tonnes', 1], ['Share', 1]],
    onPlatform.map((g) => [named(g.label, colourOfLabel(rep, col, g.label)), n0(g.loads), n0(g.tonnes), pct(w.tonnes ? g.tonnes / w.tonnes : null)]),
    ['All weighed loads', n0(w.loads), n0(w.tonnes), pct(1)],
  )}
    ${offPlatform ? `<p class="note">${n0(offPlatform.loads)} load${offPlatform.loads === 1 ? '' : 's'} (${n0(offPlatform.tonnes)} t, ${pct(w.tonnes ? offPlatform.tonnes / w.tonnes : null)}) were weighed for lorries that are not on the platform — a contractor's or a farmer's — and are counted in the totals above but not under a group.</p>` : ''}</div>
  </div>
  <div>
    <div class="blk">${head('Tonnage by weighing point', w.byCentre.length > 8 ? `8 of ${n0(w.byCentre.length)}, heaviest first` : 'heaviest first', 'sitemap')}${table(
    [['Weighing point'], ['Loads', 1], ['Tonnes', 1], ['Avg load', 1]],
    w.byCentre.slice(0, 8).map((c) => [esc(c.label), n0(c.loads), n0(c.tonnes), c.loads ? n1(c.tonnes / c.loads) : '–']),
  )}</div>
    <div class="blk">${head('Units carrying the most', w.top.length > 8 ? `8 of ${n0(w.units)}, heaviest first` : 'heaviest first', 'road')}${table(
    [['Unit'], ['Loads', 1], ['Tonnes', 1], ['Avg load', 1]],
    w.top.slice(0, 8).map((u) => [esc(u.label), n0(u.loads), n0(u.tonnes), u.loads ? n1(u.tonnes / u.loads) : '–']),
  )}</div>
    <p class="note">Tonnage is the net weight the scale recorded: the mill's own weight where it took one, the outstation's otherwise, so a load weighed twice is counted once. ${n0(w.toMill)} of ${n0(w.loads)} load${w.loads === 1 ? '' : 's'} were weighed at the mill. Scale records run ${esc(dayMonthOf(w.firstDay))} to ${esc(dayMonthOf(w.lastDay))}.</p>
  </div>
</div>`;
}

// ── Page 5: Operations and monitoring health ────────────────────────────────

/** A week's share of trackers reporting: under 95% picked out in gold. */
const reportingState = (x) => (x == null ? STATUS.none : x >= 0.95 ? NAVY : GOLD);

/**
 * Repairs this month. Where FactorySuite keeps the workshop (Mufindi), from its job cards (operator,
 * 1 Dec 2026: "repair this month should reflect what is from factory suite"): cards opened and
 * released, what was still in at the month's end, by category and by who raised them, the median time
 * in the workshop and the machines in most. Elsewhere, our own repair jobs, raised against closed.
 */
function repairsBlock(r) {
  if (r.source !== 'factorysuite') {
    return `<div class="blk">${head('Repairs this month')}${split([{ label: 'Closed', value: r.closed, colour: STATUS.good, key: 'mon.repairs.closed' }, { label: 'Still open', value: Math.max(0, r.raised - r.closed), colour: GOLD }], { width: 300 })}</div>`;
  }
  const words = (list) => list.map((x) => `${esc(x.label)} ${n0(x.value)}`).join(' · ');
  return `<div class="blk">${head('Repairs this month', 'FactorySuite job cards', 'box')}
    ${table([['Job cards'], ['Count', 1]], [
      ['Opened (checked in)', F('mon.repairs.raised', n0(r.raised))],
      ['Released', F('mon.repairs.closed', n0(r.closed))],
      ['Work done, not yet released at month end', n0(r.doneWaiting)],
      ['Still being worked on at month end', n0(r.stillIn)],
      ['Median time in the workshop', r.medianHours != null ? timeWords(r.medianHours) : '–'],
    ])}
    <p class="note">By category: ${words(r.byCategory)}. Raised by: ${words(r.bySource)}.</p></div>`;
}
/** FactorySuite's machines in the workshop most often; nothing for our own repair jobs. */
function workshopTopBlock(r) {
  if (r?.source !== 'factorysuite') return '';
  return `<div class="blk">${head('In the workshop most', 'job cards opened')}${table([['Machine'], ['Cards', 1], ['Major', 1]], r.top.slice(0, 5).map((x) => [esc(x.machine), n0(x.cards), n0(x.major)]))}</div>`;
}

function p5(rep, ctx) {
  const m = rep.monitoring; const col = ctx.colours;
  const weeks = m.reportingWeeks.map((w, i) => ({ label: w.label, value: (w.share ?? 0) * 100, text: pct(w.share), colour: reportingState(w.share), key: `mon.w.${i}.share` }));
  const reporting = `<svg viewBox="0 0 240 105" width="100%">${(() => {
    const left = 30; const plotH = 80; const slot = (240 - left) / weeks.length; const bw = slot * 0.56;
    let o = '';
    for (const t of [0, 25, 50, 75, 100]) o += `<text x="${left - 5}" y="${12 + plotH - (t / 100) * plotH + 3}" text-anchor="end" font-size="7" fill="${C.mut}">${t}</text><line x1="${left}" x2="238" y1="${12 + plotH - (t / 100) * plotH}" y2="${12 + plotH - (t / 100) * plotH}" stroke="${t ? '#ececec' : C.mut}" stroke-width="${t ? 0.5 : 0.8}"/>`;
    weeks.forEach((w, i) => {
      const x = left + slot * i + (slot - bw) / 2; const h = (w.value / 100) * plotH;
      o += `<rect x="${x}" y="${12 + plotH - h}" width="${bw}" height="${h}" rx="1.5" fill="${w.colour}"/><text x="${x + bw / 2}" y="${12 + plotH - h - 3}" text-anchor="middle" font-size="8" font-weight="700" fill="${C.ink}"${FA(w.key)}>${w.text}</text><text x="${x + bw / 2}" y="101" text-anchor="middle" font-size="7" fill="${C.mut}">${esc(w.label)}</text>`;
    });
    return o;
  })()}</svg>${legend([['95% and over', NAVY], ['Under 95%', GOLD]])}`;
  return `
<div class="ph">Operations and monitoring health</div>
${strip([...(rep.ops ? [[F('ops.trips', n0(rep.ops.trips)), 'tanker trips, depot to MORL']] : []), [F('mon.reportingAll', pct(m.reportingAll)), 'trackers reporting every week'], [F('mon.silentCount', n0(m.silentCount ?? m.silent.length)), 'trackers silent at month end'], [F('fuel.p.notReporting', n0(rep.fuel.probes.notReporting)), 'fuel probes with no reading in the last week'], [m.repairs ? `${F('mon.repairs.raised', n0(m.repairs.raised))} / ${F('mon.repairs.closed', n0(m.repairs.closed))}` : '–', 'repairs raised / closed']])}
<div class="cols${rep.ops ? ' three' : ''}">
  ${rep.ops ? `<div>${tankersBlock(rep.ops)}</div>` : ''}
  <div><div class="blk">${head('Trackers reporting, by week', '', 'bars')}${reporting}</div>
    ${m.repairs ? repairsBlock(m.repairs) : ''}</div>
  <div><div class="blk">${head('Silent trackers at month end', m.silent.length > 8 ? `8 of ${n0(m.silent.length)}, longest silent first` : '', 'nosignal')}${table([['Unit'], ['Group'], ['Last heard']],
    m.silent.slice(0, 8).map((x) => [`${chip(STATUS.critical)}${esc(x.plate)}`, named(x.group, colourOfLabel(rep, col, x.group)), x.since ? dmy(x.since) : 'Before the month']))}</div>
    ${workshopTopBlock(m.repairs)}
    ${keyNotes(ctx.notes)}</div>
</div>
<div class="sign" style="margin-top:6mm"><div>Prepared by</div><div>Reviewed by</div><div>Approved by</div></div>`;
}

// ── Page 6: Appendix ────────────────────────────────────────────────────────

/** The appendix: every unit on one line, two columns a page. */
function appendixPages(rep, ctx, first, total) {
  const rows = rep.units.map((x) => [esc(x.plate), named(x.group, colourOfLabel(rep, ctx.colours, x.group)), n0(x.km), n0(x.overspeed), n0(x.night), x.theftL ? n0(x.theftL) : '–', x.silent ? 'Silent' : 'Reporting']);
  const cols = [['Unit'], ['Group'], ['km', 1], ['Overspeeds', 1], ['Night trips', 1], ['Theft, L', 1], ['Tracker']];
  const PER = 34;
  const out = [];
  for (let i = 0; i < rows.length; i += PER * 2) {
    const a = rows.slice(i, i + PER); const b = rows.slice(i + PER, i + PER * 2);
    out.push(page({ n: first + out.length, total, section: 'Appendix', ctx, body: `
<div class="ph">Appendix: every unit</div><div class="q">One line per unit, by group.</div>
<div class="cols">${table(cols, a)}${b.length ? table(cols, b) : '<div></div>'}</div>` }));
  }
  return out;
}

// ── The document ────────────────────────────────────────────────────────────

/** Operations, as each organisation runs on it. */
const OPS = {
  MENENGAI: { label: 'Tanker trips', icon: 'drop', words: 'Tanker trips and turnaround, and deliveries.' },
  SUKARI: { label: 'Turnaround', icon: 'truck', words: 'Turnaround, geofence visits and recovery.' },
};
const opsFor = (orgCode) => OPS[String(orgCode ?? '').toUpperCase()] ?? { label: 'Operations', icon: 'truck', words: 'The organisation’s own operations figures.' };

/** `appendix`: every unit on one line after page 5. Off: it made the report long (operator, 30 Nov 2026). */
/**
 * `edited`: the keys corrected (lib/execEdits applyEdits gives them as rep.edited); `marks`: show
 * which figures can be corrected and which were, for the preview. The PDF is built without marks.
 */
export function execReportHtml(rep, { companyName, orgCode, logos, now = Date.now(), appendix = false, notes = [], marks = false, history = [] }) {
  MARK = { edited: rep.edited ?? new Set(), marks };
  const ops = opsFor(orgCode);
  const ctx = { companyName, logos, reportNo: reportNumber('MR', orgCode, now), opsLabel: ops.label, opsIcon: ops.icon, opsWords: ops.words, colours: groupColours(rep.groups), notes, history };
  // Fuel up front, after the summary (operator, 30 Nov 2026: "important information like fuel should go up")
  const main = [['Executive summary', p1], ['Fuel', p4], ['Safety', p3], ['Fleet utilization', p2], rep.machinery && ['Machinery', pM], rep.weighbridge && ['Weighbridge', pW], ['Operations', p5]].filter(Boolean);
  const appendixCount = appendix ? Math.max(1, Math.ceil(rep.units.length / 68)) : 0;
  const total = main.length + appendixCount;
  const pages = main.map(([section, build], i) => page({ n: i + 1, total, section, body: build(rep, ctx), ctx, pack: i > 0 }));
  if (appendix) pages.push(...appendixPages(rep, ctx, main.length + 1, total));
  return {
    reportNo: ctx.reportNo,
    filename: `Monthly-Report-${String(orgCode ?? 'fleet').toUpperCase()}-${rep.period.key}.pdf`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Monthly Fleet Report ${esc(companyName)} ${esc(rep.period.label)}</title><style>${CSS}${marks ? MARK_CSS : ''}</style></head><body data-max-pages="${5 + (rep.machinery ? 1 : 0) + (rep.weighbridge ? 1 : 0)}"><div id="flow">${pages.join('\n')}</div><script>(${packPages.toString()})(document);</script></body></html>`,
  };
}
