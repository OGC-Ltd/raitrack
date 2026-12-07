// A unit's workshop standing, for the Sensor Monitor (operator, 2026-12-07:
// "can we introduce a column where we can state if a unit is in repair or has
// been repaired but not released, also ... units which are been repaired or
// have been repaired but not released should not appear in the report").
//
// KASULU ONLY, on the operator's instruction. Mufindi/Kasulu is the one
// factory using FactorySuite's Auto Workshop module, so it is the only place
// these states are complete enough to filter a report on. Elsewhere the
// column is absent and nothing is excluded.
//
// The states come from useWorkshopUnits, which the live map and the unit panel
// already read: a job's FactorySuite card decides it, our own workflow stage
// when there is no card.

/** The only organisation this applies to. */
export const KASULU_ORG_CODE = "KASULU";

export const forKasulu = (orgCode) => String(orgCode ?? "").toUpperCase() === KASULU_ORG_CODE;

/**
 * A unit is "with the workshop" while it is booked in, in, being fixed,
 * waiting on parts, or repaired and not yet released. Every one of those means
 * the unit is not in service, so a probe that stopped reading says nothing
 * about the sensor — the machine is in pieces.
 */
export function inWorkshop(unit) {
  return Boolean(unit && unit.state);
}

/** What the column says. "Work done" is repaired but not released. */
export function workshopLabel(unit) {
  if (!unit) return null;
  return unit.state === "done" ? "Repaired, not released" : unit.label;
}

/**
 * The line the report carries so it accounts for what it left out. A report
 * that silently drops rows cannot be checked against the screen that made it.
 */
export function workshopNote(excluded) {
  if (!excluded) return "";
  return `${excluded} unit${excluded === 1 ? "" : "s"} with the workshop (in repair, or repaired and not released) left out`;
}

/** The rows a report should carry, and how many were held back. */
export function withoutWorkshop(rows, byVehicle, orgCode) {
  if (!forKasulu(orgCode) || !byVehicle?.size) return { rows, excluded: 0 };
  const kept = rows.filter((r) => !inWorkshop(byVehicle.get(r.vehicleId)));
  return { rows: kept, excluded: rows.length - kept.length };
}
