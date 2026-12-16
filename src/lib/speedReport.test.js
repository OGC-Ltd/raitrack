import { describe, it, expect } from "vitest";
import { COLUMNS, csvTable, mergeDays, mergeRows, peakUrl, rowCells, rowsOfGroup, sections, speedPdfBody, summary } from "./speedReport";

const row = {
  vehicleId: "v1", name: "WKS - Kabras - KCS 657G", plate: "KCS 657G", group: "Trucks", km: 251.22, maxKmh: 112, limitKmh: 70, overByKmh: 42,
  overKm: 20.7, occurrences: 27, peak: { lat: 0.78374, lng: 34.80347, at: 0 }, source: "wialon",
};
const tractor = { ...row, vehicleId: "v2", name: "WKS - Misikhu - KTCC 453L", group: "Other", km: 102.3, maxKmh: 43, limitKmh: 30, overByKmh: 13, overKm: 24.87, occurrences: 31, peak: null };

describe("the sheet's row", () => {
  it("carries every column in the sheet's order", () => {
    expect(rowCells(row)).toEqual(["WKS - Kabras - KCS 657G", "Trucks", "251.22", "112 km/h", "70 km/h", "+42 km/h", "20.70", "27"]);
    expect(rowCells(row)).toHaveLength(COLUMNS.length);
    expect(csvTable([row]).head).toBe(COLUMNS);
  });
  it("links the peak to the map only when the fix was there", () => {
    expect(peakUrl(row)).toBe("https://www.google.com/maps?q=0.78374,34.80347");
    expect(peakUrl(tractor)).toBe("");
  });
});

it("reads several organisations as one sheet, trucks first", () => {
  const naitiri = { ...row, name: "WKS - Naitiri - KDE 566S" };
  expect(mergeRows([[tractor, naitiri], [row]]).map((r) => r.name)).toEqual(["WKS - Kabras - KCS 657G", "WKS - Naitiri - KDE 566S", "WKS - Misikhu - KTCC 453L"]);
});

it("groups and filters by heading", () => {
  expect(sections([row, tractor]).map((s) => s.group)).toEqual(["Trucks", "Other"]);
  expect(rowsOfGroup([row, tractor], "Other")).toEqual([tractor]);
  expect(rowsOfGroup([row, tractor], "all")).toHaveLength(2);
});

it("adds the day up", () => {
  const s = summary([row, tractor]);
  expect(s).toMatchObject({ units: 2, occurrences: 58, fastest: 112 });
  expect(s.overKm).toBeCloseTo(45.57);
  expect(summary([]).fastest).toBe(0);
});

describe("speedPdfBody", () => {
  it("sends the rows shown, for the server to draw", () => {
    expect(speedPdfBody([row, tractor], { day: "2026-10-30", fleet: "West Kenya", group: "Trucks" }))
      .toEqual({ day: "2026-10-30", fleet: "West Kenya", group: "Trucks", rows: [row, tractor] });
  });
});

/*
 * A range of days, not one (operator, 16 Dec 2026). The page reads a day at a
 * time and totals the units here, so this is where the arithmetic lives and
 * where it has to be right.
 */
describe('several days as one report', () => {
  const unit = (over) => ({
    vehicleId: 'v1', name: 'KDL 489D', group: 'Trucks', limitKmh: 80, source: 'wialon',
    km: 100, maxKmh: 90, overByKmh: 10, overKm: 2, occurrences: 3, peak: { lat: 1, lng: 2 }, ...over,
  });

  it('gives a unit one row, whatever its days', () => {
    const rows = mergeDays([[unit()], [unit()], [unit()]]);
    expect(rows).toHaveLength(1);
    expect(rows[0].days).toBe(3);
  });

  it('adds up what adds up', () => {
    const rows = mergeDays([[unit({ km: 100, overKm: 2, occurrences: 3 })], [unit({ km: 50.5, overKm: 1.25, occurrences: 2 })]]);
    expect(rows[0]).toMatchObject({ km: 150.5, overKm: 3.25, occurrences: 5 });
  });

  it('takes the highest speed, and the limit and the map pin from that same day', () => {
    // The limit can differ between days; a peak from one day beside a limit
    // from another would describe a moment that never happened.
    const slow = unit({ maxKmh: 90, limitKmh: 80, overByKmh: 10, peak: { lat: 1, lng: 1 } });
    const fast = unit({ maxKmh: 104, limitKmh: 70, overByKmh: 34, peak: { lat: 9, lng: 9 } });
    for (const order of [[slow, fast], [fast, slow]]) {
      const r = mergeDays(order.map((d) => [d]))[0];
      expect(r.maxKmh).toBe(104);
      expect(r.limitKmh).toBe(70);
      expect(r.overByKmh).toBe(34);
      expect(r.peak).toEqual({ lat: 9, lng: 9 });
    }
  });

  it('rounds the sums as the server rounds a day, so the column reads the same', () => {
    const r = mergeDays([[unit({ km: 0.105, overKm: 0.015 })], [unit({ km: 0.105, overKm: 0.015 })]])[0];
    expect(r.km).toBe(0.21);
    expect(r.overKm).toBe(0.03);
  });

  it('keeps units apart, and keeps the fuller source', () => {
    const rows = mergeDays([
      [unit({ source: 'telemetry' }), unit({ vehicleId: 'v2', name: 'KBX 1A', source: 'telemetry' })],
      [unit({ source: 'wialon' })],
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.vehicleId === 'v1').source).toBe('wialon');
    expect(rows.find((r) => r.vehicleId === 'v2')).toMatchObject({ days: 1, source: 'telemetry' });
  });

  it('falls back to the name when a row carries no vehicle id', () => {
    const rows = mergeDays([[unit({ vehicleId: null })], [unit({ vehicleId: null })]]);
    expect(rows).toHaveLength(1);
    expect(rows[0].occurrences).toBe(6);
  });

  it('leaves a single day exactly as it was', () => {
    const one = unit();
    expect(mergeDays([[one]])[0]).toMatchObject({ ...one, days: 1 });
  });

  it('totals feed the summary, so the cards and the table agree', () => {
    const rows = mergeDays([[unit({ occurrences: 3, maxKmh: 90 })], [unit({ occurrences: 2, maxKmh: 104 })]]);
    expect(summary(rows)).toMatchObject({ units: 1, occurrences: 5, fastest: 104 });
  });

  it('names both days in the PDF body, and only one for a single day', () => {
    expect(speedPdfBody([], { day: '2026-12-01', to: '2026-12-07', fleet: 'West Kenya' }))
      .toMatchObject({ day: '2026-12-01', to: '2026-12-07' });
    expect(speedPdfBody([], { day: '2026-12-01', to: '2026-12-01', fleet: 'West Kenya' }).to).toBeUndefined();
    expect(speedPdfBody([], { day: '2026-12-01', fleet: 'West Kenya' }).to).toBeUndefined();
  });
});
