/*
 * The Unit Status table's own rules: what a dot means in words, and which
 * rows a filter keeps. Here rather than in the panel so they can be tested
 * without rendering, and so the file export and the screen can never disagree
 * about what "offline over a week" means.
 */

/** Dot → what it says in the legend, the column and the file. */
export const DOT_TEXT = {
  online:  'Online',
  quiet:   'Offline',
  stale:   'Offline over a week',
  never:   'Never connected',
  unknown: 'Unknown',
};

/**
 * The same five states for the FUEL PROBE, in its own words (operator, 17 Dec
 * 2026). A probe is not "offline": it either sends a level with its frames or
 * it does not, so "Reporting" and "No reading over a week" say what the column
 * means without borrowing the camera's vocabulary.
 */
export const PROBE_TEXT = {
  online:  'Reporting',
  quiet:   'No reading today',
  stale:   'No reading over a week',
  never:   'Never reported',
  unknown: 'No probe fitted',
};

/** The three the operator asked for by colour, plus the two honest extras. */
export const DOT_TONE = {
  online:  'ok',
  quiet:   'muted',
  stale:   'bad',
  never:   'bad',
  unknown: 'none',
};

/** Every state a dot can take, in the order the pickers offer them. */
export const DOT_KEYS = ['online', 'quiet', 'stale', 'never', 'unknown'];

/** Over this with no message, and a unit is dark whatever its dot says. */
export const STALE_DAYS = 7;

/**
 * Has this unit gone quiet, by the DATE rather than by the dot?
 *
 * The dot is Wialon's connection flag: a box with a live SIM reads green even
 * when its GPS stopped months ago. KCY 509U of West Kenya is connected and its
 * newest position is 13 January 2026 — the two cells measure different things
 * and both are right, which is exactly why the date needs marking (operator,
 * 17 Dec 2026).
 */
export function trackerOverdue(row, now = Date.now()) {
  const at = row?.trackerLastAt;
  if (!at) return true;
  const t = Date.parse(at);
  return !Number.isFinite(t) || now - t > STALE_DAYS * 86_400_000;
}

/** Plates and names match ignoring case and spacing: "kcv071a" finds "KCV 071A". */
export const squash = (s) => String(s ?? '').toLowerCase().replace(/[\s\-·:]+/g, '');

/**
 * The rows a set of filters keeps.
 *
 * `tracker` and `dashcam` are LISTS of dots, so a report can ask for several
 * states at once (operator, 9 Dec 2026: "over a week" together with "never
 * connected"). An empty list means every state, which is also what no filter
 * at all means — so "none ticked" and "all ticked" agree, and the page can
 * never show an empty table because nothing is selected.
 *
 * @param {object[]} rows
 * @param {object} f
 * @param {string} [f.query]      unit, plate or VSS device id
 * @param {string} [f.fitted]     'all' | 'yes' | 'no'
 * @param {string[]} [f.tracker]  dots to keep; empty is all of them
 * @param {string[]} [f.dashcam]  dots to keep; empty is all of them
 */
export function filterRows(rows, f = {}) {
  const q = squash(f.query);
  const fitted = f.fitted ?? 'all';
  const tracker = chosen(f.tracker);
  const dashcam = chosen(f.dashcam);
  return (rows ?? []).filter((r) => {
    if (q && ![r.name, r.registration, r.vssDeviceId].some((v) => squash(v).includes(q))) return false;
    if (fitted === 'yes' && !r.dashcamFitted) return false;
    if (fitted === 'no' && r.dashcamFitted) return false;
    if (tracker && !tracker.has(r.trackerDot)) return false;
    // A unit with no camera has no dashcam state to match: filtering by one
    // means "cameras in this state", so an unfitted unit is never a hit.
    if (dashcam && (!r.dashcamFitted || !dashcam.has(r.vssDot))) return false;
    return true;
  });
}

/** A list of ticked dots as a Set, or null when it does not narrow anything. */
function chosen(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const set = new Set(list);
  return set.size >= DOT_KEYS.length ? null : set;
}


/** Worst first — the point of the page is finding what is not working. */
const RANK = { never: 0, stale: 1, unknown: 2, quiet: 3, online: 4 };

/** Sorted for reading: cameras in trouble first, then by unit. */
export function sortRows(rows) {
  return [...(rows ?? [])].sort((a, b) => {
    const camA = a.dashcamFitted ? RANK[a.vssDot] ?? 2 : 5;
    const camB = b.dashcamFitted ? RANK[b.vssDot] ?? 2 : 5;
    if (camA !== camB) return camA - camB;
    const trkA = RANK[a.trackerDot] ?? 2;
    const trkB = RANK[b.trackerDot] ?? 2;
    if (trkA !== trkB) return trkA - trkB;
    return String(a.registration ?? a.name).localeCompare(String(b.registration ?? b.name));
  });
}

/** How many of each dot, for the masthead, counted off the rows on screen. */
export function countRows(rows) {
  const out = {
    units: 0, fitted: 0, notFitted: 0, trackerOnline: 0,
    vssOnline: 0, vssStale: 0, vssNever: 0,
    probeFitted: 0, probeOnline: 0, probeStale: 0, trackerOverdue: 0,
  };
  for (const r of rows ?? []) {
    out.units += 1;
    if (r.dashcamFitted) out.fitted += 1; else out.notFitted += 1;
    if (r.trackerDot === 'online') out.trackerOnline += 1;
    if (r.dashcamFitted && r.vssDot === 'online') out.vssOnline += 1;
    if (r.dashcamFitted && r.vssDot === 'stale') out.vssStale += 1;
    if (r.dashcamFitted && r.vssDot === 'never') out.vssNever += 1;
    if (r.probeFitted) out.probeFitted += 1;
    if (r.probeFitted && r.probeDot === 'online') out.probeOnline += 1;
    // Never reported counts as over a week: both are a probe sending nothing.
    if (r.probeFitted && (r.probeDot === 'stale' || r.probeDot === 'never')) out.probeStale += 1;
    if (trackerOverdue(r)) out.trackerOverdue += 1;
  }
  return out;
}

/** What the file and the PDF say they are showing, so a saved copy explains itself. */
export function filterNote(f = {}, orgName) {
  const bits = [orgName || 'All units'];
  if (f.fitted === 'yes') bits.push('dashcam fitted');
  if (f.fitted === 'no') bits.push('no dashcam');
  const say = (list) => list.map((d) => DOT_TEXT[d].toLowerCase()).join(' or ');
  const t = chosen(f.tracker);
  const c = chosen(f.dashcam);
  if (t) bits.push(`tracker ${say(f.tracker)}`);
  if (c) bits.push(`camera ${say(f.dashcam)}`);
  if (f.query) bits.push(`matching "${f.query}"`);
  return bits.join(' · ');
}

/** The filename says what the filter was, so two exports never collide. */
export function filenameSlug(f = {}, orgCode) {
  const bits = ['unit-status', String(orgCode ?? '').toLowerCase() || 'org'];
  if (f.fitted === 'yes') bits.push('fitted');
  if (f.fitted === 'no') bits.push('not-fitted');
  if (chosen(f.tracker)) bits.push(`tracker-${f.tracker.join('-')}`);
  if (chosen(f.dashcam)) bits.push(`camera-${f.dashcam.join('-')}`);
  if (f.query) bits.push('search');
  return bits.filter(Boolean).join('-');
}

/** Is anything narrowing the table? Drives the Clear filters button. */
export function isFiltering(f = {}) {
  return Boolean(f.query) || (f.fitted ?? 'all') !== 'all'
    || chosen(f.tracker) != null || chosen(f.dashcam) != null;
}
