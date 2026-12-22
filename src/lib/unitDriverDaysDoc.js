// Drivers › By unit as a letterhead PDF (operator, 2026-12-22: "implement the
// report generation similar to what we have in analytics"). Drawn by the
// server (POST reports/document.pdf) like the Analytics tab's Drivers report,
// and read off the same driver-days payload the page shows, so the two agree
// day for day. Pure: nothing here fetches.

import { reportNumber } from './reportLetterhead';
import { drawable, notesBlocks } from './driverReportDocs';
import { heldLabel, nameOf, driverTally, periodSummary, hasCounts, SOURCE_LABEL } from './unitDriverDays';

const num = (n) => Number(n ?? 0).toLocaleString('en-GB');
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const cell = (text, bold = false) => ({ text: drawable(text), ...(bold ? { bold: true } : {}) });
/** YYYY-MM-DD → DD/MM/YYYY. */
const dmy = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '-');
const span = (from, to) => (from === to ? dmy(from) : `${dmy(from)} – ${dmy(to)}`);
const weekday = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
/** A count, '-' where the gate log could not be read. */
const count = (n) => (n == null ? '-' : num(n));
const sumOf = (days, k) => days.reduce((n, d) => n + (Number(d[k]) || 0), 0);

/**
 * `data` is GET vehicles/:id/driver-days; `who` the page's words for the
 * people (driver or operator). Portrait: 184 mm inside the margins.
 */
export function unitDaysDoc(data, { fleet, orgCode, who, now = Date.now() }) {
  const days = data?.days ?? [];
  const plate = data?.plate ?? '';
  const period = span(data?.from, data?.to);
  const summary = periodSummary(days);
  const tally = driverTally(days);
  const counts = hasCounts(days);
  const gateRead = counts && days.every((d) => d.signOuts != null);
  const title = who.title;
  const many = who.many.charAt(0).toUpperCase() + who.many.slice(1);

  const figures = [
    { label: `Days with a ${who.one}`, value: `${num(summary.covered)} of ${num(summary.total)}` },
    { label: 'Days without', value: num(summary.gaps), ...(summary.gaps > 0 ? { flag: true } : {}) },
    { label: many, value: num(tally.length) },
    { label: 'Handovers', value: num(summary.handovers) },
    ...(counts ? [
      { label: 'Sign-outs', value: gateRead ? num(sumOf(days, 'signOuts')) : '-' },
      { label: 'Sign-ins', value: gateRead ? num(sumOf(days, 'signIns')) : '-' },
      { label: 'Dispatches', value: num(sumOf(days, 'dispatches')) },
    ] : []),
  ];

  const dayCols = counts
    ? [{ w: 24 }, { w: 48, wrap: true }, { w: 40, wrap: true }, { w: 24, wrap: true },
      { w: 16, align: 'right' }, { w: 16, align: 'right' }, { w: 16, align: 'right' }]
    : [{ w: 28 }, { w: 64, wrap: true }, { w: 60, wrap: true }, { w: 32, wrap: true }];
  const dayHead = ['Date', title, 'On the unit', 'Source', ...(counts ? ['Sign-outs', 'Sign-ins', 'Dispatches'] : [])];
  const dayRows = [];
  for (const d of days) {
    const tail = (first) => (counts ? (first
      ? [cell(count(d.signOuts)), cell(count(d.signIns)), cell(num(d.dispatches))]
      : [cell(''), cell(''), cell('')]) : []);
    const date = `${weekday(d.day)} ${dmy(d.day)}`;
    if (!d.drivers.length) {
      dayRows.push([cell(date, true), cell(`No ${who.one} recorded`), cell(''), cell(''), ...tail(true)]);
      continue;
    }
    d.drivers.forEach((x, i) => {
      const back = x.returnedAt ? `, signed in at the yard ${new Date(Date.parse(x.returnedAt) + 3 * 3_600_000).toISOString().slice(11, 16)}` : '';
      dayRows.push([
        cell(i === 0 ? date : '', i === 0),
        cell(`${nameOf(x)}${x.employeeId ? ` #${x.employeeId}` : x.role ? ` (${x.role})` : ''}`, true),
        cell(`${heldLabel(x, d.day)}${back}`),
        cell(SOURCE_LABEL[x.source] ?? x.source),
        ...tail(i === 0),
      ]);
    });
  }
  if (counts && days.length) {
    dayRows.push([cell('Total', true), cell(''), cell(''), cell(''),
      cell(gateRead ? num(sumOf(days, 'signOuts')) : '-', true),
      cell(gateRead ? num(sumOf(days, 'signIns')) : '-', true),
      cell(num(sumOf(days, 'dispatches')), true)]);
  }

  const blocks = [
    { kind: 'h2', title: '1. Overview', aside: period },
    { kind: 'figures', items: figures },
    { kind: 'h2', title: `2. ${many}`, aside: plural(tally.length, who.one) },
    tally.length
      ? { kind: 'table', cols: [{ w: 10, align: 'right' }, { w: 124, wrap: true }, { w: 50, align: 'right' }],
        head: ['#', title, 'Days on the unit'], size: 9,
        rows: tally.map((t, i) => [cell(i + 1), cell(t.name, true), cell(`${num(t.days)} of ${num(summary.total)}`)]) }
      : { kind: 'none', text: `No ${who.one} was recorded on ${plate} in the period.` },
    { kind: 'h2', title: '3. Day by day', aside: plural(days.length, 'day') },
    days.length
      ? { kind: 'table', cols: dayCols, head: dayHead, size: 7.8, rows: dayRows }
      : { kind: 'none', text: 'No days in the period.' },
    { kind: 'note', text: `On the unit is when the unit was under the ${who.one}'s name that day: a dispatch run holds its truck until the next dispatch, so all day can include time in the yard.` },
    ...(counts ? [{ kind: 'note', text: 'Sign-outs and sign-ins are the gate\'s own events for the unit, one crossing counted once. Dispatches are the dispatch and sales runs that started that day. Gate events are kept for 90 days.' }] : []),
    ...(data?.workPlansOk === false ? [{ kind: 'note', text: 'FactorySuite work plans could not be read, so planned operators may be missing.' }] : []),
    ...notesBlocks(4),
  ];

  return {
    title: `${many.toUpperCase()} BY UNIT`,
    docName: `${many} by unit ${plate}`,
    filename: `${many} by unit ${plate.replace(/\s+/g, '')} ${data?.from} to ${data?.to}`,
    reportNo: reportNumber('DU', orgCode, now),
    date: dmy(data?.to),
    meta: [
      { label: 'Fleet', value: drawable(fleet) },
      { label: 'Unit', value: drawable(plate) },
      { label: 'Period', value: drawable(period) },
      { label: many, value: num(tally.length) },
    ],
    blocks,
    footer: drawable(`${fleet} · ${plate} · ${many} by unit · ${period}`),
    landscape: false,
  };
}
