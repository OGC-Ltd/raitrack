/**
 * The Operations performance report's planned and actual output, at the end of Section 4 (user, 1 Jan 2027: laid out as
 * the daily Planned vs actual PDFs, in this report's theme). Figures from opsOutput outputFigures; printed only for a
 * month with an output log.
 */

import { card, esc, pct, legend, runPct, runBand, runKey, table, drange, dm, andList, toFixedEven, FAV, GOLD, ADV, CORAL } from './opsReportParts';

const MEASURE = { trips: 'Trips', ha: 'Hectares', kWh: 'Energy', m: 'Metres', 'm³': 'Cubic metres', 'm²': 'Square metres', t: 'Tonnes', km: 'Kilometres', L: 'Litres', h: 'Hours', pcs: 'Pieces' };
const CARD = { trips: 'Trips delivered', ha: 'Hectares covered', kWh: 'Energy generated' };
/** The bands on the navy cards, lighter than on white. */
const ON_NAVY = { fav: '#6fbf8b', att: GOLD, adv: CORAL };
/** Side by side in landscape, a column holds this many rows; more, and the table runs over the pages. */
const SIDE_ROWS = 17;
const NIL_MAX = 24;

/** A quantity: whole from 1,000, one decimal under it, none where it is whole. */
export const qty = (x) => {
  const s = toFixedEven(x, Math.abs(x) >= 1000 ? 0 : 1).replace(/\.0$/, '');
  const [int, frac] = s.split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${frac ? `.${frac}` : ''}`;
};
const shiftsOf = (n, all) => `${n} of ${all} shift${all === 1 ? '' : 's'}`;
const measure = (u) => MEASURE[u] ?? String(u ?? 'Other');

/** The days reviewed, runs joined: "15 and 20–31 Dec". */
export function dayWords(days) {
  const runs = [];
  for (const d of days) {
    const last = runs[runs.length - 1];
    if (last && Date.parse(`${d}T00:00:00Z`) - Date.parse(`${last[1]}T00:00:00Z`) === 86_400_000) last[1] = d;
    else runs.push([d, d]);
  }
  return andList(runs.map(([a, b], i) => {
    const t = a === b ? dm(a) : drange(a, b);
    // the month is said once, at the end
    return i < runs.length - 1 && a.slice(0, 7) === days[days.length - 1].slice(0, 7) ? t.replace(/ \D+$/, '') : t;
  }));
}

/** The executive summary's line. */
export const outputWords = (o) => `<b>${pct(o.met / o.shifts)} of the shifts reviewed for output met their plan.</b> `
  + `Output was reviewed for ${o.shifts} shifts: ${o.met} met plan, ${o.short} fell short and ${o.none} recorded no output.`;

const bar = (share) => `<div class="obar"><div style="width:${(Math.min(share, 1) * 100).toFixed(1)}%;background:${runBand(share)[1]}"></div></div>`;
const mini = (share, colour) => `<div class="card-mini"><div style="width:${(Math.min(share, 1) * 100).toFixed(1)}%;background:${colour}"></div></div>`;
const nw = (s) => `<span class="nw">${s}</span>`;
const HEAD = (first) => [first, 'Output against plan', 'Actual / plan', 'Achieved', 'On target'];
const LOOK = { align: ['l', 'l', 'r', 'r', 'r'], widths: ['20%', '24%', '24%', '12%', '20%'] };
const row = (name, x) => [`<b class="nw">${esc(name)}</b>`, bar(x.share), nw(`${qty(x.actual)} / ${qty(x.planned)} ${esc(x.unit)}`), runPct(x.share), nw(shiftsOf(x.met, x.shifts))];

/** Lays the two pages' blocks. */
export function outputBlocks(o, { blk, tblk, intro, landscape }) {
  const key = legend(runKey('Achieved', null));
  intro('s4', null, 'Planned and actual output',
    `Output was reviewed for ${o.shifts} of the ${o.approved.toLocaleString('en-GB')} approved shifts (${pct(o.shifts / o.approved)}) on ${dayWords(o.days)}. ${o.met} met plan, ${o.short} fell short and ${o.none} recorded no output.`, true);

  const count = (label, n, colour) => card(label, `${n} <small>of ${o.shifts}</small>`, `${mini(n / o.shifts, colour)}${pct(n / o.shifts)} of shifts reviewed`);
  const cards = [count('Shifts on target', o.met, ON_NAVY.fav), count('Shifts that fell short', o.short, ON_NAVY.att), count('Shifts with no output', o.none, ON_NAVY.adv),
    ...o.measures.filter((m) => CARD[m.unit]).map((m) => card(CARD[m.unit], `${qty(m.actual)} <small>of ${qty(m.planned)}${m.unit === 'trips' ? '' : ` ${m.unit}`}</small>`,
      `${mini(m.share, ON_NAVY[runBand(m.share)[0]])}${pct(m.share)} of plan`))];
  blk('s4', `<div class="cards out${landscape ? ' six' : ''}" style="--n:${landscape ? cards.length : 3}">${cards.join('')}</div>`);

  const seg = (n, all, fill, ink) => (n ? `<div style="width:${((n / all) * 100).toFixed(2)}%;background:${fill};color:${ink}">${n}</div>` : '');
  const measureRows = o.measures.map((m) => row(measure(m.unit), m));
  const deptHead = ['Department', 'Shifts', 'Reviewed', 'On target'];
  const deptRows = o.depts.map((d) => [`<b>${esc(d.name)}</b>`, `<div class="oseg">${seg(d.met, d.shifts, FAV, '#fff')}${seg(d.short, d.shifts, GOLD, '#111')}${seg(d.none, d.shifts, ADV, '#fff')}</div>`,
    String(d.shifts), `<b>${pct(d.met / d.shifts)}</b>`]);
  const deptLook = { align: ['l', 'l', 'r', 'r'], widths: ['20%', '52%', '14%', '14%'] };
  const measurePre = `<h2>Output by measure</h2>${key}`;
  const deptPre = `<h2>Results by department</h2>${legend([['On target', FAV], ['Fell short', GOLD], ['No output', ADV]])}`;
  if (landscape) {
    blk('s4', `<div class="cols"><div>${measurePre}${table(HEAD('Measure'), measureRows, LOOK)}</div><div>${deptPre}${table(deptHead, deptRows, deptLook)}</div></div>`);
  } else {
    tblk('s4', 'Output by measure', measurePre, HEAD('Measure'), measureRows, LOOK);
    tblk('s4', 'Results by department', deptPre, deptHead, deptRows, deptLook);
  }

  if (o.machines.length) {
    const groups = o.measures.map((m) => m.unit).map((u) => {
      const xs = o.machines.filter((x) => x.unit === u);
      return xs.length ? [{ group: `${measure(u)} (${xs.length} unit${xs.length === 1 ? '' : 's'})` }, ...xs.map((x) => row(x.machine, x))] : [];
    }).filter((g) => g.length);
    const pre = `<h2>Output by unit</h2><div class="sub">The ${o.machines.length} unit${o.machines.length === 1 ? '' : 's'} with four or more shifts reviewed, highest achievement first in each group.</div>${key}`;
    // the largest group on the left, the others on the right
    const [left, ...rest] = [...groups].sort((a, b) => b.length - a.length);
    const right = rest.flat();
    if (landscape && right.length && left.length <= SIDE_ROWS && right.length <= SIDE_ROWS) {
      blk('s4', `${pre}<div class="cols"><div>${table(HEAD('Unit'), left, LOOK)}</div><div>${table(HEAD('Unit'), right, LOOK)}</div></div>`);
    } else tblk('s4', 'Output by unit', pre, HEAD('Unit'), groups.flat(), LOOK);
  }

  const nil = o.nil.slice(0, NIL_MAX);
  if (nil.length) {
    blk('s4', `<h2>Units with no output on two or more shifts</h2><div class="nil" style="--n:${landscape ? 4 : 3}">${nil.map((x) => `<div><b>${esc(x.machine)}</b><span>${shiftsOf(x.none, x.shifts)}</span></div>`).join('')}</div>`
      + (o.nil.length > nil.length ? `<div class="note">${o.nil.length - nil.length} more units had no output on two or more shifts.</div>` : ''));
  }
  const WHY = { 'no-plan': 'no matching plan', twice: 'entered twice', unit: 'a different unit from the plan', high: 'a figure to be confirmed' };
  const whys = Object.keys(WHY).filter((w) => o.held.some((x) => x.why === w)).map((w) => WHY[w]);
  const list = whys.length > 1 ? `${whys.slice(0, -1).join(', ')} or ${whys[whys.length - 1]}` : whys[0];
  blk('s4', `<div class="note">Plan is from the approved work plans. Actual is from the daily output log.${o.held.length
    ? ` ${o.held.length} log entr${o.held.length === 1 ? 'y is' : 'ies are'} not counted: ${list}.` : ''}</div>`);
}
