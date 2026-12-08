import { describe, it, expect } from "vitest";
import { pathLengthM, formatDistance, plainPoint, polygonAreaM2, perimeterM, formatArea, metresPerPixel, closesShape, M2_PER_FT2, measureWorking, AREA_FORMULA, HAVERSINE_FORMULA } from "./measure";

describe("pathLengthM", () => {
  it("is zero for no leg", () => {
    expect(pathLengthM([])).toBe(0);
    expect(pathLengthM([{ lat: 0, lng: 0 }])).toBe(0);
  });

  it("sums legs: one degree of latitude is ~111.2 km", () => {
    const m = pathLengthM([{ lat: 0, lng: 34 }, { lat: 0.5, lng: 34 }, { lat: 1, lng: 34 }]);
    expect(m / 1000).toBeCloseTo(111.19, 1);
  });

  it("takes the map's lat()/lng() points too", () => {
    const p = (lat, lng) => ({ lat: () => lat, lng: () => lng });
    expect(pathLengthM([p(0, 34), p(1, 34)])).toBeCloseTo(pathLengthM([{ lat: 0, lng: 34 }, { lat: 1, lng: 34 }]), 6);
    expect(plainPoint(p(1, 2))).toEqual({ lat: 1, lng: 2 });
  });
});

describe("formatDistance", () => {
  it.each([
    [0, "0 m"], [NaN, "0 m"], [12.4, "12 m"], [999.4, "999 m"],
    [1240, "1.24 km"], [38_640, "38.6 km"], [412_300, "412 km"],
  ])("%s → %s", (m, s) => expect(formatDistance(m)).toBe(s));
});

describe("the area of a closed drawing (operator, 8 Dec 2026)", () => {
  // A square 100 m a side near Kasulu: 0.0008993° of latitude is 100 m
  const dLat = 100 / 111_194.93;
  const lat = -4.58, lng = 30.1;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const square = [{ lat, lng }, { lat: lat + dLat, lng }, { lat: lat + dLat, lng: lng + dLng }, { lat, lng: lng + dLng }];

  it("is about 10,000 m² for a 100 m square, either way round", () => {
    expect(polygonAreaM2(square)).toBeGreaterThan(9_990);
    expect(polygonAreaM2(square)).toBeLessThan(10_010);
    expect(polygonAreaM2([...square].reverse())).toBeCloseTo(polygonAreaM2(square), 6);
  });

  it("encloses nothing with fewer than three points", () => {
    expect(polygonAreaM2([])).toBe(0);
    expect(polygonAreaM2(square.slice(0, 2))).toBe(0);
  });

  it("takes the map's lat()/lng() points too", () => {
    const p = (q) => ({ lat: () => q.lat, lng: () => q.lng });
    expect(polygonAreaM2(square.map(p))).toBeCloseTo(polygonAreaM2(square), 6);
  });

  it("counts the side back to the first point in the perimeter", () => {
    expect(perimeterM(square)).toBeGreaterThan(399);
    expect(perimeterM(square)).toBeLessThan(401);
  });

  it.each([
    [450, "m2", "450 m²"], [12_400, "m2", "12,400 m² (1.24 ha)"], [7_360_000, "m2", "7,360,000 m² (736 ha)"], [42.25, "m2", "42.3 m²"],
    [450, "ft2", "4,844 ft²"], [12_400, "ft2", "133,472 ft² (3.06 acres)"], [0, "ft2", "0 ft²"], [NaN, "m2", "0 m²"],
  ])("%s m² in %s → %s", (m2, unit, s) => expect(formatArea(m2, unit)).toBe(s));

  it("square feet are square metres over 0.09290304", () => {
    expect(10_000 / M2_PER_FT2).toBeCloseTo(107_639.1, 1);
  });

  it("closes on a click within 12 px of the first point, with three points down", () => {
    const mpp = metresPerPixel(17, lat); // ~1.19 m a pixel
    expect(mpp).toBeCloseTo(1.19, 2);
    const near = { lat: lat + 5 / 111_194.93, lng }; // 5 m off: ~4 px
    const far = { lat: lat + 40 / 111_194.93, lng }; // 40 m off: ~34 px
    expect(closesShape(square.slice(0, 3), near, mpp)).toBe(true);
    expect(closesShape(square.slice(0, 3), far, mpp)).toBe(false);
    expect(closesShape(square.slice(0, 2), near, mpp)).toBe(false);
  });
});

describe("the working under the readout (operator, 8 Dec 2026: the formula and the values used)", () => {
  const dLat = 100 / 111_194.93;
  const lat = -4.58, lng = 30.1;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  const square = [{ lat, lng }, { lat: lat + dLat, lng }, { lat: lat + dLat, lng: lng + dLng }, { lat, lng: lng + dLng }];
  const row = (w, label) => w.rows.find((r) => r.label === label)?.value;

  it("gives a closed shape's area formula, the radius, Σ and each step, in square metres", () => {
    const w = measureWorking(square, { closed: true, unit: "m2" });
    expect(row(w, "Area formula")).toBe(AREA_FORMULA);
    expect(row(w, "Earth radius R")).toBe("6,371,000 m (mean)");
    expect(row(w, "Points")).toBe("4, the last joined back to the first");
    expect(row(w, "Σ")).toMatch(/^-?\d\.\d{5}e-\d+ rad$/);
    expect(row(w, "Area")).toMatch(/^\|Σ\| × R² ÷ 2 = (9,99\d|10,00\d)\.\d m²$/);
    expect(row(w, "Hectares")).toMatch(/÷ 10,000 = 1\.00 ha$/);
    expect(row(w, "Square feet")).toBeUndefined();
    expect(row(w, "Perimeter")).toMatch(/^100 m \+ 100 m \+ 100 m \+ 100 m = 400 m$/);
    expect(w.points).toEqual(["1  -4.580000, 30.100000", "2  -4.579101, 30.100000", "3  -4.579101, 30.100902", "4  -4.580000, 30.100902"]);
  });

  it("shows the conversion to square feet and acres with its factors", () => {
    const w = measureWorking(square, { closed: true, unit: "ft2" });
    expect(row(w, "Square feet")).toMatch(/ m² ÷ 0\.09290304 = 107,6\d\d\.\d ft²$/);
    expect(row(w, "Acres")).toMatch(/ ft² ÷ 43,560 = 2\.47 acres$/);
    expect(row(w, "Hectares")).toBeUndefined();
  });

  it("gives an open path's distance formula and its legs", () => {
    const w = measureWorking(square.slice(0, 3));
    expect(row(w, "Distance formula")).toBe(`${HAVERSINE_FORMULA}, each leg, summed`);
    expect(row(w, "Legs")).toBe("100 m + 100 m = 200 m");
    expect(row(w, "Area")).toBeUndefined();
    expect(measureWorking(square.slice(0, 1)).rows).toEqual([]);
  });

  it("counts the legs past eight rather than listing them all", () => {
    const zig = Array.from({ length: 12 }, (_, i) => ({ lat: lat + (i % 2) * dLat, lng: lng + i * dLng }));
    expect(row(measureWorking(zig), "Legs")).toMatch(/ \+ 3 more = /);
  });
});
