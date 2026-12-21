// How full was that load? — the three bands the Tickets grid colours by.
//
// A weighbridge day is mostly OTHER people's lorries: contractors hauling cane
// and farmers' tractors, neither of which we own, track, or get to tell how
// much to carry. Grading those would be reading somebody else's business, so
// the bands apply ONLY to units in our own fleet. The server already draws
// that line for us — it sets `vehicleId` on a ticket exactly when the plate
// resolves to one of our vehicles, and leaves it null otherwise, which is the
// same fact the ticket panel prints as "tracked unit" — so there is no list to
// keep here and nothing to ask the server for.
//
// The thresholds are Reuben's, stated in tonnes against the ticket's NET:
// under 4 t is a load worth asking about, 4 to under 5 t is short of target,
// 5 t and over is the run we wanted. They are half-open so that every load
// falls in exactly one band and 4.0 and 5.0 land in the kinder one.

/** Under this many tonnes net: red. */
export const BAND_LOW_T = 4;
/** At or over this many tonnes net: green. The middle is what is left. */
export const BAND_GOOD_T = 5;

const KG_PER_T = 1000;

/**
 * The band one ticket's net weight falls in, or null for no colour at all.
 *
 * Null — not a band — is the answer in three cases that are NOT the same as a
 * bad load and must not be coloured like one: a ticket from a unit we do not
 * own, a ticket still open (tare taken, gross not yet, so net is null), and a
 * net of zero or less, which is a scale or a data fault rather than an empty
 * run. The first row of 10 December reads 0 kg net against a 12,940 kg gross;
 * painting that red would be blaming a driver for a missing tare stamp.
 *
 * @param {{vehicleId?: string|null, netWeightKg?: number|null}} row  one ticket
 * @returns {"low"|"mid"|"good"|null}
 */
export function loadBand(row) {
  if (!row?.vehicleId) return null;
  // The bands are cane loads; sugar or diesel is not graded against them
  if (row.category === "OTHER_WEIGHMENT") return null;
  const kg = row.netWeightKg;
  if (typeof kg !== "number" || !Number.isFinite(kg) || kg <= 0) return null;
  const t = kg / KG_PER_T;
  if (t < BAND_LOW_T) return "low";
  if (t < BAND_GOOD_T) return "mid";
  return "good";
}

/** The band as a class suffix the grid can append, or "" for no band. */
export function loadBandClass(row) {
  const band = loadBand(row);
  return band ? ` wb-load--${band}` : "";
}

/** What the colour means, for a screen reader and the cell's tooltip. */
export const BAND_TEXT = {
  low:  `Under ${BAND_LOW_T} t`,
  mid:  `${BAND_LOW_T} to under ${BAND_GOOD_T} t`,
  good: `${BAND_GOOD_T} t and over`,
};

/** The sentence under the grid, so the colours are not a code to guess at. */
export function bandLegend() {
  return [
    { band: "low",  text: BAND_TEXT.low },
    { band: "mid",  text: BAND_TEXT.mid },
    { band: "good", text: BAND_TEXT.good },
  ];
}

// ── Whose unit was it? ──────────────────────────────────────────────────────
//
// The same line the bands are drawn on, offered as a filter: the grid can show
// everything, only our own units, or only the rest. `vehicleId` is the whole
// test, for the reason given at the top of this file.

/** The filter's three settings, in the order the dropdown lists them. */
export const OWNER_FILTERS = [
  { value: "all",     label: "All units" },
  { value: "company", label: "Company units" },
  { value: "other",   label: "Non-company units" },
];

/** Is this ticket one of our own units? */
export const isCompanyUnit = (row) => Boolean(row?.vehicleId);

/**
 * The tickets one setting leaves showing. "all" returns the SAME array, not a
 * copy, so the memo above it keeps its identity and nothing downstream
 * rebuilds for a filter that filtered nothing.
 */
export function filterByOwner(rows, owner) {
  if (owner !== "company" && owner !== "other") return rows ?? [];
  const want = owner === "company";
  return (rows ?? []).filter((r) => isCompanyUnit(r) === want);
}
