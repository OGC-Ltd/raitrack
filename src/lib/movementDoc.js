// The Movements PDF laid out here, as the sheet the server draws (operator,
// 4 Nov 2026: "take the drawing from the server to the front end for now"),
// so the page decides its colours: Menengai's Van Sales at the Nairobi depot
// are blue (lib/movementDepots), which the server's movements PDF cannot be
// told. The server still draws it, on its letterhead, from this document
// (POST reports/document.pdf, the same as the other edited reports), so the
// PDF looks as it did: the title, the details, the overview, a section per
// grouping, the rows' tints and the Location fills.
//
// It takes what the page sent before (lib/movementReport pdfRequests): one
// request a day, or outside Menengai one per vehicle type a day. Several make
// one PDF, a coloured bar over each.
//
// Pure: no React, no network.

import { MOMBASA_LOADING, MOVING_KMH, stamp, countRows, directionWords, distanceText, fuelText, consumptionText, SHOW_CONSUMPTION, SHOW_FUEL_USED } from './movementReport';
import { depotAt } from './movementDepots';
import { pickedEvents, countByUnit, countCell, eventsFor, eventSections, SHEET_COUNTS } from './movementEvents';

const TZ = 'Africa/Nairobi';
const DASH = '-';
/** The server's fills (fleet-server movement-report.pdf): Location cells, then the rows' tints. */
export const FILL = { loading: '#f8c08a', morl: '#fbe36b', moving: '#b5dfa6' };
export const TINT = { to: '#e3f1dc', from: '#fbe4d3', at: '#fdf3c9' };

const parts = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
}).formatToParts(ms).map((p) => [p.type, p.value]));
const hm = (ms) => { const p = parts(ms); return `${p.hour}:${p.minute}hrs`; };
const dateOf = (ms) => { const p = parts(ms); return `${p.day}/${p.month}/${p.year}`; };
const longDay = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(ms);
const hoursWords = (h) => `${Number.isInteger(h) ? h : Number(h).toFixed(1)} hour${h === 1 ? '' : 's'}`;
const num = (n) => Number(n ?? 0).toLocaleString('en-GB');

/** "1 hour, 2 Nov 2026, 07:00hrs – 08:00hrs"; a window over midnight names both days. */
export function windowText(r) {
  const sameDay = longDay(r.from) === longDay(r.to - 1);
  return `${hoursWords(r.hours)}, ${longDay(r.from)}, ${hm(r.from)} – ${sameDay ? '' : `${longDay(r.to)}, `}${hm(r.to)}`;
}

const metres = (a, b) => {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
};
const loading = (row) => row.lastAt != null && !row.stale && row.lat != null && row.lng != null
  && metres(row, MOMBASA_LOADING) <= MOMBASA_LOADING.radiusM;
const moving = (row) => row.lastAt != null && !row.stale && row.state !== 'stopped' && row.state !== 'no-fix' && (row.speedKmh ?? 0) >= MOVING_KMH;

/** A row's Location fill, as the screen and the server order them: Mombasa, MORL, a depot, moving. */
export function locationFill(row, groupName, depots = []) {
  if (loading(row)) return FILL.loading;
  if (row.state === 'at') return FILL.morl;
  const d = depotAt(row, groupName, depots);
  if (d) return d.fill;
  return moving(row) ? FILL.moving : undefined;
}

// Distance and Fuel used after Speed (operator, 5 Nov 2026). With them, a sheet
// carrying event counts too is printed landscape (sheetIsWide), or Location
// would have no room left on a portrait page.
// Consumption after Fuel used (operator, 5 Nov 2026), headed "km/L" on the page
// so Location keeps its room: the figure alone, "6.7"
// The unit table's columns, in the order they are printed. Grouping is `fixed`: it
// names the row, so it cannot be left out. The operator picks the rest before
// running (operator, 15 Dec 2026: "provide option for someone to mark columns they
// want to generate in a report"); `columns` is their keys, and leaving it out keeps
// every column, so nothing that does not pass it changes.
const SHEET_COLUMNS = [
  { key: 'grouping', head: 'Grouping', label: 'Grouping', col: { w: 38, wrap: true }, fixed: true },
  { key: 'lastAt', head: 'Last coordinates', label: 'Last coordinates', col: { w: 29 } },
  { key: 'location', head: 'Location', label: 'Location', col: { w: 0, wrap: true } },
  { key: 'speed', head: 'Speed', label: 'Speed', col: { w: 15, align: 'right' } },
  { key: 'distance', head: 'Distance', label: 'Distance', col: { w: 15, align: 'right' } },
  ...(SHOW_FUEL_USED ? [{ key: 'fuel', head: 'Fuel used', label: 'Fuel used', col: { w: 16, align: 'right' } }] : []),
  ...(SHOW_CONSUMPTION ? [{ key: 'consumption', head: 'km/L', label: 'Consumption', col: { w: 15, align: 'right' } }] : []),
  { key: 'direction', head: 'Direction', label: 'Direction', col: { w: 20 } },
];

/** The columns the operator may tick, for the picker on the page. Grouping is not among them. */
export const MOVEMENT_COLUMNS = SHEET_COLUMNS.filter((c) => !c.fixed).map(({ key, label }) => ({ key, label }));
/** Every pickable column's key: what "all of them" means, and the default. */
export const ALL_MOVEMENT_COLUMNS = MOVEMENT_COLUMNS.map((c) => c.key);

/**
 * The columns kept, in print order. A column the operator did not tick is dropped;
 * Grouping always stays. The PDF needs one column to take up the slack (`w: 0`), so
 * when the one that normally does (Location) is dropped, Grouping takes it over.
 */
function keptColumns(columns) {
  const kept = SHEET_COLUMNS.filter((c) => c.fixed || !columns || columns.includes(c.key));
  if (kept.some((c) => c.col.w === 0)) return kept;
  return kept.map((c) => (c.fixed ? { ...c, col: { w: 0, wrap: true } } : c));
}

/** Do the event kinds picked put counts on the unit tables? Then the PDF and JPEG are landscape. */
export const sheetIsWide = (kinds) => SHEET_COUNTS.some((k) => kinds?.includes(k.key));

/** One request's overview and sections, numbered from `n`, with the columns picked and, unless `highlight` is off, the state colours. */
function partBlocks(q, n, depots, events, columns, highlight) {
  const site = q.site || 'MORL';
  const words = directionWords(site);
  const c = countRows(q.groups);
  const silent = c.stale + c['no-fix'];
  const kinds = pickedEvents(events?.kinds);
  const rowsAll = q.groups.flatMap((g) => g.rows);
  const inWindow = (events?.list ?? []).filter((e) => e.at >= q.from && e.at <= q.to);
  const listed = kinds.length ? eventsFor(inWindow, rowsAll, events.kinds) : [];
  const counts = countByUnit(listed);
  const onSheet = SHEET_COUNTS.filter((k) => events?.kinds?.includes(k.key));
  const blocks = [
    { kind: 'h2', title: `${n}. Overview`, aside: windowText(q) },
    { kind: 'figures', items: [
      { label: 'Vehicles', value: num(c.total) },
      { label: `Heading to ${site}`, value: num(c.to) },
      { label: `Leaving ${site}`, value: num(c.from) },
      { label: `At ${site}`, value: num(c.at) },
      { label: 'Stopped elsewhere', value: num(c.stopped) },
      { label: 'Not reporting', value: num(silent), flag: silent > 0 },
    ] },
  ];
  q.groups.forEach((g, i) => {
    const tally = (s) => g.rows.filter((x) => x.state === s).length;
    const aside = [`${g.rows.length} vehicle${g.rows.length === 1 ? '' : 's'}`,
      tally('to') ? `${tally('to')} to ${site}` : null, tally('from') ? `${tally('from')} from ${site}` : null,
      tally('at') ? `${tally('at')} at ${site}` : null,
      tally('sto-at') ? `${tally('sto-at')} at STO` : null].filter(Boolean).join(' · ');
    blocks.push({ kind: 'h2', title: `${n + 1 + i}. ${g.name}`, aside });
    // The event counts sit after Location, as they always have; with Location left
    // out they follow whichever of the first columns is still there.
    const kept = keptColumns(columns);
    const anchor = Math.max(0, kept.map((c) => c.key).lastIndexOf('location') + 1 || kept.findIndex((c) => c.fixed) + 1);
    // Each `make` is called with the column and whether it is an event count. Written
    // out rather than passed straight to map, which would hand `make` the index as
    // that flag and count every column after the first as an event count.
    const spread = (make) => [
      ...kept.slice(0, anchor).map((c) => make(c, false)),
      ...onSheet.map((k) => make(k, true)),
      ...kept.slice(anchor).map((c) => make(c, false)),
    ];
    blocks.push({
      kind: 'table', size: 7.6,
      cols: spread((c, isCount) => (isCount ? { w: c.w, align: 'right' } : c.col)),
      head: spread((c) => c.head),
      rows: g.rows.map((row) => {
        // With highlighting off the sheet is printed plain: no row tint, no filled
        // Location cell (operator, 15 Dec 2026: "in case i dont want the yellow and
        // greenish colors"). Bold and flagged text stay — they are not colour, and
        // Direction still says in words what the colour was saying.
        const tint = highlight ? TINT[row.state] : undefined;
        const silentRow = row.stale || row.state === 'no-fix';
        const cell = (text, extra = {}) => ({ text: String(text ?? DASH), ...(tint ? { fill: tint } : {}), ...extra });
        const place = highlight ? locationFill(row, g.name, depots) : undefined;
        const made = {
          grouping: () => cell(row.grouping ?? row.plate, { bold: true, ...(silentRow ? { tone: 'flag' } : {}) }),
          lastAt: () => cell(row.lastAt != null ? stamp(row.lastAt) : DASH, row.stale ? { tone: 'flag' } : {}),
          location: () => cell(row.location ?? (row.state === 'at' ? q.morl ?? site : DASH), place ? { fill: place } : {}),
          speed: () => cell(row.speedKmh != null ? `${row.speedKmh} km/h` : DASH),
          distance: () => cell(distanceText(row)),
          fuel: () => cell(fuelText(row), fuelText(row) === 'No probe' ? { tone: 'mut' } : {}),
          consumption: () => cell(consumptionText(row).replace(/ km\/L$/, ''), consumptionText(row) === 'No probe' ? { tone: 'mut' } : {}),
          direction: () => cell(words[row.state] ?? row.state, row.state === 'to' || row.state === 'from' ? { bold: true } : {}),
        };
        return spread((c, isCount) => (isCount ? cell(countCell(counts, row.vehicleId, c.key)) : made[c.key]()));
      }),
    });
  });
  const after = n + 1 + q.groups.length;
  if (!kinds.length) return { blocks, next: after };
  blocks.push({ kind: 'h2', title: `${after}. Events`, aside: `${listed.length} event${listed.length === 1 ? '' : 's'}` });
  if (!listed.length) {
    blocks.push({ kind: 'none', text: 'None of the events picked in this window.' });
    return { blocks, next: after + 1 };
  }
  // The counts have a table of their own: beside the sheet's columns the headings would not fit whole
  blocks.push({
    kind: 'table', size: 7.6,
    cols: [{ w: 0, wrap: true }, ...kinds.map((k) => ({ w: k.w, align: 'right' }))],
    head: ['Unit', ...kinds.map((k) => k.label)],
    rows: rowsAll.filter((row) => counts.has(row.vehicleId)).map((row) => [
      { text: String(row.grouping ?? row.plate ?? DASH), bold: true },
      ...kinds.map((k) => ({ text: String(countCell(counts, row.vehicleId, k.key)) })),
    ]),
  });
  eventSections(listed, events.kinds).forEach((s, i) => {
    blocks.push({ kind: 'h3', title: `${after}.${i + 1} ${s.label}`, aside: `${s.events.length}` });
    blocks.push(s.events.length
      ? { kind: 'table', size: 7.6, cols: s.cols, head: s.heads, rows: s.events.map((e) => s.cells(e).map((text, c) => ({ text: String(text), ...(c === 0 ? { bold: true } : {}) }))) }
      : { kind: 'none', text: 'None recorded in this window.' });
  });
  return { blocks, next: after + 1 };
}

/**
 * The document the server draws (reports/document.pdf).
 * @param {object[]} requests  lib/movementReport pdfRequests
 * @param {{ organisation: string, orgCode: string, depots?: object[], events?: { kinds: string[], list: object[] } }} o
 */
export function movementDoc(requests, { organisation, orgCode, depots = [], notes = [], events = null, columns = null, highlight = true }) {
  const list = requests.filter((q) => q.groups?.some((g) => g.rows.length));
  const all = list.length ? list : requests.slice(0, 1);
  const first = all[0];
  const last = all[all.length - 1];
  const fleet = organisation || orgCode || 'Fleet';
  const p = parts(last.to);
  const reportNo = `MV-${String(orgCode || 'ORG').toUpperCase()}-${p.year}${p.month}${p.day}-${p.hour}${p.minute}`;
  const groupNames = [...new Set(all.flatMap((q) => q.groups.map((g) => g.name)))];
  const total = all.reduce((s, q) => s + countRows(q.groups).total, 0);
  const many = all.length > 1;

  const blocks = [];
  if (!list.length) blocks.push({ kind: 'none', text: 'No units in the report.' });
  else if (!many) blocks.push(...partBlocks(first, 1, depots, events, columns, highlight).blocks);
  else {
    all.forEach((q) => {
      blocks.push({ kind: 'bar', title: q.groups.length === 1 ? `${q.groups[0].name} · ${longDay(q.from)}` : longDay(q.from), aside: `${hm(q.from)} – ${hm(q.to)}` });
      blocks.push(...partBlocks(q, 1, depots, events, columns, highlight).blocks);
    });
  }
  // With highlighting off nothing is blue, so the note explaining the blue goes too
  const marked = highlight ? depots.filter((d) => all.some((q) => q.groups.some((g) => g.rows.some((r) => depotAt(r, g.name, [d]))))) : [];
  for (const d of marked) blocks.push({ kind: 'note', text: `Blue: ${d.who ?? 'units'} at the ${d.label}, inside its geofence or within ${d.radiusM / 1000} km of it.` });
  for (const text of notes) if (text) blocks.push({ kind: 'note', text });

  const window = many
    ? `${all.length} parts, ${longDay(first.from)} – ${longDay(last.from)}, ${hm(first.from)} – ${hm(first.to)}`
    : windowText(first);
  const day = (ms) => { const x = parts(ms); return `${x.year}${x.month}${x.day}`; };
  const at = (ms) => { const x = parts(ms); return `${x.hour}${x.minute}`; };
  return {
    title: 'MOVEMENT REPORT',
    reportNo,
    date: dateOf(last.to),
    meta: [
      { label: 'Fleet', value: fleet },
      { label: 'Window', value: window },
      { label: 'Groups', value: `${groupNames.length} (${groupNames.slice(0, 3).join(', ')}${groupNames.length > 3 ? ', …' : ''})` },
      { label: 'Vehicles', value: `${num(total)} listed` },
      { label: 'As at', value: `${longDay(last.to)}, ${hm(last.to)}` },
      { label: 'Reference', value: first.morl ? `${first.morl} geofence` : DASH },
    ],
    blocks,
    footer: `${fleet} · Movement Report · ${window}`,
    docName: `Movement Report ${reportNo}`,
    filename: many
      ? `Movement Report ${fleet} ${day(first.from)} to ${day(last.from)} ${at(first.from)}-${at(first.to)}`
      : `Movement Report ${fleet} ${p.year}${p.month}${p.day}-${p.hour}${p.minute} ${hoursWords(first.hours)}`,
  };
}
