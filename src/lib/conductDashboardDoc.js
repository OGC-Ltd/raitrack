// The Driver Conduct dashboard as a PDF (operator, 15 Dec 2026: "we would like
// to download it as a pdf"), laid out like the Supervisor Action Dashboard
// sample the page follows. It rides the letterhead every report uses
// (lib/letterhead: the dark band, the logos, A4 pages dealt by its pager,
// page numbers), with the sample's navy headings, tiles and cards laid over
// it. Every figure, sentence and chart comes from lib/conductDashboard, the
// page's own, so the screen and the paper cannot say different things.
//
// Pure: returns the HTML and the file name.

import { renderLetterheadHtml, table, esc } from './letterhead';
import { reportNumber, CONTACT_LINE } from './reportLetterhead';
import {
  num, longDate, periodWords, initials, rating, summaryWords, kpiTiles, hoursText, groupsByActionRate,
  topRepeat, repeatWords, TOP_REPEAT,
  weeklyBarsSvg,
  dailyLineSvg, dailyWords, coverageWords, reoffenceWords, thingsUnderReview, kindTable,
} from './conductDashboard';

const capitalFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);



/**
 * The charts' height on paper (the page's are 250 high), as a viewBox height
 * against the charts' 560 width. The pager deals a block whole, so a block
 * taller than what is left of a page jumps to the next one and leaves the
 * rest blank.
 *
 * 250 put the Trends pair on page 2 and left half of page 1 empty; 180 still
 * did, once the pair became one chart running the full width - on A4
 * LANDSCAPE a full-width chart is about 267 mm across, so 180/560 of that is
 * 86 mm of height, and under the title block, the summary and the tiles there
 * is not that much page left. At 120 it stands about 57 mm and fits
 * (operator, 15 Dec 2026: "fix the blank spaces and arrange the pages well").
 */
const PAPER_CHART = { height: 120 };

const NAVY = '#1f3a56';
const TEAL = '#2a9d8f';
const GOOD = '#1e6b3a';
const WARN = '#a86a12';
const BAD = '#b3261e';

const css = `
h2 { font-size:11.5pt; font-weight:700; text-transform:none; letter-spacing:0; color:${NAVY}; border:0; padding:0; margin:4.4mm 0 1.6mm }
h3 { font-size:9.6pt; font-weight:700; color:${NAVY}; margin:3.6mm 0 .6mm }
.cd-note { color:var(--mut); font-size:7.8pt; margin:0 0 1.6mm }
.cd-sum { background:#f3f5f9; border-left:1.2mm solid ${NAVY}; border-radius:0 1.6mm 1.6mm 0; padding:2.6mm 4mm; font-size:9pt; line-height:1.5 }
.cd-tiles { display:flex; gap:2.4mm; margin-top:3.4mm }
.cd-tile { flex:1; border:.5pt solid #cfd5dd; border-radius:1.8mm; padding:2.2mm 2.6mm 2.4mm; min-height:21mm }
.cd-tile b { display:block; font-size:7.8pt; font-weight:400; color:var(--mut) }
.cd-tile strong { display:block; font-size:15pt; font-weight:700; color:${NAVY}; margin-top:.6mm }
.cd-tile span { display:block; font-size:8pt; color:var(--ink); margin-top:.4mm }
.cd-tile i { display:block; height:1mm; border-radius:.5mm; background:#e4e8ee; margin-top:1.4mm; overflow:hidden }
.cd-tile i u { display:block; height:100%; background:${NAVY} }
.cd-tile.is-bad { border-color:${BAD}; background:#fbf1f0 } .cd-tile.is-bad strong { color:${BAD} } .cd-tile.is-bad i u { background:${BAD} }
.cd-tile.is-good { border-color:${GOOD}; background:#f0f6f1 } .cd-tile.is-good strong { color:${GOOD} } .cd-tile.is-good i u { background:${GOOD} }
.cd-tile.is-warn { border-color:${WARN}; background:#fbf5ea } .cd-tile.is-warn strong { color:${WARN} } .cd-tile.is-warn i u { background:${WARN} }
.cd-tile span.is-good { color:${GOOD} } .cd-tile span.is-bad { color:${BAD} }
.cd-two { display:flex; gap:4mm; margin-top:1mm }
.cd-card { flex:1; min-width:0; border:.5pt solid #d6dbe2; border-radius:2mm; padding:2.6mm 3.4mm 3mm }
.cd-card h3 { margin-top:0 }
.cd-key { display:flex; gap:4mm; font-size:7.6pt; color:var(--ink); margin:1mm 0 .6mm }
.cd-key i { display:inline-block; width:3mm; height:3mm; border-radius:.6mm; vertical-align:-.5mm; margin-right:1.2mm; background:${NAVY} }
.cd-key i.done { background:${TEAL} } .cd-key i.avg { height:.6mm; vertical-align:.8mm; background:${TEAL} }
.cdc { width:100%; height:auto; display:block }
.cdc-grid { stroke:#e3e7ec; stroke-width:1 } .cdc-tick { fill:#6b7480; font-size:10px }
.cdc-val { fill:#2b3440; font-size:10px }
.cdc-bar { fill:${NAVY} } .cdc-bar--done { fill:${TEAL} }
.cdc-line { fill:none; stroke:${NAVY}; stroke-width:1.8 } .cdc-avg { fill:none; stroke:${TEAL}; stroke-width:1.6; stroke-dasharray:5 4 }
.cdc-dot { fill:${NAVY} }
.cd-t { width:100%; border-collapse:collapse }
.cd-t th { text-align:left; color:${NAVY}; font-size:7.8pt; border-bottom:1.2pt solid ${NAVY}; padding:.8mm 1.4mm }
.cd-t td { padding:.9mm 1.4mm; border-bottom:.4pt solid #e2e6eb }
.cd-t .r { text-align:right }
.lst th { color:${NAVY}; border-bottom:1.2pt solid ${NAVY}; font-size:7.8pt }
.lst td { padding-top:.9mm; padding-bottom:.9mm }
.cd-pill { display:inline-block; min-width:6mm; text-align:center; padding:0 1.6mm; border:.5pt solid #c9d0d9; border-radius:3mm; font-weight:700; background:#f4f6f8 }
.cd-rate { display:inline-block; padding:0 2mm; border-radius:3mm; border:.6pt solid; font-weight:700; font-size:7.4pt }
.cd-rate.is-good { color:${GOOD}; border-color:${GOOD} } .cd-rate.is-warn { color:${WARN}; border-color:${WARN} } .cd-rate.is-bad { color:${BAD}; border-color:${BAD} }
.cd-av { display:inline-block; width:5.4mm; height:4.2mm; line-height:4.2mm; text-align:center; font-size:6pt; font-weight:700; color:#5c6670; background:#eef1f5; border:.4pt solid #d6dbe2; border-radius:1mm; margin-right:1.6mm }
.cd-callout { display:flex; gap:4mm; align-items:center; border:.5pt solid #d6dbe2; border-radius:2mm; padding:2.4mm 3.4mm; margin-bottom:2mm }
.cd-callout strong { font-size:17pt; color:${NAVY} }
.cd-review { margin-left:4mm } .cd-review li { margin:.8mm 0 }
.cd-t .c { text-align:center }
.cd-heat td.cell { border:.8pt solid #fff; padding:1.8mm 1.4mm }
.cell.s0 { background:#f3f5f9 } .cell.s1 { background:#e3e8ef } .cell.s2 { background:#c5cfdb }
.cell.s3 { background:#7d8fa6; color:#fff; font-weight:700 } .cell.s4 { background:${NAVY}; color:#fff; font-weight:700 }
.cell.warn.s1 { background:#f6ecda } .cell.warn.s2 { background:#ecd5aa } .cell.warn.s3, .cell.warn.s4 { background:${WARN}; color:#fff }
.cd-heat tr.tot td { border-bottom:0; padding-top:1.6mm }
.cd-plain > div { flex:1; min-width:0 }
.cdc-target { stroke:${BAD}; stroke-width:1.2; stroke-dasharray:4 4 }
.cd-tile span + span { margin-top:.2mm }
`;

const pill = (v) => `<span class="cd-pill">${num(v)}</span>`;
const who = (name) => `<span class="cd-av">${esc(initials(name))}</span>${esc(name)}`;

function tilesHtml(data) {
  return `<div class="cd-tiles">${kpiTiles(data).map((t) => `<div class="cd-tile${t.tone ? ` is-${t.tone}` : ''}">` +
    `<b>${esc(t.label)}</b><strong>${esc(t.value)}</strong>` +
    `${t.sub ? `<span class="${t.subTone ? `is-${t.subTone}` : ''}">${esc(t.sub)}</span>` : ''}` +
    `${t.sub2 ? `<span>${esc(t.sub2)}</span>` : ''}` +
    `${t.bar == null ? '' : `<i><u style="width:${Math.max(0, Math.min(100, t.bar))}%"></u></i>`}</div>`).join('')}</div>`;
}

const smallTable = (cols, rows) => `<table class="cd-t"><thead><tr>${cols.map((c) => `<th class="${c.r ? 'r' : ''}">${c.h}</th>`).join('')}</tr></thead>` +
  `<tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${cols[i].r ? 'r' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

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

  flow.push('<h2>Summary for directors</h2>', `<div class="cd-sum">${esc(summaryWords(data))}</div>`, tilesHtml(data));

  // "Median time to first action, by week reported" was taken off on 15 December 2026
  // at the operator's word. The weekly bars now run the width of the page.
  flow.push('<h2>Trends</h2>', `<div class="cd-card"><h3>Cases reported and actioned per week</h3>
    <div class="cd-key"><span><i></i>Reported</span><span><i class="done"></i>Actioned</span></div>${weeklyBarsSvg(data.weekly, PAPER_CHART)}</div>`);

  const sup = groupsByActionRate(data.groups).filter((g) => g.cases > 0);
  flow.push('<h2>Supervisor performance</h2>');
  flow.push(sup.length
    ? table([
      { h: 'Fleet group', w: '22%' }, { h: 'Number of cases', w: '14%', r: true }, { h: 'Actioned', w: '12%', r: true },
      { h: 'Median response', w: '15%', r: true },
      { h: 'Open', w: '11%', r: true }, { h: 'Overdue', w: '12%', r: true }, { h: 'Rating', w: '14%' },
    ], sup.map((g) => {
      const r = rating(g.actionRate);
      return [{ html: esc(g.group), cls: 'b' }, num(g.cases), num(g.acted), esc(hoursText(g.medianHours)),
        num(g.open), num(g.overdue), r ? `<span class="cd-rate is-${r.tone}">${r.label}</span>` : '—'];
    }))
    : '<p class="none">No cases were reported in this period.</p>');

  // "Cases by fleet group and status" came off on 15 December 2026 ("remove
  // this card"), with "Action quality" that stood beside it. The server still
  // works both out; nothing prints them.

  // Put back the same evening it was cut by accident while "Cases by fleet
  // group and status" was being removed: the Effect panel sat between the two
  // and went with the slice. It is the only thing on the report that asks
  // whether action changes how a driver drives.
  const words = reoffenceWords(effect, meta);
  flow.push(`<div style="margin-top:4mm">
    <div class="cd-card"><h3>Driver conduct following action</h3><p class="cd-note">Cases recorded in the 30 days after action</p>${effect?.drivers?.length
    ? smallTable([{ h: 'Driver' }, { h: 'Fleet group' }, { h: 'Action taken' }, { h: 'Date' }, { h: 'Cases after action', r: true }],
      effect.drivers.map((r) => [who(r.driver), esc(r.group ?? '—'), esc(r.action), esc(longDate(r.actedAt)), pill(r.since)]))
    : '<p class="none">No driver was subject to action in the cohort window.</p>'}${words ? `<p class="cd-note" style="margin-top:2mm">${esc(words)}</p>` : ''}</div>
  </div>`);

  if (data.feedback?.length) {
    flow.push('<h2>Feedback provided by</h2>', table([
      { h: 'Name', w: '80%' }, { h: 'Cases', w: '20%', r: true },
    ], data.feedback.map((r) => [{ html: who(r.name), cls: 'b' }, num(r.cases)])));
  }

  const repeat = data.repeatOffenders ?? [];
  if (repeat.length) {
    flow.push(`<div class="keep-next"><h2>Repeat offenders in the last 30 days</h2><p class="cd-note">${esc(repeatWords(repeat))}</p></div>`, table([
      { h: 'Driver', w: '34%' }, { h: 'Fleet group', w: '19%' }, { h: 'Cases', w: '10%', r: true }, { h: 'Still open', w: '11%', r: true },
      { h: 'Closed, no action', w: '14%', r: true }, { h: 'Most recent', w: '12%' },
    ], (full ? repeat : topRepeat(repeat)).map((r) => [who(r.driver), esc(r.group ?? '—'), { html: num(r.cases), cls: 'b' }, pill(r.open),
      num(r.dismissed), esc(r.mostRecent ? longDate(r.mostRecent) : '—')])));
    if (!full && repeat.length > TOP_REPEAT) flow.push('<p class="cd-note">The whole list PDF has them all.</p>');
  } else {
    flow.push('<h2>Repeat offenders in the last 30 days</h2>', '<p class="none">No driver reached three cases in the last 30 days.</p>');
  }

  // The incidents as the Driver conduct report counts them, with its notes
  const kinds = kindTable(data);
  const kindsTable = kinds.rows.length
    ? smallTable([{ h: 'Kind' }, { h: 'Incidents', r: true }, { h: 'Vehicles', r: true }], [
      ...kinds.rows.map((k) => [esc(k.type), num(k.count), num(k.vehicles)]),
      ['<b>All kinds</b>', `<b>${num(kinds.total.count)}</b>`, `<b>${num(kinds.total.vehicles)}</b>`],
    ])
    : '<p class="none">Nothing detected in this period.</p>';
  flow.push('<h2>Coverage and incidents</h2>', `<div class="cd-two">
    <div class="cd-card"><h3>Incidents per day</h3><p class="cd-note">${esc(dailyWords(data.daily))}</p>
      <div class="cd-key"><span><i></i>Incidents</span><span><i class="avg"></i>7-day average</span></div>${dailyLineSvg(data.daily, PAPER_CHART) || '<p class="none">The period is too short to show a daily trend.</p>'}</div>
    <div class="cd-card"><h3>Incidents by kind</h3><p class="cd-note">As the Driver conduct report counts them.</p>${kindsTable}</div>
  </div>`);
  const byIncidents = [...(data.groups ?? [])].sort((a, b) => b.breaches - a.breaches);
  if (byIncidents.length) {
    flow.push(table([
      { h: 'Fleet group', w: '30%' }, { h: 'Units reporting', w: '18%', r: true }, { h: 'Incidents', w: '16%', r: true },
      { h: 'Km driven', w: '18%', r: true }, { h: 'Per 1,000 km', w: '18%', r: true },
    ], byIncidents.map((g) => [{ html: esc(g.group), cls: 'b' }, g.coverage ? `${num(g.coverage.reporting)} of ${num(g.coverage.active)}` : '—',
      num(g.breaches), g.km == null ? '—' : num(g.km), g.ratePer1000 == null ? '—' : g.ratePer1000.toFixed(2)])));
  }

  const notes = thingsUnderReview(data.integrity);
  if (notes.length) flow.push('<h2>Things under review</h2>', `<ul class="cd-review">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`);
  flow.push(`<div class="contact">${esc(CONTACT_LINE)}</div>`);

  const html = renderLetterheadHtml({
    title: 'DRIVER CONDUCT REPORT DASHBOARD',
    reportNo,
    date: longDate(new Date(now).toISOString()),
    companyName: company,
    info: [
      ['Fleet', esc(company)],
      ['Reporting period', esc(capitalFirst(periodWords(meta).replace(/^(from|on) /, '')))],
      ['Coverage', esc(coverageWords(coverage).split('. ')[0])],
      ['Data as at', esc(longDate(meta.builtAt))],
      ...(full ? [['Lists', 'Whole list: every repeat offender']] : []),
    ],
    flow,
    footNote: `Driver Conduct report dashboard, ${company}. Contains staff names: not for distribution beyond the intended recipients.`,
    logos,
    landscape: true,
  }).replace('</style>', `${css}</style>`);

  const day = (iso) => String(iso ?? '').slice(0, 10);
  return { html, reportNo, filename: `driver-conduct-${company.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${day(meta.from)}-to-${day(meta.to)}${full ? '-whole-list' : ''}.pdf` };
}
