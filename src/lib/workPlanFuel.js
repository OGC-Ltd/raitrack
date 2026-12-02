/**
 * Fuel consumed at each work location, for the map's Work plans layer (user,
 * 2 Dec 2026: "for the work plan layer we need to ensure that we show the fuel
 * consumed per zone", then "we have this data on the fuel page").
 *
 * The litres are the Fuel page's Consumed, shift by shift (lib/factoryFuel
 * withWorkConsumption): a planned shift's tank by the probe at its start, less
 * the tank at its end (at the last read while it runs), plus what the pump
 * issued in it. Each shift goes to the location of its plan lines, so the
 * locations add up to the Fuel page's Consumed for the day's machines.
 *
 *   - Two lines in one shift (one machine, overlapping windows) are one shift.
 *   - A shift whose lines sit at two locations is not split between them: its
 *     litres are counted apart (`across`), not guessed into one of them.
 *   - A line with no figure adds nothing and is counted: `waiting` before its
 *     shift starts, `missing` once it has (no tracker or probe reading, or
 *     readings that contradict), so a location's litres never read as
 *     complete when they are not.
 */

const r1 = (v) => Math.round(v * 10) / 10;
/** Lines with no work location, gathered under one key. */
export const NO_PLACE = "none";

/**
 * @param {object[]} lines  the layer's plan lines (workPlanView or scopeView): id,
 *                          workLocation, shiftFrom and placeKey
 * @param {object[]|null} rows  the Fuel page's rows through withWorkConsumption
 *                          (each with consumedByLine); null while unread
 * @param {number} now      ms, to tell a shift not started yet
 * @returns {null | {
 *   places: Map<string, { key, name, litres, shifts, lines, missing, waiting }>,
 *   across: { litres, shifts },
 *   total: { litres, shifts, missing, waiting },
 * }}
 */
export function zoneFuel(lines, rows, now = Date.now()) {
  if (!rows) return null;
  const shiftOf = new Map();
  for (const r of rows) for (const [id, s] of Object.entries(r.consumedByLine ?? {})) shiftOf.set(id, s);

  const places = new Map();
  const placeOf = (l) => {
    const key = l.placeKey ?? NO_PLACE;
    if (!places.has(key)) places.set(key, { key, name: l.workLocation ?? null, litres: 0, shifts: 0, lines: 0, missing: 0, waiting: 0 });
    return places.get(key);
  };
  const measured = new Map(); // a shift's figure → its lines in view
  for (const l of lines ?? []) {
    const p = placeOf(l);
    p.lines += 1;
    const s = shiftOf.get(String(l.id));
    if (s?.used != null) {
      if (!measured.has(s)) measured.set(s, []);
      measured.get(s).push(l);
    } else if (!s && Date.parse(l.shiftFrom) > now) p.waiting += 1;
    else p.missing += 1;
  }

  const across = { litres: 0, shifts: 0 };
  for (const [s, ls] of measured) {
    const keys = new Set(ls.map((l) => l.placeKey ?? NO_PLACE));
    if (keys.size > 1) {
      across.litres += s.used;
      across.shifts += 1;
      continue;
    }
    const p = places.get([...keys][0]);
    p.litres += s.used;
    p.shifts += 1;
  }

  const total = { litres: across.litres, shifts: across.shifts, missing: 0, waiting: 0 };
  for (const p of places.values()) {
    p.litres = r1(p.litres);
    total.litres += p.litres;
    total.shifts += p.shifts;
    total.missing += p.missing;
    total.waiting += p.waiting;
  }
  across.litres = r1(across.litres);
  total.litres = r1(total.litres);
  return { places, across, total };
}

/** "1,240 L", whole litres. */
export const litresText = (v) => `${Math.round(v ?? 0).toLocaleString("en-GB")} L`;

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A location's fuel in words, for its hover: what is in the figure and what is not. */
export function fuelWords(f) {
  if (!f) return "";
  const parts = [f.shifts
    ? `Fuel consumed ${litresText(f.litres)} over ${count(f.shifts, "shift")}, by the fuel probe, as the Fuel page counts it`
    : "No fuel figure yet"];
  if (f.missing) parts.push(`${count(f.missing, "line")} with no figure (no tracker or probe reading, or readings that disagree)`);
  if (f.waiting) parts.push(`${count(f.waiting, "shift")} not started`);
  return `${parts.join("; ")}.`;
}
