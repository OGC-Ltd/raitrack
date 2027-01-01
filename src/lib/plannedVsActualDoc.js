/**
 * The Planned vs actual work report, laid out as the daily PDFs Offgrid sends (user, 1 Jan 2027: "the exact format";
 * Planned_vs_Actual_30_Dec_2026.pdf). Figures from dailyOutput plannedVsActual. Returns an HTML string whose pages are as
 * long as what they hold (api/letterheadPdf makeFittedPdf).
 */

import { esc } from './letterhead';

const NAVY = '#1c2340'; const GREEN = '#1f8a68'; const AMBER = '#d88a1c'; const RED = '#b3261e';
const WORD = { trips: 'Trips', ha: 'Hectares', kWh: 'Kilowatt-hours', m: 'Metres', 'm³': 'Cubic metres', 'm²': 'Square metres', t: 'Tonnes', km: 'Kilometres', L: 'Litres', h: 'Hours', pcs: 'Pieces' };
const CARD = { trips: 'Trips delivered', ha: 'Hectares covered', kWh: 'Energy generated', m: 'Metres done', 'm³': 'Cubic metres moved', 'm²': 'Square metres done', t: 'Tonnes moved', km: 'Kilometres covered', L: 'Litres delivered', h: 'Hours worked', pcs: 'Pieces done' };
/** Rows of a table the first page holds under the cards, and the pages after it. */
const FIRST_ROWS = 34;
const NEXT_ROWS = 48;
/** A little over the first page's rows stays on it: a page is as long as what it holds. */
const ONE_PAGE_ROWS = 46;
const CARD_MEASURES = 3;

const n2 = (x) => x.toLocaleString('en-GB', { maximumFractionDigits: 2 });
const n0 = (x) => Math.round(x).toLocaleString('en-GB');
const f2 = (x) => x.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct1 = (x) => `${(Math.round(x * 1000 + 1e-6) / 10).toFixed(1)}%`;
const pct0 = (x) => `${Math.round(x * 100)}%`;
const s = (n, one) => (n === 1 ? one : `${one}s`);
const unitWord = (u, n) => (u === 'trips' && n === 1 ? 'trip' : u ?? '');
const amount = (x, u) => `${n2(x)} ${unitWord(u, x)}`.trim();
const hm = (h) => { if (h == null) return '—'; const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
const hWhole = (h) => (Math.abs(h - Math.round(h)) < 0.01 ? `${Math.round(h)}h` : hm(h));
const eat = (iso) => new Date(Date.parse(iso) + 3 * 3_600_000).toISOString().slice(11, 16);
const date = (day, o) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o });
const LONG = { day: 'numeric', month: 'long', year: 'numeric' };
const SHORT = { day: 'numeric', month: 'short', year: 'numeric' };
const tone = (share) => (share >= 1 - 1e-9 ? GREEN : share >= 0.6 ? AMBER : RED);
const bar = (share, colour, cls = '') => `<div class="bar ${cls}"><i style="width:${(Math.max(0, Math.min(share, 1)) * 100).toFixed(1)}%;background:${colour}"></i></div>`;
const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] ?? '');
const gap = (r) => { const d = r.actual - r.planned; return Math.abs(d) < 0.005 ? 'On target' : `${d < 0 ? '−' : '+'}${amount(Math.abs(d), r.unit)}`; };

/** "Wednesday 30 December 2026", "27 to 30 December 2026", with the hours where the period is not whole days. */
export function periodWords(r) {
  const [a, b] = [r.from.slice(0, 10), r.to.slice(0, 10)];
  const whole = r.from.slice(11) === '00:00' && r.to.slice(11) === '23:59';
  if (a === b) return `${date(a, { weekday: 'long' })} ${date(a, LONG)}${whole ? '' : `, shifts starting ${r.from.slice(11)} to ${r.to.slice(11)}`}`;
  if (!whole) return `${date(a, LONG)} ${r.from.slice(11)} to ${date(b, LONG)} ${r.to.slice(11)}`;
  const start = a.slice(0, 7) === b.slice(0, 7) ? { day: 'numeric' } : a.slice(0, 4) === b.slice(0, 4) ? { day: 'numeric', month: 'long' } : LONG;
  return `${date(a, start)} to ${date(b, LONG)}`;
}
export const reportFileName = (r) => {
  const d = (day) => date(day, { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '_');
  const [a, b] = [r.from.slice(0, 10), r.to.slice(0, 10)];
  return `Planned_vs_Actual_${a === b ? d(a) : `${d(a)}_to_${d(b)}`}.pdf`;
};

const SAID = {
  trips: (m) => `trip units made ${n2(m.actual)} of ${n2(m.planned)} trips`, ha: (m) => `hectare units covered ${n2(m.actual)} of ${n2(m.planned)} ha`,
  kWh: (m) => `generators produced ${n2(m.actual)} of ${n2(m.planned)} kWh`,
};
function fuelSaid(t) {
  if (!t) return '';
  if (!t.tank) return `Estimated fuel use was ${n0(t.used)} L for ${t.units} ${s(t.units, 'unit')}.`;
  const of = `${n0(t.tank.used)} of ${n0(t.tank.available)} L available (${pct1(t.tank.share)})`;
  return t.tank.units === t.units ? `Estimated fuel use was ${of}.` : `Estimated fuel use was ${n0(t.used)} L for ${t.units} units. The ${t.tank.units} with a usable tank reading used ${of}.`;
}
function summary(r) {
  const when = r.oneDay ? `On ${date(r.from.slice(0, 10), { weekday: 'long' })}` : `From ${periodWords(r)}`;
  const said = list(r.measures.map((m) => `${(SAID[m.unit] ?? ((x) => `units measured in ${(WORD[x.unit] ?? x.unit ?? 'other').toLowerCase()} did ${n2(x.actual)} of ${amount(x.planned, x.unit)}`))(m)} (${pct1(m.share)})`));
  const last = [
    r.missed.length ? `The units that did not work account for a further ${list(r.missed.map((m) => amount(m.planned, m.unit)))}.` : '',
    fuelSaid(r.fuelTotal),
  ].filter(Boolean).join(' ');
  return `<p>${when}, ${r.reviewed} of ${r.onPlan} planned units${r.selection ? ' in this selection' : ''} were analysed: ${r.worked} worked and ${r.idle.length} did not work.</p>`
    + (r.worked ? `<p><b class="red">${r.met} of the ${r.worked} units that worked met plan.</b> ${said.replace(/^./, (c) => c.toUpperCase())}.</p>` : '') + (last ? `<p>${last}</p>` : '');
}

function cards(r) {
  const card = (label, big, of, sub, share, colour, bad = false) => `<div class="card${bad ? ' bad' : ''}"><span>${label}</span><div class="big"><b>${big}</b> ${of}</div><em>${sub}</em>${bar(share, colour, 'wide')}</div>`;
  const out = [
    card('Units that worked', r.worked, `of ${r.units}`, `${pct0(r.worked / r.units)} of units analysed`, r.worked / r.units, NAVY),
    card('Units that did not work', r.idle.length, `of ${r.units}`, `${pct0(r.idle.length / r.units)} of units analysed`, r.idle.length / r.units, RED, r.idle.length > 0),
  ];
  if (r.worked) out.push(card('Units on or above target', r.met, `of ${r.worked}`, r.worked - r.met ? `${r.worked - r.met} ${s(r.worked - r.met, 'unit')} fell short` : 'None fell short', r.met / r.worked, r.met === r.worked ? GREEN : AMBER));
  for (const m of r.measures.slice(0, CARD_MEASURES)) {
    out.push(card(CARD[m.unit] ?? esc(m.unit ?? 'Output'), n2(m.actual), `of ${n2(m.planned)}${m.unit === 'trips' ? '' : ` ${esc(m.unit ?? '')}`}`, `${pct1(m.share)} of plan, ${m.units.length} ${s(m.units.length, 'unit')}`, m.share, tone(m.share)));
  }
  const t = r.fuelTotal?.tank;
  if (t) out.push(card('Fuel used vs available', n0(t.used), `of ${n0(t.available)} L`, `${pct1(t.share)} of tank plus added, ${t.units} ${s(t.units, 'unit')}`, t.share, NAVY));
  return `<div class="cards" style="grid-template-columns:repeat(${out.length},1fr)">${out.join('')}</div>`;
}

const outRow = (r, oneDay) => {
  const c = tone(r.share);
  const engine = r.again ? '—' : `${r.hours == null ? 'N/A' : hm(r.hours)} of ${hWhole(r.shiftHours)}`;
  const times = r.engineFrom ? `${eat(r.engineFrom)}–${eat(r.engineTo)}` : oneDay && r.shifts === 1 ? '—' : hm(r.span);
  return `<tr><td><b>${esc(r.name)}</b></td><td>${bar(r.share, c)}</td><td>${n2(r.actual)} / ${amount(r.planned, r.unit)}</td><td class="r" style="color:${c}">${gap(r)}</td><td class="r" style="color:${c}">${pct1(r.share)}</td>`
    + `<td>${engine}</td><td>${times}</td><td>${hm(r.engineOff)}</td><td>${hm(r.short)}</td></tr>`;
};
const BAND = { Within: 'ok', Low: 'b1', High: 'b1', 'Very low': 'b2', 'Very high': 'b2', 'Extremely low': 'b3', 'Extremely high': 'b3' };
const litres = (x) => (x == null ? '—' : typeof x === 'string' ? x : n2(x));
const fuelRow = (f) => (f.read
  ? `<tr><td><b>${esc(f.name)}</b></td><td>${litres(f.planned)}</td><td>${litres(f.tank)}</td><td>${n2(f.added)}</td><td>${f2(f.used)}</td><td>${f.left == null ? '—' : f2(f.left)}</td><td>${f.share == null ? '—' : pct1(f.share)}</td>`
    + `<td class="${BAND[f.band] ?? 'nb'}">${f.average == null ? '—' : `${f2(f.average)} L/hr${f.band ? ` · ${f.band}` : ''}`}</td></tr>`
  : `<tr><td><b>${esc(f.name)}</b></td><td>${litres(f.planned)}</td><td>${litres(f.tank)}</td><td>${n2(f.added)}</td><td>—</td><td>—</td><td>—</td><td class="nb">${f.why}</td></tr>`);
const fuelTotals = (t) => {
  const row = (name, x, share) => `<tr class="t"><td>${name}</td><td>${n2(x.planned)}</td><td>${litres(x.tank)}</td><td>${n2(x.added)}</td><td>${f2(x.used)}</td><td>${x.left == null ? '—' : f2(x.left)}</td><td>${share == null ? '—' : pct1(share)}</td><td></td></tr>`;
  if (t.tank?.units === t.units) return [row(`Total (${t.units})`, t.tank, t.tank.share)];
  return [...(t.tank ? [row(`With tank (${t.tank.units})`, t.tank, t.tank.share)] : []), row(`Total (${t.units})`, { ...t, tank: null }, null)];
};

const OUT_HEAD = ['Unit', 'Output vs plan', 'Actual / plan', 'Gap', 'Achieved', 'Engine on of shift', 'Start to stop', 'Engine off*', 'Short of shift'];
const FUEL_HEAD = ['Unit', 'Planned (L)', 'Tank (L)', 'Added (L)', 'Used (L)', 'Left (L)', 'Used %', 'Average L/hr and range'];
const tableOf = (head, rows, cls, right = []) => `<table class="${cls}"><thead><tr>${head.map((h, i) => `<th${right.includes(i) ? ' class="r"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;

/** A table's rows dealt over the pages; a group's heading is never the last row of a page. */
function deal(rows) {
  if (rows.length <= ONE_PAGE_ROWS) return rows.length ? [rows.map((x) => x.html)] : [];
  const out = []; let at = 0;
  while (at < rows.length) {
    let n = out.length ? NEXT_ROWS : FIRST_ROWS;
    if (at + n < rows.length && rows[at + n - 1].head) n -= 1;
    out.push(rows.slice(at, at + n).map((x) => x.html));
    at += n;
  }
  return out;
}

const CSS = `*{box-sizing:border-box;margin:0;padding:0}html,body{background:#fff}body{font-family:Arial,"Liberation Sans",Helvetica,sans-serif;color:${NAVY};font-size:10.2px;line-height:1.35}
.page{width:1241px;background:#fff;padding-bottom:26px}.band{height:63px;background:#1b1b1b;display:flex;align-items:center;justify-content:flex-end;padding:0 43px}.band img{height:37px}
.in{padding:0 38px}.head{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid ${NAVY};padding:9px 0 6px}.head h1{font-size:23.5px;line-height:1.2;font-weight:700}.head span{font-size:10.7px}
.facts{display:grid;grid-template-columns:1fr 1fr;padding:2px 0 7px;line-height:1.42}h2{font-size:13.4px;font-weight:700;margin:0 0 7px}.sum{background:#eceff5;border-left:4px solid ${NAVY};padding:8px 18px;margin-bottom:9px}.sum p{padding:2px 0}.red{color:${RED}}
.cards{display:grid;gap:9px;margin-bottom:11px}.card{border:1px solid #dcdee5;padding:7px 10px 6px}.card.bad{background:#fdeaea;border-color:#dc8580}.card span{display:block;font-size:10px}.card .big{font-size:10.5px;white-space:nowrap}.card .big b{font-size:23px;line-height:1.1}.card.bad .big b{color:${RED}}.card em{display:block;font-style:normal;color:#555}
.bar{width:48px;height:6px;background:#e3e4ea}.bar i{display:block;height:6px}.bar.wide{width:100%;margin-top:5px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:17px;align-items:start}.box{border:1px solid #dcdee5;padding:9px 10px 8px}.box.bad{border-color:#dc8580;margin-top:12px}.box.bad h2{color:${RED}}
table{width:100%;border-collapse:collapse;font-size:9.5px}th{background:#eceff5;text-align:left;font-weight:700;height:20px;padding:0 3px;white-space:nowrap}td{height:20px;padding:0 3px;border-bottom:1px solid #e3e4ea;white-space:nowrap}.r{text-align:right}.fuel th,.fuel td,.idle th,.idle td{font-size:9.9px}.fuel td:last-child{padding-left:5px}
tr.g td{background:${NAVY};color:#fff;font-weight:700}tr.t td{font-weight:700}.ok{background:#dbefe2}.b1{background:#dae6f8}.b2{background:#9dbfec}.b3{background:#244f8c;color:#fff}.nb{background:#eef0f4;color:#555}
.note{font-style:italic;color:#666;font-size:10.1px;padding-top:6px;line-height:1.5}.foot{font-style:italic;color:#666;padding-top:6px}`;

/** @param {ReturnType<import('./dailyOutput').plannedVsActual>} r  @param {{ ogc: string }} logos */
export function plannedVsActualHtml(r, logos) {
  const outRows = r.measures.flatMap((m) => [
    { head: true, html: `<tr class="g"><td colspan="9">${esc((WORD[m.unit] ?? m.unit ?? 'Other').toUpperCase())} (${m.units.length} ${s(m.units.length, 'unit')})</td></tr>` },
    ...m.rows.map((x) => ({ html: outRow(x, r.oneDay) }))]);
  const t = r.fuelTotal;
  const fuelRows = [...r.fuel.map((f) => ({ html: fuelRow(f) })),
    ...(t ? fuelTotals(t).map((html) => ({ html })) : [])];
  const again = r.measures.some((m) => m.rows.some((x) => x.again));
  const outNote = ['Engine on = recorded engine hours, shown against the scheduled shift length.', '* Engine off = recorded start to stop, less engine on time. — means it cannot be measured.', 'Short of shift = scheduled shift length, less recorded start to stop. Start and stop are read within the shift.',
    ...(r.oneDay ? [] : ['Each unit’s shifts in the period are added together.']),
    ...(again ? ['A shift planned over the same hours as the unit’s other shift has its engine time shown once.'] : []),
    ...(r.over.length ? [`${esc(list(r.over))}: engine hours are above the scheduled shift and need confirmation.`] : []),
    ...(r.held.length ? [`${r.held.length} ${r.held.length === 1 ? 'entry is' : 'entries are'} not included: no matching plan, entered twice, or a figure to be confirmed.`] : [])];
  const unread = r.fuel.filter((f) => !f.read).length;
  const above = known(r).filter((f) => f.above).map((f) => f.name);
  const part = known(r).filter((f) => f.missing).map((f) => f.name);
  const fuelNote = ['Average L/hr = estimated fuel ÷ hours from start to stop. Bands against the unit burn rate: Within ±2 · Low/High 2–5 · Very 5–10 · Extremely over 10. Units rated per km are not banded.',
    `Fuel used = burn rate × engine time${known(r).some((f) => !f.hourly) ? ', or distance ÷ km per litre for units rated per km' : ''}. It is an estimate, not measured. Left = tank plus added, less fuel used.`,
    ...(known(r).some((f) => f.tank == null) ? ['— under Tank means there was no tank reading.'] : []),
    ...(above.length ? [`${esc(list(above))}: the estimate is above what the tank held, so Left is not shown.`] : []),
    ...(part.length ? [`${esc(list(part))}: some shifts have no usable engine hours and are not in Fuel used.`] : []),
    ...(unread ? [`${unread} ${unread === 1 ? 'unit has' : 'units have'} no fuel figure and ${unread === 1 ? 'is' : 'are'} not in the total.`] : []),
    ...(known(r).some((f) => f.shifts > 1) ? ['For a unit with several shifts, Tank is at the start of the first.'] : [])];
  const A = deal(outRows); const B = deal(fuelRows);
  const pages = Math.max(A.length, B.length);
  const box = (title, table, note) => `<div class="box"><h2>${title}</h2>${table}${note.length ? `<div class="note">${note.join('<br>')}</div>` : ''}</div>`;
  const tables = (i) => `<div class="two"><div>${A[i] ? box(`Output by measure · ${r.worked} ${s(r.worked, 'unit')} that worked`, tableOf(OUT_HEAD, A[i], 'out', [3, 4]), i === A.length - 1 ? outNote : []) : ''}</div>`
    + `<div>${B[i] ? box(`Fuel analysis · ${r.fuel.length} ${s(r.fuel.length, 'unit')} that worked`, tableOf(FUEL_HEAD, B[i], 'fuel'), i === B.length - 1 ? fuelNote : []) : ''}</div></div>`;
  const words = periodWords(r);
  const band = `<div class="band"><img src="${esc(logos.ogc)}" alt="OGC Monitoring"></div>`;
  const idleNames = list(r.idle.map((u) => u.name)).replace(/ and /, ', ');
  const first = `<div class="head"><h1>PLANNED VS ACTUAL WORK</h1><span>${r.oneDay ? 'Day report' : 'Period report'} · <b>${words}</b></span></div>
<div class="facts"><div>Reviewed: <b>${r.reviewed} units out of ${r.onPlan} units on the plan${r.selection ? ' in this selection' : ''}</b></div><div>Departments: <b>${esc(r.depts.join(', '))}</b></div>
<div>Analysed: <b>${r.units} ${s(r.units, 'unit')}</b> · Worked: <b>${r.worked} ${s(r.worked, 'unit')}</b></div><div>Did not work: <b>${esc(idleNames || 'None')}</b></div>${selected(r.selection)}</div>
<h2>Summary for directors</h2><div class="sum">${summary(r)}</div>${cards(r)}`;
  const idle = r.idle.length ? `<div class="box bad"><h2>Units that did not work (${r.idle.length})</h2>${tableOf(['Unit', 'Planned output', 'Department'], r.idle.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${amount(u.planned, u.unit)}</td><td>${esc(u.dept)}</td></tr>`), 'idle')}</div>` : '';
  const short = r.oneDay ? date(r.from.slice(0, 10), SHORT) : `${date(r.from.slice(0, 10), SHORT)} to ${date(r.to.slice(0, 10), SHORT)}`;
  const foot = `<div class="foot">Planned vs actual work, ${short}. ${r.reviewed} of ${r.onPlan} units${r.selection ? ' in this selection' : ''} analysed.</div>`;
  const body = Array.from({ length: Math.max(1, pages) }, (_, i) => `<div class="page">${band}<div class="in">${i === 0 ? first : `<div class="head" style="margin-bottom:10px"><b>PLANNED VS ACTUAL WORK</b><span>${words} · page ${i + 1} of ${pages}</span></div>`}${pages ? tables(i) : ''}${i >= pages - 1 ? idle + foot : ''}</div></div>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Planned vs actual work</title><style>${CSS}</style></head><body>${body}</body></html>`;
}
/** What a limited report covers and what it leaves out. */
function selected(x) {
  if (!x) return '';
  const left = [...x.left.map((g) => `${g.name}: ${g.units} ${s(g.units, 'unit')}`), ...(x.department == null ? [] : ['Other departments'])];
  return `<div>Included: <b>${esc([...x.included, ...(x.department == null ? [] : [`${x.department} only`])].join(' · '))}</b></div><div>Left out: <b>${esc(left.join(' · '))}</b></div>`;
}
function known(r) { return r.fuel.filter((f) => f.read); }
