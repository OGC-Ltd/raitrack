/**
 * The Operations performance report as a document (Reports › Operations performance, Mufindi): A4
 * portrait (or landscape) pages of HTML with plain SVG charts, from lib/opsReport's figures. It was built outside
 * the app for November 2026 first and approved (operator, 2 Dec 2026: "we can proceed to build").
 * The screen shows it in a frame and the PDF is drawn from the same HTML (api/letterheadPdf), so the
 * preview and the download cannot differ.
 *
 * The report is a list of blocks: a section's opening, a heading with its chart or table, a
 * finding. Once the fonts are in, the document's own script (packOps) measures every block and
 * lays them onto pages: every way of filling each page is tried and the least badness wins (a
 * page's empty space squared, a cost per page and per table carried over, a credit when a section
 * opens at the top of a page). A long table may run on under "… continued" with its header
 * repeated; Section 1 and the Appendix start new pages; a section's opening stays with what follows.
 * The cover has its own layout.
 *
 * The sentences are written by rules from the figures: one that would not be true for the month is
 * left out rather than printed. Pure: figures in, HTML out.
 */

import { reportNumber } from './reportLetterhead';
import { isTestAccount, unitRef, deptName, IDLE_ENGINE_H } from './opsReport';
import { workPlanMap, ISSUED } from './opsReportMap';
import { outputBlocks, outputWords } from './opsOutputDoc';
import {
  CSS, LANDSCAPE_CSS, FULL_W, FULL_W_LANDSCAPE, esc, textWidth, n0, n1, pct, kL, dm, drange, andList, proper, card, barCard, splitCard, compareCard, s1ChartW, table, fitWidths, legend, toFixedEven, footed, pctNum,
  groupedHbars, hbars, dumbbell, linesChart, runPct, runBand, runKey,
  INK, NAVY, GOLD, STEEL, TINT, LIGHT, SLATE, CORAL,
} from './opsReportParts';

const SECTIONS = {
  loc: [null, 'Fuel by location'], sum: [null, 'Executive summary'], s1: [1, 'Fuel control'], s2: [2, 'Fuel points'], s3: [3, 'Fleet utilisation'],
  s4: [4, 'Work-plan delivery'], s5: [5, 'Supervision'], s6: [6, 'Driver behaviour'], s7: [7, 'Actions'], app: [null, 'Appendix'],
};

/** The map's height (px), on page 2 since 28 Dec 2026 (it was on the cover). The line of figures that was under it was taken off (user, 18 Dec 2026); the
 * same words now close the Litres issued by location chart. */
const MAP_H = 304;
/** In landscape: the map across the page body's 271 mm, as tall as page 2 leaves under the cards. */
const MAP_H_LANDSCAPE = 420;

// ── Words ───────────────────────────────────────────────────────────────────

/** The report's machine types in a sentence. */
const SINGULAR = {
  Trucks: 'truck', 'Challenger tractors': 'Challenger tractor', 'Light vehicles': 'light vehicle', 'Diesel generators': 'generator', Excavators: 'excavator',
  Bulldozers: 'bulldozer', 'CASE tractors': 'CASE tractor', 'Other tractors': 'tractor', 'Wheel loaders': 'wheel loader', Graders: 'grader', 'Other equipment': 'machine',
};
const PLURAL = {
  Trucks: 'trucks', 'Challenger tractors': 'Challenger tractors', 'Light vehicles': 'light vehicles', 'Diesel generators': 'generators', Excavators: 'excavators',
  Bulldozers: 'bulldozers', 'CASE tractors': 'CASE tractors', 'Other tractors': 'other tractors', 'Wheel loaders': 'wheel loaders', Graders: 'graders', 'Other equipment': 'other equipment',
};
const singular = (g) => SINGULAR[g] ?? String(g).toLowerCase();
const plural = (g) => PLURAL[g] ?? String(g).toLowerCase();
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** A machine type as the kind of machine a supervisor runs: the tractor types read as one, other equipment as none. */
const kindOf = (g) => (/tractors$/i.test(g) ? 'tractors' : g === 'Other equipment' ? null : plural(g));

/**
 * What supervisors' field records show (user, 3 Dec 2026, on November's "7 field sightings"): the sightings, when,
 * by how many people and where, and how many put the machine outside its planned area; else whether any record
 * exists at all. The audits and checks entered as "Test Data" are Section 4's.
 */
function fieldWords(field) {
  const close = 'so supervisors’ inspections and close-outs cannot be scored.';
  const rows = field?.sightingRows;
  if (!Array.isArray(rows)) return `No inspection, verification or action record exists for supervisors yet${field?.sightings != null ? ` (there were ${field.sightings} field sightings in the month)` : ''}, ${close}`;
  const real = (n, t) => Math.max((n ?? 0) - (t ?? 0), 0);
  const audits = real(field.audits, field.auditsTest);
  const checks = real(field.checks, field.checksTest);
  const n = rows.length;
  if (!n && !audits && !checks) return `No inspection, sighting or close-out record exists for supervisors yet, ${close}`;
  if (audits || checks) {
    const kinds = [audits && `${n0(audits)} field audit${s_(audits)}`, checks && `${n0(checks)} field check${s_(checks)}`, n && `${n0(n)} sighting${s_(n)}`].filter(Boolean);
    return `Supervisors recorded ${andList(kinds)} this month; the scorecard does not score them yet.`;
  }
  const days = [...new Set(rows.map((r) => String(r.seenAt).slice(0, 10)))].sort();
  const times = rows.map((r) => String(r.seenAt).slice(11, 16)).sort();
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const when = days.length > 1 ? `made on ${days.length} days between ${dm(days[0])} and ${dm(days.at(-1))}`
    : n === 1 ? `made on ${dm(days[0])} at ${times[0]}`
      : `all made on ${dm(days[0])}${mins(times.at(-1)) - mins(times[0]) <= 180 ? ` between ${times[0]} and ${times.at(-1)}` : ''}`;
  const people = new Set(rows.map((r) => String(r.supervisor ?? '').trim().toLowerCase()).filter(Boolean)).size;
  const depts = [...new Set(rows.map((r) => deptName(String(r.department ?? '').trim().toUpperCase())))];
  const out = rows.filter((r) => r.inside === false);
  const far = out.map((r) => r.metresOutside).filter((m) => m != null).sort((a, b) => a - b);
  const mid = far.length ? (far.length % 2 ? far[(far.length - 1) / 2] : (far[far.length / 2 - 1] + far[far.length / 2]) / 2) : null;
  const dist = mid == null ? '' : mid >= 1000 ? ` about ${toFixedEven(mid / 1000, 1)} km` : ` about ${n0(mid)} m`;
  const tests = (field.auditsTest ?? 0) + (field.checksTest ?? 0);
  return `${tests ? 'Apart from test entries, supervisors’' : 'Supervisors’'} only field record${n === 1 ? ' is' : 's are'} ${n0(n)} sighting${s_(n)}, ${when}`
    + `${people ? ` by ${people === 1 ? 'one person' : `${n0(people)} people`}` : ''}${depts.length <= 3 ? ` in ${andList(depts.map(esc))}` : ''}`
    + `${out.length ? `; ${out.length === n ? (n === 1 ? 'it puts' : 'all put') : `${n0(out.length)} of them put`} the machine${dist} outside its planned area` : ''}`
    + '. With no inspection or close-out record, supervisors’ field work cannot be scored yet.';
}
const s_ = (n) => (n === 1 ? '' : 's');
const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const count = (n) => NUMBER_WORDS[n] ?? String(n);
/** A loss as a share of standard in words: 36% is "a third". */
function lossWords(x) {
  if (Math.abs(x - 1 / 3) <= 0.04) return 'a third';
  if (Math.abs(x - 0.25) <= 0.03) return 'a quarter';
  if (Math.abs(x - 0.5) <= 0.05) return 'half';
  return pct(x);
}
/** The kinds of machine on the plans, as the template's scope line names them: heavy machinery, trucks & plant, light vehicles. */
const HEAVY = new Set(['CASE tractors', 'Challenger tractors', 'Other tractors', 'Excavators', 'Bulldozers', 'Wheel loaders', 'Graders']);
function assetKinds(groups) {
  const on = new Set(groups.filter((g) => g.machinesPlanned > 0).map((g) => g.group));
  const trucks = on.has('Trucks');
  const plant = on.has('Diesel generators');
  return [
    [...on].some((g) => HEAVY.has(g)) ? 'heavy machinery' : null,
    trucks && plant ? 'trucks & plant' : trucks ? 'trucks' : plant ? 'plant' : null,
    on.has('Light vehicles') ? 'light vehicles' : null,
    on.has('Other equipment') ? 'other equipment' : null,
  ].filter(Boolean);
}
/** A test or development account named in a table. */
const accountTag = (name) => (isTestAccount(name) ? ` <span class="tag">${/^dev/i.test(String(name).trim()) ? 'DEV' : 'TEST'} ACCOUNT</span>` : '');
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Within this share of its register rate a machine's L/h reads as normal. */
const NORMAL_BAND = 0.05;
const ratioX = (r) => (r == null ? '–' : `${toFixedEven(r, 2)}×`);
// ── Blocks ──────────────────────────────────────────────────────────────────

/** W: the page body's width in CSS px, for fitted tables. */
function makeBlocks(W = FULL_W) {
  const blocks = [];
  const blk = (sec, html, { kwn = false, brk = false } = {}) => blocks.push({ sec, kind: 'html', html, kwn, brk });
  /** A block set at the foot of its page, kept on the page of the block before it. */
  const pin = (sec, html) => blocks.push({ sec, kind: 'html', html, kwn: false, brk: false, pin: true });
  /** A section's opening: kept with the block after it, optionally on a new page. */
  const intro = (sec, kick, title, lede = null, brk = false) => blk(sec,
    `${kick ? `<div class="kick">${esc(kick)}</div>` : ''}<h1>${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}`, { kwn: true, brk });
  /**
   * A block whose table may run on to the next page: there its header repeats under "<title>
   * continued". A table of 10 or more columns gets widths fitted to its contents (fitWidths), so no
   * column title wraps.
   */
  const tblk = (sec, title, pre, head, rows, { total = null, align = null, widths = null, post = '', over = null, bands = null, marks = {}, brk = false, even = false } = {}) => {
    if (!rows.length) return;
    // a heading broken by hand needs its longest line's width, not the whole of it
    const longest = (h) => String(h).split('<br>').reduce((a, b) => (b.length > a.length ? b : a));
    const w = head.length >= 10 ? fitWidths(head.map(longest), even ? rows.map((r) => r.map(longest)) : rows, even ? total?.map(longest) : total, W, even) : widths;
    blocks.push({ sec, kind: 'table', title, html: `<div class="pre">${pre}</div>${table(head, rows, { total, align, widths: w, split: true, over, bands, marks })}<div class="post">${post}</div>`, kwn: false, brk });
  };
  return { blocks, blk, pin, intro, tblk };
}

function srcHtml(b) {
  const [n, name] = SECTIONS[b.sec];
  return `<div class="src" data-sec="${b.sec}" data-kind="${b.kind}" data-kwn="${b.kwn ? 1 : 0}" data-brk="${b.brk ? 1 : 0}" data-pin="${b.pin ? 1 : 0}" data-title="${esc(b.title ?? '')}"`
    + ` data-one="${esc(n ? `Section ${n} · ${name}` : name)}" data-name="${esc(name)}">${b.html}</div>`;
}

// ── The pages ───────────────────────────────────────────────────────────────

/**
 * Lays the blocks onto A4 pages, in the document itself (the frame on screen and api/letterheadPdf's
 * off-screen frame alike; that one waits for body[data-pages]). Self-contained: it is written into
 * the page as source.
 */
export function packOps(doc) {
  const win = doc.defaultView;
  const flow = doc.getElementById('flow');
  if (!flow) return;
  const K = 96 / 25.4;              // px per mm
  const GAP = 5;                    // .blk + .blk
  const SAFETY = 2.5;               // print can wrap a line differently from screen
  const MIN_ROWS = 3;               // rows kept together at either side of a break in a table
  const MIN_ROOM = 40;              // below this, leave the space rather than start a table at the foot of a page
  const PAGE_COST = 2500;
  const SECTION_TOP = 600;          // a section opening at the top of a page
  const SECTION_END = 0.35;         // white space before a new section costs a third as much
  const run = () => {
    try {
      const tpl = doc.getElementById('tpl-page');
      const fresh = () => tpl.content.firstElementChild.cloneNode(true);
      const probe = fresh();
      flow.appendChild(probe);
      const pb = probe.querySelector('.body');
      const cs = win.getComputedStyle(pb);
      const cap = (pb.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / K - SAFETY;
      probe.remove();
      const sample = flow.querySelector('.src[data-cont]');
      const CONT_H = sample.getBoundingClientRect().height / K;
      sample.remove();
      const B = [...flow.children].filter((el) => el.classList.contains('src')).map((el) => {
        const r = el.getBoundingClientRect();
        const b = { el, sec: el.dataset.sec, kind: el.dataset.kind, kwn: el.dataset.kwn === '1', brk: el.dataset.brk === '1', pin: el.dataset.pin === '1', title: el.dataset.title, one: el.dataset.one, name: el.dataset.name, H: r.height / K };
        const t = el.querySelector('table.split');
        if (b.kind === 'table' && t) {
          const rows = [...t.tBodies[0].rows].filter((x) => !x.classList.contains('all'));
          b.top = rows.map((x) => (x.getBoundingClientRect().top - r.top) / K);
          b.bot = rows.map((x) => (x.getBoundingClientRect().bottom - r.top) / K);
          b.grp = rows.map((x) => x.classList.contains('grp'));
          b.thead = t.tHead.getBoundingClientRect().height / K;
        } else b.kind = 'html';
        return b;
      });
      const N = B.length;
      /** Height of a table block's rows s..e-1: its opening or a continuation heading above, its close after the last row. */
      const partH = (b, s, e) => {
        const n = b.top.length;
        if (s === 0 && e === n) return b.H;
        return (s === 0 ? b.top[0] : CONT_H + b.thead) + (b.bot[e - 1] - b.top[s]) + (e === n ? b.H - b.bot[n - 1] : 0.6);
      };
      // A table carried over between its groups costs little; one leaving under four rows on a side costs most
      const splitCost = (b, s, k, e) => (b.grp[k] ? 800 : 3000 + (Math.min(k - s, e - k) < 4 ? 2500 : 0));
      /** Each way to fill one page from block i, row r: [next state, height used, carry-over cost]. */
      const options = (i, r) => {
        const out = [];
        let used = 0; let j = i; let rr = r; let first = true;
        while (j < N) {
          const b = B[j];
          if (!first && b.brk) break;
          const gap = first ? 0 : GAP;
          let h;
          if (b.kind === 'table') {
            const n = b.top.length;
            for (let k = rr + MIN_ROWS; k <= n - MIN_ROWS; k++) {
              if (b.grp[k - 1]) continue;
              const hh = partH(b, rr, k);
              if (used + gap + hh <= cap && cap - used - gap >= (first ? 0 : MIN_ROOM)) out.push([[j, k], used + gap + hh, splitCost(b, rr, k, n)]);
            }
            h = partH(b, rr, n);
          } else h = b.H;
          if (used + gap + h > cap) {
            // Taller than a page and no break in it fits: it goes in as it is. Only then: in
            // December "Fuel by machine" went on to page 8 whole, 16 mm past its foot, the total
            // row under the page's footer, as the overrun cost less than carrying rows over.
            if (first && !out.length) out.push([[j + 1, 0], h, 0]);
            // A block kept with the next that cannot share its page: the page ends after it all the same, rather than
            // no layout at all (29 Dec 2026: Section 1's opening kept with a block taller than the room under it left
            // the report with the cover only)
            else if (!out.length) out.push([[j, rr], used, 0]);
            return out;
          }
          used += gap + h;
          first = false;
          // a page may end after this block, unless it opens a section or a pinned block comes next
          if (!b.kwn && !(j + 1 < N && B[j + 1].pin)) out.push([[j + 1, 0], used, 0]);
          j += 1; rr = 0;
        }
        return out;
      };
      // The best layout from each state (as line breaking does for words)
      const memo = new Map();
      const best = (i, r) => {
        if (i >= N) return [0, []];
        const key = `${i}|${r}`;
        if (memo.has(key)) return memo.get(key);
        let out = [Infinity, []];
        for (const [ns, used, sc] of options(i, r)) {
          const last = ns[0] >= N;
          const endsSection = !last && ns[1] === 0 && B[ns[0]].kwn;
          let c = PAGE_COST + (last ? 0 : (cap - used) ** 2 * (endsSection ? SECTION_END : 1)) + sc;
          if (r === 0 && B[i].kwn) c -= SECTION_TOP;
          const [rest, chain] = best(ns[0], ns[1]);
          if (c + rest < out[0]) out = [c + rest, [[[i, r], ns], ...chain]];
        }
        memo.set(key, out);
        return out;
      };
      const expand = ([i, r], [j, k]) => {
        const items = [];
        let b = i; let rr = r;
        while (b < j || (b === j && k > 0)) {
          if (b === j) { items.push([b, rr, k]); break; }
          items.push(B[b].kind === 'table' ? [b, rr, B[b].top.length] : [b, null, null]);
          b += 1; rr = 0;
        }
        return items;
      };
      const pages = best(0, 0)[1].map(([s, e]) => expand(s, e));
      const label = (items) => {
        const secs = [];
        for (const [i] of items) if (!secs.includes(B[i].sec)) secs.push(B[i].sec);
        return secs.length === 1 ? B[items[0][0]].one : secs.map((s) => B.find((b) => b.sec === s).name).join(' · ');
      };
      /** A block's content for a page: the whole block, or rows s..e-1 of its table. */
      const part = (b, s, e) => {
        if (b.kind !== 'table') return b.el;
        const node = b.el.cloneNode(true);
        const n = b.top.length;
        if (s > 0) {
          const pre = node.querySelector('.pre');
          const h2 = doc.createElement('h2');
          h2.textContent = b.title;
          const contd = doc.createElement('span');
          contd.className = 'contd';
          contd.textContent = 'continued';
          h2.appendChild(contd);
          pre.replaceChildren(h2);
        }
        const rows = [...node.querySelector('table.split').tBodies[0].rows];
        const body = rows.filter((x) => !x.classList.contains('all'));
        body.forEach((x, i) => { if (i < s || i >= e) x.remove(); });
        if (e < n) {
          rows.filter((x) => x.classList.contains('all')).forEach((x) => x.remove());
          node.querySelector('.post')?.remove();
        }
        return node;
      };
      const total = pages.length + 1;
      const coverPn = doc.querySelector('.page.cover .pn');
      if (coverPn) coverPn.textContent = `Page 1 of ${total}`;
      pages.forEach((items, k) => {
        const pg = fresh();
        pg.querySelector('.sec').textContent = label(items);
        pg.querySelector('.pn').textContent = `Page ${k + 2} of ${total}`;
        const body = pg.querySelector('.body');
        for (const [i, s, e] of items) {
          const wrap = doc.createElement('div');
          wrap.className = B[i].pin ? 'blk pin' : 'blk';
          // a pinned block sits at the foot of the page: the page's body lays out as a column
          if (B[i].pin) body.classList.add('pinned');
          const node = part(B[i], s, e);
          while (node.firstChild) wrap.appendChild(node.firstChild);
          body.appendChild(wrap);
        }
        doc.body.insertBefore(pg, flow);
      });
      flow.remove();
    } catch (err) {
      // Never a blank report: the blocks show as they are
      flow.style.position = 'static';
      doc.body.setAttribute('data-pack-error', String(err?.message ?? err));
    } finally {
      doc.body.setAttribute('data-pages', String(doc.querySelectorAll('.page').length));
    }
  };
  const go = () => win.setTimeout(run, 30);
  if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(go, go);
  else win.addEventListener('load', go);
}

// ── The report ──────────────────────────────────────────────────────────────

/**
 * @param {object} rep  lib/opsReport buildOpsReport
 * @param {object} o
 * @param {string} o.companyName
 * @param {string} o.orgCode
 * @param {{ rai: string, ogc: string }} o.logos  absolute URLs (api/letterheadPdf letterheadLogos)
 * @param {number} [o.now]
 * @param {object|null} [o.drawing]  the estate drawing (public/estate-plan.geojson), for the cover map
 * @returns {{ html: string, filename: string, reportNo: string }}
 */
export function opsReportHtml(rep, { companyName, orgCode, logos, now = Date.now(), drawing = null, landscape = false, actions = false, oldFindings = false, heldBack = false }) {
  /** The body's width in CSS px: charts and fitted tables are drawn to it, so their type stays true to size. */
  const W = landscape ? FULL_W_LANDSCAPE : FULL_W;
  // The company and its site, as the approved November report names them: "Mufindi Paper Mills Ltd · Kasulu"
  const company = String(companyName ?? orgCode ?? 'Fleet');
  const site = orgCode ? String(orgCode).charAt(0).toUpperCase() + String(orgCode).slice(1).toLowerCase() : '';
  const ORG = site && !company.toLowerCase().includes(site.toLowerCase()) ? `${company} · ${site}` : company;
  const MONTH = rep.period.label;
  const monthName = MONTH.split(' ')[0];
  // The days the report covers, first to last: "1–30 November 2026" (user, 4 Dec 2026: "1st November to 30th November")
  const dayNo = (d) => Number(String(d ?? '').slice(8, 10));
  const PERIOD = !rep.period.firstDay || !rep.period.lastDay ? MONTH
    : rep.period.firstDay === rep.period.lastDay ? `${dayNo(rep.period.firstDay)} ${MONTH}`
      : `${dayNo(rep.period.firstDay)}–${dayNo(rep.period.lastDay)} ${MONTH}`;
  const FOOT = `${ORG} · Operations Performance Report · ${MONTH}${rep.period.complete ? '' : ' (to date)'}`;
  const kasulu = String(orgCode ?? '').toUpperCase() === 'KASULU';
  const { blocks, blk, pin, intro, tblk } = makeBlocks(W);

  const { fuel, standard: std, points: pts, plans, work, breaches: br, operators: ops, groups } = rep;
  const req = fuel.requested;
  const issued = fuel.litres;
  /** A figure as the whole number the page prints. */
  const whole = (x) => Number(toFixedEven(x ?? 0, 0));
  const wholeL = (x) => Math.floor(Number(x ?? 0));
  // issued against requested on the same fills, on the whole litres printed (Section 1's opening and its table's
  // total row): only fills whose request named litres or a tank of known size (user, 18 Dec 2026)
  // The litres issued in three parts rounded together, so they add up to the litres issued: on the requests, on full
  // tanks with no tank size, and with no request
  const [onReqL, unsizedL, noReqL] = footed([req.reqIssuedL, req.fullTankL, Math.max(0, issued - req.reqIssuedL - req.fullTankL)], wholeL(issued));
  const reqRatio = whole(req.reqL) > 0 ? onReqL / whole(req.reqL) : null;
  const judgedL = std.judgedL ?? 0;
  // A machine's standard for the work it was judged on, and its × std worked from the litres printed, so the row can
  // be checked: Judged ÷ Standard (user, 3 Dec 2026: DG-21 printed the review's 4.31×, the median of its refills,
  // where its row gives 2,030 ÷ 475 = 4.27×)
  // The review names a km/L rating's basis DISTANCE (the register's KM): its standard is km ÷ km/L (user, 18 Dec 2026)
  const kmBased = (t) => /^(KM|DISTANCE)$/i.test(t?.basis ?? '');
  const stdOf = (t) => t.standardL ?? (t.rate ? (kmBased(t) ? t.work / t.rate : t.work * t.rate) : null);
  const xStdOf = (t) => {
    const s = Number(toFixedEven(stdOf(t) ?? 0, 0));
    return s > 0 ? Number(toFixedEven(t.judgedL ?? 0, 0)) / s : (t.ratio ?? null);
  };
  const excessL = std.excessL ?? 0;
  const shiftRatio = std.shiftStandardL ? std.consumedL / std.shiftStandardL : null;
  const loose = shiftRatio != null && shiftRatio < 0.85 && (std.shifts?.judged ?? 0) >= 20;
  const runShare = work.trackedH ? work.runH / work.trackedH : null;
  const st = work.states;
  const judgedShifts = st.ran + st['not-run'];
  const unmonShifts = (st.untracked ?? 0) + (st.open ?? 0) + (st.silent ?? 0);
  const untrackedShare = work.plannedH ? work.untrackedH / work.plannedH : null;
  const ontime = plans.cells ? plans.onTimeTotal / plans.cells : null;
  const qty = pts.total.qtyFlagged;
  // ties go to the higher share of its own fills
  const qtyTop = [...pts.rows].filter((r) => r.qtyFlagged > 0).sort((a, b) => b.qtyFlagged - a.qtyFlagged || b.qtyShare - a.qtyShare)[0] ?? null;
  const top = std.top[0] ?? null;
  const topHours = !kmBased(top);
  const bytype = Object.fromEntries(br.byType);
  const high = br.high;
  const approvedPlans = plans.headers.APPROVED ?? 0;
  const deptWork = work.byDept;
  const notJudged = std.notJudgedL ?? 0;
  const notJudgedShare = issued ? notJudged / issued : null;

  // Test and development accounts signing live records
  const testApprovers = Object.entries(plans.approvedBy).filter(([n]) => isTestAccount(n));
  const testGuards = pts.guards.filter((g) => isTestAccount(g.guard));
  const testClauses = [
    ...testApprovers.map(([n, c]) => `${n0(c)} of ${n0(approvedPlans)} approved plans were approved by “${esc(n)}”`),
    ...testGuards.map((g) => `“${esc(g.guard)}” witnessed ${n0(g.fills)} fills (${kL(g.litres)})`),
  ];

  // Machine types: the weakest run, the largest planned, those furthest below their standard
  const planned = groups.filter((g) => g.plannedH > 0);
  const weakest = planned.filter((g) => g.trackedH >= 100 && g.runShare != null).sort((a, b) => a.runShare - b.runShare).slice(0, 2);
  const farBelow = groups.filter((g) => g.group !== 'Other equipment' && g.shiftHours >= 20 && g.vsStd != null && g.vsStd < 0).sort((a, b) => a.vsStd - b.vsStd).slice(0, 3);
  const untrackedGroups = [...planned].filter((g) => g.untrackedH > 0).sort((a, b) => b.untrackedH - a.untrackedH);
  // The untracked hours by type add up to the total: the summary's actions and Section 3 print these (user, 3 Dec 2026)
  const fU = footed(untrackedGroups.map((g) => g.untrackedH), whole(work.untrackedH));
  const fitGroups = untrackedGroups.some((g) => g.group !== 'Other equipment') ? untrackedGroups.filter((g) => g.group !== 'Other equipment') : untrackedGroups;
  const groupName = (g) => `${g.untrackedH < g.plannedH ? 'the untracked ' : 'the '}${plural(g.group)}`;
  // Departments: the weakest run, the most shifts never started
  const depts = Object.entries(deptWork).map(([name, d]) => ({ name, ...d, share: d.trackedH ? d.runH / d.trackedH : null }));
  const weakDept = depts.filter((d) => d.trackedH >= 100).sort((a, b) => a.share - b.share)[0] ?? null;
  const notStartedDept = [...depts].sort((a, b) => b.notRun - a.notRun)[0] ?? null;
  const worstStart = notStartedDept && notStartedDept.notRun >= 10 ? notStartedDept : null;
  // Where the high-severity alarms are
  const topAlarmGroup = [...br.byGroup].sort((a, b) => b.high - a.high)[0] ?? null;
  const beltTop = (rep.seatbeltTop ?? []).slice(0, 2);
  // The review's machine types none of whose machines could be judged, and the one judged least
  const noneJudged = (std.groups ?? []).filter((g) => !g.assessed && g.litres > 0).sort((a, b) => b.litres - a.litres).slice(0, 3);
  // Dates for the action plan: a week and two weeks into next month, and its end
  const [y, m] = rep.period.key.split('-').map(Number);
  const nextFirst = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`;
  const nextLast = addDays(`${m >= 11 ? y + 1 : y}-${String(((m + 1) % 12) + 1).padStart(2, '0')}-01`, -1);
  const by7 = dm(addDays(nextFirst, 7));
  const by14 = dm(addDays(nextFirst, 14));
  const byEnd = dm(nextLast);

  // ── Cover: the scope as cards, the map of the fuel consumed by location, the scope in a line ──
  // (user, 2 Dec 2026: "we need the map now to show the fuel consumption per zone"). Each location gets the
  // litres the pumps issued there, as each fill records its location: FactorySuite's own Consumption by
  // location (user, 4 Dec 2026, showing that screen: "these are the actual consumption by location"). Its
  // total is therefore the litres issued the summary opens with. Every location the approved plans name keeps
  // its outline, with or without fuel.
  const issuedAt = Object.fromEntries(Object.entries(work.byLocation ?? {}).map(([p, x]) => [p, { ...x, issuedL: 0, fills: 0 }]));
  for (const [p, x] of Object.entries(fuel.byLocation ?? {})) issuedAt[p] = { plannedH: 0, lines: 0, machines: 0, ...issuedAt[p], issuedL: x.litres, fills: x.fills };
  const noPlace = fuel.noLocation ?? { litres: 0, fills: 0 };
  const drawMap = (h) => workPlanMap(issuedAt, {
    places: rep.places, roads: rep.roads, drawing, measure: ISSUED, apart: { value: noPlace.litres, name: 'Not recorded' },
    whole: wholeL(issued), h, w: W,
  });
  // The map's figures tally (user, 3 Dec 2026: "the fuel consumed should match and tally correct"): its heading
  // gives the total, the summary's litres issued, and the line under it every location by its own name with its
  // litres, largest first, as FactorySuite lists them (user, 4 Dec 2026: "don't use the text smaller places or
  // other places use the exact names"), rounded together so they add up
  const map = drawMap(landscape ? MAP_H_LANDSCAPE : MAP_H);
  const tl = map.facts.tally;
  const tallyWords = (f) => (tl.total > 0 && tl.rows.length > 1 ? `Of the ${n0(tl.total)} L: ${andList(tl.rows.map((r) => `${f(r.name)} ${n0(r.printed)} L`))}.` : '');
  const mapHead = tl.total > 0
    ? `${n0(tl.total)} L issued at the pumps on ${n0(fuel.fills)} fill${s_(fuel.fills)}, ${drange(fuel.from, fuel.to)}`
    : 'No fuel issued at the pumps this month';
  const nDepts = Object.keys(deptWork).length;
  // The units list is the fleet monitored now: say how many planned machines are in it and how many not (user, 2 Dec 2026)
  const coverCards = [
    // No dates on the cards: the cover gives the period (user, 29 Dec 2026)
    card('Planning departments', n0(nDepts), 'with approved work plans', 'sitemap'),
    // Split by a thin bar into those with trackers and those without (user, 29 Dec 2026, option A); the site's tracked
    // units not on the plans are not part of the 219, so that total left the card
    splitCard('Machines on approved plans', n0(work.machines), [
      [`${n0(work.machinesTracked)} with trackers`, work.machinesTracked, TINT], [`${n0(work.machines - work.machinesTracked)} without`, work.machines - work.machinesTracked, GOLD],
    ], 'tractor'),
    card('Pump fills', n0(fuel.fills), `Across ${pts.rows.length} fuel point${s_(pts.rows.length)}`, 'pump'),
    card('Operators on the plans', n0(work.operators), `and ${n0(work.supervisors)} supervisors`, 'users'),
  ].join('');
  // The template's "Scope:" line with this month's figures, the cards' own counts (user, 2 Dec 2026). It was under
  // the cover map until 3 Dec 2026; it now closes the executive summary, at the foot of page 2.
  const kinds = assetKinds(groups);
  const scope = [
    `${n0(nDepts)} department${s_(nDepts)}`,
    `${n0(work.machines)} asset${s_(work.machines)}${kinds.length ? ` (${kinds.join(', ')})` : ''}`,
    `${n0(pts.rows.length)} fuel point${s_(pts.rows.length)}`,
    `${n0(fuel.fills)} fuel transaction${s_(fuel.fills)}`,
    `${n0(work.operators)} ${work.operators === 1 ? 'operator or driver' : 'operators and drivers'}`,
  ].join(' · ');
  const generated = new Date(now + 3 * 3_600_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const cover = `<section class="page cover">
<div class="cover-top"><img class="rai" src="${logos.rai}" alt="Rai Group">
<h1>MONTHLY FLEET REPORT</h1>
<div class="org">${esc(ORG)}</div>
<div class="per">Reporting period: ${esc(PERIOD)}${rep.period.complete ? '' : ' (to date)'}</div>
<div class="gen">Generated ${generated}</div></div>
<div class="cover-rule"></div>
<div class="foot"><span>${esc(FOOT)}</span><span class="pn">Page 1</span></div>
</section>`;

  // ── Executive summary ───────────────────────────────────────────────────────
  // Written for executives (user, 4 Dec 2026: "professional and executive like text no repetiton no vague data"). Each
  // figure is printed once on the page, with what it is out of, and parts set beside a total add up to it. The cards
  // carry the month's measures; the opening says what each record covers and how the fuel divides; the points say
  // where and why, in figures the cards do not give; the box says what to do. No verdict on the standards (user,
  // 2 Dec 2026), and "judged" as the sections and the Definitions use it.
  const rateWords = (r) => (Math.abs(r - Math.round(r)) < 1e-9 ? n0(r) : n1(r));
  // Planned hours no tracker could check: no tracker, a silent one, no window kept. With the hours run's base they make
  // up the planned hours, as the two cards print them
  const unverH = Math.max(whole(work.plannedH) - whole(work.trackedH), 0);
  // The headline in one line, in words, so the card under it keeps the figure: 46% twice in a two-part title read as
  // one figure (hours run and fuel not judged were both 46% in November 2026)
  // The heading says what the page covers (user, 28 Dec 2026)
  const title = 'Fuel consumption against expected use, work plans and how they were carried out';
  // Where each record starts inside the period, earliest first (user, 4 Dec 2026: "1st November to 30th November"):
  // the plans, the pumps and the dashcams may start after its first day; the trackers cover all of it
  // In plain words (user, 28 Dec 2026): "Tracker data covers the whole month. Work plan and fuel records start on 15 November."
  const sources = [['work plan', work.from], ['fuel', fuel.from], ['dashcam', br.cameras ? br.camFrom : null]]
    .filter(([, d]) => d);
  const fromStart = sources.filter(([, d]) => d <= rep.period.firstDay).map(([what]) => `${what} records`);
  // those starting on the same day are said together: "Work plan and fuel records start on 15 November"
  const startsLate = [...new Set(sources.filter(([, d]) => d > rep.period.firstDay).map(([, d]) => d))].sort()
    .map((d) => [andList(sources.filter(([, x]) => x === d).map(([what]) => what)), d]);
  const wholeWords = rep.period.complete ? 'the whole month' : 'the month to date';
  // The fuel issued, split by whether its machine can be judged against a standard: litres rounded together so they
  // add up to the litres issued, and the machines to those fuelled
  const [judgeableL, unjudgeableL] = footed([std.judgedUnitsL ?? 0, notJudged], wholeL(issued));
  // Where each record starts, now a note at the foot of the page by the Scope line (user, 28 Dec 2026)
  const coverage = `${cap(andList(['tracker', ...fromStart.map((w) => w.replace(/ records$/, ''))]))} records cover ${wholeWords}`
    + (startsLate.length ? `; ${andList(startsLate.map(([what, d], i) => `${what} records ${i === 0 ? 'start ' : ''}on ${dayNo(d)} ${monthName}`))}.` : '.');
  // The opening in one flowing paragraph, in the user's words (28 Dec 2026): the shifts and hours, then the fuel
  // issued split by whether its use can be measured, and the fuel above standard on the machines where it can.
  // "only" while the hours worked are short of the report's 75% band (green)
  const workWords = runShare == null ? null
    : `${judgedShifts ? `Of the ${n0(judgedShifts)} planned shift${s_(judgedShifts)} that could be monitored through trackers, ${n0(st['not-run'])} did not start, and machines` : 'Machines'}`
      + ` with trackers worked ${runShare < 0.75 ? 'only ' : ''}${pct(runShare)} of their planned hours.`;
  // Only when the review's litres are the litres issued, so the two parts add up to them
  const fuelWords = issued > 0 && Math.abs((std.litres ?? 0) - issued) < 1
    ? `Of the ${n0(wholeL(issued))} L of fuel issued, ${n0(judgeableL)} L went to machines with a standard burn rate, against which their consumption can be checked; `
      + `on these machines, ${excessL > 0 ? `${n0(whole(excessL))} L was used above standard` : 'no fuel was used above standard'}.`
      + (unjudgeableL > 0 ? ` The remaining ${n0(unjudgeableL)} L went to machines without a standard burn rate, so their consumption cannot yet be checked against standard.` : '')
    : null;
  const lede = [workWords, fuelWords].filter(Boolean).join(' ');
  // One short line under each figure, as the template's cards put it (user, 2 Dec 2026): what the figure is out of
  // The share above standard is out of the litres judged against register rates, not the litres the pumps issued to the
  // machines that can be judged, which the opening gives (user, 4 Dec 2026: "of the fuel issued 47,818L went to 76
  // machines that can be judged … why on the stat card fuel above standard it say 11.7% of 44.3K L judged"). The card
  // says so in one short line, and the judged-shifts point adds the refills' litres to the shifts' burn, in whole litres
  // that add up to the card's (user, 4 Dec 2026: "the burn 44.3kl wont match the Judged shifts burned … machines burned
  // 35,323 L"; the card naming both parts "looks vague and hard to intepreate")
  const shiftPartL = whole(std.consumedL ?? 0);
  // Fuel on the first row, work on the second, one figure on each line (user, 29 Dec 2026, Sample 2). The planned hours
  // are one card whose bar splits them into worked, not worked and not monitored, in whole hours that add up to them:
  // the hours worked and their base on two cards read as figures that contradicted each other
  const workedH = whole(work.runH);
  const notWorkedH = Math.max(whole(work.trackedH) - workedH, 0);
  const hoursCard = work.plannedH
    ? barCard(`Planned hours: ${n0(workedH + notWorkedH + unverH)}`, [
      ['Worked', workedH, `${n0(workedH)} h`, GOLD], ['Not worked', notWorkedH, `${n0(notWorkedH)} h`, STEEL], ['Not monitored', unverH, `${n0(unverH)} h`, SLATE],
    ], runShare != null ? `Machines with trackers worked ${pct(runShare)} of their planned hours.` : 'No planned hours on machines with trackers.', 'gauge', [
      // the shifts on the bar (user, 29 Dec 2026, option B): monitored, the ones the trackers judged; not monitored,
      // no tracker, a silent one or no window kept
      [`Monitored shifts (${n0(judgedShifts)})`, 0, 1, NAVY], [`Not monitored shifts (${n0(unmonShifts)})`, 2, 2, '#fff'],
    ])
    : card('Planned hours', '0', 'no planned hours', 'gauge');
  // The fuel issued as one card too, its bar split by request: against requests, full tanks of no recorded size, and
  // none, the litres Section 1's opening gives (user, 29 Dec 2026: "FUEL ISSUED: 231,871 L - Across 1,714 fills", no
  // dates). Plans submitted on time left the cards, so the two rows stay even; Section 5 gives them (user, 29 Dec 2026)
  const fuelCard = fuel.fills
    ? barCard(`Fuel issued: ${n0(wholeL(issued))} L · across ${n0(fuel.fills)} fill${s_(fuel.fills)}`, [
      ['Against requests', onReqL, `${n0(onReqL)} L`, TINT], ['Full tank, size not recorded', unsizedL, `${n0(unsizedL)} L`, GOLD], ['No request', noReqL, `${n0(noReqL)} L`, CORAL],
    ], null, 'pump')
    : card('Fuel issued', '0 L', 'no fills', 'pump');
  const cards8 = [
    fuelCard,
    // "Individual units" so it isn't read as a fleet-wide figure: a unit under standard doesn't offset another above it.
    // The line gives how many units went over and the one with the most, in litres and as its share of the total (user, 29 Dec 2026)
    card('Overuse by individual units', kL(excessL), excessL > 0 && top
      ? `${n0(std.top.length)} unit${s_(std.top.length)} consumed above standard · highest ${esc(top.ref)} (${n0(whole(top.excessL))} L, ${pct(top.excessL / excessL)})`
      : (judgedL > 0 ? 'no unit used fuel above standard' : 'no fuel could be checked'), 'drop'),
    // What the flags say is in Section 2 and the Definitions (user, 4 Dec 2026); the card gives the share
    // the fuel point with the most, by count, out of its own refills (user, 29 Dec 2026)
    // no share of all fills: two percentages side by side read as one (user, 29 Dec 2026: "remove the 32")
    card('Fills with quantity discrepancies', n0(qty), qtyTop
      ? `Most cases recorded at ${esc(qtyTop.label)}: ${n0(qtyTop.qtyFlagged)}`
      : (fuel.fills ? 'no cases recorded' : 'no refills'), 'bell'),
    hoursCard,
    // the department with the most, by count, in place of the shifts judged; a department, not a supervisor's
    // name (user, 29 Dec 2026: "name is too sensitive")
    card('Shifts not started', n0(st['not-run']), notStartedDept?.notRun > 0
      ? `Most cases recorded in ${esc(notStartedDept.name)}: ${n0(notStartedDept.notRun)}`
      : (judgedShifts ? 'no cases recorded' : 'no shifts on machines with trackers'), 'warning'),
    card('Policy breaches', n0(br.total), `${n0(high)} high-severity`, 'shield'),
  ].join('');
  const says = [];
  // Key findings as operational insights (user, 29 Dec 2026: "give me at least five that will replace whatever is
  // there"; picked 1, 3, 5 and 6 of the seven drafted): each says where the problem is and what is recommended, its figures the cards' own or their pages'. The
  // earlier points (unassessed types, fuel against expected, test accounts, alarms) are held back
  const OLD_FINDINGS = oldFindings;
  // 1. Machines never on a plan: most of the fuel on days with no planned shift (page 8's count of the same fills)
  const unp = std.breakdown?.unplanned; const bdNoPlanAll = std.breakdown?.noPlanAll ?? 0;
  if (!OLD_FINDINGS && unp && bdNoPlanAll > 0 && unp.litres >= 0.5 * bdNoPlanAll) {
    const dept = unp.depts.find((d) => d.name !== 'No department');
    const tps = unp.types.slice(0, 3).map((t) => plural(t.name).toLowerCase());
    says.push(`<b>${dept ? `${esc(dept.name)} vehicles and machines are` : 'Vehicles and machines are'} not put on work plans.</b> Most of the fuel issued on days with no planned shift went to machines with no plan all month${tps.length ? `, mainly ${andList(tps)}` : ''}, so their fuel cannot be checked against work.`);
  }
  // 2. The planned hours not monitored, the Planned hours card's figure, and the types to fit first
  const hoursAll = whole(work.runH) + Math.max(whole(work.trackedH) - whole(work.runH), 0) + unverH;
  if (!OLD_FINDINGS && unverH > 0 && hoursAll > 0 && unverH / hoursAll >= 0.25) {
    const fit = fitGroups.slice(0, 2);
    says.push(`<b>${unverH / hoursAll > 0.5 ? 'Over half of all planned hours' : `${pct(unverH / hoursAll)} of all planned hours`} (${n0(unverH)} h) were not monitored, so the work cannot be verified.</b>`
      + (fit.length ? ` It is recommended that trackers are fitted first to ${andList(fit.map((g) => `${plural(g.group).toLowerCase()} (${n0(fU[untrackedGroups.indexOf(g)])} h)`))}, the types with the most planned hours on machines without a tracker.` : ''));
  }
  // The machine types none of whose machines could be judged, in whole litres that add up (user, 2 Dec 2026: only
  // the types none of which was assessed)
  if (OLD_FINDINGS && notJudgedShare != null && notJudgedShare >= 0.1 && noneJudged.length) {
    const noneTotal = whole(noneJudged.reduce((t, g) => t + g.litres, 0));
    const noneL = footed(noneJudged.map((g) => g.litres), noneTotal);
    // Named by the type they are classified under, the reason given as the user chose it (user, 28 Dec 2026: "they
    // could not be assessed because they have no standard burn rate on record")
    const classed = noneJudged.length === 1 && noneJudged[0].group === 'Challenger tractors' ? 'tractors classified as Challenger'
      : `machines classified as ${andList(noneJudged.map((g) => plural(g.group)))}`;
    // The reason only where the register bears it out: a type none of whose machines has a standard rate (user,
    // 28 Dec 2026: option B). A type with rates that still went unassessed gets no reason.
    const noRate = noneJudged.filter((g) => g.withRate === 0);
    const allNoRate = noRate.length === noneJudged.length;
    says.push(`<b>Fuel use by ${classed} could not be assessed${allNoRate ? ', as they have no standard burn rate on record' : ''}.</b> `
      + (noneJudged.length === 1 ? `They were issued ${n0(noneL[0])} L in the period.`
        : `Together they were issued ${n0(noneTotal)} L in the period: ${andList(noneJudged.map((g, i) => `${plural(g.group)} ${n0(noneL[i])} L`))}.`)
      + (!allNoRate && noRate.length ? ` ${cap(andList(noRate.map((g) => plural(g.group))))} have no standard burn rate on record.` : ''));
  }
  if (OLD_FINDINGS && shiftRatio != null && (std.shifts?.judged ?? 0) >= 20) {
    // The fleet's figures only: a type's rate here, its ratings averaged over its machines' hours, read as one
    // machine's burn (user, 4 Dec 2026: "where did you get the burn rate of 43L/H?", "WHICH CASE TRACTOR IS THAT?",
    // "WE CAN JUST REMOVE THAT FROM REPORT")
    // Tank readings only: the refill-assessed litres are on the Fuel above standard card (user, 28 Dec 2026: "keep
    // only the tank readings")
    says.push(`<b>Machines used ${pct(shiftRatio)} of the fuel expected on monitored shifts.</b> Over ${n0(std.shifts.judged)} shifts they used ${n0(shiftPartL)} L, against ${n0(std.shiftStandardL)} L expected.`);
  }
  if (OLD_FINDINGS && top && excessL > 0 && top.excessL >= 0.15 * excessL) {
    const actual = topHours ? (top.work > 0 ? top.judgedL / top.work : null) : (top.judgedL > 0 ? top.work / top.judgedL : null);

    // On refills: all its fills first, as FactorySuite lists them, then those its meter measures. Each fill after the
    // first replaces what the machine burned since the fill before; the first has no fill before it to measure from
    // (user, 4 Dec 2026: "dg-21 has 8 refills, why do you have 7?")
    // Plain words (user, 28 Dec 2026): "hours of work", not "metered" (on refills the hours are the pump meter's where
    // it has a reading, the tracker's otherwise); "measured refuels", the fills that could be measured, not all its fills
    const workWords = topHours ? `${n0(top.work)} hours of work` : `${n0(top.work)} km`;
    // On the month as one block (user, 28 Dec 2026): every fill against the work on its meter, end less start
    const meterWord = top.blockFrom === 'tracker' ? 'tracker' : topHours ? 'hour meter' : 'odometer';
    const how = top.judgedOn === 'refills'
      ? `It was issued ${n0(top.judgedL)} L over ${n0(top.refills)} fill${s_(top.refills)} while its ${meterWord} recorded ${workWords}`
      : `It used ${n0(top.judgedL)} L over ${n0(top.shifts)} shift${s_(top.shifts)} covering ${workWords}`;
    const rateU = topHours ? 'L an hour' : 'km per litre';
    says.push(`<b>${esc(top.ref)} used the most fuel above standard, ${pct(top.excessL / excessL)} of the fleet’s total.</b> ${how}`
      + `${actual == null ? '' : `, an average of ${n1(actual)} ${rateU} against its standard of ${rateWords(top.rate)} ${rateU}`}.`);
  }
  if (OLD_FINDINGS && weakDept) {
    const lowest = depts.filter((d) => d.trackedH > 0).every((d) => d === weakDept || d.share >= weakDept.share);
    // Plain words (user, 28 Dec 2026): a share of planned hours, not the fewest hours; the tracker limit said last
    says.push(`<b>${esc(weakDept.name)} machines worked ${pct(weakDept.share)} of their planned hours${lowest ? ', the lowest of any department' : ''}.</b>`
      + (weakest.length ? ` By machine type, ${andList(weakest.map((g) => `${plural(g.group)} (${pct(g.runShare)})`))} worked the smallest share of their planned hours.` : '')
      + ' These figures cover machines with trackers only.');
  }
  if (OLD_FINDINGS && testClauses.length) says.push(`<b>Test accounts are signing live records.</b> ${cap(andList(testClauses))}.`);
  if (OLD_FINDINGS && high > 0) {
    const onGroup = topAlarmGroup && topAlarmGroup.high >= high / 2 ? topAlarmGroup : null;
    // The two kinds add up to the card's high-severity count, so they are said for the whole fleet (eyes closing is no
    // longer a breach: user, 4 Dec 2026)
    const kinds = [['no seatbelt', 'No seat belt'], ['phone use', 'Phone use']]
      .map(([w, k]) => [w, bytype[k] ?? 0]).filter(([, n]) => n > 0);
    // Full sentences, "alarms" throughout (user, 28 Dec 2026)
    says.push(`<b>${onGroup ? `${cap(plural(onGroup.label))} raised ${pct(onGroup.high / high)} of all high-severity alarms (${n0(onGroup.high)}).` : 'High-severity alarms were spread across the fleet.'}</b>`
      + (kinds.length ? ` Across the fleet there were ${andList(kinds.map(([w, n]) => `${n0(n)} ${w.replace(' ', '-')} alarm${s_(n)}`))}.` : '')
      + (beltTop.length === 2 ? ` ${esc(unitRef(beltTop[0].plate))} and ${esc(unitRef(beltTop[1].plate))} recorded the most no-seatbelt alarms, with ${n0(beltTop[0].alerts)} and ${n0(beltTop[1].alerts)}.` : ''));
  }
  const lateDepts = [...plans.onTime].sort((a, b) => a.onTime - b.onTime).slice(0, 3);
  // 3. Full tanks of no recorded size, the Fuel issued card's litres, by department as the department table's note
  // names them (footed to the card's figure)
  if (!OLD_FINDINGS && unsizedL > 0 && req.fullTankFills) {
    const all = fuel.byDept; const f = footed(all.map((d) => d.fullTankL ?? 0), unsizedL);
    const by = all.map((d, i) => ({ d, l: f[i] })).filter((x) => x.l > 0).sort((a, b) => b.l - a.l);
    says.push(`<b>${n0(unsizedL)} L was issued on full-tank requests with no tank size recorded${by.length ? `: ${by.map((x) => `${esc(x.d.label)} ${n0(x.l)} L`).join(', ')}` : ''}.</b> These fills cannot be checked against what was requested.`);
  }
  // 4. The fuel point with the most quantity discrepancies, the card's figures
  if (!OLD_FINDINGS && qtyTop && qty > 0) {
    says.push(`<b>${esc(qtyTop.label)} recorded the most fills with quantity discrepancies: ${n0(qtyTop.qtyFlagged)} of ${n0(qty)}.</b> It is recommended as the first fuel point to review.`);
  }
  // 5. Output against plan, where the month has an output log (user, 1 Jan 2027)
  if (rep.output) says.push(outputWords(rep.output));

  const fitTypes = fitGroups.slice(0, 2);
  // One line each where the figures allow: the action, where to start, and the count that says why
  const decisions = [
    loose && farBelow.length ? `Review the standard burn rates for ${andList(farBelow.map((g) => plural(g.group)))}${top && xStdOf(top) > 2 ? `, and ${esc(top.ref)}’s rating` : ''}.` : null,
    untrackedShare != null && untrackedShare >= 0.1 && fitTypes.length
      ? `Fit trackers to the ${n0(work.machines - work.machinesTracked)} untracked planned machines: ${andList(fitTypes.map((g) => `${plural(g.group)} (${n0(fU[untrackedGroups.indexOf(g)])} h)`))} first.` : null,
    ontime != null && ontime < 0.8 && lateDepts.length
      ? `Enforce the 16:00 plan cut-off, first in ${andList(lateDepts.map((r) => esc(r.label)))} (${andList(lateDepts.map((r) => n0(r.onTime)))} of ${n0(plans.days)} days on time).` : null,
    worstStart ? `Ask ${esc(worstStart.name)} to account for the ${n0(worstStart.notRun)} of its ${n0(worstStart.ran + worstStart.notRun)} tracked shifts that never started.` : null,
  ].filter(Boolean);
  // ── Page 2: the cover map's litres as bars (user, 15 Dec 2026: "below the map we need to add the visualiztion
  // similar to Litres dispensed by fuel point bar chart but in this case for the locations"). The cover is full, so
  // the chart opens the page after it and the summary follows. Its figures are the map's tally, rounded together,
  // so they add up to the map's total.
  const locChart = tl.total > 0 && tl.rows.length > 1;
  // The cover is the title alone; its cards and map open page 2 (user, 28 Dec 2026: "cover on its own page, both orientations")
  blk('loc', `<div class="cards">${coverCards}</div>
<div class="cover-map"><div class="cm-h"><b>Fuel mapped by location</b><span>${mapHead}</span></div>
${map.svg ?? '<p class="cm-empty">No location of this month’s plans or fills could be placed on the map.</p>'}</div>`, { brk: true });
  if (locChart) {
    // a share under 1% keeps a decimal, so the smallest places do not all read 0%
    const share = (x) => (x > 0 && x < 0.0005 ? '<0.1%' : x > 0 && x < 0.01 ? pct(x, { dp: 1 }) : pct(x));
    const fillsOf = (r) => (r.apart ? noPlace.fills : issuedAt[r.name]?.fills) ?? 0;
    const lchart = hbars(tl.rows.map((r) => {
      const n = fillsOf(r);
      return { label: r.name, value: r.value, fill: r.apart ? STEEL : NAVY,
        note: `${n0(r.printed)} L · ${share(r.printed / tl.total)}${n ? ` · ${n0(n)} fill${s_(n)}` : ''}` };
    }), { w: W, row: 30, labelW: 150, right: 190, unit: ' L', fmt: (v) => (v ? `${String(Number((v / 1000).toPrecision(12)))}K L` : '0') });
    blk('loc', `<h2>Litres issued by location</h2>
<div class="sub">${n0(tl.total)} L issued at the pumps, as each fill records its location: the cover map’s figures, largest first.</div>
${tl.rows.some((r) => r.apart) ? legend([['Location', NAVY], ['Not recorded on the fill', STEEL]]) : ''}
${lchart}
<p class="note mid">${tallyWords(esc)}</p>`);
  }
  // With the chart above it the summary runs on under it, on page 2, rather than leaving that page half empty
  intro('sum', null, esc(title), lede, !locChart);
  blk('sum', `<div class="cards">${cards8}</div>`);
  if (says.length) blk('sum', `<h2>Key findings</h2><ul class="says">${says.map((s) => `<li>${s}</li>`).join('')}</ul>`);
  // Not yet put to management (user, 2 Dec 2026): named for what the figures show, not as a request
  // Recommended actions and the Scope line held back for now (user, 29 Dec 2026: "remove this page for now"); the
  // `actions` option brings them back. The Scope line goes too: on its own it pulls Key findings off their page
  const SHOW_ACTIONS = actions;
  if (SHOW_ACTIONS && decisions.length) blk('sum', `<div class="box alert"><b class="h">Recommended actions</b><ol class="dec">${decisions.map((d) => `<li>${d}</li>`).join('')}</ol></div>`);
  // The template's "Scope:" line closes the executive summary, at the foot of its page (user, 3 Dec 2026: moved
  // there from under the cover map)
  if (SHOW_ACTIONS) pin('sum', `<p class="scope-line">Scope: ${esc(scope)}</p><p class="note">${coverage}</p>`);

  // ── Section 1: fuel control ──────────────────────────────────────────────────
  const deps = fuel.byDept.filter((d) => d.litres >= 1000);
  const small = fuel.byDept.filter((d) => d.litres < 1000);
  const sd = std.byDept;
  // The litre columns add up to the total row: fractional litres are dropped, then the rows are rounded together.
  const sm = (k) => small.reduce((t, d) => t + (d[k] ?? 0), 0);
  const rowsL = [...deps, ...(small.length ? [{ litres: sm('litres'), reqL: sm('reqL'), reqIssuedL: sm('reqIssuedL'), burnedL: sm('burnedL') }] : [])];
  const foot = (k, total) => footed(rowsL.map((d) => d[k] ?? 0), whole(total));
  const fIssued = footed(rowsL.map((d) => d.litres ?? 0), wholeL(issued));
  const fReq = foot('reqL', req.reqL);
  // issued on requests: each row's issued less what it drew uncompared, so it is never more than the row's issued
  const fNotCmp = footed(rowsL.map((d) => Math.max(0, (d.litres ?? 0) - (d.reqIssuedL ?? 0))), wholeL(issued) - onReqL);
  const fOnReq = fIssued.map((v, i) => v - fNotCmp[i]);
  // Issued vs requested is Issued on requests ÷ Requested − 1 on the printed columns, so it can be checked on the
  // page (user, 3 Dec 2026: "the % does not add up"), and compares like with like: the litres issued on the fills
  // that asked for an amount against that amount (user, 18 Dec 2026: the full tanks of unknown size, counted at
  // what they drew, made the % read as met; they and the fills with no request are told apart under the table)
  const vsOf = (iss, rq) => (rq > 0 ? iss / rq - 1 : null);
  const vs = rowsL.map((_, i) => vsOf(fOnReq[i], fReq[i]));
  const vsTot = vsOf(onReqL, whole(req.reqL));
  // Measured against standard and above it, by department: the rows shown, then the rest in Others, so the column
  // adds up to its total (user, 18 Dec 2026: 43,743 L in the rows against 43,856 L in the total)
  const stdCol = (k, total) => {
    const shown = deps.map((d) => sd[d.label]?.[k] ?? 0);
    const rest = Math.max(0, total - shown.reduce((t, v) => t + v, 0));
    return footed([...shown, ...(small.length ? [rest] : [])], whole(total));
  };
  // Fuel checked against standard is left out of the table (user, 29 Dec 2026: it read larger than fuel used, as it
  // also counts machines judged on their refills); fuel above standard stays
  const fExcess = stdCol('excessL', excessL);
  const vsCell = (v) => (v != null ? pct(v, { signed: true }) : '–');
  // Fuel used as the tank sensors measured it, the department table's Fuel used column, footed to its total
  const fUsed = footed(rowsL.map((d) => d.burnedL ?? 0), whole(rowsL.reduce((t, d) => t + (d.burnedL ?? 0), 0)));
  // Three bars lying down, a department a row, largest request first (user, 29 Dec 2026): fuel used (tank sensors),
  // requested, and issued on requests, so the bars compare what the % compares; all fuel issued stays in the table.
  // A department with none of the three (fuel issued with no department, no request) has no row
  const chartRows = deps.map((d, i) => ({ d, i })).filter(({ i }) => fUsed[i] > 0 || fReq[i] > 0 || fOnReq[i] > 0)
    .sort((a, b) => fReq[b.i] - fReq[a.i] || fOnReq[b.i] - fOnReq[a.i]);
  const chart1 = groupedHbars(chartRows.map(({ d }) => d.label), [
    { name: 'Fuel used (tank sensors)', values: chartRows.map(({ i }) => fUsed[i]), fill: TINT },
    { name: 'Requested', values: chartRows.map(({ i }) => fReq[i]), fill: STEEL },
    { name: 'Issued on requests', values: chartRows.map(({ i }) => fOnReq[i]), fill: NAVY },
  ], { w: s1ChartW(W), labels: chartRows.map(({ i }) => (vs[i] != null ? vsCell(vs[i]) : '')) });
  const rows1 = deps.map((d, i) => {
    const s = sd[d.label] ?? {};
    return [`<b>${esc(d.label)}</b>`, n0(d.machines), n0(d.fills), fUsed[i] ? n0(fUsed[i]) : '–', n0(fIssued[i]), d.reqL ? n0(fReq[i]) : '–', d.reqL ? n0(fOnReq[i]) : '–',
      vsCell(vs[i]), s.excessL ? n0(fExcess[i]) : '–', fNotCmp[i] ? n0(fNotCmp[i]) : '–'];
  });
  if (small.length) {
    const o = deps.length;
    rows1.push([`Others (${small.length} departments)`, n0(sm('machines')), n0(sm('fills')), fUsed[o] ? n0(fUsed[o]) : '–', n0(fIssued[o]), fReq[o] ? n0(fReq[o]) : '–', fReq[o] ? n0(fOnReq[o]) : '–', vsCell(vs[o]),
      fExcess[o] ? n0(fExcess[o]) : '–', fNotCmp[o] ? n0(fNotCmp[o]) : '–']);
  }
  // Machines total is the column's sum (user, 29 Dec 2026: show 287, not 249): a machine fuelled for several departments
  // counts in each, and the note gives the machines fuelled in all
  const machRows = deps.reduce((t, d) => t + (d.machines ?? 0), 0) + (small.length ? sm('machines') : 0);
  // the rows are built in the old column order, then put in the table's (feedback, 30 Dec 2026); the litres issued
  // with no requested quantity (full tanks of unknown size and fills with no request) next to those against one, so
  // the two add up to Total issued (user, 30 Dec 2026)
  // Variance (index 8) left out for now (user, 30 Dec 2026: "remove the expected and variance column for now")
  const byOrder = (r) => [0, 1, 2, 5, 6, 9, 4, 3, 7].map((k) => r[k]);
  const tot1 = ['Total', n0(machRows), n0(fuel.fills), n0(fUsed.reduce((t, v) => t + v, 0)), n0(wholeL(issued)), n0(req.reqL), n0(onReqL), vsCell(vsTot), n0(excessL), n0(wholeL(issued) - onReqL)];
  // The fills in two groups, with a request and without (user, 28 Dec 2026: "just two categories for simplicity"); the
  // litres issued on requests of known quantity against that quantity, and the full tanks of unknown size apart
  const noReqFills = fuel.fills - req.reqFills - req.fullTankFills;
  const withReqL = onReqL + unsizedL;
  // The note under the department table, in the user's words (user, 18 Dec 2026), its figures from the month
  // The litres left out, named by department, largest first, footed to the totals the note gives (user, 29 Dec
  // 2026: "highlight those litres excluded to which departments they belong to")
  const byDeptL = (k, total) => {
    const all = fuel.byDept;
    const f = footed(all.map((d) => d[k] ?? 0), total);
    return all.map((d, i) => ({ d, l: f[i] })).filter((x) => x.l > 0).sort((a, b) => b.l - a.l);
  };
  const unsizedBy = byDeptL('fullTankL', unsizedL);
  const noReqBy = byDeptL('noReqL', noReqL);
  const named = (list) => list.map((x) => `${esc(x.d.label)} ${n0(x.l)} L`).join(', ');
  const noReqWhere = noReqBy.length && noReqBy.every((x) => !x.d.key)
    ? `, none of them with a department`
    : noReqBy.length ? ` (${named(noReqBy)})` : '';
  const noteLeft = [
    req.fullTankFills ? `${n0(unsizedL)} L issued on full-tank requests where the tank capacity is unknown${unsizedBy.length ? ` (${named(unsizedBy)})` : ''}` : null,
    noReqFills ? `${n0(noReqL)} L from ${count(noReqFills)} fill${s_(noReqFills)} without a request${noReqWhere}` : null,
  ].filter(Boolean);
  const deptNote = 'Issued vs requested compares the amount of fuel given to the amount requested.'
    // the two parts joined with ", and" (user, 29 Dec 2026: option B), the first carrying its own list of departments
    + (noteLeft.length ? ` Issued with no requested quantity covers ${noteLeft.join(', and ')}.` : '')
    + (machRows !== fuel.machines
      ? ` In Machines, a machine fuelled for more than one department is counted under each, so the column adds to ${n0(machRows)}; ${n0(fuel.machines)} machine${s_(fuel.machines)} ${fuel.machines === 1 ? 'was' : 'were'} fuelled in all.`
      : '');
  // One form for issued against requested, the gap as the chart and the table print it (user, 28 Dec 2026: "71%" in
  // the text against "−29%" under the chart read as two figures)
  const reqGap = reqRatio != null ? Math.abs(1 - reqRatio) : null;
  const gapWords = reqGap == null ? '' : pctNum(reqGap) === 0 ? 'matching the quantity requested' : `${pct(reqGap)} ${reqRatio < 1 ? 'below' : 'above'} the quantity requested`;
  const fillsN = (n) => `${n0(n)} fill${s_(n)}`;
  let ca = 0; let cb = 0; let ci = 0;
  const cumC = []; const cumS = []; const cumI = [];
  for (const d of std.shiftDays) { ca += d.consumedL; cb += d.standardL; ci += d.issuedL ?? 0; cumC.push(ca); cumS.push(cb); cumI.push(ci); }
  // the gap between the whole litres, so it is the difference of the two totals Key findings prints (user, 29 Dec
  // 2026: 94,655 − 60,514 = 34,141, not the 34,140 the unrounded totals gave)
  const under = cumS.length ? whole(cumS[cumS.length - 1]) - whole(cumC[cumC.length - 1]) : 0;
  // Section 1's first page in the summary's graphics (user, 29 Dec 2026): three cards for the opening paragraph, the
  // department chart lying down with notes beside it, and the table on the next page
  const s1Cards = [
    compareCard('Requested against issued, where the quantity is known', [
      [`Requested ${n0(req.reqL)} L`, req.reqL, STEEL], [`Issued ${n0(onReqL)} L`, onReqL, '#fff'],
    ], reqRatio != null ? `Issued ${gapWords}.` : 'No request stated a quantity.'),
    splitCard('Issued against fuel requests', `${n0(withReqL)} L`, [
      [`Quantity known ${n0(onReqL)} L`, onReqL, TINT], [`Full tank, size not recorded ${n0(unsizedL)} L`, unsizedL, GOLD],
    ]),
    card('Issued without a request', `${n0(noReqL)} L`, fillsN(noReqFills)),
  ].join('');
  // The notes, in the user's approved wording (29 Dec 2026), each only when the month has it
  const cmpRows = chartRows.filter(({ i }) => fReq[i] > 0);
  const overReq = cmpRows.filter(({ i }) => vs[i] > 0);
  const siteWords = reqGap == null ? '' : pctNum(reqGap) === 0 ? 'Across the site, the fuel issued matched the quantity requested.'
    : `Across the site, ${pct(reqGap)} ${reqRatio < 1 ? 'less' : 'more'} fuel was issued than requested.`;
  const bigGap = [...cmpRows].sort((a, b) => (fReq[b.i] - fOnReq[b.i]) - (fReq[a.i] - fOnReq[a.i]))[0] ?? null;
  const uncmp = deps.map((d, i) => ({ d, i })).filter(({ d, i }) => (d.fullTankL ?? 0) > fIssued[i] / 2)
    .sort((a, b) => (b.d.fullTankL ?? 0) - (a.d.fullTankL ?? 0))[0] ?? null;
  const s1Notes = [
    reqGap == null ? null : overReq.length
      ? `<b>${esc(andList(overReq.map(({ d }) => d.label)))} ${overReq.length > 1 ? 'were' : 'was'} issued more than requested.</b> ${siteWords}`
      : `<b>Every department drew less than it requested.</b> ${siteWords}`,
    bigGap && vs[bigGap.i] != null && vs[bigGap.i] <= -0.2
      ? `<b>${esc(bigGap.d.label)} has the largest gap.</b> It requested ${n0(fReq[bigGap.i])} L and was issued ${n0(fOnReq[bigGap.i])} L (${vsCell(vs[bigGap.i])}). Its requests are set well above what it draws.` : null,
    uncmp ? `<b>Most of ${esc(uncmp.d.label)}’s fuel cannot be compared.</b> Of the ${n0(fIssued[uncmp.i])} L it was issued, `
      + `${fOnReq[uncmp.i] > 0 ? `only ${n0(fOnReq[uncmp.i])} L was` : 'none was'} on requests with a known quantity; `
      + `${(uncmp.d.noReqL ?? 0) < 1 ? 'the rest' : `${n0(whole(uncmp.d.fullTankL))} L`} was on full-tank requests for machines with no recorded tank size.` : null,
    // Hidden for now (user, 29 Dec 2026: "hide these two points for a moment"; in WORKLOG.md): the fuel used's coverage,
    // and the full tanks of no recorded size left out of the comparison
  ].filter(Boolean);
  intro('s1', 'Section 1', 'Fuel control: requested, issued and checked against standard',
    fuel.from && fuel.from > rep.period.firstDay ? `Pump records in the month start on ${dm(fuel.from)}.` : null, true);
  blk('s1', `<div class="cards">${s1Cards}</div>
<h2>Fuel by department: used, requested and issued</h2>
<div class="sub">Fuel used is the fuel the tank sensors measured on planned shifts. Requested and issued are requests with a known quantity only; the percentage compares the fuel issued on them with the quantity requested.</div>
${legend([['Fuel used (tank sensors)', TINT], ['Requested', STEEL], ['Issued on requests', NAVY]])}
<div class="s1-grid"><div>${chart1}</div>${s1Notes.length ? `<div class="notes"><b class="h">Notes</b>${s1Notes.map((t) => `<p>${t}</p>`).join('')}</div>` : '<div></div>'}</div>`);
  // The table on a page of its own (user, 29 Dec 2026: "the table will go to the next page")
  tblk('s1', 'Fuel by department', '<h2>Fuel by department</h2>',
  // In the order a reader follows the fuel (feedback, 30 Dec 2026): requested, issued on request, all issued, used,
  // issued against requested, and the fuel above standard as Variance
  ['Department', 'Machines', 'Fills', 'Fuel requested (L)', 'Issued against<br>requested quantity (L)', 'Issued with no<br>requested quantity (L)', 'Total issued (L)', 'Used (L)', 'Issued vs<br>requested'], rows1.map(byOrder),
  // what each column means, in a note (user, 18 Dec 2026: "Checked" was vague for an executive report)
  { total: byOrder(tot1), post: `<div class="note"><b>Note:</b> ${deptNote}</div>`, brk: true });
  // the charts' pages are moved after the machines above standard, just before the Fuel by machine tables they total
  // (user, 30 Dec 2026: "move one page up and the other one down")
  const chartsFrom = blocks.length;
  // Where the fuel issued went, before the two charts (user, 29 Dec 2026: "these two charts here now im sure will bring
  // too many questions"): every litre, in the charts or not, the lines adding up to the litres issued. Only with the
  // litres per hour chart, and only when its lines add up (breakdownFigures `ok`)
  const bd = std.breakdown;
  // cumulative used, expected and issued on the km per litre shifts, for the small chart here and the full page after
  const kmCum = (days) => {
    let a = 0; let b = 0; let c = 0; const C = []; const S = []; const I = [];
    for (const d of days) { a += d.consumedL; b += d.standardL; c += d.issuedL ?? 0; C.push(a); S.push(b); I.push(c); }
    return { C, S, I };
  };
  const lhShown = (std.shifts?.judged ?? 0) > 0 && std.shiftDays.length > 1 && std.shiftDaysMatch !== false;
  const kmShown = (std.kmShifts ?? 0) > 0 && (std.kmShiftDays ?? []).length > 1;
  const bdShown = !!(bd?.ok && lhShown && issued > 0);
  if (bdShown) {
    const tot = wholeL(issued);
    const inL = whole(cumI[cumI.length - 1]);
    const inK = kmShown ? whole((std.kmShiftDays ?? []).reduce((t, d) => t + (d.issuedL ?? 0), 0)) : 0;
    // the three lines not in the charts, rounded together to what is left
    const [bNoPlan, bNotMeasured, bNoStd] = footed([bd.noPlan, Math.max(0, bd.notMeasured + (kmShown ? 0 : bd.charted - inL - inK)), bd.noStd], Math.max(0, tot - inL - inK));
    const parts = [
      ['Issued for the shifts in the litres per hour chart', inL, NAVY, `L/h chart ${n0(inL)} L`],
      ...(kmShown ? [['Issued for the shifts in the km per litre chart', inK, SLATE, `km/L ${n0(inK)}`]] : []),
      ['Fuelled with no planned shifts that day', bNoPlan, GOLD, `No planned shifts ${n0(bNoPlan)}`],
      ['Planned shifts with no usable reading (no tank reading, or no hours or km)', bNotMeasured, STEEL, `Shifts with no reading ${n0(bNotMeasured)}`],
      ['Machines with no standard rate on record', bNoStd, LIGHT, `No standard rate ${n0(bNoStd)}`],
    ];
    const inN = kmShown ? 2 : 1;
    const shares = footed(parts.map(([, l]) => (l / tot) * 100), 100);
    const inSum = inL + inK; const outSum = tot - inSum;
    const inPct = shares.slice(0, inN).reduce((t, v) => t + v, 0);
    // each part's words if they fit it, else its litres alone, else nothing (user, 29 Dec 2026: "why have we remove
    // the figures in this bar?"): measured at 8pt bold against the part's width on the page
    const fits = (txt, w) => textWidth(txt, (8 * 96) / 72, true) + 10 <= (W * w) / 100;
    const bar = parts.map(([, l, c, lab]) => {
      const w = (l / tot) * 100;
      const txt = fits(lab, w) ? lab : fits(n0(l), w) ? n0(l) : '';
      return w > 0 ? `<span style="width:${w.toFixed(2)}%;background:${c}${c === LIGHT ? `;color:${INK}` : ''}">${esc(txt)}</span>` : '';
    }).join('');
    const row = ([label, l, c], i) => `<tr><td class="i"><i style="background:${c}"></i>${label}</td><td class="r">${n0(l)}</td><td class="r">${shares[i]}%</td></tr>`;
    // Notes under the table, the user's own point (29 Dec 2026, option A): only the charted litres could be measured
    // three ways; what is missing any of the three is not in the charts
    const notes = [
      `Of the ${n0(tot)} L issued in the month, ${n0(inSum)} L (${inPct}%) is shown in the charts. For each of these shifts, three figures could be measured: the fuel issued, the fuel expected and the fuel actually used.`,
      `Expected fuel is the standard burn rate multiplied by the shift hours${kmShown ? ', or for machines rated in km per litre, the distance driven divided by the standard rate' : ''}. Fuel used is taken from the tank readings at the start and end of the shift.`,
      `The remaining ${n0(outSum)} L (${100 - inPct}%) is not in the charts. Each of those shifts or machines was missing at least one of these: a planned shift that day, a usable tank reading with hours${kmShown ? ' or km' : ''}, or a standard burn rate.`,
    ];
    // The charts beside the table, small (user, 29 Dec 2026: "on the right we squeze the two charts even if they will
    // be small"): drawn at the column's width so their text keeps its size
    const cw = Math.round(W * 0.46);
    const small = (title, C, S, I, days) => `<div class="bd-ch"><div class="t">${title}</div>${linesChart(days.map((d) => dm(d.day)), [
      { name: 'Expected', values: S, dash: '6 3', width: 1.8, stroke: GOLD, end: `Expected ${n0(whole(S[S.length - 1]))}` },
      { name: 'Fuel issued', values: I, width: 1.8, stroke: STEEL, endFill: SLATE, end: `Issued ${n0(whole(I[I.length - 1]))}` },
      { name: 'Fuel used', values: C, width: 2.2, stroke: NAVY, end: `Used ${n0(whole(C[C.length - 1]))}` },
    ], { w: cw, h: 190, xticksEvery: 7 })}</div>`;
    const km = kmShown ? kmCum(std.kmShiftDays) : null;
    const charts = `<div class="bd-key"><span><i style="border-color:${NAVY}"></i>Used</span><span><i class="d" style="border-color:${GOLD}"></i>Expected</span><span><i style="border-color:${STEEL}"></i>Issued</span></div>
${small('Litres per hour chart (cumulative, L)', cumC, cumS, cumI, std.shiftDays)}${km ? small('Km per litre chart (cumulative, L)', km.C, km.S, km.I, std.kmShiftDays) : ''}`;
    blk('s1', `<h2>Where the fuel issued went</h2>
<div class="bd-total">Fuel issued: <b>${n0(tot)} L</b> · across ${n0(fuel.fills)} fills</div>
<div class="bd-bar">${bar}</div>
<div class="bd-brace"><div style="width:${((inSum / tot) * 100).toFixed(2)}%">In the charts ${n0(inSum)} L (${inPct}%)</div><div class="n" style="width:${((outSum / tot) * 100).toFixed(2)}%">Not in the charts ${n0(outSum)} L (${100 - inPct}%)</div></div>
<div class="bd-cols"><div class="l"><table class="bd"><thead><tr><th>Fuel issued</th><th class="r">Litres</th><th class="r">Share</th></tr></thead><tbody>
<tr class="g"><td>In the charts: checked shift by shift</td><td class="r">${n0(inSum)}</td><td class="r">${inPct}%</td></tr>
${parts.slice(0, inN).map((p, i) => row(p, i)).join('')}
<tr class="g"><td>Not in the charts</td><td class="r">${n0(outSum)}</td><td class="r">${100 - inPct}%</td></tr>
${parts.slice(inN).map((p, i) => row(p, i + inN)).join('')}
<tr class="all"><td>Total</td><td class="r">${n0(tot)}</td><td class="r">100%</td></tr>
</tbody></table>
<div class="notes"><b class="h">Notes</b>${notes.map((t) => `<p>${t}</p>`).join('')}</div></div>
<div class="r">${charts}</div></div>`, { brk: true });
  }
  // Only when its shifts are the summary's, so the two cannot disagree (user, 28 Dec 2026: "this page says this and
  // the other says another thing, i dont wnat such issues")
  // The full-size page only where the breakdown page, which carries the chart small, is not printed (user, 29 Dec
  // 2026: "lets remove this since we already have it there")
  if (!bdShown && (std.shifts?.judged ?? 0) > 0 && std.shiftDays.length > 1 && std.shiftDaysMatch !== false) {
    const lc = linesChart(std.shiftDays.map((d) => dm(d.day)), [
      // Three lines, no shading (user, 28 Dec 2026: burned fuel, expected consumption and issued fuel)
      // each line ends with its total, the same whole litres Key findings and the gap use (user, 29 Dec 2026)
      { name: 'Expected', values: cumS, dash: '7 4', width: 2.2, stroke: GOLD, end: `Expected ${n0(whole(cumS[cumS.length - 1]))} L` },
      { name: 'Fuel issued', values: cumI, width: 2.2, stroke: STEEL, endFill: SLATE, end: `Issued ${n0(whole(cumI[cumI.length - 1]))} L` },
      { name: 'Fuel used', values: cumC, width: 2.8, stroke: NAVY, end: `Used ${n0(whole(cumC[cumC.length - 1]))} L` },
    ], { w: W, h: 205, endLabel: [`${n0(Math.abs(under))} L ${under >= 0 ? 'less' : 'more'} than expected`, cumS[cumS.length - 1]], xticksEvery: 3 });
    // The user's own wording, 28 Dec 2026; the key under the chart, a line each with what it means
    // Named for the machines it covers (user, 29 Dec 2026: "so this chart as it is now, its for litres per hour")
    blk('s1', `<h2>Fuel consumption against expectation on monitored shifts, machines rated in litres per hour (cumulative)</h2>
<div class="sub">${std.measuredShifts ? `Tank levels were measured at the start and end of ${n0(std.measuredShifts)} shift${s_(std.measuredShifts)}. Of these, ` : ''}${n0(std.shifts.judged)} ${std.shifts.judged === 1 ? 'was' : 'were'} on machines rated in litres per hour that worked during the shift and have an approved standard burn rate to calculate expected consumption, and ${std.shifts.judged === 1 ? 'is' : 'are'} shown here.</div>
${lc}
${legend([
    ['Fuel used is the fuel the machines consumed.', NAVY, 'line'],
    ['Expected is the fuel they should have consumed as per the standard burn rates for the hours worked.', GOLD, 'dash'],
    ['Fuel issued is the fuel dispensed to them during those shifts.', STEEL, 'line'],
  ], { stack: true })}
<div class="note"><b>Note:</b> All three lines cover the same ${n0(std.shifts.judged)} shift${s_(std.shifts.judged)}; fuel issued to machines or on shifts that could not be measured is not included in any of them. Expected is each machine’s standard burn rate multiplied by the engine hours its tracker logged, which include idling and light work, so fuel used is normally below expected. Fuel issued at the pumps for the same shifts is also below expected, in line with the tank readings.</div>`);
  }
  // The second chart, machines rated in km per litre (user, 29 Dec 2026): their shifts against km ÷ km/L. The review
  // checks them on the month, so the chart says its figures are its own
  const kmDays = std.kmShiftDays ?? [];
  // left out, as the litres per hour page, where page 8 carries it small (user, 29 Dec 2026)
  if (!bdShown && (std.kmShifts ?? 0) > 0 && kmDays.length > 1) {
    const { C: kC, S: kS, I: kI } = kmCum(kmDays);
    const kUnder = whole(kS[kS.length - 1]) - whole(kC[kC.length - 1]);
    const kn = std.kmShifts;
    const klc = linesChart(kmDays.map((d) => dm(d.day)), [
      { name: 'Expected', values: kS, dash: '7 4', width: 2.2, stroke: GOLD, end: `Expected ${n0(whole(kS[kS.length - 1]))} L` },
      { name: 'Fuel issued', values: kI, width: 2.2, stroke: STEEL, endFill: SLATE, end: `Issued ${n0(whole(kI[kI.length - 1]))} L` },
      { name: 'Fuel used', values: kC, width: 2.8, stroke: NAVY, end: `Used ${n0(whole(kC[kC.length - 1]))} L` },
    ], { w: W, h: 205, endLabel: [`${n0(Math.abs(kUnder))} L ${kUnder >= 0 ? 'less' : 'more'} than expected`, Math.max(kS[kS.length - 1], kC[kC.length - 1], kI[kI.length - 1])], xticksEvery: 3 });
    blk('s1', `<h2>Fuel consumption against expectation on monitored shifts, machines rated in km per litre (cumulative)</h2>
<div class="sub">${n0(kn)} shift${s_(kn)} ${kn === 1 ? 'was' : 'were'} on machines rated in km per litre that travelled during the shift, ${n0(std.kmShiftKm)} km in all, with tank levels measured at the start and end.</div>
${klc}
${legend([
    ['Fuel used is the fuel the machines consumed.', NAVY, 'line'],
    ['Expected is the fuel they should have consumed as per the standard km per litre for the distance travelled.', GOLD, 'dash'],
    ['Fuel issued is the fuel dispensed to them during those shifts.', STEEL, 'line'],
  ], { stack: true })}
<div class="note"><b>Note:</b> All three lines cover the same ${n0(kn)} shift${s_(kn)}. Expected is the km each machine’s tracker recorded divided by its standard km per litre. Elsewhere in this report these machines are checked on the month, from the km and the fuel issued between their fills, so this chart’s figures are not part of the fuel above standard on the other pages.</div>`);
  }
  const chartBlocks = blocks.splice(chartsFrom, blocks.length - chartsFrom);
  // In the order the reader works it out (user, 30 Dec 2026, mock-up approved): how it was checked, the work, the rate
  // and the fuel that allows, the fuel it took, and how far over; the multiple kept ("stick to the x")
  const rateOf = (t) => (t.rate == null ? '–' : `${Number.isInteger(t.rate) ? n0(t.rate) : n1(t.rate)} ${kmBased(t) ? 'km/L' : 'L/h'}`);
  const topRows = std.top.slice(0, 12).map((t) => {
    const standard = stdOf(t);
    // Checked by left out (user, 30 Dec 2026: "remove the checked by column"); the sub-line says how actual is measured
    return [`<b>${esc(t.ref)}</b>`, esc(t.group), esc(t.dept),
      kmBased(t) ? `${n0(t.work)} km` : `${n1(t.work)} h`, rateOf(t), n0(standard), n0(t.judgedL), `<b>${n0(t.excessL)}</b>`, ratioX(xStdOf(t))];
  });
  tblk('s1', 'Machines using the most fuel above standard', `<h2>Machines using the most fuel above standard</h2>
<div class="sub">Expected consumption is the standard burn rate × the work done. Actual consumption is the fuel measured by tank sensors on monitored shifts or, where shifts cannot be measured, the fuel issued over the month.</div>`,
  ['Machine', 'Type', 'Department', 'Work done', 'Standard<br>rate', 'Expected<br>consumption (L)', 'Actual<br>consumption (L)', 'Above standard<br>consumption (L)', 'Actual vs<br>expected'], topRows,
  { align: ['l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r'], widths: ['11%', '15%', '12%', '9%', '9%', '11%', '11%', '12%', '10%'], over: [['', 3], ['What should have been used', 3], ['What was actually used', 3]] });
  if (top) {
    const rateU = topHours ? 'L/h' : 'km/L';
    const allow = top.rate ? (topHours ? top.work * top.rate : top.work / top.rate) : null;
    const boxMeter = top.blockFrom === 'tracker' ? 'tracker' : topHours ? 'hour meter' : 'odometer';
    const first = top.judgedOn === 'refills'
      ? `${esc(top.ref)} (${esc(top.dept)})${top.tracked || top.blockFrom === 'tracker' ? '' : ' has no tracker;'} its ${boxMeter} recorded ${n0(top.work)} ${topHours ? 'h' : 'km'} in the month, for which its ${n0(top.rate)} ${rateU} rating allows ${n0(allow)} L. It was issued ${n0(top.judgedL)} L over ${n0(top.refills)} fill${s_(top.refills)}: either the rating is wrong or fuel is leaving the tank.`
      : `${esc(top.ref)} (${esc(top.dept)}) ran ${n0(top.work)} tracker ${topHours ? 'hours' : 'km'} on ${top.shifts} checked shift${s_(top.shifts)}, for which its ${n0(top.rate)} ${rateU} rating allows ${n0(top.standardL ?? allow)} L. It burned ${n0(top.judgedL)} L: either the rating is wrong or fuel is leaving the tank.`;
    blk('s1', `<div class="box alert"><b class="h">Finding: ${loose ? `standards and one ${singular(top.group)}` : `one ${singular(top.group)}`}</b>
${first}${loose ? ` Elsewhere machines burned well under their standard: ${pct(shiftRatio)} of it across ${n0(std.shifts.judged)} checked shifts, so a loss of ${lossWords(1 - shiftRatio)} would still read as “within standard”.` : ''}
Confirm ${esc(top.ref)}’s rating with a dip test${loose ? ', and re-rate the classes that run far below their standard' : ''}.</div>`);
  }
  // Fuel by machine on its monitored shifts, a table for each rating (user, 30 Dec 2026: "based on things that we could
  // measure from the shifts, like what's in the charts"; mock-ups approved): the shifts measured of those planned, the
  // tracker's hours or km, the rate and the fuel it allows, the tank sensors' burn, with three cards over each table
  // that repeat its Total row
  const ms = std.machineShifts ?? { lh: { rows: [] }, km: { rows: [] } };
  const machineTable = (t, km) => {
    if (!t.rows.length) return;
    const unit = km ? 'km/L' : 'L/h';
    const actOf = (r) => (km ? (r.consumedL > 0 ? r.work / r.consumedL : null) : (r.work > 0 ? r.consumedL / r.work : null));
    // worse is more fuel: above an hour rate, below a km rate; normal within 5% of the rate
    const offOf = (r) => { const a = actOf(r); return a == null || !(r.rate > 0) ? null : (a - r.rate) / r.rate; };
    const worse = (r) => { const o = offOf(r); return o != null && (km ? o < -NORMAL_BAND : o > NORMAL_BAND); };
    // the litres over (or under) expected, from the printed figures, so a card's litres are its row's (user, 30 Dec 2026)
    const overL = (r) => whole(r.consumedL) - whole(r.standardL);
    // in fuel terms on both tables: "below" on a km per litre machine read as good (user, 30 Dec 2026)
    // twelve columns fit a portrait page with the long headings, and the last column's words, on more lines
    const lf = landscape ? ' ' : '<br>';
    const against = (r) => {
      const o = offOf(r);
      if (o == null) return '–';
      if (Math.abs(o) <= NORMAL_BAND) return 'normal';
      const d = overL(r);
      const words = `${n0(Math.abs(d))} L ${d >= 0 ? 'more' : 'less'}`;
      return worse(r) ? `<b>${words}</b>` : words;
    };
    const bal = (l) => (l == null ? '–' : n0(l));
    // worked from the litres printed, so the four add up on the page
    const monthUsed = (r) => (r.openingL == null || r.closingL == null ? null : whole(r.openingL) + whole(r.issuedL ?? 0) - whole(r.closingL));
    // the month's fuel not measured on a shift, so on and off shift add up to the month on the page (user, 1 Jan 2027)
    const offShift = (r) => { const m = monthUsed(r); return m == null ? null : m - whole(r.consumedL); };
    const rows = t.rows.map((r) => [esc(r.machine), bal(r.openingL), bal(whole(r.issuedL ?? 0)), `<b>${bal(monthUsed(r))}</b>`, bal(r.closingL), `${n0(r.shifts)} of ${n0(r.planned)}`, km ? n0(r.work) : n1(r.work), n1(r.rate),
      n0(r.standardL), `<b>${n0(r.consumedL)}</b>`, bal(offShift(r)), actOf(r) == null ? '–' : toFixedEven(actOf(r), 1), against(r)]);
    const tot = (k) => t.rows.reduce((s, r) => s + (r[k] ?? 0), 0);
    const [shiftsT, plannedT, workT] = [tot('shifts'), tot('planned'), tot('work')];
    // the Total row's litres rounded as the cards give them, so the percentage is worked from the printed figures
    const [usedT, expT] = [whole(tot('consumedL')), whole(tot('standardL'))];
    const share = expT > 0 ? usedT / expT : null;
    // Option H (user, 30 Dec 2026): the fuel above standard by department, the litres over expected of its machines
    // above standard (beyond the normal band), and the departments with no machine above standard
    const byDept = new Map();
    for (const r of t.rows) {
      const d = r.dept || 'No department';
      if (!byDept.has(d)) byDept.set(d, { dept: d, litres: 0, machines: 0, list: [] });
      if (worse(r)) { const x = byDept.get(d); x.litres += overL(r); x.machines += 1; x.list.push(r); }
    }
    const overDepts = [...byDept.values()].filter((x) => x.machines > 0).sort((a, b) => b.litres - a.litres || a.dept.localeCompare(b.dept));
    // machines whose fills carry no department are not a department (user, 30 Dec 2026)
    const NO_DEPT = 'No department';
    // under the litres, its machines above standard, most litres first, three at most then "and N others" (user, 30 Dec 2026)
    const unitsOf = (x) => {
      const xs = [...x.list].sort((a, b) => overL(b) - overL(a) || String(a.machine).localeCompare(String(b.machine)));
      // every one named, no "and N others" (user, 30 Dec 2026: "why and 1 other when we can just name it")
      return `<br>${xs.map((r) => `${esc(r.machine)} ${n0(overL(r))} L`).join(' · ')}`;
    };
    const deptCard = (label, x) => card(label, x ? (x.dept === NO_DEPT ? 'Fuel with no department' : esc(x.dept)) : 'None',
      x ? `${n0(x.litres)} L on ${n0(x.machines)} machine${s_(x.machines)}${unitsOf(x)}` : (label === 'Second' ? 'No other department' : 'No machine above standard'));
    // named A to Z; past five, "and N others"; machines with no department left out of the count and names (user, 30 Dec 2026)
    const realDepts = [...byDept.values()].filter((x) => x.dept !== NO_DEPT);
    const cleanNames = realDepts.filter((x) => !x.machines).map((x) => x.dept).sort((a, b) => a.localeCompare(b));
    const clean = cleanNames.length;
    const named = cleanNames.length > 5 ? [...cleanNames.slice(0, 5).map(esc), `${n0(cleanNames.length - 5)} other${s_(cleanNames.length - 5)}`] : cleanNames.map(esc);
    // km per litre (user, 30 Dec 2026, option 4 + A): the department, the machine with the most fuel above standard,
    // and the distance the table covers
    const top = t.rows.filter(worse).sort((a, b) => overL(b) - overL(a) || String(a.machine).localeCompare(String(b.machine)))[0];
    const kmCards = [
      deptCard('Department with the most fuel above standard', overDepts[0]),
      card('Machine with the most fuel above standard', top ? esc(top.machine) : 'None', top
        ? `${n0(overL(top))} L above standard · ${top.dept && top.dept !== NO_DEPT ? esc(top.dept) : 'no department'}<br>${toFixedEven(actOf(top), 1)} km/L against ${n1(top.rate)}`
        : 'No machine above standard'),
      card('Distance covered', `${n0(workT)} km`, `by ${n0(t.rows.length)} machine${s_(t.rows.length)}`),
    ].join('');
    const cards = km ? kmCards : [
      deptCard('Most fuel above standard', overDepts[0]),
      deptCard('Second', overDepts[1]),
      card('Departments with no machine above standard', `${n0(clean)} of ${n0(realDepts.length)}`, andList(named)),
    ].join('');
    const note = km
      ? `Normal is within ${pct(NORMAL_BAND)} of the standard rate. Shifts with no tank reading, no distance, or a reading above 5× or below 0.1× expected are not included. The totals are those of the km per litre chart.`
      : `Normal is within ${pct(NORMAL_BAND)} of the standard rate. Shifts with no tank reading, no tracker hours, or a reading above 5× or below 0.1× standard are not included. The totals are those of the litres per hour chart. Machines without a standard rate or without tank sensors are not in this table.`;
    // "on monitored shifts": the table is the measured shifts only, not all the fuel (user, 30 Dec 2026)
    const title = `Fuel by machine: whole month, and monitored shifts against standard (${km ? 'km per litre' : 'litres per hour'})`;
    const sub = km
      ? 'Machines rated in km per litre, on their planned shifts with tank readings at the start and end and distance travelled. Distance is the km the tracker recorded within each shift. Expected on shifts is that distance ÷ the standard km per litre; used on shifts is the fuel the tank sensors measured.'
      : 'Machines rated in litres an hour, on their planned shifts with tank readings at the start and end. Hours are the engine hours the tracker logged within each shift. Expected on shifts is the standard rate × those hours; used on shifts is the fuel the tank sensors measured.';
    tblk('s1', title, `<h2>${title}</h2><div class="sub">${sub}</div><div class="cards" style="--n:3;margin-bottom:3mm">${cards}</div>`,
      ['Machine', `Opening<br>balance${lf}(L)`, `Fuel${lf}issued${landscape ? '<br>' : lf}(L)`, `Used in${landscape ? ' the<br>' : '<br>the<br>'}month (L)`, `Closing<br>balance${lf}(L)`, landscape ? 'Shifts measured<br>of planned' : 'Shifts<br>measured<br>of planned', km ? 'Distance<br>(km)' : 'Hours', `Standard<br>rate${lf}(${unit})`, `Expected<br>on shifts${lf}(L)`, `Used on<br>shifts${lf}(L)`, `Used off<br>shift${lf}(L)`, `Actual<br>${unit}`, `Against${lf}expected`], rows,
      { align: ['l', ...Array(12).fill('r')],
        // the machine's short name takes no more than its share (user, 31 Dec 2026: "this column has a big space for nothing")
        even: true,
        // the month's fuel and the monitored shifts' in a block each (user, 31 Dec 2026, mock-up: "i like this")
        bands: [['', '', 1, 'b0'], ['WHOLE MONTH', 'all fuel in and out of the tank', 4, 'b1'], ['MONITORED SHIFTS ONLY', 'compared with the standard', 8, 'b2 gap']],
        marks: { 1: 'sh', 2: 'sh', 3: 'sh', 4: 'sh', 5: 'gap' },
        over: [['', 1], ['', 4], ['', 1], ['What should have been used', 3], ['What was actually used', 4]],
        // no total of the balances: a machine with no reading would leave it short (user, 31 Dec 2026)
        total: ['Total', '–', n0(t.rows.reduce((s, r) => s + whole(r.issuedL ?? 0), 0)), '–', '–', `${n0(shiftsT)}${lf}of ${n0(plannedT)}`, km ? n0(workT) : n0(workT), '–', n0(expT), n0(usedT), '–', '–', share != null ? `${pct(share)}${lf}of expected` : '–'],
        post: `<div class="note"><b>Note:</b> ${note} Used in the month = opening balance + fuel issued − closing balance. Used off shift = used in the month − used on shifts; it includes planned shifts that could not be measured. Tank sensor readings can vary by a few litres, so small differences between the two blocks are normal. Balances are tank sensor readings; fuel issued is the pump litres recorded in FactorySuite. “–” means no tank reading on that day.</div>`,
        // the km per litre table on a page of its own (user, 30 Dec 2026: "this should start in a different page")
        brk: km });
  };
  blocks.push(...chartBlocks);
  machineTable(ms.lh, false);
  machineTable(ms.km, true);

  // ── Section 2: fuel points ───────────────────────────────────────────────────
  const T = pts.total;
  // The points' litres are rounded together to the whole-litre total, so they add to All.
  const ptL = footed(pts.rows.map((r) => r.litres), wholeL(T.litres));
  // "Logistics 1 pump" may wrap in this 11-column table: after the number, never inside "Logistics 1"
  const pointRows = pts.rows.map((r, i) => [`<b>${esc(r.label).replace(/Logistics /g, 'Logistics&nbsp;')}</b>`, n0(r.fills), n0(r.machines), n0(ptL[i]), n0(r.avg), n0(r.night), n0(r.noMeter), n0(r.overRoom),
    n0(r.sensorMismatch), n0(r.meterFlags), `<b>${pct(r.qtyShare)}</b>`]);
  const pointTotal = ['All points', n0(T.fills), n0(T.machines), n0(wholeL(T.litres)), n0(T.avg), n0(T.night), n0(T.noMeter), n0(T.overRoom), n0(T.sensorMismatch), n0(T.meterFlags), pct(T.qtyShare)];
  const isPump = (r) => r.label.toLowerCase().includes('pump');
  // Section 2 redesigned (user, 30 Dec 2026: "something that looks appealing like what we have done in previous", "on
  // landscape these are two different pages", "the wordings … natural and self explanatory"): cards, charts, plain
  // headings; in landscape the chart sits beside what stands out, and the flags beside the checks
  const HALF = Math.floor((W - 26) / 2);
  const pchart = hbars(pts.rows.map((r, i) => ({ label: r.label, value: r.litres, note: `${n0(ptL[i])} L · ${n0(r.fills)} fill${s_(r.fills)} · ${n0(r.machines)} machine${s_(r.machines)}`, fill: isPump(r) ? STEEL : NAVY })),
    { w: landscape ? HALF : W, row: 24, labelW: landscape ? 104 : 130, right: landscape ? 196 : 215, unit: ' L', fmt: (v) => (v ? `${String(Number((v / 1000).toPrecision(12)))}K L` : '0') });
  const bowserShare = issued ? pts.bowserL / issued : 0;
  intro('s2', 'Section 2', 'Fuel points: where fuel was issued and how each fill was checked',
    `${n0(fuel.fills)} fill${s_(fuel.fills)} to ${n0(fuel.machines)} machine${s_(fuel.machines)} from ${pts.rows.length} fuel point${s_(pts.rows.length)}.`
    + (pts.bowserL > 0 ? ` The bowsers and the tanker gave out ${n0(wholeL(pts.bowserL))} L, ${pct(bowserShare)} of all fuel issued.` : ''), true); // on a new page (user, 30 Dec 2026)
  const sens = pts.sensor;
  const withRead = (sens.MATCH ?? 0) + (sens.MISMATCH ?? 0);
  const miniBar = (share, colour) => `<div class="card-mini"><div style="width:${(Math.max(0, Math.min(1, share)) * 100).toFixed(2)}%;background:${colour}"></div></div>`;
  const s2Cards = [
    card('Fuel issued', `${n0(wholeL(T.litres))} L`, `${n0(T.fills)} fill${s_(T.fills)} from ${pts.rows.length} fuel point${s_(pts.rows.length)}`),
    ...(pts.bowserL > 0 ? [card('Bowsers and tanker', pct(bowserShare), `${miniBar(bowserShare, NAVY)}${n0(wholeL(pts.bowserL))} L of the fuel issued`)] : []),
    card('Fills with a quantity flag', pct(T.qtyShare), `${miniBar(T.qtyShare, GOLD)}${n0(T.qtyFlagged)} of ${n0(T.fills)} fills`),
    card('Probe disagreed', `${n0(sens.MISMATCH ?? 0)} fill${s_(sens.MISMATCH ?? 0)}`, `${miniBar(withRead ? (sens.MISMATCH ?? 0) / withRead : 0, GOLD)}`), // no line under the bar (user, 30 Dec 2026: "remove that line")
  ];
  // What stands out, a short point each, its lead in bold
  const sized = pts.rows.filter((r) => r.fills >= 10);
  const worst = sized.reduce((a, b) => (!a || b.qtyShare > a.qtyShare ? b : a), null);
  const best = sized.reduce((a, b) => (!a || b.qtyShare < a.qtyShare ? b : a), null);
  const mostly = (n, of, what) => (n === of ? `, all ${what}` : n >= 0.6 * of ? `, mainly ${what}` : '');
  // corporate, not technical (user, 30 Dec 2026: "it should still sound corporate though not too technical")
  const flagWhy = (r) => mostly(r.sensorMismatch, r.qtyFlagged, 'where the tank sensor reading did not match the quantity issued') || mostly(r.meterFlags, r.qtyFlagged, 'on the bowser meter');
  const s2Says = [];
  if (worst && best && worst !== best && worst.qtyShare > best.qtyShare) {
    s2Says.push(`<b>${esc(worst.label)} recorded the highest share of flagged fills:</b> ${n0(worst.qtyFlagged)} of ${n0(worst.fills)} (${pct(worst.qtyShare)})${flagWhy(worst)}. ${esc(best.label)} recorded the lowest, at ${pct(best.qtyShare)}.`);
  }
  const ro = pts.overRoom;
  const nr = ro.noRise ?? [];
  // the fills with no rise in level, by machine, most litres first (user, 30 Dec 2026: WL-05 was named three times)
  const noRiseWords = (() => {
    if (!nr.length) return '';
    const byM = new Map();
    for (const f of nr) { const x = byM.get(f.machine) ?? { machine: f.machine, fills: 0, litres: 0 }; x.fills += 1; x.litres += f.litres; byM.set(f.machine, x); }
    const ms = [...byM.values()].sort((a, b) => b.litres - a.litres || String(a.machine).localeCompare(String(b.machine)));
    const words = ms.map((x) => `${esc(x.machine)} (${n0(x.litres)} L${x.fills > 1 ? `, ${n0(x.fills)} fills` : ''})`);
    const lead = nr.length === ro.fills ? (ro.fills === 1 ? 'The tank sensor' : 'On all of these the tank sensor') : `On ${nr.length === 1 ? 'one' : n0(nr.length)} of these the tank sensor`;
    return ` ${lead} showed no rise in level, which points to either a sensor fault or fuel not reaching the tank: ${andList(words)}.`;
  })();
  if (ro.fills) s2Says.push(`<b>${n0(ro.fills)} fill${s_(ro.fills)} exceeded the available tank capacity,</b> by ${n0(ro.excessL)} L${ro.fills > 1 ? ' in total' : ''}.${noRiseWords}`);
  else if (ro.of) s2Says.push('<b>No fill exceeded the available tank capacity.</b>');
  const topNight = pts.rows.reduce((a, b) => (!a || b.night > a.night ? b : a), null);
  if (T.night) {
    s2Says.push(`<b>${n0(T.night)} fill${s_(T.night)} (${pct(T.night / T.fills)}) took place during night hours</b> (18:00–06:00)${T.night > 1 && topNight ? (topNight.night === T.night ? `, all at ${esc(topNight.label)}` : topNight.night >= 0.3 * T.night ? `, ${n0(topNight.night)} of them at ${esc(topNight.label)}` : '') : ''}.`);
  }
  // No refill point: it confused more than it told (user, 30 Dec 2026: "remove this statement … its going to bring confusion")
  const saysHtml = `<ul class="says">${s2Says.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const chartHtml = `<h2>Litres issued by fuel point</h2>
${legend([[pts.rows.some((r) => r.label === 'Fuel drums') ? 'Bowsers, tanker and drums' : 'Bowsers and tanker (DB, DT)', NAVY], [`Logistics pumps`, STEEL]])}
${pchart}`;
  blk('s2', `<div class="cards" style="--n:${s2Cards.length}">${s2Cards.join('')}</div>`, { kwn: true });
  if (landscape) blk('s2', `<div class="cols">${`<div>${chartHtml}</div>`}<div><h2>What stands out</h2>${saysHtml}</div></div>`);
  else blk('s2', chartHtml);
  const pointHead = ['Fuel point', 'Fills', 'Machines', 'Litres', 'Average<br>fill (L)', 'Night fills<br>(18:00–06:00)', 'No meter<br>reading', 'More than the<br>tank could take', 'Probe<br>disagreed', 'Bowser<br>meter flag', 'Fills with a<br>quantity flag'];
  tblk('s2', 'Fills and flags by fuel point', '<h2>Fills and flags by fuel point</h2>', pointHead, pointRows,
    { total: ['All fuel points', ...pointTotal.slice(1)], post: landscape ? '' : saysHtml, brk: landscape });
  // The flags as bars, the share of fills; gold on a fifth of fills or more
  const flagChart = (w) => hbars(pts.flags.map((f) => {
    const sh = fuel.fills ? f.fills / fuel.fills : 0;
    return { label: f.flag, value: sh * 100, note: `${pct(sh)} · ${n0(f.fills)} fill${s_(f.fills)} · ${n0(f.litres)} L`, fill: sh >= 0.2 ? GOLD : STEEL };
  }), { w, row: 20, labelW: 150, right: 190, mx: 100, fmt: (v) => `${v}%` });
  const flagsHtml = (w) => `<h2>Flags raised on the fills</h2><div class="sub">A fill can carry several flags. Gold: on a fifth of fills or more.</div>${flagChart(w)}
<div class="note">${n0(pts.photos.meter)} of ${n0(fuel.fills)} fills have a photo of the machine’s meter, and ${n0(pts.photos.bowserBoth)} a photo of the bowser meter before and after.</div>`;
  // How each fill was checked: the operator's identification and the probe, each a bar of every fill
  const oc = pts.operatorConfirmed;
  const known = new Set(['face', 'face, enrolled', 'supervisor', 'collector_photo', 'None']);
  const otherIds = Object.entries(oc).filter(([k]) => !known.has(k)).reduce((t, [, v]) => t + v, 0);
  const faceN = (oc.face ?? 0) + (oc['face, enrolled'] ?? 0);
  const idParts = [['Face match', faceN, NAVY], ['Supervisor', oc.supervisor ?? 0, STEEL], ['Collector photo', oc.collector_photo ?? 0, GOLD], ...(otherIds ? [['Other', otherIds, '#b9c3cc']] : []), ['Not recorded', oc.None ?? 0, '#d9dde1']];
  // One question, three answers; the reasons a fill could not be checked in one line below (user, 30 Dec 2026: option B,
  // "did the tank sensor confirm the fuel issued reached the tank?  fuel issued is key")
  const unchecked = [['no sensor fitted', sens.NO_SENSOR ?? 0], ['no reading', sens.NO_READING ?? 0], ['not checked', sens.NONE ?? 0], ['pending', sens.PENDING ?? 0]].filter(([, v]) => v > 0);
  const uncheckedN = unchecked.reduce((t, [, v]) => t + v, 0);
  const probeParts = [['Yes: the tank rose by the litres issued', sens.MATCH ?? 0, NAVY], ['No: the rise did not match', sens.MISMATCH ?? 0, GOLD], ['Could not be checked', uncheckedN, '#b9c3cc']];
  const probeNote = uncheckedN ? `<p class="note" style="margin-top:1mm">Could not be checked: ${unchecked.map(([l, v]) => `${l} ${n0(v)}`).join(', ')}.</p>` : '';
  const stackBar = (parts) => {
    const tot = parts.reduce((t, [, v]) => t + v, 0) || 1;
    return `<div style="display:flex;height:9mm;border-radius:.8mm;overflow:hidden;background:#eef0f2">${parts.filter(([, v]) => v > 0).map(([, v, c]) => `<div style="width:${((v / tot) * 100).toFixed(2)}%;background:${c}"></div>`).join('')}</div>
${legend(parts.filter(([, v]) => v > 0).map(([l, v, c]) => [`${l} ${n0(v)} (${pct(v / tot)})`, c]))}`;
  };
  const checksHtml = `<h3>How the operator was identified at the pump</h3>${stackBar(idParts)}
<div style="height:4mm"></div><h3>Did the probe sensor confirm the fuel issued reached the tank?</h3>${stackBar(probeParts)}${probeNote}`;
  if (landscape) blk('s2', `<div class="cols"><div>${flagsHtml(HALF)}</div><div><h2>How each fill was checked</h2>${checksHtml}</div></div>`);
  else blk('s2', flagsHtml(W));
  // Who witnessed the fills
  const noGuard = pts.guards.filter((g) => !g.guard || /^none recorded$/i.test(g.guard)).reduce((t, g) => t + g.fills, 0);
  const notPosted = pts.guards.reduce((t, g) => t + (g.notPosted ?? 0), 0);
  const testF = testGuards.reduce((t, g) => t + g.fills, 0);
  const testL = testGuards.reduce((t, g) => t + g.litres, 0);
  // Cards that add up: posted at the point + not posted at it + no guard recorded = all fills; the test account's fills
  // sit inside them (user, 30 Dec 2026: "that card is contradicting"; option B, "guard not posted at the fuel point")
  const posted = Math.max(0, fuel.fills - noGuard - notPosted);
  const shareOf = (x) => (fuel.fills ? x / fuel.fills : 0);
  const guardCards = [
    card('Guard posted at the fuel point', `${n0(posted)} fill${s_(posted)}`, `${miniBar(shareOf(posted), STEEL)}${pct(shareOf(posted))} of ${n0(fuel.fills)} fills`),
    card('Guard not posted at the fuel point', pct(shareOf(notPosted)), `${miniBar(shareOf(notPosted), GOLD)}${n0(notPosted)} of ${n0(fuel.fills)} fills`),
    card('No guard recorded', `${n0(noGuard)} fill${s_(noGuard)}`, `${miniBar(shareOf(noGuard), GOLD)}${pct(shareOf(noGuard))} of ${n0(fuel.fills)} fills`),
    card('Signed by the test account', `${n0(testF)} fill${s_(testF)}`, testF ? `${miniBar(shareOf(testF), GOLD)}${n0(testL)} L under “${esc(testGuards[0].guard)}”; counted in the cards above` : 'None'),
  ];
  const guardRows = pts.guards.map((g) => [isTestAccount(g.guard) ? `<b>${esc(g.guard)}</b>${accountTag(g.guard)}` : (!g.guard || /^none recorded$/i.test(g.guard) ? 'No guard recorded' : esc(proper(g.guard))),
    n0(g.fills), n0(g.litres), n0(g.notPosted), g.fills && g.guard && !/^none recorded$/i.test(g.guard) ? pct(g.notPosted / g.fills) : '–']);
  tblk('s2', 'Who witnessed the fills', `<h2>Who witnessed the fills</h2><div class="cards" style="--n:${guardCards.length};margin-bottom:3mm">${guardCards.join('')}</div>`,
    // (user, 30 Dec 2026: "Guard assigned at fuel point"; "the percentage they were absent")
    ['Guard assigned at fuel point', 'Fills', 'Litres', 'Not posted at<br>that fuel point', 'Percentage<br>absent'], guardRows,
    { widths: ['42%', '12%', '16%', '18%', '12%'], total: ['All guards', n0(fuel.fills), n0(wholeL(T.litres)), n0(notPosted), pct(fuel.fills ? notPosted / fuel.fills : 0)] });
  // No finding box under the checks (user, 30 Dec 2026: "remove this part")
  if (!landscape) {
    const checkCards = [
      card('Operator identified by face', pct(fuel.fills ? faceN / fuel.fills : 0), `${miniBar(fuel.fills ? faceN / fuel.fills : 0, NAVY)}${n0(faceN)} of ${n0(fuel.fills)} fills`),
      card('Probe matched the litres', withRead ? pct((sens.MATCH ?? 0) / withRead) : '–', `${miniBar(withRead ? (sens.MATCH ?? 0) / withRead : 0, NAVY)}${n0(sens.MATCH ?? 0)} of the ${n0(withRead)} fills it could read`),
      card('No probe fitted', `${n0(sens.NO_SENSOR ?? 0)} fills`, `${miniBar(fuel.fills ? (sens.NO_SENSOR ?? 0) / fuel.fills : 0, STEEL)}${pct(fuel.fills ? (sens.NO_SENSOR ?? 0) / fuel.fills : 0)} of fills could not be checked by a probe`),
    ];
    blk('s2', `<h2>How each fill was checked</h2><div class="cards" style="--n:3;margin-bottom:4mm">${checkCards.join('')}</div>${checksHtml}`);
  }

  // ── Section 3: utilisation and burn rates by machine type ─────────────────────────
  // No standard or actual L/h per type (user, 4 Dec 2026: "Remove them too", after "WE CAN JUST REMOVE THAT FROM
  // REPORT" on the summary's CASE 43 L/h). A type's rate is its machines' ratings averaged over the hours judged, e.g.
  // CASE 43.3 L/h from ratings of 20 to 100 L/h, and reads as one machine's rating or burn; vs std compares the same
  // litres without that average.
  // vs std and Above std on the monitored shifts only, as Section 1's machine tables (user, 30 Dec 2026: "use
  // monitored shifts only, like section 1"): a type's litres burned against its standard on those shifts, and the
  // litres over expected of its machines above standard (beyond the normal band), from the printed figures
  const typeShift = new Map();
  for (const r of ms.lh.rows) {
    const x = typeShift.get(r.group) ?? { consumedL: 0, standardL: 0, aboveL: 0, above: 0 };
    x.consumedL += r.consumedL; x.standardL += r.standardL;
    const a = r.work > 0 ? r.consumedL / r.work : null;
    if (a != null && r.rate > 0 && (a - r.rate) / r.rate > NORMAL_BAND) { x.aboveL += whole(r.consumedL) - whole(r.standardL); x.above += 1; }
    typeShift.set(r.group, x);
  }
  const typeVs = (g) => { const x = typeShift.get(g.group); return x?.standardL > 0 ? x.consumedL / x.standardL - 1 : null; };
  const typeAbove = (g) => typeShift.get(g.group)?.aboveL ?? 0;
  const allTypes = [...typeShift.values()].reduce((t, x) => ({ consumedL: t.consumedL + x.consumedL, standardL: t.standardL + x.standardL, aboveL: t.aboveL + x.aboveL }), { consumedL: 0, standardL: 0, aboveL: 0 });
  const useRows = planned.map((g) => [`<b>${esc(g.group)}</b>`, n0(g.machinesPlanned), n0(g.plannedH), g.untrackedH ? n0(g.untrackedH) : '–', n0(g.trackedH),
    n0(g.runH), runPct(g.runShare), typeVs(g) != null ? pct(typeVs(g), { signed: true }) : '–', typeAbove(g) ? n0(typeAbove(g)) : '–']);
  const useTotal = ['All types', n0(work.machines), n0(work.plannedH), n0(work.untrackedH), n0(work.trackedH), n0(work.runH), runPct(runShare),
    allTypes.standardL > 0 ? pct(allTypes.consumedL / allTypes.standardL - 1, { signed: true }) : '–', allTypes.aboveL ? n0(allTypes.aboveL) : '–'];
  // Bars in the run bands, as every planned-hours-run figure is coloured
  const runChart = hbars(planned.filter((g) => g.trackedH).sort((a, b) => b.runShare - a.runShare)
    .map((g) => ({ label: g.group, value: (g.runShare ?? 0) * 100, note: `${pct(g.runShare)} · ${n0(g.runH)} of ${n0(g.trackedH)} h`, fill: runBand(g.runShare ?? 0)[1] })),
  { w: W, row: 26, labelW: 150, right: 170, mx: 100, fmt: (v) => `${v}%`, ref: runShare != null ? runShare * 100 : null, refLabel: runShare != null ? `all types ${pct(runShare)}` : null });
  intro('s3', 'Section 3', 'Fleet utilisation and burn rates by machine type',
    // Utilisation only, the 48% alone (user, 30 Dec 2026: the types' own percentages beside it confuse, and the
    // fuel sentence read as if no machine was above standard)
    `Tracked machines worked ${pct(runShare)} of their planned hours${weakest.length ? `, with ${andList(weakest.map((g) => plural(g.group)))} the lowest` : ''}.`);
  blk('s3', `<h2>Planned hours worked, by machine type</h2>
<div class="sub">Hours the tracker logged inside each planned shift window, over the window’s planned hours; only machines with a tracker.</div>
${legend([...runKey('Hours worked', null), ['All types (dashed line)', INK, 'dash']])}
${runChart}`);
  // Under the type table, the planned hours its columns do not place (user, 3 Dec 2026, validating Section 3: Planned h
  // was 1,541 h more than No tracker h and Tracked h together, and nothing said why)
  const gapNote = (w) => {
    const gapH = whole(w.plannedH) - whole(w.untrackedH) - whole(w.trackedH);
    if (!(gapH > 0)) return '';
    const parts = [
      [whole(w.silentH), (h) => `${n0(h)} h on ${n0(w.states?.silent ?? 0)} shift${s_(w.states?.silent ?? 0)} when the tracker sent no engine hours`],
      [whole(w.openH), (h) => `${n0(h)} h on ${n0(w.states?.open ?? 0)} shift${s_(w.states?.open ?? 0)} with no shift window`],
      [whole(w.sharedH), (h) => `${n0(h)} h on plan lines that share a window with another line (Tracked h counts each window once)`],
    ].filter(([h]) => h > 0);
    // what is left is the windows' own length against their lines' planned hours
    const longer = parts.reduce((t, [h]) => t + h, 0) - gapH;
    const items = [...parts.map(([h, f]) => f(h)), ...(longer < 0 ? [`${n0(-longer)} h by which the windows ran shorter than planned`] : [])];
    return `<div class="note">Planned h is ${n0(gapH)} h more than No tracker h and Tracked h together: ${andList(items)}`
      + `${longer > 0 ? `, less ${n0(longer)} h by which the windows ran longer than planned` : ''}.</div>`;
  };
  // The types that ran least, as FactorySuite tells it (user, 3 Dec 2026, validating Section 3): machines planned but
  // not used, machines planned while its register had them down, trackers that missed a machine's work. Without the
  // register's status or the trackers' days, the advice stays general.
  const lowRunWords = (weak) => {
    if (!weak.length || !(weak[0].runShare < 0.5)) return null;
    const types = andList(weak.map((g) => plural(g.group)));
    const idleTypes = weak.filter((g) => g.idle?.machines > 0);
    const downs = [...weak.flatMap((g) => g.downPlanned ?? [])].sort((a, b) => b.plannedH - a.plannedH);
    const gaps = weak.flatMap((g) => g.trackerGap ?? []);
    if (!idleTypes.length && !downs.length && !gaps.length) return `Low run shares on ${types} are hire or ownership cost with no output: check breakdown and standby before adding machines.`;
    const idleH = whole(idleTypes.reduce((t, g) => t + g.idle.plannedH, 0));
    const downH = whole(downs.reduce((t, m) => t + m.plannedH, 0));
    const dn = downs.map((m, i) => `${esc(m.machine)} (${i ? 'since' : 'down since'} ${dm(m.since)})`);
    return [
      `${cap(types)} ran least.`,
      idleTypes.length ? `${cap(andList(idleTypes.map((g) => `${count(g.idle.machines)} of the ${n0(g.machinesPlanned)} ${plural(g.group)}`)))} drew no fuel and ran under ${IDLE_ENGINE_H} engine hours: ${n0(idleH)} planned hours on machines that were not used.` : '',
      dn.length ? `${dn.length > 3 ? `${dn.slice(0, 3).join(', ')} and ${count(dn.length - 3)} more` : andList(dn)} stayed on the plans for ${n0(downH)} h.` : '',
      gaps.length ? `${andList(gaps.map((m) => esc(m.machine)))} drew ${andList(gaps.map((m) => `${n0(m.litres)} L`))} while ${gaps.length === 1 ? 'its tracker' : 'their trackers'} logged under an hour: ${gaps.length === 1 ? 'that tracker needs' : 'those trackers need'} checking.` : '',
      idleTypes.length || dn.length ? 'Put unused machines to work, or take them off the plans, before adding more.' : '',
    ].filter(Boolean).join(' ');
  };
  // The type table, its gap note and the fleet box held back (user, 30 Dec 2026: "brings confusion and most is
  // repetition", "hide the box too, it repeats"); `heldBack` brings them back
  if (heldBack) tblk('s3', 'Use and burn rate against standard', `<h2>Use and burn rate against standard</h2>
<div class="sub">The vs std column compares litres burned on the checked shifts with the standard, each machine’s register rate × its engine hours; above std as in Section 1. Run&nbsp;% is coloured as in the chart above.</div>`,
  ['Machine type', 'Machines planned', 'Planned h', 'No tracker h', 'Tracked h', 'Run h', 'Run %', 'vs std', 'Above std (L)'], useRows,
  { total: useTotal });
  // Its own block, not the table's `post`: in November the table fills page 8 and three more lines under it split the
  // table, four rows and the total going over; as a block the note can lead the next page instead.
  const gap = gapNote(work);
  if (heldBack && gap) blk('s3', gap);
  const noTracker = untrackedGroups.filter((g) => g.untrackedH >= 500);
  // The untracked hours by type (fU, rounded to add up to the total): the large types by name, the rest together
  const uNamed = untrackedGroups.map((g, i) => [g, fU[i]]).filter(([g], i) => (noTracker.length ? g.untrackedH >= 500 : i === 0));
  const uRest = untrackedGroups.map((g, i) => [g, fU[i]]).filter(([g]) => !uNamed.some(([n]) => n === g));
  const uNamedWords = uNamed.map(([g, h]) => `${plural(g.group)} ${n0(h)} h`);
  const uRestWords = !uRest.length ? '' : uRest.length === 1 ? `${plural(uRest[0][0].group)} ${n0(uRest[0][1])} h`
    : `${n0(uRest.reduce((t, [, h]) => t + h, 0))} h on ${uRest.length <= 3 ? andList(uRest.map(([g]) => plural(g.group))) : `${count(uRest.length)} other types`}`;
  const fleetBox = [
    lowRunWords(weakest),
    work.untrackedH ? `${n0(whole(work.untrackedH))} planned hours are on machines with no tracker (${uRestWords ? `${uNamedWords.join(', ')}, and ${uRestWords}` : andList(uNamedWords)}), so neither their hours nor their fuel can be checked.` : null,
    loose ? `Checked shifts burned ${pct(shiftRatio)} of the register standard: confirm the rates with dip tests before using them to measure losses.` : null,
  ].filter(Boolean);
  if (heldBack && fleetBox.length) blk('s3', `<div class="box"><b class="h">Reading the fleet picture</b>\n${fleetBox.join('\n')}</div>`);

  // ── Section 4: work-plan delivery ───────────────────────────────────────────────
  const deptRows = [...depts].sort((a, b) => b.plannedH - a.plannedH).map((d) => [`<b>${esc(d.name)}</b>`, n0(d.machines), n0(d.lines), n0(d.plannedH), d.untrackedH ? n0(d.untrackedH) : '–',
    d.trackedH ? n0(d.trackedH) : '–', d.trackedH ? n0(d.runH) : '–', runPct(d.share), n0(d.ran), n0(d.notRun)]);
  const deptTotal = ['Total', n0(work.machines), n0(work.lines), n0(work.plannedH), n0(work.untrackedH), n0(work.trackedH), n0(work.runH), runPct(runShare), n0(st.ran), n0(st['not-run'])];
  // Section 4's chart, the operator's "Gantt chart" (2 Dec 2026), in machine hours since no output is
  // recorded: of the shifts the trackers could check, the share that started and the share of planned hours run
  const dd = [...depts].sort((a, b) => (b.share ?? -1) - (a.share ?? -1)).map((d) => {
    const shifts = d.ran + d.notRun;
    if (!(shifts && d.trackedH)) return { label: d.name, empty: `no tracker on its planned machines: ${n0(d.untrackedH)} planned hours cannot be checked` };
    const [, fill, txt] = runBand(d.share);
    return { label: d.name, a: d.ran / shifts, b: d.share, aWord: 'started', bWord: 'run', bFill: fill, bText: txt };
  });
  const OUT = work.output ?? {};
  const outRows = Object.keys(OUT).sort((a, b) => (deptWork[b]?.plannedH ?? 0) - (deptWork[a]?.plannedH ?? 0)).map((name) => {
    // every unit the plans used (user, 3 Dec 2026: the four largest alone hid Factory's hours, tonnes and metres)
    const items = Object.entries(OUT[name]).filter(([u]) => u && u !== 'null' && u !== 'None');
    return [`<b>${esc(name)}</b>`, items.map(([u, v]) => `${n0(v)}&nbsp;${esc(u)}`).join(' · '), '–', '–'];
  });
  // Beside each machine, what the register and the pumps record of it (user, 3 Dec 2026)
  // a machine down that also drew fuel shows both (user, 30 Dec 2026: FT-12 drew 344 L on 4 Dec, down from 8 Dec)
  const records = (x) => (x.downSince ? `${x.litres > 0 ? `Drew ${n0(x.litres)} L; down` : 'Down'} since ${dm(x.downSince)}` : x.litres > 0 ? `Drew ${n0(x.litres)} L` : x.litres === 0 ? 'No fuel drawn' : '–');
  const never = (work.neverRan ?? []).slice(0, 12).map((x) => [esc(x.machine), esc(x.dept), n0(x.shifts), records(x)]);
  const field = rep.field ?? {};
  const q = (s) => `“${esc(s)}”`;
  // Planned quantities to check, line by line (opsReport outputChecks); a report made before the lines were sent
  // keeps the old reading, a department's km or litres in the millions
  const checks = work.outputChecks;
  const checkWords = checks ? checks.map((c) => {
    if (c.kind === 'distance') {
      return c.lines === 1 ? `one ${esc(c.dept)} ${q(c.activity)} line enters ${n0(c.quantity)} km for one shift`
        : `${n0(c.lines)} ${esc(c.dept)} ${q(c.activity)} lines enter ${n0(c.least)} km or more for one shift (${n0(c.quantity)} km in all)`;
    }
    if (c.kind === 'line') return `${esc(c.machine)} (${esc(c.dept)}) enters ${n0(c.quantity)} ${esc(c.unit)} in ${n0(c.hours)} h, ${n0(c.times)} times the rate of the other ${q(c.activity)} lines`;
    return `${esc(c.dept)} enters ${q(c.unit)} for ${andList(c.beside.map(q))} and also on ${n0(c.lines)} ${andList(c.activities.map(q))} line${s_(c.lines)}, about ${n0(c.typical)} a shift`;
  }) : null;
  const semis = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join('; ')}; and ${xs[xs.length - 1]}` : xs[0] ?? '');
  const implausible = checks ? [] : Object.entries(OUT).flatMap(([name, u]) => [
    (u.km ?? 0) > 50_000 ? `${esc(name)}: ${n0(u.km)} km` : null,
    (u.L ?? 0) > 1_000_000 ? `${esc(name)}: ${n0(u.L)} L` : null,
  ]).filter(Boolean);
  intro('s4', 'Section 4', 'Work-plan delivery: what the trackers can confirm',
    `${n0(work.lines)} approved machine-shifts planned ${n0(work.plannedH)} h from ${dm(work.from)}. The trackers could check ${n0(judgedShifts)} of them: ${n0(st.ran)} ran and ${n0(st['not-run'])} never started. `
    + (rep.output ? 'Actual output was reviewed for part of them and follows the machine hours.'
      : 'The plan lines hold planned output but no actual output yet, so delivery can be measured in machine hours only.'));
  if (dd.length) {
    blk('s4', `<h2>Shifts started and planned hours worked, by department</h2>
<div class="sub">Of the ${n0(judgedShifts)} machine-shifts the trackers could check: the share that started and the share of their planned hours worked.</div>
${legend([['Shifts started', STEEL, 'dot'], ...runKey('Hours worked'), ['Started, ran short', LIGHT, 'bar'], [`All departments (${pct(runShare)})`, INK, 'dash']])}
${dumbbell(dd, { w: W, row: 21, ref: runShare })}`);
  }
  tblk('s4', 'Planned machine-shifts by department', `<h2>Planned machine-shifts against the trackers, by department</h2>`,
  ['Department', 'Machines', 'Shifts', 'Planned h', 'No tracker h', 'Tracked h', 'Worked h', 'Worked %', 'Shifts started', 'Not started'], deptRows,
  { total: deptTotal, post: `<div class="note">${st.silent} shifts are on machines whose tracker sent no engine hours in the window and ${st.open} have no window kept yet; they count in neither column.</div>` });
  // With an output log the pages after it compare planned with actual, so the plan's own quantities are not listed
  if (!rep.output) tblk('s4', 'Planned output on the approved plans', `<h2>Planned output on the approved plans</h2>
<div class="sub">The quantities the plan lines set out, by unit as entered. Reported and verified output are not recorded anywhere yet.</div>`,
  ['Department', 'Planned output (as entered)', 'Reported', 'Verified'], outRows, { align: ['l', 'l', 'c', 'c'], widths: ['16%', '64%', '10%', '10%'] });
  const gap4 = [
    'Delivery is best measured as verified output against plan. That needs actual output per line and a verification record'
      // none recorded is said plainly (user, 30 Dec 2026: "the field audits (0) and field checks (0) … are the only
      // records of the kind" read as if there were some)
      + (field.audits != null && field.checks != null
        ? (!field.audits && !field.checks ? '; no field audits or field checks were recorded this month'
          : `; the field audits (${field.audits}) and field checks (${field.checks}) this month${field.auditsTest || field.checksTest ? ` were entered as “Test Data” (${field.auditsTest} and ${field.checksTest})` : ' are the only records of the kind'}`)
        : '') + '.',
    checkWords?.length ? `Some planned quantities need checking at plan entry: ${semis(checkWords)}.` : null,
    implausible.length ? `Some planned quantities are not credible as entered (${implausible.join('; ')}), so the units need checking at plan entry.` : null,
  ].filter(Boolean).join('\n');
  const neverTable = never.length ? table(['Machine', 'Department', 'Tracked shifts', 'Register and pump'], never, { align: ['l', 'l', 'r', 'l'], widths: ['19%', '25%', '22%', '34%'] }) : '<p class="none">Every tracked machine started at least one planned shift.</p>';
  // The "Data gap: output" box held back (user, 30 Dec 2026: "remove the whole box"); `heldBack` brings it back
  blk('s4', heldBack && !rep.output ? `<h2>Planned and tracked, but never started</h2><div class="cols">
<div>${neverTable}</div>
<div><div class="box alert"><b class="h">Data gap: output</b>
${gap4}</div></div>
</div>` : `<h2>Planned and tracked, but never started</h2>${neverTable}`);
  if (rep.output) outputBlocks(rep.output, { blk, tblk, intro, landscape });

  // ── Section 5: supervisors and planning discipline ──────────────────────────────────
  const ot = plans.onTime;
  const otChart = hbars(ot.map((r) => ({ label: r.label, value: r.onTime, note: `${r.onTime}/${r.days}`, alt: r.days ? r.onTime / r.days < 0.5 : false })),
    { w: W, row: 23, labelW: 160, right: 70, mx: plans.days || 1, fmt: (v) => String(v) });
  const sup = Object.entries(work.bySupervisor).map(([name, s]) => [name, s, s.ran + s.notRun]).filter(([, , j]) => j >= 10)
    .sort((a, b) => (a[1].trackedH ? a[1].runH / a[1].trackedH : 0) - (b[1].trackedH ? b[1].runH / b[1].trackedH : 0));
  // every supervisor who can be scored (user, 30 Dec 2026: "show all 20"; the 16-row limit cut the strongest)
  const supRows = sup.map(([name, s, j]) => [`<b>${esc(proper(name) || 'No supervisor')}</b>`, esc(work.supervisorDept[name] ?? ''), n0(s.lines), n0(s.plannedH), n0(j), n0(s.ran), n0(s.notRun),
    s.trackedH ? runPct(s.runH / s.trackedH) : '–']);
  // the supervisors the table cannot score, named in one line under it (user, 30 Dec 2026: "add the line")
  const unscored = Object.entries(work.bySupervisor).map(([name, s]) => [name, s, s.ran + s.notRun]).filter(([, , j]) => j < 10)
    .sort((a, b) => b[1].plannedH - a[1].plannedH || a[0].localeCompare(b[0]));
  const unscoredNote = (() => {
    if (!unscored.length) return '';
    const shifts = unscored.reduce((t, [, s]) => t + s.lines, 0);
    const hours = unscored.reduce((t, [, s]) => t + s.plannedH, 0);
    const named = unscored.slice(0, 5).map(([name, s]) => `${esc(proper(name) || 'No supervisor')} (${work.supervisorDept[name] ? `${esc(work.supervisorDept[name])}, ` : ''}${n0(s.plannedH)} h)`);
    const rest = unscored.length - named.length;
    const who = unscored.length === 1 ? 'supervisor whose machines have' : 'supervisors whose machines have';
    return `<div class="note">Not in the table: ${n0(unscored.length)} ${who} no tracker or fewer than 10 tracked shifts, with ${n0(shifts)} shift${s_(shifts)} and ${n0(hours)} planned hours: ${rest > 0 ? `${named.join(', ')} and ${n0(rest)} other${s_(rest)}` : andList(named)}.</div>`;
  })();
  const lowest = [...ot].slice(1).sort((a, b) => a.onTime - b.onTime).slice(0, 3);
  intro('s5', 'Section 5', 'Planned Activities',
    ot.length ? `Plans were sent by 16:00 the day before on ${plans.onTimeTotal} of ${plans.cells} department-days (${pct(ontime)}). ${esc(ot[0].label)} was on time ${ot[0].onTime} days of ${ot[0].days}`
      + (lowest.length ? `; ${andList(lowest.map((r) => `${esc(r.label)} ${r.onTime}`))}.` : '.') : 'No work plan was made this month.');
  blk('s5', `<h2>Plans sent by the 16:00 cut-off</h2><div class="sub">Days on time, ${dm(plans.from)}–${dm(plans.to)} (${plans.days} days). Gold: on time on fewer than half the days.</div>${ot.length ? otChart : '<p class="none">No plans.</p>'}`);
  tblk('s5', 'Supervisor scorecard', `<h2>Supervisor scorecard</h2>
<div class="sub">The supervisor named on each approved plan line; shifts the trackers could check (10 or more), weakest first. Plans on time are counted per department, not per supervisor. Hours run: red under 50%, gold 50–74%, green 75% or more, as in Sections 3 and 4.</div>`,
  ['Supervisor', 'Department', 'Shifts', 'Planned h', 'Tracked shifts', 'Ran', 'Not started', 'Hours worked'], supRows,
  { align: ['l', 'l', 'r', 'r', 'r', 'r', 'r', 'r'], widths: ['22%', '14%', '9%', '11%', '12%', '9%', '11%', '12%'], post: unscoredNote });

  // ── Section 6: driver and operator behaviour ──────────────────────────────────────
  const HIGHSET = new Set(['No seat belt', 'Phone use']);
  const typeChart = hbars(br.byType.map(([t, n]) => ({ label: t, value: n, note: n0(n), alt: HIGHSET.has(t) })), { w: W, row: 23, labelW: 160, right: 70, fmt: (v) => String(v) });
  const highUnits = br.top.filter((r) => r.high > 0).slice(0, 6).map((r) => [`<b>${esc(unitRef(r.plate))}</b>`, esc(r.group), esc(r.dept), n0(r.engineH), n0(r.belt), n0(r.phone), n0(r.speed), n0(r.harsh), `<b>${n0(r.total)}</b>`]);
  const opName = (o) => esc(proper(String(o.name).split(' - ')[0]));
  const worstOps = ops.worst.map((o, i) => [String(i + 1), `<b>${opName(o)}</b>`, esc(o.machine), esc(o.dept), n0(o.hours), n0(o.harsh), n0(o.belt + o.phone), n0(o.total), toFixedEven(o.per100h, 0)]);
  const bestOps = ops.best.map((o, i) => [String(i + 1), `<b>${opName(o)}</b>`, esc(o.machine), esc(o.dept), n0(o.hours), '0', '0', '0', '0']);
  const harshAll = (bytype['Harsh acceleration'] ?? 0) + (bytype['Harsh braking'] ?? 0);
  const onGroup = topAlarmGroup && topAlarmGroup.high > 0 ? topAlarmGroup : null;
  intro('s6', 'Section 6', 'Driver and operator behaviour',
    `${n0(br.total)} breaches on ${br.units} units.`
    + (high ? ` ${n0(high)} were high-severity (no seatbelt, phone use), raised by the ${br.cameras} dashcams${br.camFrom ? ` since ${dm(br.camFrom)}` : ''}${onGroup ? `, and ${n0(onGroup.high)} of them were on ${plural(onGroup.label)}` : ''}.` : ''));
  if (br.byType.length) {
    blk('s6', `<h2>Breaches by type</h2>
<div class="sub">Overspeeds and harsh driving for the whole month${br.camFrom ? `; dashcam alarms from ${dm(br.camFrom)}` : ''}.</div>
${legend([['High severity', GOLD], ['Other breaches', NAVY]])}
${typeChart}`);
  }
  tblk('s6', 'Units with the most high-severity alarms', '<h2>Units with the most high-severity alarms</h2>',
    ['Unit', 'Type', 'Department', 'Engine h', 'No seatbelt', 'Phone', 'Speeding', 'Harsh', 'All'], highUnits,
    { align: ['l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r'],
      post: kasulu ? '<div class="note">Trucks and light vehicles have no driver recorded at Kasulu, so their alarms can be traced to a unit and a time but not yet to a person.</div>' : '' });
  tblk('s6', 'Operators on the work plan', `<h2>Operators on the work plan</h2>
<div class="sub">Operators with 50 hours or more inside their planned windows. Hours: tracker engine hours in those windows.</div>`,
  ['#', 'Operator', 'Machine', 'Department', 'Hours', 'Harsh', 'High-severity', 'All', 'Per 100 h'],
  [...(worstOps.length ? [{ group: 'Highest breach rate' }, ...worstOps] : []), ...(bestOps.length ? [{ group: 'No breach, most hours' }, ...bestOps] : [])],
  { align: ['l', 'l', 'l', 'l', 'r', 'r', 'r', 'r', 'r'], widths: ['4%', '28%', '10%', '14%', '8%', '7%', '12%', '6%', '11%'] });
  const notCounted = br.notCounted.reduce((t, [, n]) => t + n, 0);
  blk('s6', `<div class="box"><b class="h">How breaches are counted${harshAll && br.harshMTR / harshAll > 0.5 ? ', and a caution' : ''}</b>
Breaches: overspeeds, harsh acceleration or braking (trackers), and the dashcams’ no-seatbelt, phone, smoking and camera-covered alarms; lane-departure and collision warnings (${n0(notCounted)})${br.eyesClosing ? ` and eyes-closing alarms (${n0(br.eyesClosing)})` : ''} are not counted.
An operator is the one on the machine’s plan line when the event fell inside the planned window (${n0(ops.attributed)} of ${n0(br.total)} events); ${ops.withNone} of the ${ops.eligible} operators with 50 h or more had none.
${harshAll && br.harshMTR / harshAll > 0.5 ? `${n0(br.harshMTR)} of the ${n0(harshAll)} harsh events are on the Mahindra tractors (MTR) working fields: rough ground can trip the sensor, so check the threshold before treating them as driving.` : ''}
</div>`);

  // ── Section 7: recommendations ──────────────────────────────────────────────────
  const acts = [
    ['Fleet', 'Test and improve the accuracy of the GPS sensors and accelerometers.', 'Fleet Monitoring', by14, 'Tracker readings must be accurate'],
    top ? ['Fuel', top.judgedOn === 'refills' ? `Dip-test ${esc(top.ref)} and confirm its rating; reconcile its ${n0(top.fills ?? top.refills)} fills to its ${topHours ? 'hour meter' : 'odometer'}.` : `Dip-test ${esc(top.ref)} and confirm its rating against its ${top.shifts} checked shifts.`,
      'Fuel & Logistics Manager', by7, `${n0(top.excessL)} L above std`] : null,
    loose && farBelow.length ? ['Fuel', `Re-rate the register’s standards from measured burn, starting with ${andList(farBelow.map((g) => plural(g.group)))}.`, 'Plant Manager', byEnd, `checked at ${pct(shiftRatio)} of std`] : null,
    qty ? ['Fuel', 'Investigate the bowser fills with a sensor mismatch or a bowser-meter flag, bowser by bowser.', 'Fuel & Logistics Manager', by14, `${n0(qty)} fills flagged`] : null,
    untrackedShare != null && untrackedShare >= 0.1 && fitGroups.length ? ['Fleet', `Fit trackers or hour-meter feeds on ${andList(fitGroups.slice(0, 2).map(groupName))}.`, 'Fleet Monitoring', byEnd, `${n0(work.untrackedH)} planned h unseen`] : null,
    ontime != null && ontime < 0.8 ? ['Planning', 'Enforce the 16:00 cut-off: late plans escalated to the department head the same day.', 'Operations Director', 'Immediate', `${pct(ontime)} on time`] : null,
    worstStart ? ['Planning', `${esc(andList([worstStart.name, ...weakest.map((g) => plural(g.group))]))}: explain the shifts that never started (breakdown, standby, no operator).`, `${esc(worstStart.name)} head, Workshop`, by14, `${n0(worstStart.notRun)} ${esc(worstStart.name)} shifts`] : null,
    high && onGroup ? ['Safety', `Seatbelt and phone use on the ${plural(onGroup.label)}: brief drivers, then name drivers per shift so alarms reach a person.`, 'HSE Manager', by14, `${n0(high)} high-severity alarms`] : null,
    rep.output ? ['Data', 'Record actual output for every approved shift, so delivery can be measured across the whole plan.', 'Project Controls', byEnd, `${pct(rep.output.shifts / rep.output.approved)} of shifts reviewed`]
      : ['Data', 'Record actual output per plan line and a verification record, so delivery can be measured in output as well as hours.', 'Project Controls', byEnd, 'output unmeasured'],
  ].filter(Boolean);
  // Section 7 and the Definitions appendix taken out (user, 30 Dec 2026: "remove the last two pages, recommendations
  // and definitions"); the `actions` option, as for Recommended actions, brings them back
  if (SHOW_ACTIONS) {
  intro('s7', 'Section 7', 'Recommendations and 30-day action plan');
  tblk('s7', '30-day action plan', '', ['#', 'Area', 'Action', 'By', 'Why'], acts.map(([a, b, c, , e], i) => [String(i + 1), `<b>${a}</b>`, b, c, e]),
    { align: ['l', 'l', 'l', 'l', 'l'], widths: ['4%', '10%', '48%', '22%', '16%'] });
  blk('s7', `<h2>Using this report as a daily, weekly and monthly pack</h2>
${table(['Cadence', 'What to review', 'Audience'], [
    ['<b>Daily</b>', 'Plans sent by 16:00 · fills with a quantity flag, by bowser · shifts that did not start · high-severity dashcam alarms', 'Department heads, fuel controller'],
    ['<b>Weekly</b>', 'Fuel above standard by machine · planned hours run by department and supervisor · repeat flags by guard and bowser', 'Operations Director'],
    ['<b>Monthly</b>', 'This report: fuel issued against requests and standard, planned hours run, controls on the records, action plan status', 'Executive management'],
  ], { align: ['l', 'l', 'l'], widths: ['12%', '62%', '26%'] })}`);

  // ── Appendix: definitions ───────────────────────────────────────────────────
  const defs = [
    ['Fuel issued', `Every pump fill (SIV), by the department on the fill.${fuel.from && fuel.from > rep.period.firstDay ? ` Pump records start ${dm(fuel.from)}.` : ''}`],
    ['Requested', 'The litres on the fuel request each fill answered. A full-tank request with no litres counts as the machine’s tank size, from the machine register or else the tracker; with neither known it carries none.'],
    ['Checked against standard, above standard', 'A planned machine is checked on its shifts: the fuel the tank sensors measured against the tracker’s engine hours, never more than the shift window, × the standard L/h. Any other machine is checked on the month as one block: the hours or km its meter recorded, from the reading at the fill before the 1st to the latest, against all the fuel issued in between, at the standard rate; at least 5 fills (3 for CASE tractors); without meter readings, the tracker’s hours or km. A shift or a month above 5× or below 0.1× standard is a reading error and is left out. Above standard is net: a machine’s shifts under standard offset its shifts above it.'],
    ['Planned hours: worked and not worked', 'Approved plan lines only. Worked: hours the tracker logged inside each planned window, capped at the window; not worked: the rest of those windows’ planned hours. Ran: 15 minutes or more on the tracker’s engine-hour counter, or 1 km or more moved by a machine that travels to work.'],
    ['Plans submitted on time', 'A department-day whose plans were all sent (or approved) by 16:00 the day before, as the planning board counts it. A plan left undecided past its day still counts as sent; a plan added after the cut-off makes the day late.'],
    ['Planned hours: not monitored', 'Planned hours outside the tracked shift windows: machines with no monitored tracker, trackers that sent no engine hours, shifts with no window, and plan lines that share a window with another. With the tracked hours they make up the planned hours.'],
    ['Fill with a quantity discrepancy', 'A fill whose SIV carries a quantity flag: the probe disagreed with the litres (a sensor mismatch), the bowser meter had a gap, went back or disagreed, or the fill was more than the planned litres. Fills over the tank’s room are in Section 2, not here: a fill larger than the probe’s free room before it by more than 5% and 5 L.'],
    ['Policy breach', 'Overspeed (Speed report), harsh acceleration or braking (trackers), and the dashcams’ no-seatbelt, phone, smoking and camera-covered alarms. Eyes-closing (fatigue) alarms are not counted. High severity: seatbelt, phone.'],
  ];
  intro('app', 'Appendix', 'Definitions', null, true);
  tblk('app', 'Definitions', '', ['Term', 'Meaning'], defs.map(([a, b]) => [`<b>${a}</b>`, b]), { align: ['l', 'l'], widths: ['22%', '78%'] });
  }

  // ── The document ────────────────────────────────────────────────────────────
  const tpl = `<template id="tpl-page"><section class="page"><div class="lh"><img class="rai" src="${logos.rai}" alt="Rai Group"><div class="sec"></div><img class="ogc" src="${logos.ogc}" alt="OGC Monitoring"></div><div class="body"></div><div class="foot"><span>${esc(FOOT)}</span><span class="pn"></span></div></section></template>`;
  const flow = `<div id="flow">${blocks.map(srcHtml).join('\n')}<div class="src" data-cont><h2>Sample<span class="contd">continued</span></h2></div></div>`;
  const reportNo = reportNumber('OPR', orgCode, now);
  return {
    reportNo,
    filename: `Operations-Performance-Report-${String(orgCode ?? 'fleet').toUpperCase()}-${rep.period.key}.pdf`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Operations Performance Report — ${esc(ORG)} — ${esc(MONTH)}</title><style>${CSS}${landscape ? LANDSCAPE_CSS : ''}</style></head>`
      + `<body>${cover}${tpl}${flow}<script>(${packOps.toString()})(document);</script></body></html>`,
  };
}
