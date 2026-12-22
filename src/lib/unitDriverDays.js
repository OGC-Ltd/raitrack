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

/** Table rows for the CSV: one per driver per day, and one for a day without. */
export function csvRows(days) {
  const out = [];
  for (const { day, drivers } of days ?? []) {
    if (!drivers.length) { out.push([day, "", "", "No driver recorded", ""]); continue; }
    for (const d of drivers) {
      out.push([day, nameOf(d), d.employeeId ?? d.role ?? "", heldLabel(d, day), SOURCE_LABEL[d.source] ?? d.source]);
    }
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
