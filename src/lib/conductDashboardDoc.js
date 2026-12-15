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
  num, percent, longDate, periodWords, trendStepDays, initials, rating, groupsWorstFirst, summaryWords, kpiTiles, RATING_KEY,
  trendBarsSvg, dailyLineSvg, dailyWords, coverageWords, reoffenceWords, thingsUnderReview, barShares,
} from './conductDashboard';

const capitalFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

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
.cd-tile span { display:block; font-size:7.2pt; color:var(--mut); margin-top:.4mm }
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
.cd-bars { list-style:none }
.cd-bars li { display:flex; align-items:center; gap:2mm; padding:.7mm 0 }
.cd-bars b { flex:0 0 38%; font-weight:400; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
.cd-bars i { flex:1; height:3mm; background:#eef1f5; border-radius:.6mm; overflow:hidden } .cd-bars i u { display:block; height:100%; background:${NAVY} }
.cd-bars span { flex:0 0 12mm; text-align:right; font-weight:700 }
.cd-pill { display:inline-block; min-width:6mm; text-align:center; padding:0 1.6mm; border:.5pt solid #c9d0d9; border-radius:3mm; font-weight:700; background:#f4f6f8 }
.cd-rate { display:inline-block; padding:0 2mm; border-radius:3mm; border:.6pt solid; font-weight:700; font-size:7.4pt }
.cd-rate.is-good { color:${GOOD}; border-color:${GOOD} } .cd-rate.is-warn { color:${WARN}; border-color:${WARN} } .cd-rate.is-bad { color:${BAD}; border-color:${BAD} }
.cd-av { display:inline-block; width:5.4mm; height:4.2mm; line-height:4.2mm; text-align:center; font-size:6pt; font-weight:700; color:#5c6670; background:#eef1f5; border:.4pt solid #d6dbe2; border-radius:1mm; margin-right:1.6mm }
.cd-callout { display:flex; gap:4mm; align-items:center; border:.5pt solid #d6dbe2; border-radius:2mm; padding:2.4mm 3.4mm; margin-bottom:2mm }
.cd-callout strong { font-size:17pt; color:${NAVY} }
.cd-review { margin-left:4mm } .cd-review li { margin:.8mm 0 }
`;

const pill = (v) => `<span class="cd-pill">${num(v)}</span>`;
const who = (name) => `<span class="cd-av">${esc(initials(name))}</span>${esc(name)}`;

function tilesHtml(data) {
  return `<div class="cd-tiles">${kpiTiles(data).map((t) => `<div class="cd-tile${t.tone ? ` is-${t.tone}` : ''}">` +
    `<b>${esc(t.label)}</b><strong>${esc(t.value)}</strong>` +
    `${t.sub ? `<span class="${t.subTone ? `is-${t.subTone}` : ''}">${esc(t.sub)}</span>` : ''}` +
    `${t.bar == null ? '' : `<i><u style="width:${Math.max(0, Math.min(100, t.bar))}%"></u></i>`}</div>`).join('')}</div>`;
}

const smallTable = (cols, rows) => `<table class="cd-t"><thead><tr>${cols.map((c) => `<th class="${c.r ? 'r' : ''}">${c.h}</th>`).join('')}</tr></thead>` +
  `<tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${cols[i].r ? 'r' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

/**
 * @param {object} data   the endpoint's answer (fleet-server reports/driver-conduct-dashboard)
 * @param {{ companyName?: string, orgCode?: string, logos: {rai: string, ogc: string}, now?: number }} o
 * @returns {{ html: string, filename: string, reportNo: string }}
 */
export function conductDashboardHtml(data, { companyName, orgCode, logos, now = Date.now() }) {
  const { meta, coverage, effect } = data;
  const company = companyName || meta?.organisation?.name || 'Fleet';
  const reportNo = reportNumber('DCD', orgCode || company, now);
  const flow = [];

  flow.push('<h2>Summary for directors</h2>', `<div class="cd-sum">${esc(summaryWords(data))}</div>`, tilesHtml(data));

  flow.push('<h2>Trends</h2>', `<div class="cd-two">
    <div class="cd-card"><h3>Cases raised and actioned</h3><p class="cd-note">Cases raised against those actioned, ${esc(trendStepDays(data))} days at a time</p>
      <div class="cd-key"><span><i></i>Cases raised</span><span><i class="done"></i>Action taken</span></div>${trendBarsSvg(data.trend)}</div>
    <div class="cd-card"><h3>Breaches per day</h3><p class="cd-note">${esc(dailyWords(data.daily))}</p>
      <div class="cd-key"><span><i></i>Breaches</span><span><i class="avg"></i>7-day average</span></div>${dailyLineSvg(data.daily) || '<p class="none">The period is too short to show a daily trend.</p>'}</div>
  </div>`);

  const groups = groupsWorstFirst(data.groups);
  if (groups.length) {
    flow.push('<h2>Fleet group performance</h2>',
      `<p class="cd-note">${esc(RATING_KEY)} Nothing records who supervises a fleet group yet.</p>`,
      table([
        { h: 'Fleet group', w: '19%' }, { h: 'Units reporting', w: '11%', r: true }, { h: 'Breaches', w: '9%', r: true },
        { h: 'Cases raised', w: '10%', r: true }, { h: 'Action taken', w: '10%', r: true }, { h: 'Action rate', w: '10%', r: true },
        { h: 'Overdue', w: '9%', r: true }, { h: 'Per 1,000 km', w: '11%', r: true }, { h: 'Rating', w: '11%' },
      ], groups.map((g) => {
        const r = rating(g.actionRate);
        return [
          { html: esc(g.group), cls: 'b' },
          g.coverage ? `${num(g.coverage.reporting)} of ${num(g.coverage.active)}` : '—',
          num(g.breaches), num(g.cases), num(g.acted), percent(g.actionRate), num(g.overdue),
          g.ratePer1000 == null ? '—' : g.ratePer1000.toFixed(2),
          r ? `<span class="cd-rate is-${r.tone}">${r.label}</span>` : '—',
        ];
      })));
  }

  const types = data.breachesByType ?? [];
  const actions = data.actionsByType ?? [];
  flow.push('<h2>Breach patterns</h2>', `<div class="cd-two">
    <div class="cd-card"><h3>Breaches by type</h3>${types.length
    ? `<ul class="cd-bars">${barShares(types).map((t) => `<li><b>${esc(t.type)}</b><i><u style="width:${t.share}%"></u></i><span>${num(t.count)}</span></li>`).join('')}</ul>`
    : '<p class="none">Nothing detected in this period.</p>'}</div>
    <div class="cd-card"><h3>Action taken, by type</h3><p class="cd-note">${num(actions.reduce((s, a) => s + a.count, 0))} actions closed this period</p>${actions.length
    ? smallTable([{ h: 'Action' }, { h: 'Count', r: true }], actions.map((a) => [esc(a.action), num(a.count)]))
    : '<p class="none">No case in this period has been closed with an action recorded.</p>'}</div>
  </div>`);

  flow.push('<h2>Effect of action taken</h2>');
  const words = reoffenceWords(effect, meta);
  if (words) flow.push(`<div class="cd-callout"><strong>${esc(percent(effect.rate))}</strong><span>${esc(words)}</span></div>`);
  flow.push(`<div class="cd-two">
    <div class="cd-card"><h3>Re-offence by action taken</h3>${effect?.byAction?.length
    ? smallTable([{ h: 'Action' }, { h: 'Drivers', r: true }, { h: 'Re-offended', r: true }],
      effect.byAction.map((r) => [esc(r.action), num(r.drivers), percent(r.rate)]))
    : '<p class="none">No driver was subject to action in the cohort window.</p>'}</div>
    <div class="cd-card"><h3>Actioned against not actioned</h3><p class="cd-note">Re-offence rate across all tracked drivers</p>${smallTable(
    [{ h: 'Drivers' }, { h: 'Count', r: true }, { h: 'Re-offended', r: true }],
    [['Drivers actioned', num(effect?.cohort), percent(effect?.rate)],
      ['Drivers not actioned', num(effect?.control?.drivers), percent(effect?.control?.rate)]],
  )}</div>
  </div>`);

  if (effect?.drivers?.length) {
    flow.push('<h3>Driver conduct following action</h3>', table([
      { h: 'Driver', w: '30%' }, { h: 'Fleet group', w: '17%' }, { h: 'Action taken', w: '20%' }, { h: 'Date', w: '12%' },
      { h: 'Cases after action', w: '11%', r: true }, { h: 'Days to first', w: '10%', r: true },
    ], effect.drivers.map((r) => [who(r.driver), esc(r.group ?? '—'), esc(r.action), esc(longDate(r.actedAt)), pill(r.since), r.daysTo == null ? '—' : num(r.daysTo)])));
  }
  if (effect?.repeatedlyActioned?.length) {
    flow.push('<h3>Drivers actioned more than three times</h3>', table([
      { h: 'Driver', w: '30%' }, { h: 'Fleet group', w: '17%' }, { h: 'Actions', w: '9%', r: true }, { h: 'Measures used', w: '44%' },
    ], effect.repeatedlyActioned.map((r) => [who(r.driver), esc(r.group ?? '—'), { html: num(r.actions), cls: 'b' }, { html: esc(r.measures.join(', ')), cls: 'wrap' }])));
  }

  flow.push('<h2>Repeat offenders in the last 30 days</h2>');
  flow.push(data.repeatOffenders?.length
    ? table([
      { h: 'Driver', w: '27%' }, { h: 'Fleet group', w: '15%' }, { h: 'Cases', w: '7%', r: true }, { h: 'Still open', w: '9%', r: true },
      { h: 'Action taken', w: '10%', r: true }, { h: 'Closed, no action', w: '12%', r: true }, { h: 'Measures used', w: '20%' },
    ], data.repeatOffenders.map((r) => [who(r.driver), esc(r.group ?? '—'), { html: num(r.cases), cls: 'b' }, pill(r.open),
      num(r.acted), num(r.dismissed), { html: esc(r.measures.length ? r.measures.join(', ') : 'None'), cls: r.measures.length ? 'wrap' : 'wrap m' }]))
    : '<p class="none">No driver reached three cases in the last 30 days.</p>');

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
    ],
    flow,
    footNote: `Driver Conduct report dashboard, ${company}. Contains staff names: not for distribution beyond the intended recipients.`,
    logos,
    landscape: true,
  }).replace('</style>', `${css}</style>`);

  const day = (iso) => String(iso ?? '').slice(0, 10);
  return { html, reportNo, filename: `driver-conduct-${company.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}-${day(meta.from)}-to-${day(meta.to)}.pdf` };
}
