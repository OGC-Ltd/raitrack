// The Driver conduct page's tabs (operator, 15 Dec 2026: "maybe have tab for
// incidents provided feedback, pending incidents, logged incidents by operators
// and a tab for the report itself ... everything in them should respect the
// timerange selected").
//
// Until now the Follow-up panel and Logged incidents took only the page's search
// box and showed every case and every entry ever recorded, whatever period the
// cards above them were reporting on. That is what this scopes.
//
// A case is one vehicle on one fleet day, so a case belongs to the period when its
// day is one of the period's days — exact, with no rounding at either end. A logged
// incident carries the moment it happened, so it belongs when that moment is inside
// the period.
//
// Pure: no React, no fetching.
import { daysCovering } from './fleetReports';
import { scopeUnits, vehicleKeys } from './fleetGroups';

/**
 * The cases about this organisation's own vehicles. Cases from other
 * companies' fleets have been saved under the wrong organisation (on 20-21
 * Dec 2026, 29 of Sukari's 56 were Nzoia's and Menengai's), and the
 * Supervisor Action report already leaves them out by plate. The tabs do the
 * same, so the two agree. With no vehicles loaded yet, nothing is dropped.
 */
export function ownCases(cases, vehicles) {
  const list = cases ?? [];
  if (!vehicles?.length) return list;
  const own = new Set();
  for (const v of vehicles) for (const k of vehicleKeys(v)) own.add(k);
  return list.filter((c) => own.has(c.unitKey));
}

/**
 * The cases and the logged incidents on the vehicles of the fleet group picked
 * (operator, 2 Jan 2027: with Tankers picked, the tabs still counted and listed
 * every group's). Null group, or no vehicles loaded yet: nothing is dropped.
 * A vehicle on the group's list but not on the platform keeps what was logged for it.
 */
export function inGroup(cases, entries, vehicles, groups, group) {
  const all = { cases: cases ?? [], entries: entries ?? [] };
  if (!group || !groups || !vehicles?.length) return all;
  const { units, missing } = scopeUnits(vehicles, groups, group);
  const plateKey = (p) => String(p ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const keys = new Set([...units.map((u) => u.key), ...missing.map((m) => plateKey(m.plate))]);
  const ids = new Set(units.flatMap((u) => u.vehicles.map((v) => v.vehicleId)).filter(Boolean));
  const names = new Set(units.flatMap((u) => u.vehicles.map((v) => v.id)).filter(Boolean));
  return {
    cases: all.cases.filter((c) => keys.has(c.unitKey)),
    entries: all.entries.filter((e) => ids.has(e.vehicleId) || names.has(e.plate) || keys.has(plateKey(e.plate))),
  };
}

/** The tabs, in the order they are shown. `key` is what the page keeps. */
export const CONDUCT_TABS = [
  { key: 'report', label: 'Report' },
  { key: 'pending', label: 'Pending' },
  { key: 'done', label: 'Action taken' },
  { key: 'logged', label: 'Logged by operators' },
];

/** A period as the report states it; null or an unmade period means "everything". */
const everything = (period) => !period || !Number.isFinite(period.from) || !Number.isFinite(period.to);

/**
 * The cases whose fleet day falls in the period, and the count of those outside it.
 * Pending work older than the period is not silently lost: the page says how much
 * there is and offers to widen to all of it.
 */
export function casesInPeriod(cases, period) {
  const list = cases ?? [];
  if (everything(period)) return { inside: list, outside: 0 };
  const days = new Set(daysCovering(period.from, period.to));
  const inside = list.filter((c) => days.has(c.day));
  return { inside, outside: list.length - inside.length };
}

/** The logged incidents whose moment falls in the period, and the count of those outside it. */
export function entriesInPeriod(entries, period) {
  const list = entries ?? [];
  if (everything(period)) return { inside: list, outside: 0 };
  const inside = list.filter((e) => e.at >= period.from && e.at < period.to);
  return { inside, outside: list.length - inside.length };
}

/**
 * What each tab says beside its name: the number in the period. The Report tab
 * carries no count — the strip above it already gives the figures.
 */
export function tabCounts(cases, entries, period) {
  const c = casesInPeriod(cases, period).inside;
  return {
    report: null,
    pending: c.filter((x) => x.status === 'pending').length,
    done: c.filter((x) => x.status === 'done').length,
    logged: entriesInPeriod(entries, period).inside.length,
  };
}

/** "8 pending cases are outside this period." — said only when there are any. */
export function outsideWords(n, noun) {
  if (!n) return '';
  return `${n.toLocaleString('en-GB')} ${noun}${n === 1 ? '' : 's'} ${n === 1 ? 'is' : 'are'} outside this period.`;
}
