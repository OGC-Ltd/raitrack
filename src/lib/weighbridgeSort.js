// Weighbridges › Tickets: a click on a column head sorts the tickets by that
// column, a second click turns the order round (operator, 10 Dec 2026: "when we
// click on a column we filter in ascending or descending order based on the
// data on that column"). Pure: no React.

const time = (v) => (v == null || v === '' ? null : typeof v === 'number' ? v : Date.parse(v));
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const text = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

/** Each column's key, as the table heads it, and what it sorts on. */
export const SORT_COLUMNS = {
  time:     { label: 'Time', of: (r) => time(r.tokenAt) },
  vehicle:  { label: 'Vehicle', of: (r) => text(r.vehicleNo) },
  driver:   { label: 'Driver', of: (r) => text(r.driverName) },
  type:     { label: 'Type', of: (r) => text(r.category) },
  product:  { label: 'Product', of: (r) => (r.category === 'OTHER_WEIGHMENT' ? text(r.productName) ?? 'Other' : 'Cane') },
  token:    { label: 'Token', of: (r) => text(r.token) },
  tare:     { label: 'Tare', of: (r) => num(r.tareWeightKg) },
  tareAt:   { label: 'Tare at', of: (r) => time(r.tareAt) },
  gross:    { label: 'Gross', of: (r) => num(r.grossWeightKg) },
  grossAt:  { label: 'Gross at', of: (r) => time(r.grossAt) },
  net:      { label: 'Net', of: (r) => num(r.netWeightKg) },
  payload:  { label: 'Payload', of: (r) => num(r.netWeightKg) },
  loadTime: { label: 'Load time', of: (r) => num(r.turnaroundMs) },
  ticket:   { label: 'Ticket', of: (r) => num(r.seq) },
  since:    { label: 'Since previous', of: (r) => (r.seq === 1 ? null : num(r.sincePreviousMs)) },
};

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * The rows in the column's order, ascending or descending. A blank cell goes
 * last either way, so turning the order round never leads with empties; ties
 * keep the order the rows came in. No sort (null) leaves the rows as they are.
 */
export function sortTickets(rows, sort) {
  const col = sort && SORT_COLUMNS[sort.key];
  if (!col) return rows;
  const sign = sort.dir === 'desc' ? -1 : 1;
  return rows
    .map((r, i) => ({ r, i, v: col.of(r) }))
    .sort((a, b) => {
      if (a.v == null || b.v == null) return (a.v == null) - (b.v == null) || a.i - b.i;
      const c = typeof a.v === 'string' ? collator.compare(a.v, b.v) : a.v - b.v;
      return sign * c || a.i - b.i;
    })
    .map((x) => x.r);
}

/** The next sort for a click on a head: a new column ascending, the same one turned round. */
export const nextSort = (sort, key) => (sort?.key === key
  ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
  : { key, dir: 'asc' });
