/**
 * The Operations performance report's cover map (operator, 2 Dec 2026: "the map for the workplan
 * area", then "we need the map now to show the fuel consumption per zone"): the litres the pumps issued
 * at each location, as each fill records its location (lib/opsReport fuel.byLocation), the figures of
 * FactorySuite's Consumption by location (operator, 4 Dec 2026: "these are the actual consumption by
 * location"). It can draw any one figure per location (`measure`): planned hours was its first, then the
 * probe's burn on planned shifts (2–4 Dec 2026), which left out the fuel no probe measured.
 *
 * A plan line and a fill name their ground ("Zone 4", "Logistics Centre 2"). Each name is placed as the
 * Live Map's Work plans places it:
 *   1. its geofence (fleet-server planner/work-plan-match fenceForLocation, read with factory-ops);
 *   2. else the estate drawing's area of that name (lib/workPlanMap drawingAreaFor);
 *   3. else, as a point, the estate drawing's text label of that name (lib/estatePlanLabels).
 * A name none of these knows stays off the map and is listed under it, never guessed.
 *
 * Each placed location is outlined, and one with a figure gets a bubble whose AREA is that figure. The SVG is drawn at its
 * printed width, so its text is true to size; names are laid out with Calibri's widths. Pure.
 */

import { drawingAreas, drawingAreaFor } from './workPlanMap';
import { PLAN_LABELS } from './estatePlanLabels';
import { esc, n0, textWidth, footed, toFixedEven, INK, MUT, NAVY, STEEL, TINT, FONT } from './opsReportParts';

/** Round figures the bubble key may show. */
const KEY_STEPS = [1, 1.5, 2, 3, 5].flatMap((m) => [10, 100, 1000, 10000, 100000].map((p) => m * p)).sort((a, b) => a - b);
/** The least gap (px) between two key labels: each sits at its circle's top. */
const KEY_GAP = 13;
/** The figure drawn: planned hours, as the map first was, or the litres the pumps issued there. */
export const HOURS = { of: (x) => x.plannedH ?? 0, unit: 'h', title: 'Planned hours' };
export const ISSUED = { of: (x) => x.issuedL ?? 0, unit: 'L', title: 'Litres issued' };
/** Bubble radius (px) of the largest location, and the least. */
const R_MAX = 23;
const R_MIN = 2.6;
/** The least the map frames, in degrees (about 2 km): a month whose plans name one place still gets a map round it. */
const MIN_SPAN = 0.02;
/** The scale bar's lengths (km), longest first: the longest under 30% of the map's width. */
const BARS_KM = [5, 2, 1, 0.5];

/** lib/workPlanMap's fold: lower case, letters and digits, spelling variants folded. */
const fold = (s) => String(s ?? '').toLowerCase().replace(/centre/g, 'center').replace(/resevoir/g, 'reservoir').replace(/[^a-z0-9]/g, '');

/** Every work location with its hours and where it sits: how ('fence' | 'drawing' | 'label' | null), its ring or point, its source. */
export function placeLocations(byLocation, { places = [], drawing = null, measure = HOURS } = {}) {
  const fenceOf = new Map(places.map((p) => [p.location, p]));
  const areas = drawingAreas(drawing);
  const labels = new Map(PLAN_LABELS.map((l) => [fold(l.text), l]));
  const out = Object.entries(byLocation ?? {}).map(([name, x]) => {
    const item = { name, value: measure.of(x), hours: x.plannedH, lines: x.lines, machines: x.machines, how: null, ring: null, point: null, src: null };
    const fence = fenceOf.get(name);
    if (fence?.ring?.length >= 3) return { ...item, how: 'fence', ring: fence.ring, src: fence.fence };
    const area = drawingAreaFor(name, areas);
    if (area) return { ...item, how: 'drawing', ring: area.geometry.coordinates[0], src: `${area.properties.c} "${area.properties.n ?? ''}"` };
    const l = labels.get(fold(name));
    if (l) return { ...item, how: 'label', point: [l.lng, l.lat], src: `label "${l.text}"` };
    return item;
  });
  return out.map((x, i) => [x, i]).sort((a, b) => b[0].value - a[0].value || b[0].hours - a[0].hours || a[1] - b[1]).map(([x]) => x);
}

function centroid(ring) {
  let a = 0; let cx = 0; let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    const k = x1 * y2 - x2 * y1;
    a += k; cx += (x1 + x2) * k; cy += (y1 + y2) * k;
  }
  if (Math.abs(a) < 1e-12) return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  return [cx / (3 * a), cy / (3 * a)];
}

const f1 = (x) => Number(x).toFixed(1);

/**
 * The figures printed for the map, in whole units, rounded together so they add up to its whole total (user,
 * 3 Dec 2026: "the fuel consumed should match and tally correct"): every location with a figure under its own
 * name, on the map or not (user, 4 Dec 2026: "don't use the text smaller places or other places use the exact
 * names"), and what belongs to no location (`apart`, under its own name), largest first. `whole`, when given,
 * is the total they must add up to: the figure printed elsewhere for the same litres, which rounding their sum
 * afresh could miss by one. { total, rows: [{ name, value, printed, how, apart }] }
 */
function tallyOf(locs, apart, whole = null) {
  const rows = [
    ...locs.filter((l) => l.value > 0).map((l) => ({ name: l.name, value: l.value, how: l.how, apart: false })),
    ...(apart?.value > 0 ? [{ name: apart.name ?? 'Not recorded', value: apart.value, how: null, apart: true }] : []),
  ].sort((a, b) => b.value - a.value);
  const total = whole ?? Number(toFixedEven(rows.reduce((s, r) => s + r.value, 0), 0));
  const f = footed(rows.map((r) => r.value), total);
  return { total, rows: rows.map((r, i) => ({ ...r, printed: f[i] })) };
}

/**
 * The map, and what it leaves out: { svg, facts: { total, placed, unplaced, unnamed, byHow, tally } }, in
 * the measure's unit. svg is null when no location could be placed. `apart` ({ value, name }) is what
 * belongs to no location; it is not drawn but it is in the tally. `whole` is the whole number the tally
 * must add up to, where the same total is printed elsewhere. Every bubble is named where its name fits.
 */
export function workPlanMap(byLocation, { places = [], roads = [], drawing = null, measure = HOURS, apart = null, whole = null, w = 673, h = 318 } = {}) {
  const locs = placeLocations(byLocation, { places, drawing, measure });
  const placed = locs.filter((l) => l.how);
  const total = locs.reduce((s, l) => s + l.value, 0);
  const U = (v) => `${n0(v)} ${measure.unit}`;
  // the figures, rounded together once: the map prints each place's own
  const tally = tallyOf(locs, apart, whole);
  const printed = new Map(tally.rows.filter((r) => !r.apart).map((r) => [r.name, r.printed]));
  const factsOf = (unnamed) => ({
    total, placed: placed.reduce((s, l) => s + l.value, 0),
    unplaced: locs.filter((l) => !l.how).map((l) => [l.name, l.value]),
    unnamed: unnamed.map((l) => [l.name, l.value]).sort((a, b) => b[1] - a[1]),
    byHow: Object.fromEntries(['fence', 'drawing', 'label'].map((k) => [k, locs.filter((l) => l.how === k).map((l) => l.name)])),
    tally,
  });
  if (!placed.length) return { svg: null, facts: factsOf([]) };

  // Frame: every placed location, padded, widened to the drawing's aspect
  const pts = placed.flatMap((l) => l.ring ?? [l.point]);
  const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  let x0 = Math.min(...xs); let x1 = Math.max(...xs); let y0 = Math.min(...ys); let y1 = Math.max(...ys);
  const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  // One place, or places on one spot, has no extent to frame: take MIN_SPAN round it
  if ((x1 - x0) * kx < MIN_SPAN && y1 - y0 < MIN_SPAN) {
    const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2;
    x0 = mx - MIN_SPAN / kx / 2; x1 = mx + MIN_SPAN / kx / 2; y0 = my - MIN_SPAN / 2; y1 = my + MIN_SPAN / 2;
  }
  const padx = (x1 - x0) * 0.05; const pady = (y1 - y0) * 0.09;
  x0 -= padx; x1 += padx; y0 -= pady; y1 += pady;
  const gw = (x1 - x0) * kx; const gh = y1 - y0;
  if (gw / gh > w / h) { const extra = (gw * h) / w - gh; y0 -= extra / 2; y1 += extra / 2; } else { const extra = ((gh * w) / h - gw) / kx; x0 -= extra / 2; x1 += extra / 2; }
  const s = w / ((x1 - x0) * kx);   // px per degree of latitude
  const P = (lon, lat) => [(lon - x0) * kx * s, (y1 - lat) * s];
  const path = (ring) => `M${ring.map((p) => P(p[0], p[1])).map(([a, b]) => `${f1(a)},${f1(b)}`).join('L')}`;
  const visible = (coords) => coords.some((c) => x0 <= c[0] && c[0] <= x1 && y0 <= c[1] && c[1] <= y1);

  const out = [`<defs><clipPath id="mapclip"><rect x="0" y="0" width="${w}" height="${h}"/></clipPath></defs>`,
    `<rect x="0" y="0" width="${w}" height="${h}" fill="#f7f8f9"/>`, '<g clip-path="url(#mapclip)">'];
  // Base: the estate drawing
  const style = {
    planted: 'fill="#e9edf1" stroke="#ffffff" stroke-width=".5"',
    water: 'fill="#dce6ef" stroke="none"',
    zone: `fill="none" stroke="${TINT}" stroke-width="1"`,
    boundary: `fill="none" stroke="${STEEL}" stroke-width="1.3" stroke-dasharray="6 4"`,
  };
  const lineStyle = { water: 'stroke="#a9bfd4" stroke-width="1.2"', road: 'stroke="#bdbdbd" stroke-width="1.4"' };
  const features = drawing?.features ?? [];
  for (const layer of ['planted', 'water', 'zone', 'boundary']) {
    for (const f of features) {
      const geo = f.geometry;
      if (f.properties?.c !== layer || geo?.type !== 'Polygon' || !visible(geo.coordinates[0])) continue;
      out.push(`<path d="${path(geo.coordinates[0])}Z" ${style[layer]}/>`);
    }
  }
  for (const layer of ['water', 'road']) {
    for (const f of features) {
      const geo = f.geometry;
      if (f.properties?.c === layer && geo?.type === 'LineString' && visible(geo.coordinates)) out.push(`<path d="${path(geo.coordinates)}" fill="none" ${lineStyle[layer]}/>`);
    }
  }
  // The organisation's road corridors
  for (const r of roads) if (r.line?.length >= 2 && visible(r.line)) out.push(`<path d="${path(r.line)}" fill="none" ${lineStyle.road}/>`);
  // The work locations' own outlines
  for (const l of [...placed].sort((a, b) => (b.ring?.length ?? 0) - (a.ring?.length ?? 0))) {
    if (l.ring) out.push(`<path d="${path(l.ring)}Z" fill="${NAVY}" fill-opacity=".09" stroke="${NAVY}" stroke-width="1.1" stroke-linejoin="round"/>`);
  }
  out.push('</g>');

  // Bubbles: area = the figure. A location with none (planned there, nothing measured) keeps its
  // outline but gets no bubble; a point location with none is not drawn at all.
  const topV = Math.max(1, ...placed.map((l) => l.value));
  const R = (v) => Math.max(R_MIN, R_MAX * Math.sqrt(v / topV));
  const dots = placed.filter((l) => l.value > 0);
  for (const l of placed) { l.xy = P(...(l.ring ? centroid(l.ring) : l.point)); l.r = l.value > 0 ? R(l.value) : 0; }
  // the largest first, so a small one beside a large one is drawn over it, ringed in white, and named
  const drawOrder = dots.map((l, i) => [l, i]).sort((a, b) => (b[0].value - a[0].value) || (a[1] - b[1])).map(([l]) => l);
  for (const l of drawOrder) out.push(`<circle cx="${f1(l.xy[0])}" cy="${f1(l.xy[1])}" r="${f1(l.r)}" fill="${NAVY}" stroke="#fff" stroke-width="1.2"/>`);

  // The key (top right) and the scale bar (bottom left) are laid out first, so no name lands under them
  // Up to three round figures: the largest under the top bubble, then each next the largest whose
  // label clears the one above it (labels sit at the circles' tops)
  const keys = [[...KEY_STEPS].reverse().find((k) => k <= topV * 1.05) ?? Math.max(1, Math.round(topV))];
  while (keys.length < 3) {
    const next = [...KEY_STEPS].reverse().find((k) => k < keys[0] && 2 * (R(keys[0]) - R(k)) >= KEY_GAP);
    if (next == null) break;
    keys.unshift(next);
  }
  const rk = R(keys[keys.length - 1]);
  const kw = Math.max(12 + 2 * rk + 11 + textWidth(U(keys[keys.length - 1]), 11.5) + 10, textWidth(measure.title, 12, true) + 16);
  const kh = 2 * rk + 30;
  const kx0 = w - kw - 8; const ky0 = 8;
  const km = s / 110.58;
  const barKm = BARS_KM.find((b) => b * km < w * 0.3) ?? BARS_KM[BARS_KM.length - 1];
  const sx = 14; const sy = h - 16;
  const sbox = [sx - 6, sy - 30, sx - 6 + barKm * km + 62, sy + 10];
  const taken = [[kx0, ky0, kx0 + kw, ky0 + kh], sbox];
  const free = ([bx0, by0, bx1, by1]) => {
    if (bx0 < 3 || by0 < 3 || bx1 > w - 3 || by1 > h - 3) return false;
    if (taken.some((t) => !(bx1 < t[0] || bx0 > t[2] || by1 < t[1] || by0 > t[3]))) return false;
    for (const o of dots) {
      const [ox, oy] = o.xy;
      const nx = Math.min(Math.max(ox, bx0), bx1); const ny = Math.min(Math.max(oy, by0), by1);
      if ((nx - ox) ** 2 + (ny - oy) ** 2 < (o.r + 4) ** 2) return false;
    }
    return true;
  };
  // Every bubble is named, largest first, wherever its name fits (user, 4 Dec 2026: "use the exact names");
  // one whose name fits nowhere stays unnamed on the map, and is named in the line under it
  const unnamed = [];
  const halo = 'stroke="#fff" stroke-width="3.6" stroke-linejoin="round" paint-order="stroke"';
  const spots = [];
  for (const l of [...dots].sort((a, b) => b.value - a.value)) {
    const [cx, cy] = l.xy;
    const r = l.r;
    const tw = Math.max(textWidth(l.name, 12.5, true), textWidth(U(printed.get(l.name)), 12)) + 5;   // + the white halo
    const th = 28;
    let done = false;
    for (const gap of [4, 12, 24, 40, 60, 85]) {
      for (const deg of [0, 180, -90, 90, -45, 45, -135, 135, -25, 25, -155, 155, -65, 65, -115, 115]) {
        const a = (deg * Math.PI) / 180;
        const ax = cx + (r + gap) * Math.cos(a); const ay = cy + (r + gap) * Math.sin(a);
        const [bx, anchor] = Math.cos(a) > 0.3 ? [ax, 'start'] : Math.cos(a) < -0.3 ? [ax - tw, 'end'] : [ax - tw / 2, 'middle'];
        const by = Math.sin(a) > 0.3 ? ay : Math.sin(a) < -0.3 ? ay - th : ay - th / 2;
        const box = [bx, by, bx + tw, by + th];
        if (!free(box)) continue;
        taken.push(box);
        const tx = anchor === 'start' ? bx : anchor === 'end' ? bx + tw : bx + tw / 2;
        let leader = null;
        if (gap >= 12) {
          // a leader from the bubble's edge to 2 px short of the name
          const ex = Math.min(Math.max(cx, bx), bx + tw); const ey = Math.min(Math.max(cy, by), by + th);
          const dist = Math.hypot(ex - cx, ey - cy);
          const ux = (ex - cx) / dist; const uy = (ey - cy) / dist;
          leader = [cx + ux * (r + 1), cy + uy * (r + 1), ex - ux * 2, ey - uy * 2];
        }
        spots.push({ l, tx, by, anchor, leader });
        done = true;
        break;
      }
      if (done) break;
    }
    if (!done) unnamed.push(l);
  }
  spots.forEach(({ l, tx, by, anchor, leader }) => {
    // a white edge under the leader, so it still shows where it crosses another place's bubble
    if (leader) {
      const xy = `x1="${f1(leader[0])}" y1="${f1(leader[1])}" x2="${f1(leader[2])}" y2="${f1(leader[3])}"`;
      out.push(`<line ${xy} stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`, `<line ${xy} stroke="${INK}" stroke-width=".8"/>`);
    }
    out.push(`<text x="${f1(tx)}" y="${f1(by + 11.5)}" text-anchor="${anchor}" font-size="12.5" font-weight="700" fill="${INK}" ${halo}>${esc(l.name)}</text>`);
    out.push(`<text x="${f1(tx)}" y="${f1(by + 25)}" text-anchor="${anchor}" font-size="12" fill="#333" ${halo}>${esc(U(printed.get(l.name)))}</text>`);
  });
  // Scale bar and north, bottom left
  out.push(`<rect x="${sbox[0]}" y="${sbox[1]}" width="${f1(sbox[2] - sbox[0])}" height="${sbox[3] - sbox[1]}" fill="#fff" fill-opacity=".88"/>`);
  out.push(`<line x1="${sx}" y1="${sy}" x2="${f1(sx + barKm * km)}" y2="${sy}" stroke="${INK}" stroke-width="1.6"/>`);
  // a tick at each whole km, and the bar's ends taller
  const ticks = [...new Set([...Array(Math.floor(barKm) + 1).keys(), barKm])];
  for (const k of ticks) {
    const tick = sx + k * km;
    out.push(`<line x1="${f1(tick)}" y1="${sy}" x2="${f1(tick)}" y2="${sy - (k === 0 || k === barKm ? 6 : 3)}" stroke="${INK}" stroke-width="1.2"/>`);
  }
  out.push(`<text x="${f1(sx + barKm * km + 6)}" y="${sy + 4}" font-size="12" fill="${INK}">${barKm} km</text>`);
  out.push(`<text x="${sx}" y="${sy - 12}" font-size="12" fill="${INK}" font-weight="700">N ↑</text>`);
  // Bubble key, top right
  out.push(`<rect x="${f1(kx0)}" y="${ky0}" width="${f1(kw)}" height="${f1(kh)}" fill="#fff" fill-opacity=".9"/>`);
  out.push(`<text x="${f1(kx0 + 8)}" y="${ky0 + 15}" font-size="12" font-weight="700" fill="${INK}">${esc(measure.title)}</text>`);
  const base = ky0 + 22 + 2 * rk;
  const cxk = kx0 + 12 + rk;
  for (const k of [...keys].reverse()) {
    out.push(`<circle cx="${f1(cxk)}" cy="${f1(base - R(k))}" r="${f1(R(k))}" fill="none" stroke="${NAVY}" stroke-width="1"/>`);
    out.push(`<line x1="${f1(cxk)}" y1="${f1(base - 2 * R(k))}" x2="${f1(cxk + rk + 8)}" y2="${f1(base - 2 * R(k))}" stroke="${MUT}" stroke-width=".6"/>`);
    out.push(`<text x="${f1(cxk + rk + 11)}" y="${f1(base - 2 * R(k) + 4)}" font-size="11.5" fill="${INK}">${U(k)}</text>`);
  }
  out.push(`<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" fill="none" stroke="#c8c8c8" stroke-width="1"/>`);
  const svg = `<svg viewBox="0 0 ${w} ${h}" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="${FONT}" font-size="12.5" style="display:block">${out.join('')}</svg>`;
  return { svg, facts: factsOf(unnamed) };
}
