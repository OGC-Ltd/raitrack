/**
 * The map's ruler: the length of a clicked path, and how to say it; closed
 * on its first point, the area it encloses, in square metres or feet.
 *
 * Great-circle per leg (haversine), summed. Over the distances anyone measures
 * on a fleet map — a yard, a haul road, a run between two mills — that is
 * within a metre or two of the ellipsoid, which is far below what a click on a
 * screen pixel can place.
 */
import { haversineM } from "./tripProgress";

/** A point in either shape the map hands out: {lat,lng} numbers or lat()/lng(). */
export const plainPoint = (p) => ({
  lat: typeof p.lat === "function" ? p.lat() : p.lat,
  lng: typeof p.lng === "function" ? p.lng() : p.lng,
});

/** Total length in metres; 0 for fewer than two points. */
export function pathLengthM(points) {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += haversineM(plainPoint(points[i - 1]), plainPoint(points[i]));
  return m;
}

/** "640 m", "1.24 km", "38.6 km", "412 km". */
export function formatDistance(m) {
  if (!Number.isFinite(m) || m <= 0) return "0 m";
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  if (km < 10) return `${km.toFixed(2)} km`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

// ── area of a closed drawing (operator, 8 Dec 2026: "compute the area of a
//    complete drawing either in square meters or feet") ──────────────────

const R_EARTH_M = 6371000; // as haversineM, so a shape's sides and its area agree
export const M2_PER_FT2 = 0.09290304;
const M2_PER_HA = 10_000;
const FT2_PER_ACRE = 43_560;
/** How near the first point, in screen pixels, a click closes the shape. */
export const CLOSE_PX = 12;

/**
 * The area inside a ring of points, in square metres, on the sphere (the
 * method the map engines use: each edge's longitude step times the sum of its
 * ends' latitude sines). The ring closes itself; fewer than three points
 * enclose nothing. Over a yard or an estate it is within a fraction of a
 * percent of the ellipsoid, far below what a click can place.
 */
export function polygonAreaM2(points) {
  if (!points || points.length < 3) return 0;
  const r = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = plainPoint(points[i]);
    const b = plainPoint(points[(i + 1) % points.length]);
    let dLng = (b.lng - a.lng) * r;
    if (dLng > Math.PI) dLng -= 2 * Math.PI;
    else if (dLng < -Math.PI) dLng += 2 * Math.PI;
    sum += dLng * (2 + Math.sin(a.lat * r) + Math.sin(b.lat * r));
  }
  return Math.abs((sum * R_EARTH_M * R_EARTH_M) / 2);
}

/** The ring's length: every side, the one back to the first point included. */
export const perimeterM = (points) => (points && points.length >= 3 ? pathLengthM([...points, points[0]]) : pathLengthM(points ?? []));

const whole = (n) => Math.round(n).toLocaleString("en-GB");
/** 3.06, 18.4, 736, 1,819: as fine as the figure deserves. */
function big(n) {
  if (n < 10) return n.toFixed(2);
  if (n < 100) return n.toFixed(1);
  return whole(n);
}

/**
 * "450 m²", "12,400 m² (1.24 ha)"; in feet "4,844 ft²", "133,472 ft² (3.06
 * acres)". The hectares or acres follow once the shape is one or more, so an
 * estate block reads in the unit its plan uses. `unit` is "m2" or "ft2".
 */
export function formatArea(m2, unit = "m2") {
  if (!Number.isFinite(m2) || m2 <= 0) return unit === "ft2" ? "0 ft²" : "0 m²";
  if (unit === "ft2") {
    const ft2 = m2 / M2_PER_FT2;
    const acres = ft2 / FT2_PER_ACRE;
    return `${ft2 < 100 ? ft2.toFixed(1) : whole(ft2)} ft²${acres >= 1 ? ` (${big(acres)} ${acres === 1 ? "acre" : "acres"})` : ""}`;
  }
  const ha = m2 / M2_PER_HA;
  return `${m2 < 100 ? m2.toFixed(1) : whole(m2)} m²${ha >= 1 ? ` (${big(ha)} ha)` : ""}`;
}

/** Ground metres under one screen pixel at this zoom and latitude (web Mercator, 256-px tiles). */
export const metresPerPixel = (zoom, lat) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

/** Does a click here close the shape? Three points or more, and within CLOSE_PX of the first. */
export function closesShape(points, click, mPerPx) {
  if (!points || points.length < 3 || !click || !(mPerPx > 0)) return false;
  return haversineM(plainPoint(points[0]), plainPoint(click)) <= CLOSE_PX * mPerPx;
}

// ── the working, shown under the readout (operator, 8 Dec 2026: "show the
//    formula and value or parameters used") ──────────────────────────────

/** "6,371,000"; "19,582.4"; "0.09290304" as given. */
const grouped = (n, dp = 1) => n.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp });
/** Σ in radians, too small for fixed places: "-9.66180e-10". */
const sci = (n) => n.toExponential(5);
/** A side or leg as the readout says it, to the metre. */
const legWords = (m) => `${grouped(m, 0)} m`;
/** Up to `max` values joined by " + ", the rest counted. */
function summed(values, max = 8) {
  const shown = values.slice(0, max).map(legWords).join(" + ");
  return values.length > max ? `${shown} + ${values.length - max} more` : shown;
}

export const HAVERSINE_FORMULA = "d = 2R × asin √( sin²(Δφ/2) + cos φ₁ × cos φ₂ × sin²(Δλ/2) )";
export const AREA_FORMULA = "A = | Σ (λᵢ₊₁ − λᵢ) × (2 + sin φᵢ + sin φᵢ₊₁) | × R² ÷ 2";

/**
 * How the readout's figures were reached, row by row: the formula, the
 * parameters (Earth's radius, the conversion factors, the points) and each
 * step's value. Open, the path's distance; closed, the shape's area in the
 * unit picked and its perimeter. Pure.
 *
 * Returns { rows: [{ label, value }], points: ["1  -4.580000, 30.100000", …] },
 * φ latitude and λ longitude in radians in the formulas, degrees in the list.
 */
export function measureWorking(points, { closed = false, unit = "m2" } = {}) {
  const pts = (points ?? []).map(plainPoint);
  const rows = [];
  const list = pts.map((p, i) => `${i + 1}  ${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`);
  const legs = (ring) => ring.slice(1).map((p, i) => haversineM(ring[i], p));
  if (closed && pts.length >= 3) {
    const r = Math.PI / 180;
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      let dLng = (b.lng - a.lng) * r;
      if (dLng > Math.PI) dLng -= 2 * Math.PI;
      else if (dLng < -Math.PI) dLng += 2 * Math.PI;
      sum += dLng * (2 + Math.sin(a.lat * r) + Math.sin(b.lat * r));
    }
    const m2 = polygonAreaM2(pts);
    rows.push({ label: "Area formula", value: AREA_FORMULA });
    rows.push({ label: "Earth radius R", value: `${grouped(R_EARTH_M, 0)} m (mean)` });
    rows.push({ label: "Points", value: `${pts.length}, the last joined back to the first` });
    rows.push({ label: "Σ", value: `${sci(sum)} rad` });
    rows.push({ label: "Area", value: `|Σ| × R² ÷ 2 = ${grouped(m2)} m²` });
    if (unit === "ft2") {
      const ft2 = m2 / M2_PER_FT2;
      rows.push({ label: "Square feet", value: `${grouped(m2)} m² ÷ ${M2_PER_FT2} = ${grouped(ft2)} ft²` });
      if (ft2 / FT2_PER_ACRE >= 1) rows.push({ label: "Acres", value: `${grouped(ft2)} ft² ÷ ${grouped(FT2_PER_ACRE, 0)} = ${grouped(ft2 / FT2_PER_ACRE, 2)} acres` });
    } else if (m2 / M2_PER_HA >= 1) {
      rows.push({ label: "Hectares", value: `${grouped(m2)} m² ÷ ${grouped(M2_PER_HA, 0)} = ${grouped(m2 / M2_PER_HA, 2)} ha` });
    }
    const sides = legs([...pts, pts[0]]);
    rows.push({ label: "Perimeter formula", value: `${HAVERSINE_FORMULA}, each side, summed` });
    rows.push({ label: "Perimeter", value: `${summed(sides)} = ${formatDistance(sides.reduce((s, x) => s + x, 0))}` });
  } else if (pts.length >= 2) {
    const ls = legs(pts);
    rows.push({ label: "Distance formula", value: `${HAVERSINE_FORMULA}, each leg, summed` });
    rows.push({ label: "Earth radius R", value: `${grouped(R_EARTH_M, 0)} m (mean)` });
    rows.push({ label: ls.length === 1 ? "Leg" : "Legs", value: `${summed(ls)} = ${formatDistance(ls.reduce((s, x) => s + x, 0))}` });
  }
  return { rows, points: list };
}
