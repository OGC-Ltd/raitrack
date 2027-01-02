// How each report reads as a table: its columns, a row's cells, the figures
// at the top, and the total each group carries. One definition feeds the
// screen, the PDF and the CSV, so the three can never disagree.
//
// Pure: no React.

import { km1, km2, minutesWords, OVERSPEED_MIN_SEC, OVER_STANDARD, vehicleCount } from './fleetReports';
import { statusWord, caseId } from './followUp';

/** "Sat 20 Dec", a row's fleet day (YYYY-MM-DD) as the Driver conduct table shows it. */
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
export const dayCell = (day) => (day ? dayFmt.format(Date.parse(`${day}T00:00:00Z`)).replace(/,/g, '') : '');

/**
 * The follow-up cases of a Driver conduct row: that day's case when the row is
 * one vehicle on one day, else every case of the vehicle in the period.
 */
export const followUpOf = (ctx, r) => (r?.day
  ? ctx?.followUp?.get(caseId(r.unit.key, r.day))
  : ctx?.followUp?.get(r?.unit?.key));

const DAY = 86_400_000;
/** The day and second a unit reached its top speed: "Sat 07 Nov 2026 14:32:15", Nairobi. */
const peakDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export const peakWords = (ms) => (Number.isFinite(ms) ? peakDay.format(ms).replace(/,/g, '') : '-');
const peakClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/**
 * "Top speed at": the time alone, to the second, when the report covers one
 * day ("14:32:15"); the day too over longer periods, as Mufindi's week needs
 * (10 Nov 2026, the report may back a disciplinary case).
 */
export const peakTimeWords = (ms, ctx) => {
  if (!Number.isFinite(ms)) return '-';
  const oneDay = Number.isFinite(ctx?.from) && Number.isFinite(ctx?.to) && ctx.to - ctx.from <= DAY;
  return oneDay ? peakClock.format(ms) : peakWords(ms);
};
/** Where the top speed was: its place name, else its coordinates, else a dash. */
const peakPlaceWords = (r) => r.peakPlace
  ?? (Number.isFinite(r.peak?.lat) && Number.isFinite(r.peak?.lng) ? `${r.peak.lat.toFixed(5)}, ${r.peak.lng.toFixed(5)}` : '–');

/** "22:47", or "31 Oct 22:47" when the report covers more than one night. Nairobi. */
const clockOnly = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clockDated = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clockWords = (ms, dated) => (dated ? clockDated.format(ms).replace(/,/g, '') : clockOnly.format(ms));

/**
 * The night report's "Moving between": "22:30 – 23:40 Hrs" over one night.
 * Over several, the times carry their date and the nights it moved are
 * counted, so a range never reads backwards: "31 Oct 23:30 – 2 Nov 22:10 Hrs, 2 nights".
 */
export function movingRange(r) {
  const { firstMovingAt: first, latestMovingAt: last } = r;
  if (!Number.isFinite(first) || !Number.isFinite(last)) return '-';
  const dated = (r.nights ?? 1) > 1;
  const span = first === last ? clockWords(first, dated) : `${clockWords(first, dated)} – ${clockWords(last, dated)}`;
  return `${span} Hrs${(r.movingNights ?? 1) > 1 ? `, ${r.movingNights} nights` : ''}`;
}

const dashDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/**
 * Driver conduct over more than the dashcam's 14 days (operator, 24 Nov 2026):
 * which days its alarms cover, so a blank is not read as none.
 */
export const dashcamFromWords = (ms) => `No seatbelt, on phone and camera covered are from the dashcam from ${dashDay.format(ms).replace(/,/g, '')} only; before that they count what operators logged`;
/** Driver conduct over a period the dashcam no longer reaches at all. */
export const DASHCAM_NONE_WORDS = 'The dashcam keeps its alarms 14 days and none of this period is within them: no seatbelt, on phone and camera covered count only what operators logged';

const dashFull = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/**
 * Driver conduct: the stretch of time the dashcam alarms in the report cover,
 * "10 Nov 2026 14:05 to 24 Nov 2026 14:12" (operator, 24 Nov 2026: "a note on
 * the report that the dashcam alarms captured are from this time to this time"):
 * the stretch they were asked for when the report was made (`dashcamWindow`,
 * api/fleetReports loadDashcamAlarms), not when the file is saved. A run made
 * before that was kept falls back to the period up to `now`.
 */
export function dashcamWindowWords(ctx, now = Date.now()) {
  if (!ctx) return null;
  if (ctx.dashcamFailed) return 'Could not be read';
  if (!ctx.dashcams) return 'No dashcams in this fleet';
  const w = ctx.dashcamWindow !== undefined ? ctx.dashcamWindow
    : { from: Math.max(ctx.from, ctx.dashcamFrom ?? ctx.from), to: Math.min(ctx.to, now) };
  // A period that ends before the dashcam's reach: no stretch, not one that runs backwards
  if (!w || !(w.to > w.from)) return 'None: the period is older than the 14 days the dashcam keeps';
  return `${dashFull.format(w.from).replace(/,/g, '')} to ${dashFull.format(w.to).replace(/,/g, '')}`;
}

/** The note on how far the dashcam reached, for the screen and the PDF; null when it covered the whole period. */
export function dashcamReachWords(ctx) {
  if (!ctx?.dashcams || ctx.dashcamFailed) return null;
  if (ctx.dashcamWindow === null) return DASHCAM_NONE_WORDS;
  return ctx.dashcamFrom ? dashcamFromWords(ctx.dashcamFrom) : null;
}

/** Driver conduct over more than a day: harsh cornering is not counted (#155 reverted, 24 Nov 2026). */
export const CORNER_SKIPPED_WORDS = 'Harsh cornering is counted for periods of up to one day; it is not counted in this report';
/** Longest period whose harsh cornering is read (the server's movement-events window). */
export const CORNER_MAX_MS = 24 * 3_600_000;

/** Words that say there is no value: shown blank, and a column of nothing else is left out. */
const NO_VALUE = new Set(['', '-', '–', 'unspecified', 'unknown', 'n/a', 'none']);
export const isBlank = (v) => NO_VALUE.has(String(v ?? '').trim().toLowerCase());
const clean = (v) => (isBlank(v) ? '' : String(v));
const typeOf = (r) => clean(r.unit.type);
const vehicleCell = (r) => r.unit.plate;

/** Below this a consumption figure means nothing (a few litres over 1 km). */
const MIN_RATE_KM = 10;

/**
 * The consumption units the reader can pick before running the report
 * (operator, 1 Nov 2026). Each is fuel used against distance, put three ways.
 */
export const RATES = {
  kmpl: { label: 'km per litre', unit: 'km/L', of: (l, km) => km / l, dp: 2 },
  l100: { label: 'Litres per 100 km', unit: 'L/100 km', of: (l, km) => (l / km) * 100, dp: 1 },
  lpkm: { label: 'Litres per km', unit: 'L/km', of: (l, km) => l / km, dp: 2 },
};
export const DEFAULT_RATE = 'kmpl';
const rateOf = (ctx) => RATES[ctx?.rate] ?? RATES[DEFAULT_RATE];
const fixed = (x, dp) => x.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });

/**
 * A fuel sensor that cannot be right: the unit covered real ground but its
 * tank hardly moved (operator, 1 Nov 2026: KCT 509W, 388.8 km and 0.0 L).
 * Under 2 L per 100 km over 50 km or more is beyond any truck or car here.
 */
export const fuelSuspect = (r) => (r.basis !== undefined ? Boolean(r.fuelSuspectRated)
  : r.fuelSeen && r.km >= 50 && r.usedL < 0.02 * r.km);

/** Rated against the register (Mufindi): "18.0 L/h", "0.38 L/km". */
const rateText = (x, basis) => (x == null ? '-' : `${fixed(x, basis === 'HOURS' ? 1 : 2)} ${basis === 'HOURS' ? 'L/h' : 'L/km'}`);
/** "12% over", "6% under", "On standard". */
export function againstWords(over) {
  if (over == null) return '-';
  const pct = Math.round(Math.abs(over) * 100);
  return pct === 0 ? 'On standard' : `${pct}% ${over > 0 ? 'over' : 'under'}`;
}
/** More than 15% over the register's standard. */
export const overStandard = (r) => r.over != null && r.over > OVER_STANDARD;
const hoursText = (min) => (min > 0 ? fixed(min / 60, 1) : '0.0');

/** Fuel used, or why there is no figure. */
const fuelUsed = (r) => (fuelSuspect(r) ? 'Check sensor' : r.fuelSeen ? km1(r.usedL) : r.fuelSensor ? '-' : 'No sensor');
/** Consumption in the chosen unit, where the figure means something. */
function consumption(r, ctx) {
  if (!r.fuelSeen || fuelSuspect(r) || r.km < MIN_RATE_KM || !(r.usedL > 0)) return '-';
  const rate = rateOf(ctx);
  return fixed(rate.of(r.usedL, r.km), rate.dp);
}
const n = (x) => (Number.isFinite(x) ? x.toLocaleString('en-GB') : '-');

/**
 * The Driver Conduct Report's Follow-up section (Pending cases, Actions taken etc.).
 * Restored (operator, 9 Nov 2026: "restore back the pending things and feedback").
 */
export const SHOW_FOLLOW_UP = true;

/** Letters and digits only, lower case: "KCB 715U" and "kcb715u" are one plate. */
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * Driver conduct rows whose vehicle or driver matches `q` (operator, 25 Nov
 * 2026: "a filter to filter by vehicle or driver"). The plate and the unit's
 * name match with spaces and case ignored; the driver matches each word typed,
 * so "otieno ismael" finds ISMAEL OTIENO ODERO. A blank query keeps every row.
 */
export function conductMatch(rows, q) {
  const test = vehicleOrDriver(q);
  return test ? rows.filter((r) => test(r.unit?.plate, r.driver, r.unit?.name)) : rows;
}

/**
 * The same test for anything with a plate and a driver (a follow-up case, a
 * logged incident): `(plate, driver, name?) → bool`, or null for a blank query.
 */
export function vehicleOrDriver(q) {
  const words = String(q ?? '').toLowerCase().split(/\s+/).map(squash).filter(Boolean);
  if (!words.length) return null;
  const whole = words.join('');
  return (plate, driver, name) => {
    if (squash(plate).includes(whole) || squash(name).includes(whole)) return true;
    const names = String(driver ?? '').toLowerCase().split(/\s+/).map(squash);
    return words.every((w) => names.some((d) => d.includes(w)));
  };
}

/**
 * The Follow-up column in the main vehicles table (Overdue / Pending / No case / Action taken badges).
 * Restored (operator, 9 Nov 2026: show inline on each row; pending cases page removed).
 */
export const SHOW_FOLLOW_UP_COLUMN = true;

/**
 * Driver conduct: a vehicle with incidents and no driver on record (operator,
 * 16 Nov 2026). Its Driver cell is left blank and its row shaded grey; the
 * reason is said once, in NO_DISPATCH_KEY under the table, not on every row.
 */
export const NO_DISPATCH_KEY = 'Rows shaded grey: driven within the premises - no dispatch details to get the driver details.';
/**
 * The key when the dispatch runs could not be read (ctx.runsFailed): a blank
 * driver then says nothing about where the vehicle was, so the key does not
 * claim it stayed within the premises.
 */
export const NO_RUNS_KEY = 'Rows shaded grey: no driver on record for these incidents - the dispatch runs could not be read.';
export const noDispatchKey = (ctx) => (ctx?.runsFailed ? NO_RUNS_KEY : NO_DISPATCH_KEY);
export const noDispatchDriver = (r) => (r?.total ?? 0) > 0 && isBlank(r.driver);


// ── The stats strip (components/screens/ReportStrip): Driver conduct's cards
// for each table report (operator, 10 Dec 2026). Each report's `strip(rows)`
// gives its cells; they are counted from the rows on screen, as its figures are.
const plural = (x, one, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
/** The top `top` of the rows by a count, as list rows, largest first (or smallest with asc). */
function ranked(rows, { name, of, show = n, note, tone, asc = false, keep = (v) => v > 0, top = 6 }) {
  return rows.map((r) => ({ r, v: of(r) }))
    .filter(({ v }) => v != null && Number.isFinite(v) && keep(v))
    .sort((a, b) => (asc ? a.v - b.v : b.v - a.v) || String(name(a.r)).localeCompare(String(name(b.r))))
    .slice(0, top)
    .map(({ r, v }) => ({ name: name(r), n: show(v, r), note: note?.(r), tone: typeof tone === 'function' ? tone(r) : tone }));
}
/** Rows of one machine together: its key, plate and the rows. */
function byUnit(rows) {
  const m = new Map();
  for (const r of rows) m.set(r.unit.key, [...(m.get(r.unit.key) ?? []), r]);
  return [...m.values()].map((list) => ({ plate: list[0].unit.plate, list }));
}

export const REPORTS = {
  behaviour: {
    key: 'behaviour',
    /** Columns from this index on are figures: right-aligned. */
    num: 3,
    // Driver conduct, was Driver behaviour (operator, 2 Nov: "rename it to driver conduct")
    label: 'Driver conduct',
    title: 'Driver Conduct Report',
    preset: 'week',   // the last 7 days, today included (operator, 10 Dec 2026)
    // A month (operator, 24 Nov 2026: "a drivers conduct report for the whole month")
    maxDays: 31,
    /**
     * Harsh cornering is read off the movement events, which the server gives
     * for the last 31 days only, so a period must start within them. The
     * dashcam alarms reach back 30 days (DASHCAM_DAYS): older days count what
     * operators logged, and the report says so.
     */
    reachDays: 31,
    // A Day column when the rows are a vehicle per day (ctx.perDay, operator 21 Dec 2026)
    columns: (ctx) => ['Vehicle', ...(ctx?.perDay ? ['Day'] : []), 'Type', 'Driver', 'Harsh acceleration', 'Harsh braking', 'Harsh cornering', 'No seatbelt', 'On phone', 'Camera covered', 'Total', ...(SHOW_FOLLOW_UP_COLUMN ? ['Follow-up'] : [])],
    /** Columns of words among or after the figures: left-aligned (Day and Driver move past `num` when Day is shown). */
    text: ['Day', 'Driver', ...(SHOW_FOLLOW_UP_COLUMN ? ['Follow-up'] : [])],
    cells: (r, ctx) => {
      // A unit without a dashcam cannot report these itself: a dash, not a
      // zero, unless an operator logged one.
      const cam = (k) => (r.dashcam || r.manual?.[k] ? String(r[k]) : '–');
      return [vehicleCell(r) + (r.suspect ? ' (check sensor)' : ''), ...(ctx?.perDay ? [dayCell(r.day)] : []), typeOf(r), clean(r.driver),
        String(r.accel), String(r.brake), String(r.corner ?? 0), cam('seatbelt'), cam('phone'), cam('covered'), String(r.total),
        ...(SHOW_FOLLOW_UP_COLUMN ? [statusWord(followUpOf(ctx, r), ctx?.now)] : [])];
    },
    sum: (r) => r.total,
    sumWords: (t) => `${n(t)} incident${t === 1 ? '' : 's'}`,
    // A group's line counts vehicles, not rows: a vehicle on two days is one
    countWords: (rows) => plural(vehicleCount(rows), 'vehicle'),
    kpis: (rows) => {
      const sum = (k) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
      const suspect = rows.filter((r) => r.suspect).length;
      return [
        { label: 'Vehicles', value: n(vehicleCount(rows)) },
        { label: 'Harsh acceleration', value: n(sum('accel')) },
        { label: 'Harsh braking', value: n(sum('brake')) },
        { label: 'Harsh cornering', value: n(sum('corner')) },
        { label: 'No seatbelt', value: n(sum('seatbelt')) },
        { label: 'On phone', value: n(sum('phone')) },
        { label: 'Camera covered', value: n(sum('covered')) },
        ...(suspect ? [{ label: 'Check sensor', value: n(suspect), tone: 'speed' }] : []),
        { label: 'Total incidents', value: n(rows.reduce((s, r) => s + r.total, 0)) },
      ];
    },
    empty: 'No harsh driving or cornering, seatbelt, phone or camera-covered incidents in this period.',
  },

  night: {
    key: 'night',
    /** Columns from this index on are figures: right-aligned. */
    num: 2,
    /** Words, not a figure: left-aligned though it sits past num. */
    text: ['Moving between'],
    label: 'Night driving',
    title: 'Night Driving Report',
    // The nights of the last 7 days (operator, 10 Dec 2026: every report opens on them)
    preset: 'week',
    maxDays: 7,
    columns: () => ['Vehicle', 'Type', 'Night distance, km', 'Time moving', 'Moving between'],
    cells: (r) => [vehicleCell(r), typeOf(r), km1(r.km), minutesWords(r.movingMin), movingRange(r)],
    sum: (r) => r.km,
    sumWords: (t) => `${km1(t)} km`,
    kpis: (rows) => [
      { label: 'Vehicles', value: n(rows.length) },
      { label: 'Farthest', value: rows[0] ? `${km1(rows[0].km)} km` : '-' },
      { label: 'Night distance', value: `${km1(rows.reduce((s, r) => s + r.km, 0))} km` },
    ],
    strip: (rows) => {
      const km = rows.reduce((s, r) => s + r.km, 0);
      const min = rows.reduce((s, r) => s + (r.movingMin ?? 0), 0);
      return [
        { kind: 'lead', title: 'Night distance', figure: `${km1(km)} km`, caption: `${plural(rows.length, 'vehicle')} at night`,
          facts: [
            { label: 'Vehicles', value: n(rows.length) },
            { label: 'Time moving', value: minutesWords(min) },
            { label: 'Farthest', value: rows[0] ? `${km1(Math.max(...rows.map((r) => r.km)))} km` : '-' },
          ] },
        { kind: 'list', title: 'Farthest at night', figure: n(rows.length), caption: 'vehicles moving',
          rows: ranked(rows, { name: vehicleCell, of: (r) => r.km, show: (v) => `${km1(v)} km`, note: (r) => minutesWords(r.movingMin), tone: 'warn' }) },
      ];
    },
    empty: 'No vehicle drove during the night hours in this period.',
  },

  overspeed: {
    key: 'overspeed',
    /** Columns from this index on are figures: right-aligned. */
    num: 3,
    label: 'Overspeeding',
    title: 'Overspeeding Report',
    // The last 7 days, today included, like every report (operator, 10 Dec 2026)
    preset: 'week',
    spans: [7, 31],
    maxDays: 31,
    columns: () => ['Vehicle', 'Type', 'Driver', 'Overspeeds', 'Time over', 'Distance, km', 'Top / limit', 'Top speed at', 'Location'],
    /** Not figures, though after `num`: left as words. */
    text: ['Top speed at', 'Location'],
    cells: (r, ctx) => [
      vehicleCell(r), typeOf(r), clean(r.driver), String(r.count), minutesWords(r.seconds / 60),
      km2(r.km), Number.isFinite(r.peakKmh) ? `${Math.round(r.peakKmh)} / ${Math.round(r.limitKmh)} km/h` : '',
      peakTimeWords(r.peakAt, ctx),
      peakPlaceWords(r),
    ],
    sum: (r) => r.km,
    sumWords: (t) => `${km2(t)} km`,
    kpis: (rows) => [
      { label: 'Vehicles', value: n(rows.length) },
      { label: `Overspeeds over ${OVERSPEED_MIN_SEC} s`, value: n(rows.reduce((s, r) => s + r.count, 0)) },
      { label: 'Time over', value: minutesWords(rows.reduce((s, r) => s + r.seconds, 0) / 60) },
      { label: 'Distance overspeeding', value: `${km2(rows.reduce((s, r) => s + r.km, 0))} km` },
    ],
    strip: (rows) => {
      const count = rows.reduce((s, r) => s + r.count, 0);
      const top = Math.max(0, ...rows.map((r) => (Number.isFinite(r.peakKmh) ? r.peakKmh : 0)));
      return [
        { kind: 'lead', title: 'Overspeeds', figure: n(count), caption: `over ${OVERSPEED_MIN_SEC} s, ${plural(rows.length, 'vehicle')}`,
          facts: [
            { label: 'Time over', value: minutesWords(rows.reduce((s, r) => s + r.seconds, 0) / 60) },
            { label: 'Distance, km', value: km2(rows.reduce((s, r) => s + r.km, 0)) },
            { label: 'Top speed', value: top ? `${Math.round(top)} km/h` : '-', tone: top ? 'crit' : undefined },
          ] },
        { kind: 'list', title: 'Most overspeeds', figure: n(rows.length), caption: 'vehicles over the limit',
          rows: ranked(rows, { name: vehicleCell, of: (r) => r.count, note: (r) => clean(r.driver) || undefined, tone: 'warn' }) },
        { kind: 'list', title: 'Fastest', figure: top ? `${Math.round(top)} km/h` : '-', caption: 'the period’s highest',
          rows: ranked(rows, { name: vehicleCell, of: (r) => (Number.isFinite(r.peakKmh) ? r.peakKmh : null), show: (v) => `${Math.round(v)} km/h`,
            note: (r) => `limit ${Math.round(r.limitKmh)}`, tone: 'crit' }) },
      ];
    },
    empty: `No overspeeding longer than ${OVERSPEED_MIN_SEC} seconds in this period.`,
  },

  utilisation: {
    key: 'utilisation',
    /** Columns from this index on are figures: right-aligned. */
    num: 2,
    label: 'Vehicle utilization',
    title: 'Vehicle Utilization Report',
    preset: 'week',   // the last 7 days, today included (operator, 10 Dec 2026)
    maxDays: 7,
    // Mufindi (ctx.rated): each unit against the register, in its own basis.
    columns: (ctx) => (ctx?.rated
      ? ['Vehicle', 'Type', 'Distance, km', 'Engine hours', 'Fuel used, L', 'Standard', 'Consumption', 'Against standard']
      : ['Vehicle', 'Type', 'Distance, km', 'Moving', 'Fuel used, L', `Consumption, ${rateOf(ctx).unit}`]),
    cells: (r, ctx) => {
      if (ctx?.rated) {
        return r.noData
          ? [vehicleCell(r), typeOf(r), 'No data', '', '', rateText(r.std, r.basis), '', '']
          : [vehicleCell(r), typeOf(r), km1(r.km), hoursText(r.engineOnMin), fuelUsed(r),
            r.basis ? rateText(r.std, r.basis) : 'No standard', r.basis ? rateText(r.actual, r.basis) : '-', againstWords(r.over)];
      }
      return r.noData
        ? [vehicleCell(r), typeOf(r), 'No data', '', '', '']
        : [vehicleCell(r), typeOf(r), km1(r.km), minutesWords(r.movingMin), fuelUsed(r), consumption(r, ctx)];
    },
    sum: (r) => r.km,
    sumWords: (t) => `${km1(t)} km`,
    kpis: (rows) => {
      const moved = rows.filter((r) => r.km >= 1).length;
      const noData = rows.filter((r) => r.noData).length;
      const still = rows.length - moved - noData;
      return [
        { label: 'Vehicles', value: n(rows.length) },
        { label: 'Moved', value: n(moved) },
        { label: 'Remained stationary', value: n(still), tone: still ? 'fuel' : undefined },
        ...(noData ? [{ label: 'No data', value: n(noData) }] : []),
        ...(rows.some(fuelSuspect) ? [{ label: 'Check fuel sensor', value: n(rows.filter(fuelSuspect).length), tone: 'speed' }] : []),
        ...(rows.some((r) => r.basis) ? (() => {
          // Fuel above standard: what the over-standard units used beyond what the register allows.
          const above = rows.filter((r) => r.over > 0).reduce((s, r) => s + r.usedL - r.usedL / (1 + r.over), 0);
          return [
            { label: 'Over standard', value: n(rows.filter(overStandard).length), tone: rows.some(overStandard) ? 'speed' : undefined },
            { label: 'Fuel above standard', value: `${km1(above)} L` },
          ];
        })() : []),
        { label: 'Total distance', value: `${km1(rows.reduce((s, r) => s + r.km, 0))} km` },
      ];
    },
    strip: (rows) => {
      const moved = rows.filter((r) => r.km >= 1).length;
      const noData = rows.filter((r) => r.noData).length;
      const still = rows.length - moved - noData;
      const rated = rows.some((r) => r.basis);
      return [
        { kind: 'lead', title: 'Vehicles', figure: n(rows.length), caption: 'in the period',
          facts: [
            { label: 'Moved', value: n(moved) },
            { label: 'Remained stationary', value: n(still), tone: still ? 'warn' : undefined },
            { label: 'Total distance', value: `${km1(rows.reduce((s, r) => s + (r.km ?? 0), 0))} km` },
          ],
          mix: { label: 'Use', unit: ['vehicle', 'vehicles'], parts: [
            { label: 'Moved', n: moved, tone: 'good' },
            { label: 'Stationary', n: still, tone: 'fair' },
            { label: 'No data', n: noData, tone: 'new' },
          ] } },
        { kind: 'list', title: 'Furthest', figure: n(moved), caption: 'vehicles moved',
          rows: ranked(rows.filter((r) => !r.noData), { name: vehicleCell, of: (r) => r.km, show: (v) => `${km1(v)} km`,
            note: (r) => (r.movingMin != null ? minutesWords(r.movingMin) : undefined) }) },
        rated
          ? { kind: 'list', title: 'Over standard', figure: n(rows.filter(overStandard).length), caption: 'over the register’s rate',
            clear: rows.some(overStandard) ? undefined : 'None',
            rows: ranked(rows.filter(overStandard), { name: vehicleCell, of: (r) => r.over, show: (v) => `+${Math.round(v * 100)}%`, tone: 'crit' }) }
          : { kind: 'list', title: 'Fuel used', figure: `${km1(rows.reduce((s, r) => s + (r.usedL ?? 0), 0))} L`, caption: 'over the period',
            rows: ranked(rows.filter((r) => !r.noData), { name: vehicleCell, of: (r) => r.usedL, show: (v) => `${km1(v)} L`,
              tone: (r) => (fuelSuspect(r) ? 'warn' : undefined), note: (r) => (fuelSuspect(r) ? 'check fuel sensor' : undefined) }) },
      ];
    },
    empty: 'No vehicles to report.',
  },

  // Excavators and dozers, a row per machine per hour, or per day (Mufindi,
  // operator 16 Nov 2026: "an hourly report"): engine hours and fuel, current
  // to the hour. Area worked was taken out the same day: it is measured
  // overnight, and held the report to yesterday.
  machinery: {
    key: 'machinery',
    /** Columns from this index on are figures: right-aligned. */
    num: 3,
    label: 'Machinery',
    title: 'Machinery Report',
    preset: 'week',   // the last 7 days, today included (operator, 10 Dec 2026)
    maxDays: 7,
    columns: (ctx) => ['Machine', 'Type', ctx?.byDay ? 'Day' : 'Hour', 'Engine hours', 'Fuel used, L', 'Burn rate, L/h', 'Actual, L/h'],
    cells: (r, ctx) => [
      vehicleCell(r), typeOf(r), machineWhen(r, ctx),
      fixed(r.hours, 1) + (r.hoursFrom === 'ignition' ? '*' : ''),
      r.fuelSeen ? km1(r.usedL) : r.fuelSensor ? '-' : 'No sensor',
      r.std != null ? fixed(r.std, 1) : '-',
      r.actual != null ? fixed(r.actual, 1) : '-',
    ],
    /** The row, against the burn rate: green at or below it, red above (operator, 16 Nov 2026: "the whole row"). */
    rowTone: (r) => (r.vsStd === 'within' ? 'good' : r.vsStd === 'above' ? 'bad' : null),
    /**
     * How deep the row's colour: the further under the burn rate, the darker the
     * green; the further over, the darker the red (operator, 16 Nov 2026). 0 is on
     * the rate, 1 is no fuel at all, or double the rate and more.
     */
    rowDepth: (r) => (!r.vsStd || !(r.std > 0) ? 0
      : Math.min(1, Math.max(0, r.vsStd === 'within' ? 1 - r.actual / r.std : r.actual / r.std - 1))),
    sum: (r) => r.hours,
    sumWords: (t) => `${fixed(t, 1)} engine hours`,
    // The machines that ran, not the rows: a period across an hour mark gives a machine
    // two rows, and "42 machine-hours" read as hours worked (operator, 16 Nov 2026)
    countWords: (rows) => {
      const m = new Set(rows.map((r) => r.unit.key)).size;
      return `${n(m)} machine${m === 1 ? '' : 's'}`;
    },
    kpis: (rows) => {
      const hours = rows.reduce((s, r) => s + r.hours, 0);
      // Litres over the hours of the rows with a fuel reading, as they are
      const fuelled = rows.filter((r) => r.fuelSeen);
      const fH = fuelled.reduce((s, r) => s + r.hours, 0);
      const fL = fuelled.reduce((s, r) => s + r.usedL, 0);
      return [
        { label: 'Machines', value: n(new Set(rows.map((r) => r.unit.key)).size) },
        { label: 'Engine hours', value: `${fixed(hours, 1)} h` },
        { label: 'Fuel used', value: `${km1(fL)} L` },
        { label: 'Average burn', value: fH > 0 ? `${fixed(fL / fH, 1)} L/h` : '-' },
        { label: 'Within burn rate', value: n(rows.filter((r) => r.vsStd === 'within').length) },
        { label: 'Above burn rate', value: n(rows.filter((r) => r.vsStd === 'above').length), tone: rows.some((r) => r.vsStd === 'above') ? 'speed' : undefined },
      ];
    },
    strip: (rows) => {
      const hours = rows.reduce((s, r) => s + r.hours, 0);
      const fuelled = rows.filter((r) => r.fuelSeen);
      const fH = fuelled.reduce((s, r) => s + r.hours, 0);
      const fL = fuelled.reduce((s, r) => s + r.usedL, 0);
      const units = byUnit(rows);
      const of = (v) => rows.filter((r) => r.vsStd === v).length;
      return [
        { kind: 'lead', title: 'Machines', figure: n(units.length), caption: `ran, ${fixed(hours, 1)} engine hours`,
          facts: [
            { label: 'Engine hours', value: `${fixed(hours, 1)} h` },
            { label: 'Fuel used', value: `${km1(fL)} L` },
            { label: 'Average burn', value: fH > 0 ? `${fixed(fL / fH, 1)} L/h` : '-' },
          ],
          mix: { label: 'Against the burn rate', unit: ['row', 'rows'], parts: [
            { label: 'Within', n: of('within'), tone: 'good' },
            { label: 'Above', n: of('above'), tone: 'low' },
            { label: 'No rate', n: rows.length - of('within') - of('above'), tone: 'new' },
          ] } },
        { kind: 'list', title: 'Most hours', figure: `${fixed(hours, 1)} h`, caption: 'engine hours',
          rows: ranked(units, { name: (u) => u.plate, of: (u) => u.list.reduce((s, r) => s + r.hours, 0), show: (v) => `${fixed(v, 1)} h`,
            note: (u) => `${km1(u.list.filter((r) => r.fuelSeen).reduce((s, r) => s + r.usedL, 0))} L` }) },
        { kind: 'list', title: 'Above burn rate', figure: n(of('above')), caption: 'rows over the rate', clear: of('above') ? undefined : 'None',
          rows: ranked(rows.filter((r) => r.vsStd === 'above'), { name: vehicleCell, of: (r) => r.actual, show: (v) => `${fixed(v, 1)} L/h`,
            note: (r) => `rate ${fixed(r.std, 1)}`, tone: 'crit' }) },
      ];
    },
    empty: 'No excavator or dozer ran in this period.',
  },

  // Each machine on an approved work plan: engine hours since its shift began,
  // against the hours of the shift so far (Mufindi, operator 17 Nov 2026).
  // Green at 70% and over, amber at 50% and over, red under. lib/shiftHours.
  shiftHours: {
    key: 'shiftHours',
    /** Columns from this index on are figures: right-aligned. */
    num: 3,
    label: 'Work plans updates',
    title: 'Work Plans Updates Report',
    preset: 'today',
    maxDays: 1,
    // Fuel used in place of the share (operator, 17 Nov 2026); the row's colour still reads the share
    columns: () => ['Machine', 'Type', 'Shift', 'Shift hours', 'Elapsed', 'Engine hours', 'Fuel used, L'],
    cells: (r) => [
      vehicleCell(r), typeOf(r), shiftWhen(r.shift),
      fixed(r.plannedHours, 1),
      r.state === 'upcoming' ? 'Not started' : fixed(r.elapsed, 1),
      r.state === 'untracked' ? 'Not tracked' : r.state === 'unread' ? 'Not read'
        : r.hours == null ? '-' : fixed(r.hours, 1) + (r.hoursFrom === 'ignition' ? '*' : ''),
      // Litres used in the shift so far; "No sensor" where the machine reports no fuel
      r.usedL != null ? km1(r.usedL) : r.state === 'running' || r.state === 'ended' ? (r.fuelSensor ? '-' : 'No sensor') : '-',
    ],
    /** Green, amber or red on the share of the shift so far (lib/shiftHours shiftTone). */
    rowTone: (r) => r.tone,
    sum: (r) => r.hours ?? 0,
    sumWords: (t) => `${fixed(t, 1)} engine hours`,
    countWords: (rows) => `${n(rows.length)} shift${rows.length === 1 ? '' : 's'}`,
    kpis: (rows) => {
      const of = (t) => rows.filter((r) => r.tone === t).length;
      return [
        { label: 'Shifts', value: n(rows.length) },
        { label: 'Green, 70% and over', value: n(of('good')) },
        { label: 'Amber, 50 to 69%', value: n(of('warn')) },
        { label: 'Red, under 50%', value: n(of('bad')), tone: of('bad') ? 'speed' : undefined },
        { label: 'Engine hours', value: `${fixed(rows.reduce((s, r) => s + (r.hours ?? 0), 0), 1)} h` },
        { label: 'Fuel used', value: `${km1(rows.reduce((s, r) => s + (r.usedL ?? 0), 0))} L` },
      ];
    },
    strip: (rows) => {
      const of = (t) => rows.filter((r) => r.tone === t).length;
      const toned = rows.filter((r) => r.tone && r.elapsed > 0 && r.hours != null);
      return [
        { kind: 'lead', title: 'Shifts', figure: n(rows.length), caption: 'on approved work plans',
          facts: [
            { label: 'Engine hours', value: `${fixed(rows.reduce((s, r) => s + (r.hours ?? 0), 0), 1)} h` },
            { label: 'Fuel used', value: `${km1(rows.reduce((s, r) => s + (r.usedL ?? 0), 0))} L` },
            { label: 'Red, under 50%', value: n(of('bad')), tone: of('bad') ? 'crit' : undefined },
          ],
          mix: { label: 'Engine hours against the shift so far', unit: ['shift', 'shifts'], parts: [
            { label: '70% and over', n: of('good'), tone: 'good' },
            { label: '50 to 69%', n: of('warn'), tone: 'fair' },
            { label: 'Under 50%', n: of('bad'), tone: 'low' },
            { label: 'No colour', n: rows.length - of('good') - of('warn') - of('bad'), tone: 'new' },
          ] } },
        { kind: 'list', title: 'Furthest behind', figure: n(of('bad')), caption: 'under half the shift', clear: of('bad') ? undefined : 'None',
          rows: ranked(toned, { name: vehicleCell, of: (r) => r.hours / r.elapsed, asc: true, keep: (v) => v < 0.7, show: (v) => `${Math.round(v * 100)}%`,
            note: (r) => `${fixed(r.hours, 1)} of ${fixed(r.elapsed, 1)} h`, tone: (r) => (r.tone === 'bad' ? 'crit' : 'warn') }) },
        { kind: 'list', title: 'Fuel used', figure: `${km1(rows.reduce((s, r) => s + (r.usedL ?? 0), 0))} L`, caption: 'in the shifts so far',
          rows: ranked(rows, { name: vehicleCell, of: (r) => r.usedL, show: (v) => `${km1(v)} L` }) },
      ];
    },
    empty: 'No machine on an approved work plan for this day.',
    /**
     * The key under the report, on screen and in the PDF alike (operator,
     * 17 Nov 2026: "key notes of each column, and the colours and what they
     * mean"). `tones`: a swatch each, the row tone it stands for.
     */
    legend: {
      tones: [
        ['good', 'Green', 'Engine hours 70% and over of the elapsed hours'],
        ['warn', 'Amber', '50 to 69%'],
        ['bad', 'Red', 'Under 50%'],
        [null, 'No colour', 'Shift not started, machine not tracked, or readings not read'],
      ],
      columns: [
        ['Machine', 'The machine’s code in FactorySuite'],
        ['Type', 'The machine type on the register'],
        ['Shift', 'Start and end of the shift on the approved work plan'],
        ['Shift hours', 'Hours planned for the shift'],
        ['Elapsed', 'Hours of the shift passed so far; the whole shift once it has ended'],
        ['Engine hours', 'Hours the engine ran since the shift began, from the hour meter (* from the ignition signal)'],
        ['Fuel used, L', 'Litres the machine used since the shift began, from its fuel sensor; No sensor where it has none'],
      ],
    },
  },
};

const shiftClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** "06:00 – 16:00". */
const shiftWhen = (s) => (s ? `${shiftClock.format(s.start)} – ${shiftClock.format(s.end)}` : '');

const machineDayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short' });
/** "Sun 15 Nov", from a fleet day key. */
const machineDay = (key) => machineDayFmt.format(Date.parse(`${key}T12:00:00Z`)).replace(/,/g, '');
/**
 * The Hour (or Day) cell, saying no more than the period at the top does not
 * (operator, 16 Nov 2026): blank over a single hour or day, so the column is
 * left out; the hour alone within one day; the day and hour across several.
 */
function machineWhen(r, ctx) {
  if (ctx?.oneWindow) return '';
  if (r.hour == null) return machineDay(r.day);
  return ctx?.oneDay ? machineHour(r) : `${machineDay(r.day)} ${machineHour(r)}`;
}
/** "14:00–15:00", Nairobi; an hour cut short by the period ends where it does ("14:00–14:37"). */
const machineHour = (r) => `${clockOnly.format(r.from)}–${r.to % 3_600_000 === 0 ? clockOnly.format(r.to).replace(/^00:/, '24:') : clockOnly.format(r.to)}`;

/** Columns left out when no vehicle in the report has a value in them (operator, 1 Nov 2026). */
const OPTIONAL = ['Type', 'Driver', 'Location', 'Hour', 'Day'];

/**
 * The indexes of the columns to show for these rows: every column, less a
 * Type or Driver column that is blank (or "UNSPECIFIED") for every vehicle.
 * Driver conduct keeps Driver when a row is shaded for having no driver, so
 * the blank the key under the table speaks of is there to see.
 */
export function shownColumns(def, rows, ctx) {
  const heads = def.columns(ctx);
  const all = rows.map((r) => def.cells(r, ctx));
  const greyRows = def.key === 'behaviour' && rows.some(noDispatchDriver);
  return heads.map((h, i) => i).filter((i) => !OPTIONAL.includes(heads[i]) || all.some((c) => !isBlank(c[i]))
    || (greyRows && heads[i] === 'Driver'));
}

/** Is column i a figure (right-aligned)? */
export const isFigure = (def, heads, i) => i >= def.num && !def.text?.includes(heads[i]);

// Machinery is not here: it is a tab under Movements (operator, 16 Nov 2026), not a node of its own
export const REPORT_ORDER = ['behaviour', 'night', 'overspeed', 'utilisation'];

/** The CSV: one flat table, the group as its first column. */
export function csvTable(def, secs, ctx) {
  const grouped = secs.some((s) => s.name);
  const keep = shownColumns(def, secs.flatMap((s) => s.rows), ctx);
  const pick = (list) => keep.map((i) => list[i]);
  return {
    head: [...(grouped ? ['Group'] : []), ...pick(def.columns(ctx))],
    body: secs.flatMap((s) => s.rows.map((r) => [...(grouped ? [s.name] : []), ...pick(def.cells(r, ctx))])),
  };
}

// ── One unit's overspeeds, each on its own row ────────────────────────────────

const eventDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const eventClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const fmt = (f, ms) => (Number.isFinite(ms) ? f.format(ms).replace(',', '') : '-');
/** 45 s, 1 min 05 s */
export function secondsWords(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}
const kmh = (x) => (Number.isFinite(x) ? `${Math.round(x)}` : '-');

/**
 * The events table of a report made for one unit (lib/fleetReports
 * overspeedEvents): on the page, the PDF and the CSV. Driver is left out
 * when no event names one.
 */
export function overspeedEventTable(events) {
  const driver = events.some((e) => e.driver);
  const head = ['#', 'Started', 'Ended', 'Peak at', 'Duration', 'Peak / limit km/h', 'Avg km/h', 'Distance, km', ...(driver ? ['Driver'] : []), 'Where (at the peak)'];
  const rows = events.map((e, i) => [
    String(i + 1), fmt(eventDay, e.startedAt), fmt(eventClock, e.endedAt), fmt(eventClock, e.peakAt), secondsWords(e.durationSec),
    `${kmh(e.peakKmh)} / ${kmh(e.limitKmh)}`, kmh(e.avgKmh), e.km == null ? '-' : km2(e.km),
    ...(driver ? [e.driver ?? '-'] : []),
    e.lat == null || e.lng == null ? '-' : `${e.lat.toFixed(5)}, ${e.lng.toFixed(5)}`,
  ]);
  /** Figures (right-aligned): Duration to Distance */
  const num = (i) => i >= 4 && i <= 7;
  return { head, rows, num, driver };
}
