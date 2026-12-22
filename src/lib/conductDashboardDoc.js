// The Supervisor Action report as a PDF, laid out as the 17 December 2026
// sample (operator: "i need it to look exactly like this one"). It rides the
// letterhead every report uses (lib/letterhead: the dark band, the logos, A4
// pages dealt by its pager, page numbers) with the sample's cards, meters and
// tinted bands laid over it.
//
// Three spreads, in this order:
//   1  summary for directors, the five figures, what needs attention
//   2  week by week (incidents, and actions beside them), follow-up by group
//   3  what the cameras and trackers picked up, who reported, things under review
//
// Every figure comes from lib/conductDashboard, the page's own, so the screen
// and the paper cannot say different things. Nothing here counts anything: it
// asks that module and draws the answer.
//
// Pure: returns the HTML and the file name.

import { renderLetterheadHtml, esc } from './letterhead';
import { reportNumber, CONTACT_LINE } from './reportLetterhead';
import {
  num, percent, longDate, periodWords, initials, summaryWords, kpiTiles,
  TOP_REPEAT, repeatRows, cohortWindowWords, actionEffectWords, dayShort,
  thingsUnderReview, kindTable,
  weekSpans, attentionTiles, groupShares,
  incidentsPerWeekSvg, actionedPerWeekSvg, actionedWords, groupSharedWords,
  caseBreakdown, CASE_BREAKDOWN_COLUMNS,
} from './conductDashboard';
import { groupIcon, groupColour, kindIcon, TILE_ICONS, REVIEW_ICONS, C } from './conductIcons';

const capitalFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The charts' height as a viewBox height against their own width (560 for the
 * wide one, 320 for the narrow). The pager deals a block whole, so a block
 * taller than what is left of a page jumps to the next and leaves the rest
 * blank.
 *
 * 180 since 22 Dec 2026, so the two charts and the Case breakdown table
 * under them fit one page together (see KEEP_GROUPS).
 */
const CHART = { height: 180 };
/**
 * Up to this many rows in the Case breakdown, the charts and the Case breakdown are dealt as
 * one block and so share a page. A page holds about ten rows under the
 * charts; past that the block would be cut off at the foot of the page (the
 * pager clips, it does not shrink), so the table is dealt on its own.
 */
const KEEP_GROUPS = 9;

/*
 * The sample's palette, read out of the PDF it was shared as (lib/conductIcons
 * holds the values and what each one is for). The report used to draw its two
 * incident families in the house navy and ochre; the sample gives dashcam
 * alarms a blue of their own and system incidents a warmer orange, and every
 * figure, bar, icon and chip follows those two.
 */
const INK = C.ink;
const NAVY = C.navy;
const BLUE = C.blue;
const ORANGE = C.orange;
const GREEN = C.green;
const BAD = C.red;
const WARN = C.amber;

const css = `
h2 { font-size:12.5pt; font-weight:700; text-transform:none; letter-spacing:0; color:${NAVY}; border:0; padding:0; margin:6.5mm 0 2.4mm }
h3 { font-size:10.2pt; font-weight:700; color:${NAVY}; margin:0 0 .8mm }
.cd-note { color:var(--mut); font-size:7.8pt; margin:0 0 1.6mm }
.cd-sum { background:#f4f6f9; border-left:1.2mm solid ${NAVY}; border-radius:0 1.6mm 1.6mm 0; padding:4.2mm 5mm; font-size:9.6pt; line-height:1.65 }
.cd-sum p { margin:0 0 2.4mm } .cd-sum p:last-child { margin-bottom:0 }
.cd-em { color:${BAD}; font-weight:700 }
.cd-i { width:4.6mm; height:4.6mm; display:block }

/* ── the five figures ─────────────────────────────────────────────────── */
.cd-tiles { display:flex; gap:2.6mm; margin-top:4.6mm }
.cd-tile { flex:1; border:.5pt solid #e6e9ee; border-radius:1.8mm; padding:3.4mm 3.4mm 3.6mm; min-height:37mm; display:flex; flex-direction:column }
.cd-tile header { display:flex; gap:2mm; align-items:center; margin-bottom:1.4mm }
.cd-tile .cd-i { width:5mm; height:5mm; flex:none }
.cd-tile b { font-size:8.4pt; font-weight:400; color:var(--mut) }
.cd-tile strong { display:block; font-size:23pt; font-weight:700; color:${INK}; line-height:1.1 }
.cd-tile strong .cd-aside { font-style:normal; font-size:8.4pt; font-weight:500; color:var(--ink); margin-left:4mm; white-space:nowrap }
.cd-tile strong .cd-aside b { font-weight:700; color:${INK} }
.cd-tile span { display:block; font-size:8.4pt; color:var(--ink); margin-top:1.4mm; line-height:1.45 }
.cd-tile i { display:block; height:1.2mm; border-radius:.6mm; background:#eceff3; margin-top:auto; position:relative; overflow:hidden }
.cd-tile i u { display:block; height:100%; background:${BLUE} }
/* Where the target sits on the bar, so a short fill is read against it. */
.cd-tile i em { position:absolute; top:0; bottom:0; width:.5mm; background:${INK} }
.cd-tile.is-bad { border:.9pt solid ${BAD}; background:#fdecea } .cd-tile.is-bad strong, .cd-tile.is-bad .cd-i { color:${BAD} } .cd-tile.is-bad i u { background:${BAD} }
.cd-tile.is-good { border-color:${C.greenText}; background:#e3f1eb } .cd-tile.is-good strong, .cd-tile.is-good .cd-i { color:${C.greenText} } .cd-tile.is-good i u { background:${C.greenText} }
.cd-tile.is-warn { border-color:${WARN}; background:#fff4e0 } .cd-tile.is-warn strong, .cd-tile.is-warn .cd-i { color:${WARN} } .cd-tile.is-warn i u { background:${WARN} }
.cd-tile span.is-good { color:${C.greenText} } .cd-tile span.is-bad { color:${BAD} }

/* ── what needs attention ─────────────────────────────────────────────── */
.cd-att { display:flex; gap:2.6mm; margin-top:1mm }
.cd-att > div { flex:1; display:flex; gap:4mm; align-items:center; border-radius:1.8mm; padding:5mm 4.6mm; min-height:30mm }
.cd-att u { text-decoration:none; font-size:27pt; font-weight:700; line-height:1.05; white-space:nowrap }
.cd-att b { display:block; font-size:9.6pt; margin-bottom:1.2mm }
.cd-att span { display:block; font-size:8.6pt; line-height:1.5 }
.cd-att .is-bad { background:${BAD}; color:#fff } .cd-att .is-bad span { color:#f3cfcb }
.cd-att .is-warn { background:${C.amberSoft}; border:.7pt solid ${C.flagEdge}; color:${NAVY} }
.cd-att .is-warn u { color:${WARN} } .cd-att .is-warn span { color:#8a6b2e }

/* ── charts ───────────────────────────────────────────────────────────── */
.cd-two { display:flex; gap:3.4mm; margin-top:1mm; align-items:stretch }
.cd-card { flex:1; min-width:0; border:.5pt solid #e2e6eb; border-radius:2mm; padding:3.4mm 4mm 3.2mm }
.cd-card--wide { flex:1.7 }
.cd-key { display:flex; gap:4mm; font-size:7.6pt; color:var(--ink); margin:.8mm 0 .4mm }
.cd-key i { display:inline-block; width:2.6mm; height:2.6mm; border-radius:.5mm; vertical-align:-.3mm; margin-right:1.2mm; background:${BLUE} }
.cd-key i.sys { background:${ORANGE} }
.cdc { width:100%; height:auto; display:block }
.cdc-grid { stroke:#e3e7ec; stroke-width:1 } .cdc-tick { fill:#5b6878; font-size:10px }
.cdc-tick--wk { fill:#1b2a3d; font-size:10.5px }
.cdc-part { fill:#8a94a3; font-size:9px }
.cdc-val { fill:#1b2a3d; font-size:10px } .cdc-val--big { font-size:12px; font-weight:700 }
.cdc-bar { fill:${BLUE} } .cdc-bar--sys { fill:${ORANGE} } .cdc-bar--done { fill:${GREEN} }

/* ── the fleet-group cards, used twice ────────────────────────────────── */
.cd-cards { display:flex; gap:2.4mm; margin-top:1mm }
.cd-gc { flex:1; min-width:0; border:.5pt solid #e6e9ee; border-radius:1.8mm; padding:3.2mm 3.2mm 3.4mm; min-height:30mm; display:flex; flex-direction:column }
.cd-gc header { display:flex; gap:1.8mm; align-items:center; margin-bottom:1.2mm }
.cd-gc header b { font-size:9.2pt; color:${NAVY} }
.cd-gc strong { font-size:19pt; font-weight:700; color:${INK}; line-height:1.1 }
.cd-gc strong em { font-style:normal; font-size:8pt; font-weight:400; color:var(--mut); margin-left:1.2mm }
.cd-gc span { display:block; font-size:8.2pt; margin-top:1mm; line-height:1.4 }
.cd-gc i { display:block; height:1.2mm; border-radius:.6mm; background:#eceff3; margin-top:auto; overflow:hidden }
.cd-gc i u { display:block; height:100%; background:${BLUE} }
.cd-gc--act i u { background:${GREEN} }
.cd-gc .cd-chip { display:inline-block; align-self:flex-start; margin-top:2mm; font-size:7.6pt; font-weight:700; border-radius:2.6mm; padding:.6mm 2.2mm }
.cd-chip.bad { background:#fdecea; color:${BAD} } .cd-chip.good { background:#d8efdc; color:${C.greenText} }
.cd-chip.mut { background:#eef1f4; color:var(--mut) }
.cd-gc.is-bad { border:.9pt solid ${BAD}; background:#fdecea }
.cd-gc.is-bad span em { color:${BAD}; font-style:normal; font-weight:700 }

/* ── what the cameras and trackers picked up ──────────────────────────── */
.cd-fam h3 { color:${BLUE} } .cd-fam.sys h3 { color:${ORANGE} }
.cd-fam table { width:100%; border-collapse:collapse; font-size:9pt }
.cd-fam th { font-size:7.4pt; font-weight:400; color:var(--mut); text-align:right; padding:0 0 .6mm }
.cd-fam th.l { text-align:left }
.cd-fam td { padding:2.6mm 0; border-bottom:.4pt solid #eef1f4; vertical-align:middle }
.cd-fam td.n { text-align:right; font-weight:700; width:16mm }
.cd-fam td.v { text-align:right; color:var(--mut); width:12mm; font-size:7.8pt }
.cd-fam td.lab { white-space:nowrap }
.cd-fam td.lab div { display:flex; gap:1.8mm; align-items:center }
.cd-fam .cd-i { width:4mm; height:4mm }
.cd-fam .meter { width:100%; height:2.8mm; border-radius:1.4mm; background:#eceff3; overflow:hidden }
.cd-fam .meter u { display:block; height:100%; background:${BLUE} } .cd-fam.sys .meter u { background:${ORANGE} }
.cd-fam tr.on td { background:${C.amberSoft} } .cd-fam tr.on td.lab b { font-weight:700 }
.cd-fam tr.tot td { border-bottom:0; font-weight:700; padding-top:3mm }
/* "5,727 on 109 vehicles" is one phrase; broken over two lines it reads as a column. */
.cd-fam tr.tot td.sum { text-align:right; white-space:nowrap }
.cd-all { text-align:right; font-size:8.4pt; font-weight:700; color:${NAVY}; margin:1.4mm 0 0 }

/* ── things under review ──────────────────────────────────────────────── */
.cd-rev { display:flex; gap:3mm; margin-top:1mm }
.cd-rev > div { flex:1; display:flex; gap:3mm; background:#f4f6f9; border-radius:1.8mm; padding:4mm 4mm; min-height:22mm }
.cd-rev .cd-i { flex:none }
.cd-rev b { display:block; font-size:8.6pt; color:${NAVY}; margin-bottom:.5mm }
.cd-rev span { display:block; font-size:8.4pt; line-height:1.5 }

/* ── the drivers behind the numbers ───────────────────────── */
.cd-dt { width:100%; border-collapse:collapse; font-size:8.4pt; table-layout:fixed }
.cd-dt td.who, .cd-dt td.m { overflow-wrap:anywhere }
.cd-dt th { text-align:left; font-size:7.4pt; font-weight:400; color:var(--mut); border-bottom:.5pt solid #e2e6eb; padding:0 1.6mm 1mm 0 }
.cd-dt th.r { text-align:right; padding-right:0 }
.cd-dt td { padding:1.8mm 1.6mm 1.8mm 0; border-bottom:.4pt solid #eef1f4; vertical-align:middle }
.cd-dt td.who { font-weight:700; color:${INK} }
.cd-dt td.m { color:var(--mut) }
.cd-dt td.after { text-align:right; font-size:11pt; font-weight:700; color:${BAD}; padding-right:0 }
.cd-dt td.after.ok { color:${C.greenText} }
.cd-dt.cd-cb td { padding-top:1.1mm; padding-bottom:1.1mm }
.cd-dt.cd-cb td.n { width:auto; font-weight:400 }
.cd-dt.cd-cb tr.total td { font-weight:700; border-bottom:0; border-top:.5pt solid #c9d0d9 }
.cd-dt tr.worst td { background:${C.redSoft} }
.cd-dt td.n { text-align:right; font-weight:700; color:${INK}; width:12mm; padding-right:0 }
.cd-dt .meter { width:100%; height:2.6mm; border-radius:1.3mm; background:#eceff3; overflow:hidden }
.cd-dt .meter u { display:block; height:100%; background:${BAD} }
.cd-done { display:inline-block; margin-left:1.6mm; font-size:6.4pt; font-weight:700; letter-spacing:.04em; color:#fff; background:${BAD}; border-radius:2mm; padding:.3mm 1.4mm; vertical-align:.3mm }
.cd-band { display:flex; gap:3.4mm; align-items:center; background:${BAD}; color:#fff; border-radius:1.8mm; padding:3.4mm 4mm; margin-top:3mm }
.cd-band u { text-decoration:none; font-size:19pt; font-weight:700; line-height:1; white-space:nowrap }
.cd-band span { font-size:8.4pt; line-height:1.5 }

.cd-t { width:100%; border-collapse:collapse }
.cd-t th { text-align:left; color:${NAVY}; font-size:7.8pt; border-bottom:1.2pt solid ${NAVY}; padding:.8mm 1.4mm }
.cd-t td { padding:.9mm 1.4mm; border-bottom:.4pt solid #e2e6eb }
.cd-t .r { text-align:right }
.cd-pill { display:inline-block; min-width:6mm; text-align:center; padding:0 1.6mm; border:.5pt solid #c9d0d9; border-radius:3mm; font-weight:700; background:#f4f6f9 }
.cd-av { display:inline-block; width:5.4mm; height:4.2mm; line-height:4.2mm; text-align:center; font-size:6pt; font-weight:700; color:#5b6878; background:#eef1f4; border:.4pt solid #e2e6eb; border-radius:1mm; margin-right:1.6mm }
`;

const who = (name) => `<span class="cd-av">${esc(initials(name))}</span>${esc(name)}`;
/**
 * The follow-up chip's colour, on the same 70% target the summary uses.
 *
 * No middle tier: the sample paints 5% and 0% the same red, and a group at
 * half the target is not half-good.
 */
const TARGET = 70;
const chipTone = (rate) => (rate >= TARGET ? 'good' : 'bad');
const bar = (share, colour, target) => '<i>' +
  `<u style="width:${Math.max(0, Math.min(100, share || 0))}%${colour ? `;background:${colour}` : ''}"></u>` +
  `${target == null ? '' : `<em style="left:${Math.max(0, Math.min(100, target))}%"></em>`}</i>`;

/**
 * The summary as the sample sets it: two short paragraphs, with the sentence
 * that measures follow-up against the target picked out in red.
 *
 * The rule is the sentence, not a phrase somebody chose: whichever sentences
 * name the target are emphasised, so no period can produce a paragraph of red.
 */
function summaryHtml(data) {
  const sentences = String(summaryWords(data) ?? '').split(/(?<=\.)\s+/).filter(Boolean);
  const html = sentences.map((s) => (/target/i.test(s) ? `<span class="cd-em">${esc(s)}</span>` : esc(s)));
  const half = Math.ceil(html.length / 2);
  const paras = [html.slice(0, half), html.slice(half)].filter((p) => p.length);
  return `<div class="cd-sum">${paras.map((p) => `<p>${p.join(' ')}</p>`).join('')}</div>`;
}

function tilesHtml(data) {
  return `<div class="cd-tiles">${kpiTiles(data).map((t) => {
    // Each card keeps its own colour, which says which family a figure belongs to.
    const icon = TILE_ICONS[t.key];
    return `<div class="cd-tile${t.tone ? ` is-${t.tone}` : ''}">` +
      `<header>${icon ?? ''}<b>${esc(t.label)}</b></header>` +
      `<strong>${esc(t.value)}${t.aside ? `<em class="cd-aside">${esc(t.aside.label)} <b>${esc(t.aside.value)}</b></em>` : ''}</strong>` +
      `${t.sub ? `<span class="${t.subTone ? `is-${t.subTone}` : ''}">${esc(t.sub)}</span>` : ''}` +
      `${t.sub2 ? `<span>${esc(t.sub2)}</span>` : ''}` +
      `${t.bar == null ? '' : bar(t.bar, null, t.target)}</div>`;
  }).join('')}</div>`;
}

function attentionHtml(data) {
  const tiles = attentionTiles(data);
  if (!tiles.length) return '';
  return '<h2>What needs attention</h2>' +
    `<div class="cd-att">${tiles.map((t) => `<div class="is-${t.tone}"><u>${esc(t.value)}</u>` +
      `<div><b>${esc(t.label)}</b><span>${esc(t.detail)}</span></div></div>`).join('')}</div>`;
}

/** Each fleet group's cases by source, shared and actioned, as the page has it. */
function caseBreakdownHtml(data) {
  const table = caseBreakdown(data);
  if (!table) return '';
  const cells = (r) => CASE_BREAKDOWN_COLUMNS.map((c) => `<td class="n">${num(r[c.key])}</td>`).join('');
  return '<h2>Case breakdown</h2><div class="cd-card"><table class="cd-dt cd-cb">' +
    `<colgroup><col style="width:25%">${CASE_BREAKDOWN_COLUMNS.map(() => '<col style="width:15%">').join('')}</colgroup>` +
    `<thead><tr><th>Fleet group</th>${CASE_BREAKDOWN_COLUMNS.map((c) => `<th class="r">${esc(c.label)}</th>`).join('')}</tr></thead>` +
    `<tbody>${table.rows.map((r) => `<tr><td class="who">${esc(r.group)}</td>${cells(r)}</tr>`).join('')}` +
    `<tr class="total"><td class="who">Total</td>${cells(table.total)}</tr></tbody></table></div>`;
}

/** The follow-up cards: one per fleet group, worst rate first, as the sample. */
function followUpHtml(data) {
  // A group with no cases has no card, as on the page.
  const groups = (data.groups ?? []).filter((g) => g.cases > 0);
  if (!groups.length) return '';
  // Biggest caseload first, as the sample orders them, with the groups that
  // had nothing to answer at the end. Worst-rate-first put an eleven-case
  // group ahead of a four-hundred-case one, which is not where a supervisor
  // looks first.
  const ordered = [...groups].sort((a, b) => (b.cases || 0) - (a.cases || 0)
    || (b.breaches || 0) - (a.breaches || 0) || a.group.localeCompare(b.group));
  return '<h2>Supervisor follow-up by fleet group</h2>' +
    `<div class="cd-cards">${ordered.map((g) => {
      const quiet = !g.cases;
      const bad = !quiet && !g.acted;
      return `<div class="cd-gc cd-gc--act${bad ? ' is-bad' : ''}"><header>${groupIcon(g.group)}<b>${esc(g.group)}</b></header>` +
        `<strong>${num(g.cases)}<em>cases</em></strong>` +
        (groupSharedWords(g) ? `<span>${esc(groupSharedWords(g))}</span>` : '') +
        (quiet
          ? '<span>No incidents this period</span>'
          : `<span><em>${num(g.acted)} actioned</em> · ${num(g.open)} with no feedback</span>`) +
        bar(quiet ? 0 : g.actionRate) +
        // Green only once the group is at the target the summary measures
        // everyone against; amber short of it; red where nothing was answered.
        `<span class="cd-chip ${quiet ? 'good' : chipTone(g.actionRate)}">${quiet ? 'Clean' : `${percent(g.actionRate)} actioned`}</span>` +
        '</div>';
    }).join('')}</div>`;
}

/** One family panel: a meter a kind, then the family's own total. */
function familyHtml(group, { sys = false } = {}) {
  const top = Math.max(1, ...group.rows.map((r) => r.count));
  const rows = [...group.rows].sort((a, b) => b.count - a.count);
  return `<div class="cd-card cd-fam${sys ? ' sys' : ''}"><h3>${esc(group.family)}</h3>` +
    '<table><thead><tr><th class="l"></th><th class="l"></th><th>Incidents</th><th>Vehicles</th></tr></thead><tbody>' +
    rows.map((r) => {
      // The kind piled on a handful of vehicles is the one to look at, and the
      // attention band says so above; the row is tinted to match it.
      const flag = r.count >= 100 && r.vehicles > 0 && r.vehicles <= 3;
      return `<tr class="${flag ? 'on' : ''}"><td class="lab"><div>${kindIcon(r.type, { flagged: flag })}<b>${esc(r.type)}</b></div></td>` +
        `<td><div class="meter"><u style="width:${Math.round((r.count / top) * 100)}%"></u></div></td>` +
        `<td class="n">${num(r.count)}</td><td class="v">${r.vehicles == null ? '—' : num(r.vehicles)}</td></tr>`;
    }).join('') +
    `<tr class="tot"><td class="lab">Total</td><td></td><td class="sum" colspan="2">${num(group.subtotal.count)} on ` +
    `${group.subtotal.vehicles == null ? '—' : num(group.subtotal.vehicles)} vehicles</td></tr>` +
    '</tbody></table></div>';
}

/** "Who reported, and where the incidents came from": a card a group. */
function sourcesHtml(data) {
  const shares = groupShares(data);
  if (!shares.length) return '';
  const anyKm = shares.some((g) => g.ratePer1000 != null);
  return '<h2>Who reported, and where the incidents came from</h2>' +
    `<div class="cd-cards">${shares.map((g) => `<div class="cd-gc"><header>${groupIcon(g.group)}<b>${esc(g.group)}</b></header>` +
      `<strong>${num(g.breaches)}<em>incidents</em></strong>` +
      `<span>${g.coverage ? `${num(g.coverage.reporting)} of ${num(g.coverage.active)} units reporting` : '—'}</span>` +
      (g.ratePer1000 == null ? '' : `<span>${g.ratePer1000.toFixed(2)} per 1,000 km</span>`) +
      bar(g.share, groupColour(g.group)) +
      `<span class="cd-chip ${g.breaches ? 'mut' : 'good'}">${g.breaches ? `${g.share}% of all incidents` : 'None recorded'}</span>` +
      '</div>').join('')}</div>` +
    (anyKm ? '' : '<p class="cd-note" style="margin-top:1.4mm">Kilometres driven were not available this period, ' +
      'so incidents per 1,000 km can’t be shown.</p>');
}

/**
 * "Things under review", as the sample's two tiles.
 *
 * The second one is why the repeat-offender and after-action sections are
 * missing from a report like West Kenya's: with no driver on a case there is
 * nobody to follow. Where the cases DO carry names those sections print in
 * full further up, and this tile does not appear.
 */
function reviewHtml(data, { noNames }) {
  const tiles = [];
  for (const note of thingsUnderReview(data.integrity)) {
    tiles.push({ icon: REVIEW_ICONS.noDriver, title: `No driver names on ${num(data.integrity.casesWithoutDriver)} cases`, body: note.replace(/^[\d,]+ cases carry no driver name\.\s*/, '') });
  }
  if (noNames) {
    tiles.push({
      icon: REVIEW_ICONS.repeat,
      title: 'Repeat offenders and after-action tracking',
      body: 'Because no case has a named driver, we can’t yet see who is reoffending or whether the ' +
        `${num(data.kpis?.acted ?? 0)} follow-ups changed anyone’s driving in the 30 days after.`,
    });
  }
  if (!tiles.length) return '';
  return '<h2>Things under review</h2>' +
    `<div class="cd-rev">${tiles.map((t) => `<div>${t.icon}<div><b>${esc(t.title)}</b><span>${esc(t.body)}</span></div></div>`).join('')}</div>`;
}


/**
 * The two driver cards the sample sets side by side: what became of the
 * drivers somebody acted on, and the drivers with the most cases.
 *
 * They answer each other — the names in the right-hand list keep turning up
 * in the left-hand one — so they are drawn together, with the ACTIONED mark
 * carrying between them, rather than as two tables a page apart.
 */
function driversHtml(data, { cohort, repeat, full }) {
  const { meta, effect } = data;
  const cards = [];

  if (cohort.length) {
    const band = actionEffectWords(effect);
    cards.push(`<div class="cd-card"><h3>Did the action work?</h3>
      <p class="cd-note">${esc(cohortWindowWords(meta))}</p>
      <table class="cd-dt"><colgroup><col style="width:32%"><col style="width:21%"><col style="width:23%"><col style="width:13%"><col style="width:11%"></colgroup>
      <thead><tr><th>Driver</th><th>Fleet group</th><th>Action</th><th>Date</th><th class="r">After</th></tr></thead>
      <tbody>${cohort.map((r, i) => `<tr class="${i === 0 && r.since ? 'worst' : ''}">`
      + `<td class="who">${who(r.driver)}</td><td class="m">${esc(r.group ?? '\u2014')}</td>`
      + `<td class="m">${esc(r.action)}</td><td class="m">${esc(dayShort(r.actedAt))}</td>`
      + `<td class="after${r.since ? '' : ' ok'}">${num(r.since)}</td></tr>`).join('')}</tbody></table>
      ${band.length ? `<div class="cd-band"><u>${esc(percent(effect.rate))}</u><span>${esc(['reoffended within 30 days.', ...band.slice(1)].join(' '))}</span></div>` : ''}
    </div>`);
  }

  if (repeat.length) {
    const rows = repeatRows(repeat, effect, full ? repeat.length : TOP_REPEAT);
    cards.push(`<div class="cd-card"><h3>Repeat offenders, last 30 days</h3>
      <p class="cd-note">The ${rows.length === 1 ? 'driver' : `${num(rows.length)} drivers`} with the most cases.`
      + `${rows.some((r) => r.actioned) ? ' ACTIONED means a supervisor had already spoken to them.' : ''}</p>
      <table class="cd-dt"><colgroup><col style="width:40%"><col style="width:22%"><col style="width:26%"><col style="width:12%"></colgroup>
      <thead><tr><th>Driver</th><th>Fleet group</th><th></th><th class="r">Cases</th></tr></thead>
      <tbody>${rows.map((r) => '<tr>'
      + `<td class="who">${who(r.driver)}${r.actioned ? '<span class="cd-done">ACTIONED</span>' : ''}</td>`
      + `<td class="m">${esc(r.group ?? '\u2014')}</td>`
      + `<td><div class="meter"><u style="width:${r.share}%"></u></div></td>`
      + `<td class="n">${num(r.cases)}</td></tr>`).join('')}</tbody></table>
    </div>`);
  }
  return `<div class="cd-two">${cards.join('')}</div>`;
}

/**
 * @param {object} data   the endpoint's answer (fleet-server reports/driver-conduct-dashboard)
 * @param {{ companyName?: string, orgCode?: string, logos: {rai: string, ogc: string}, now?: number }} o
 * @returns {{ html: string, filename: string, reportNo: string }}
 */
export function conductDashboardHtml(data, { companyName, orgCode, logos, now = Date.now(), full = false }) {
  const { meta, coverage, effect } = data;
  const company = companyName || meta?.organisation?.name || 'Fleet';
  const reportNo = reportNumber('DCD', orgCode || company, now);
  const flow = [];

  // ── page 1 ───────────────────────────────────────────────────────────────
  flow.push('<h2>Summary for directors</h2>', summaryHtml(data), tilesHtml(data));
  const attention = attentionHtml(data);
  if (attention) flow.push(attention);

  // ── page 2 ───────────────────────────────────────────────────────────────
  const weeks = weekSpans(data.weekly, meta);
  // The charts and the Case breakdown table are one block, so the pager keeps
  // them on the same page (operator, 22 Dec 2026: "the table and the graph
  // should be on the same page"); dealt apart, the table jumped to page 3 and
  // left half of page 2 blank.
  const keep = (caseBreakdown(data)?.rows.length ?? 0) <= KEEP_GROUPS;
  flow.push(`<div class="cd-keep"><h2>Week by week</h2><div class="cd-two">
    <div class="cd-card cd-card--wide"><h3>Incidents per week</h3>
      <div class="cd-key"><span><i></i>Dashcam alarms</span><span><i class="sys"></i>System incidents</span></div>
      ${incidentsPerWeekSvg(weeks, CHART)}</div>
    <div class="cd-card"><h3>Cases actioned per week</h3>
      <p class="cd-note">${esc(actionedWords(data))}</p>
      ${actionedPerWeekSvg(weeks, CHART)}</div>
  </div>${keep ? caseBreakdownHtml(data) : ''}</div>`);
  if (!keep) flow.push(caseBreakdownHtml(data));
  flow.push(followUpHtml(data));

  // ── page 3 ───────────────────────────────────────────────────────────────
  const kinds = kindTable(data);
  if (kinds.groups.some((g) => g.subtotal.count)) {
    flow.push('<h2>What the cameras and trackers picked up</h2>', `<div class="cd-two">
      ${familyHtml(kinds.groups[0])}
      ${familyHtml(kinds.groups[1], { sys: true })}
    </div>`, `<p class="cd-all">All kinds: ${num(kinds.total.count)} incidents on ${num(kinds.total.vehicles)} vehicles</p>`);
  } else {
    flow.push('<h2>What the cameras and trackers picked up</h2>', '<p class="none">Nothing detected in this period.</p>');
  }
  flow.push(sourcesHtml(data));

  // The two driver-level sections print only where the cases carry names. A
  // fleet whose units are only assigned a driver at the gate has none, and
  // the sample shows them explained away under "Things under review" instead.
  const repeat = data.repeatOffenders ?? [];
  const cohort = [...(effect?.drivers ?? [])].sort((a, b) => (b.since ?? 0) - (a.since ?? 0));
  const noNames = !repeat.length && !cohort.length && (data.integrity?.casesWithoutDriver ?? 0) > 0;
  if (cohort.length || repeat.length) {
    flow.push('<h2>The drivers behind the numbers</h2>', driversHtml(data, { cohort, repeat, full }));
  }

  flow.push(reviewHtml(data, { noNames }));
  flow.push(`<div class="contact">${esc(CONTACT_LINE)}</div>`);

  const html = renderLetterheadHtml({
    title: 'SUPERVISOR ACTION REPORT',
    reportNo,
    date: longDate(new Date(now).toISOString()),
    companyName: company,
    info: [
      ['Fleet', esc(company)],
      ['Reporting period', esc(capitalFirst(periodWords(meta).replace(/^(from|on) /, '')))],
      ['Coverage', esc(`${num(coverage?.reportingUnits)} of ${num(coverage?.activeUnits)} active units reported` + `${coverage?.percent == null ? '' : ` (${coverage.percent}%)`}`)],
      ['Data as at', esc(longDate(meta.builtAt))],
      ...(full ? [['Lists', 'Whole list: every repeat offender']] : []),
    ],
    flow: flow.filter(Boolean),
    footNote: `Supervisor Action report, ${company}. Contains staff names: not for distribution beyond the intended recipients.`,
    logos,
    landscape: true,
  }).replace('</style>', `${css}</style>`);

  const day = (iso) => String(iso ?? '').slice(0, 10);
  return { html, reportNo, filename: `supervisor-action-${company.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${day(meta.from)}-to-${day(meta.to)}${full ? '-whole-list' : ''}.pdf` };
}
