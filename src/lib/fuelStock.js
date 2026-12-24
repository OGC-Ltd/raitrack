/*
 * Fuel Metrics › Fuel Stock (operator, 24 Dec 2026): FactorySuite's fuel stock
 * as it gives it. Every figure on the page is one of its values or a plain sum
 * or count of its rows; nothing is estimated here.
 */

/** The organisations FactorySuite keeps fuel stock for (fleet-server MACHINE_FACTORY_TO_ORG). */
export const FUEL_STOCK_ORGS = new Set(['KASULU']);
export const hasFuelStock = (orgCode) => FUEL_STOCK_ORGS.has(String(orgCode ?? '').toUpperCase());
export const FUEL_STOCK_MAX_DAYS = 31;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const fmt = (v, dp) => Number(v).toLocaleString('en-GB', {
  minimumFractionDigits: dp ?? (Number.isInteger(Number(v)) ? 0 : 1), maximumFractionDigits: dp ?? 1,
});
export const sum = (rows, f) => rows.reduce((s, x) => s + (Number(f(x)) || 0), 0);
export const dshort = (s) => { const [, m, d] = String(s).slice(0, 10).split('-'); return `${+d} ${MON[+m - 1]}`; };
export const dlong = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-'); return `${+d} ${MON[+m - 1]} ${y}`; };
/** "3 Dec 14:05", or "3 Dec" for a date alone; null for none. */
export const when = (s) => (s ? dshort(s) + (String(s).length > 10 ? ` ${String(s).slice(11, 16)}` : '') : null);

const WORDS = {
  kind: { TANK: 'Tank', BOWSER: 'Bowser' },
  diff: { DIP: 'Dip', METER: 'Meter', METER_DIPS: 'Meter vs dip' },
  status: { OPEN: 'Open', CLOSED: 'Closed', PENDING: 'Pending', VERIFIED: 'Verified', REJECTED: 'Rejected' },
  fuel: { DIESEL: 'Diesel', PETROL: 'Petrol' },
};
/** FactorySuite's codes in words: "METER_DIPS" -> "Meter vs dip", an unknown one in sentence case. */
export const word = (map, v) => (v == null ? '' : WORDS[map]?.[v] ?? String(v).charAt(0) + String(v).slice(1).toLowerCase().replace(/_/g, ' '));

/** Every YYYY-MM-DD from `from` to `to`, both included. */
export function daysOf(from, to) {
  const out = [];
  for (let t = Date.parse(`${from}T00:00:00Z`), end = Date.parse(`${to}T00:00:00Z`); t <= end; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
export function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
export const kfmt = (v) => (v >= 1000 ? `${fmt(v / 1000, v % 1000 ? 1 : 0)}k` : fmt(v));

const LISTS = ['tanks', 'days', 'dips', 'deliveries', 'transfers', 'differences'];
/** The six lists, each an array even when FactorySuite left one out. */
export const lists = (d) => Object.fromEntries(LISTS.map((k) => [k, Array.isArray(d?.[k]) ? d[k] : []]));
export const isEmpty = (d) => LISTS.every((k) => !(d?.[k]?.length));

/** The tanks named in a list's rows (tank, or either end of a transfer), A–Z. */
export const tanksIn = (rows) => [...new Set(rows.flatMap((r) => [r.tank, r.fromTank, r.toTank]).filter(Boolean))].sort();

/** Rows of one tank (either end of a transfer counts) and of one status; '' for all. */
export const filterRows = (rows, tank, status) => rows
  .filter((r) => !tank || r.tank === tank || r.fromTank === tank || r.toTank === tank)
  .filter((r) => !status || r.status === status);

/** Sorted by `value(row)`, blanks last whichever way. */
export function sortRows(rows, value, dir) {
  return [...rows].sort((a, b) => {
    const x = value(a), y = value(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

/** One tank's dips across the period: [{ t (ms), litres, at }], oldest first. */
export const dipPoints = (dips, tank) => dips
  .filter((x) => x.tank === tank && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(x.readAt)))
  .map((x) => ({ t: Date.parse(`${String(x.readAt).slice(0, 16)}:00Z`), litres: Number(x.litres), at: x.readAt }))
  .filter((p) => !Number.isNaN(p.t) && Number.isFinite(p.litres))
  .sort((a, b) => a.t - b.t);

// ── Version 2 (operator, 24 Dec 2026: "operational insights … clearly and straightforward") ──

/** A tank not dipped for longer than this is named under Needs action (operator: keep 24 hours). */
export const STALE_HOURS = 24;
/** FactorySuite writes times in Nairobi time with no zone; read them, and now, the same way. */
export const localMs = (s) => Date.parse(`${String(s).slice(0, 16)}:00Z`);
export const nowLocal = (ms = Date.now()) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 16);
export const notDipped = (t, asOf) => !t.lastDipAt || localMs(asOf) - localMs(t.lastDipAt) > STALE_HOURS * 3_600_000;
export const daysSince = (s, asOf) => Math.floor((localMs(asOf) - localMs(s)) / 86_400_000);

/** The six things to act on: FactorySuite's own flags and statuses, and dips older than STALE_HOURS. */
export function needsAction(d, asOf) {
  const shortFirst = (a, b) => (a.litresReceived / (a.litresOnNote || 1)) - (b.litresReceived / (b.litresOnNote || 1));
  return {
    balanceOff: d.days.filter((r) => r.flagged),
    openDifferences: d.differences.filter((x) => x.status === 'OPEN'),
    flaggedDeliveries: d.deliveries.filter((x) => x.flagged).sort(shortFirst),
    toVerify: d.transfers.filter((x) => x.status === 'PENDING'),
    low: d.tanks.filter((t) => t.low).sort((a, b) => (Number(a.percent) || 0) - (Number(b.percent) || 0)),
    notDipped: d.tanks.filter((t) => notDipped(t, asOf)).sort((a, b) => String(a.lastDipAt ?? '').localeCompare(String(b.lastDipAt ?? ''))),
  };
}

/** Stock now, problems first: an open difference, then not dipped, then low; then the emptiest. */
export function stockRows(tanks, asOf) {
  const rank = (t) => (t.openReconciliation ? 0 : notDipped(t, asOf) ? 1 : t.low ? 2 : 3);
  return [...tanks].sort((a, b) => rank(a) - rank(b) || (Number(a.percent) || 0) - (Number(b.percent) || 0));
}

/** Each tank's period balance, the flagged ones first, then by name. */
export const balanceRows = (days) => [...days].sort((a, b) => (Number(Boolean(b.flagged)) - Number(Boolean(a.flagged))) || String(a.tank).localeCompare(String(b.tank)));
