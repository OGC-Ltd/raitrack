// The report letterhead (operator, 1 Nov 2026: "resembling the end of shift,
// letterhead the same, dark and light only"): the End of shift report's page,
// made general. A dark band with the RAI Group and OGC Monitoring logos, the
// title and report number under a rule, a facts table, then the report as one
// flow of headings and tables. Black, white and greys only.
//
// The flow is dealt onto A4 pages by a small script inside the page: a block
// that does not fit moves to the next page, a long table is split between rows
// with its header repeated, and a heading is never left alone at a page foot.
// api/letterheadPdf then draws each page into the PDF.
//
// Pure: returns an HTML string.

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * A note without the phone numbers typed in it: a report goes to people the number was not given to
 * (1 Jan 2027). Dates, times and litres stay.
 */
const PHONE = /[\s,:]*(?:\+\d(?:[\s-]?\d){8,13}|\b0[1-9]\d{2}[\s-]?\d{3}[\s-]?\d{3}|\b25[456](?:[\s-]?\d){9})(?!\d)/g;
export const withoutPhones = (s) => String(s ?? '').replace(PHONE, '').replace(/\s*\(\s*\)/g, '').trim();

/**
 * A list table. `cols` = [{ h, w, r?, c? }] (w in mm or %, r = right-aligned, c = centred);
 * each row an array of cell HTML, already escaped.
 */
export function table(cols, rows) {
  const cg = cols.map((c) => `<col style="width:${c.w}">`).join('');
  const th = cols.map((c) => `<th class="${c.r ? 'r' : c.c ? 'c' : ''}">${c.h}</th>`).join('');
  const tr = rows.map((r) => `<tr>${r.map((v, i) => {
    const cell = typeof v === 'object' && v ? v : { html: v };
    const align = cols[i]?.r ? 'r ' : cols[i]?.c ? 'c ' : '';
    return `<td class="${align}${cell.cls ?? ''}"${cell.style ? ` style="${cell.style}"` : ''}>${cell.html ?? ''}</td>`;
  }).join('')}</tr>`).join('');
  return `<table class="lst"><colgroup>${cg}</colgroup><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
}

/** The boxed figures row: [[label, value html], …]. */
export const cells = (list) => `<table class="cells"><tr>${list.map(([k, v]) => `<td>${v}<span>${esc(k)}</span></td>`).join('')}</tr></table>`;

/** An outlined tag, for a note on a row ("Check sensor", "2 trackers"). */
export const tag = (text, strong = false) => `<span class="tag${strong ? ' s' : ''}">${esc(text)}</span>`;

/** How many lines a printed report's Notes section gives to write on by hand. */
export const NOTE_LINES = 6;
/** That many full-width ruled lines, 8 mm apart, whatever the page width. */
export const ruledLines = (n = NOTE_LINES) => Array.from({ length: n }, () => '<div class="rule"></div>').join('');

const css = (landscape) => `
@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 0 }
:root { --bg:#fff; --ink:#1c1c1c; --mut:#5c5c5c; --rule:#bfbfbf; --soft:#e6e6e6; --shade:#f3f3f3; --band:#212121 }
* { box-sizing:border-box; margin:0; padding:0 }
html, body { background:var(--bg); color:var(--ink); font-family:Calibri, Carlito, "Segoe UI", Arial, sans-serif; font-size:8.6pt; line-height:1.28;
  -webkit-print-color-adjust:exact; print-color-adjust:exact }
@media screen { html { background:#8a8f96 } body { background:transparent; padding:24px 0 } .page { margin:0 auto 18px; box-shadow:0 2px 18px rgba(0,0,0,.35) } }
.page { width:${landscape ? '297mm' : '210mm'}; height:${landscape ? '210mm' : '297mm'}; display:flex; flex-direction:column; overflow:hidden; background:var(--bg); position:relative }
.lh { background:var(--band); height:21mm; display:flex; align-items:center; justify-content:space-between; padding:0 12mm; flex:none }
.lh .rai { height:15.5mm } .lh .ogc { height:9.5mm; opacity:.78 }
.lh .co { display:flex; align-items:center; height:15.5mm; padding:1mm 3mm; background:#fff; border-radius:1.5mm; box-sizing:border-box }
.lh .co img { max-height:13.5mm; max-width:52mm; object-fit:contain }
.lh2 { display:flex; justify-content:space-between; align-items:baseline; border-bottom:1.2pt solid var(--ink); margin:6mm 13mm 0; padding-bottom:1.2mm; flex:none }
.lh2 b { font-size:10pt; letter-spacing:.04em } .lh2 span { color:var(--mut); font-size:7.6pt }
.body { padding:5mm 13mm 0; flex:1; min-height:0; overflow:hidden }
.title { display:flex; justify-content:space-between; align-items:baseline; border-bottom:1.2pt solid var(--ink); padding-bottom:1.2mm }
.title h1 { font-size:15pt; font-weight:700; letter-spacing:.04em }
.title .ref { color:var(--mut); font-size:8pt } .title .ref b { color:var(--ink) }
table { width:100%; border-collapse:collapse }
.info { margin-top:2.2mm }
.info th { text-align:left; font-weight:400; color:var(--mut); width:23mm; padding:.55mm 3mm .55mm 0; vertical-align:top; white-space:nowrap }
.info td { padding:.55mm 3mm .55mm 0; font-weight:700; vertical-align:top }
h2 { font-size:8.6pt; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:var(--ink);
  border-bottom:.6pt solid var(--rule); padding-bottom:.6mm; margin:3.2mm 0 1.4mm }
h2 small { float:right; text-transform:none; letter-spacing:0; font-weight:400; color:var(--mut); font-size:7.6pt }
.cells td { border:.6pt solid var(--rule); padding:1mm 1.6mm 1.1mm; font-weight:700; font-size:9.4pt; vertical-align:top }
.cells td span { display:block; font-weight:400; font-size:7pt; color:var(--mut) }
.lst { table-layout:fixed }
.lst th { text-align:left; font-weight:700; font-size:7.6pt; color:var(--mut); border-bottom:.6pt solid var(--rule); padding:.6mm 1.4mm; overflow:hidden; white-space:nowrap }
.lst td { padding:.6mm 1.4mm; border-bottom:.4pt solid var(--soft); vertical-align:top; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.lst tbody tr:last-child td { border-bottom:.6pt solid var(--rule) }
.lst .r { text-align:right } .lst .c { text-align:center } .lst td:first-child, .lst th:first-child { padding-left:0 }
.lst td.b { font-weight:700 } .lst td.m { color:var(--mut) } .lst td.wrap { white-space:normal }
.lst tr.sum td { font-weight:700; border-top:.6pt solid var(--ink) }
.lst.grid th, .lst.grid td { padding-left:.6mm; padding-right:.6mm }
.lst.grid th.r { font-size:6.6pt }
.lst.grid td.h { background:rgba(0,0,0,var(--a,0)) } .lst.grid td.h.dk { color:#fff }
.tag { display:inline-block; margin-left:1.2mm; font-size:6.4pt; font-weight:700; padding:0 1mm; border:.5pt solid var(--mut); color:var(--mut); border-radius:2px; line-height:1.45; vertical-align:.3mm }
.tag.s { border-color:var(--ink); color:var(--ink); background:var(--shade) }
.none { color:var(--mut); font-style:italic; padding:1mm 0 }
.note { font-size:7pt; color:var(--mut); margin-top:.8mm }
.rule { height:8mm; border-bottom:.5pt solid var(--rule); break-inside:avoid }
.contact { font-size:7pt; font-style:italic; color:var(--mut); margin-top:6mm; padding-top:2mm; border-top:.5pt solid var(--rule) }
.foot { display:flex; justify-content:space-between; color:var(--mut); font-size:7pt; padding:2mm 13mm 4mm; border-top:.6pt solid var(--rule); flex:none }
#flow { position:absolute; left:-10000px; top:0; width:${landscape ? '271mm' : '184mm'} }
.page.long { height:auto; overflow:visible }
.page.long .body { flex:none; overflow:visible; padding-bottom:4mm }
`;

const PAGER = `
(function () {
  // Dealt a few milliseconds at a time, handing the page back between slices,
  // and rows placed several at once: a 1,200-row report held the page for
  // 1.6 s here, a reflow per row (operator, 25 Nov 2026: "the UI must never
  // freeze while a report is being built"). data-pages is set when it is done;
  // whatever draws the pages waits for it (api/letterheadPdf).
  var flow = document.getElementById('flow');
  var tpl = document.getElementById('tpl-next').innerHTML;
  var pages = [document.querySelector('.page')];
  var body = pages[0].querySelector('.body');
  var SLICE = 12, BATCH = 8;
  var t0 = performance.now();
  function due() { return performance.now() - t0 > SLICE; }
  function later(fn) { setTimeout(function () { t0 = performance.now(); fn(); }, 0); }
  function room() { return body.scrollHeight <= body.clientHeight + 1; }
  // A heading, or a block marked keep-next (a heading with its note), goes to
  // the next page with what follows it rather than stay at the foot of this one
  function keepsNext(el) { return /^H[23]$/.test(el.tagName) || el.classList.contains('keep-next'); }
  // An empty copy of a list table: its columns and header, no rows. Copying
  // the whole table for each page made a long one cost rows x pages
  // (operator, 17 Nov 2026: 2,511 weighbridge tickets froze the page).
  function shell(tbl) {
    var t = tbl.cloneNode(false);
    for (var c = tbl.firstElementChild; c; c = c.nextElementSibling) {
      t.appendChild(c.tagName === 'TBODY' ? document.createElement('tbody') : c.cloneNode(true));
    }
    return t;
  }
  function newPage() {
    var p = document.createElement('div'); p.className = 'page'; p.innerHTML = tpl;
    document.body.insertBefore(p, flow); pages.push(p); body = p.querySelector('.body');
  }
  // A list table onto pages from row \`from\`: as many rows as fit here, the rest
  // on the pages after. \`done\` once every row is placed.
  function fillTable(tbl, rows, from, done) {
    var part = shell(tbl); var pb = part.tBodies[0];
    body.appendChild(part);
    var i = from;
    while (i < rows.length) {
      var k = Math.min(BATCH, rows.length - i);
      for (var b = 0; b < k; b++) pb.appendChild(rows[i + b]);
      if (room()) { i += k; continue; }
      // Too many: take them back off the end until the page has room
      while (pb.lastChild && !room()) { pb.removeChild(pb.lastChild); k--; }
      i += Math.max(0, k);
      break;
    }
    if (i >= rows.length) { done(); return; }
    var head = null;
    if (i === from) {
      body.removeChild(part);
      head = body.lastElementChild && keepsNext(body.lastElementChild) ? body.lastElementChild : null;
      // Not one row fits on an empty page: it goes on its own page as it is
      if (!body.children.length || (head && body.children.length === 1)) {
        pb.appendChild(rows[i]); body.appendChild(part); i += 1;
        if (i >= rows.length) { done(); return; }
        head = null;
      }
    }
    newPage(); if (head) body.appendChild(head);
    var next = function () { fillTable(tbl, rows, i, done); };
    if (due()) later(next); else next();
  }
  function place(el, done) {
    var tbl = el.tagName === 'TABLE' && el.classList.contains('lst') ? el : null;
    var rows = tbl ? Array.prototype.slice.call(tbl.tBodies[0].rows) : null;
    // A long list is dealt row by row at once: laid out whole it would only overflow
    if (tbl && rows.length > 40) { fillTable(tbl, rows, 0, done); return; }
    body.appendChild(el);
    if (room()) { done(); return; }
    body.removeChild(el);
    if (tbl && rows.length > 1) { fillTable(tbl, rows, 0, done); return; }
    var prev = body.lastElementChild;
    newPage();
    if (prev && keepsNext(prev)) { body.appendChild(prev); }
    body.appendChild(el);
    done();
  }
  var blocks = Array.prototype.slice.call(flow.children);
  var at = 0;
  function finish() {
    flow.remove();
    var n = pages.length;
    pages.forEach(function (p, k) { var f = p.querySelector('.pn'); if (f) f.textContent = 'Page ' + (k + 1) + ' of ' + n; });
    document.body.setAttribute('data-pages', String(n));
  }
  function step() {
    if (at >= blocks.length) { finish(); return; }
    var b = blocks[at++];
    flow.removeChild(b);
    place(b, function () { if (due()) later(step); else step(); });
  }
  step();
})();
`;

/**
 * @param {object} o
 * @param {string} o.title        "HARSH ACCELERATION BY HOUR"
 * @param {string} o.reportNo     "HA-MENENGAI-20261101-1320"
 * @param {string} o.date         the date shown beside the number
 * @param {string} o.companyName
 * @param {Array<[string, string]>} o.info   facts under the title, two to a row: [label, value html]
 * @param {string[]} o.flow       the report's blocks, in order (headings, tables, notes)
 * @param {string} o.footNote     left of the footer
 * @param {{rai: string, ogc: string}} o.logos
 * @param {boolean} [o.landscape]
 * @param {boolean} [o.continuous]  one page as long as the report, never broken
 *   into A4 pages: for a JPEG that reads as one list (operator, 4 Nov 2026)
 */
export function renderLetterheadHtml({ title, reportNo, date, companyName, info = [], flow, footNote, logos, landscape = false, continuous = false }) {
  const rows = [];
  for (let i = 0; i < info.length; i += 2) {
    const [a, b] = [info[i], info[i + 1]];
    rows.push(`<tr><th>${esc(a[0])}</th><td>${a[1]}</td>${b ? `<th>${esc(b[0])}</th><td>${b[1]}</td>` : '<th></th><td></td>'}</tr>`);
  }
  const foot = `<div class="foot"><span>${esc(footNote)}</span><span class="pn"></span></div>`;
  // A report may carry the company's own logo in the RAI Group's place (logos.company,
  // Driver Conduct since 15 Dec 2026), on a light tile so a dark logo reads on the band.
  const lead = logos.company
    ? `<span class="co"><img src="${logos.company}" alt="${esc(companyName)}"></span>`
    : `<img class="rai" src="${logos.rai}" alt="RAI Group">`;
  const first = `<div class="lh">${lead}<img class="ogc" src="${logos.ogc}" alt="OGC Monitoring"></div>
<div class="body">
  <div class="title"><h1>${esc(title)}</h1><div class="ref">Report no. <b>${esc(reportNo)}</b> &nbsp;·&nbsp; Date <b>${esc(date)}</b></div></div>
  <table class="info">${rows.join('')}</table>
</div>${foot}`;
  if (continuous) {
    const whole = first.replace('</table>\n</div>', `</table>\n${flow.filter(Boolean).join('\n')}\n</div>`);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} ${esc(companyName)} ${esc(date)}</title><style>${css(landscape)}</style></head><body>
<div class="page long">${whole}</div>
</body></html>`;
  }
  const next = `<div class="lh2"><b>${esc(title)}</b><span>${esc(companyName)} · ${esc(reportNo)}</span></div><div class="body"></div>${foot}`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} ${esc(companyName)} ${esc(date)}</title><style>${css(landscape)}</style></head><body>
<div class="page">${first}</div>
<template id="tpl-next">${next}</template>
<div id="flow" style="display:none">${flow.filter(Boolean).join('\n')}</div>
<script>${PAGER}</script>
</body></html>`;
}
