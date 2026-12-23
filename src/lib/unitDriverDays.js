// The Drivers page's By unit view (operator, 2026-12-22): one unit, a period,
// and the driver it was under on every day. Pure helpers, for the view and tests.

const EAT_MS = 3 * 3_600_000;

/** "Mon 1 Dec" for a YYYY-MM-DD fleet day. */
export function dayLabel(day) {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** "06:40" in EAT, for an ISO instant. */
export function eatTime(iso) {
  const t = Date.parse(iso ?? "");
  if (Number.isNaN(t)) return "";
  return new Date(t + EAT_MS).toISOString().slice(11, 16);
}

/** When on the day the driver had the unit: "06:40–18:10", "all day", "from 06:40". */
export function heldLabel(d, day) {
  if (d.source === "work-plan") {
    const hrs = d.plannedHours ? `${d.plannedHours} h planned` : "";
    return [d.shiftStart ? `shift ${d.shiftStart}` : "", hrs].filter(Boolean).join(", ") || "planned";
  }
  const from = eatTime(d.from);
  const to = eatTime(d.to);
  const startsAtMidnight = from === "00:00" && d.from?.slice(0, 10) <= day;
  if (d.open) return startsAtMidnight ? "all day, still on it" : `from ${from}, still on it`;
  if (startsAtMidnight && (to === "00:00")) return "all day";
  if (startsAtMidnight) return `until ${to}`;
  if (to === "00:00") return `from ${from}`;
  return `${from}–${to}`;
}

export const SOURCE_LABEL = { run: "Dispatch run", posting: "Assigned", "work-plan": "Work plan" };

/** Display name, title-cased if the source shouts it. */
export function nameOf(d) {
  const n = String(d?.name ?? "").trim();
  if (!n) return "Unnamed";
  if (n !== n.toUpperCase()) return n;
  return n.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
}

/** Whether the server sent the day's gate and dispatch counts (fleet-server after #300). */
export const hasCounts = (days) => (days ?? []).some((d) => d.dispatches !== undefined);

/** A count for a cell: blank where the gate log could not be read. */
export const countText = (n) => (n == null ? "" : String(n));

/** Whether the server sent km per day and per trip (fleet-server after #306). */
export const hasKm = (days) => (days ?? []).some((d) => d.km !== undefined);

/** Km for a cell, one decimal: blank where it could not be measured. */
export const kmText = (n) => (n == null ? "" : Number(n).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

/** The day's counts (and km), for its first row only, so a day is never counted twice. */
const countCells = (d, km) => [countText(d.signOuts), countText(d.signIns), countText(d.dispatches), ...(km ? [kmText(d.km)] : [])];

/** "Mon 1 Dec 06:40" in EAT, for an ISO instant. */
export function eatStamp(iso) {
  const t = Date.parse(iso ?? "");
  if (Number.isNaN(t)) return "";
  const k = new Date(t + EAT_MS).toISOString();
  return `${dayLabel(k.slice(0, 10))} ${k.slice(11, 16)}`;
}

/** Hours and minutes between two instants: "5 h 20 min", "40 min". */
export function tripLength(fromIso, toIso) {
  const ms = Date.parse(toIso ?? "") - Date.parse(fromIso ?? "");
  if (!(ms >= 0)) return "";
  const m = Math.round(ms / 60_000);
  const h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}

/** The dispatch runs, newest first, with the words each cell shows. */
export function tripRows(trips) {
  return [...(trips ?? [])].reverse().map((t, i) => ({
    key: `${t.out}-${i}`,
    out: eatStamp(t.out),
    in: t.in ? eatStamp(t.in) : t.open ? "still open" : "not closed",
    length: t.in ? tripLength(t.out, t.in) : t.open ? `${tripLength(t.out, new Date().toISOString())} so far` : "",
    driver: t.driver ? nameOf({ name: t.driver }) : "",
    km: kmText(t.km),
    source: t.source,
    open: !!t.open,
    noIn: !t.in && !t.open,
  }));
}

/** Total km of the runs measured. */
export const tripsKm = (trips) => (trips ?? []).reduce((n, t) => n + (Number(t.km) || 0), 0);

/** Table rows for the CSV: one per driver per day, and one for a day without. */
export function csvRows(days) {
  const counts = hasCounts(days);
  const km = hasKm(days);
  const out = [];
  for (const d0 of days ?? []) {
    const { day, drivers } = d0;
    const tail = (first) => (counts ? (first ? countCells(d0, km) : countCells({}, km).map(() => "")) : []);
    if (!drivers.length) { out.push([day, "", "", "No driver recorded", "", ...tail(true)]); continue; }
    drivers.forEach((d, i) => {
      out.push([day, nameOf(d), d.employeeId ?? d.role ?? "", heldLabel(d, day), SOURCE_LABEL[d.source] ?? d.source, ...tail(i === 0)]);
    });
  }
  return out;
}

/** Distinct drivers across the period, most days first. */
export function driverTally(days) {
  const m = new Map();
  for (const { drivers } of days ?? []) {
    const seen = new Set();
    for (const d of drivers) {
      const k = d.userId ?? `name:${nameOf(d).toLowerCase()}`;
      if (seen.has(k)) continue;
      seen.add(k);
      m.set(k, { name: nameOf(d), days: (m.get(k)?.days ?? 0) + 1 });
    }
  }
  return [...m.values()].sort((a, b) => b.days - a.days || a.name.localeCompare(b.name));
}

const identity = (d) => d.userId ?? `name:${nameOf(d).toLowerCase()}`;

/**
 * The strip's figures, all counted from the days the server returned:
 * days with and without a driver, handovers (the holder changing from one
 * entry to the next, gaps skipped), days per source, yard sign-ins, and who
 * holds the unit on the last day of the period.
 */
export function periodSummary(days) {
  const list = days ?? [];
  const covered = list.filter((d) => d.drivers.length > 0).length;
  const sources = { run: 0, posting: 0, "work-plan": 0 };
  let handovers = 0;
  let signIns = 0;
  let last = null;
  for (const { drivers } of list) {
    const seen = new Set();
    for (const d of drivers) {
      if (!seen.has(d.source)) { seen.add(d.source); if (d.source in sources) sources[d.source] += 1; }
      if (d.returnedAt) signIns += 1;
      const id = identity(d);
      if (last !== null && id !== last) handovers += 1;
      last = id;
    }
  }
  const tail = list.length ? list[list.length - 1] : null;
  const now = tail?.drivers.length ? tail.drivers[tail.drivers.length - 1] : null;
  return { total: list.length, covered, gaps: list.length - covered, handovers, signIns, sources, now, lastDay: tail?.day ?? null };
}

/** One row per driver per day, and one for a day with nobody, newest day first. */
export function tableRows(days) {
  const out = [];
  for (const d0 of [...(days ?? [])].reverse()) {
    const { day, drivers } = d0;
    const counts = { signOuts: d0.signOuts, signIns: d0.signIns, dispatches: d0.dispatches, km: d0.km };
    if (!drivers.length) { out.push({ key: `${day}-none`, day, driver: null, first: true, counts }); continue; }
    drivers.forEach((d, i) => out.push({ key: `${day}-${i}`, day, driver: d, first: i === 0, counts }));
  }
  return out;
}

/** "JL" for "John Lubale Keri". */
export const initialsOf = (d) =>
  nameOf(d).split(/\s+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase() || "–";
