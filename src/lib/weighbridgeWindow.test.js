import { describe, it, expect } from "vitest";
import { narrowWeighments, matchesSearch } from "./weighbridgeWindow";

const row = (id, at, centerCode, net, extra = {}) => ({
  id, token: String(1000 + id), tokenAt: at, vehicleNo: "KCA 123A", vehiclePlate: "KCA123A",
  driverName: "JOHN", centerCode, centerName: centerCode === 101 ? "FACTORY" : "OPAPO",
  netWeightKg: net, category: "DELIVERY", ...extra,
});
const data = {
  captured: { first: "2026-12-01T00:00:00Z", last: "2026-12-18T10:00:00Z" },
  centres: [{ code: 101, name: "FACTORY" }, { code: 102, name: "OPAPO" }, { code: 103, name: "OYANI" }],
  rows: [
    row(1, "2026-12-18T09:00:00+03:00", 101, 10_000),
    row(2, "2026-12-18T07:00:00+03:00", 102, 8_000, { vehicleNo: "KTCC 870B", vehiclePlate: "KTCC870B", driverName: "MARY" }),
    row(3, "2026-12-18T05:00:00+03:00", 102, 6_000, { category: "CANE_TRANSFER", factoryNetWeightKg: 5_900 }),
  ],
};
const ms = (s) => Date.parse(s);

describe("narrowWeighments", () => {
  it("keeps only the window's tickets and rebuilds the figures from them", () => {
    const out = narrowWeighments(data, { fromMs: ms("2026-12-18T06:00:00+03:00"), toMs: ms("2026-12-18T10:00:00+03:00") });
    expect(out.rows.map((r) => r.id)).toEqual([1, 2]);
    expect(out.stats.weighments).toBe(2);
    expect(out.stats.totalNetKg).toBe(18_000);
    expect(out.stats.tractors).toEqual({ tickets: 1, netKg: 8_000 });
    expect(out.stats.heaviest.row.id).toBe(1);
    expect(out.stats.lightest.row.id).toBe(2);
    expect(out.total).toBe(2);
  });

  it("narrows the grid to a bridge but leaves the figures on every bridge", () => {
    const out = narrowWeighments(data, {}, "", 102);
    expect(out.rows.map((r) => r.id)).toEqual([2, 3]);
    expect(out.stats.weighments).toBe(3);
    expect(out.centres.find((c) => c.code === 103).count).toBe(0);
  });

  it("counts a centre's cane transfer at the Factory too, once in the day", () => {
    const out = narrowWeighments(data, {});
    const factory = out.centres.find((c) => c.code === 101);
    expect(factory.count).toBe(1);
    expect(factory.fromCentres).toEqual({ tickets: 1, netKg: 5_900, sentKg: 6_000, pending: { tickets: 0, netKg: 0 } });
    expect(out.stats.totalNetKg).toBe(24_000);
  });

  it("keeps a transfer the Factory has not weighed yet apart, as still on the road", () => {
    const more = { ...data, rows: [...data.rows, row(9, "2026-12-18T06:00:00+03:00", 104, 7_000, { category: "CANE_TRANSFER", factoryNetWeightKg: null })] };
    const factory = narrowWeighments(more, {}).centres.find((c) => c.code === 101);
    expect(factory.fromCentres).toMatchObject({ tickets: 1, sentKg: 6_000, netKg: 5_900, pending: { tickets: 1, netKg: 7_000 } });
  });

  it("lets the search narrow the figures as the server did", () => {
    const out = narrowWeighments(data, {}, "ktcc870");
    expect(out.rows.map((r) => r.id)).toEqual([2]);
    expect(out.stats.weighments).toBe(1);
    expect(matchesSearch(data.rows[0], "john")).toBe(true);
  });
});

describe("deliveries and transfers", () => {
  it("splits each bridge by what the ticket was, not the kind of unit", () => {
    const out = narrowWeighments(data, {});
    // The day's deliveries leave out the Factory's own, as its transfers do
    expect(out.stats.deliveries).toEqual({ tickets: 1, netKg: 8_000 });
    expect(out.stats.transfers).toEqual({ tickets: 1, netKg: 6_000 });
    const opapo = out.centres.find((c) => c.code === 102);
    expect(opapo.deliveries).toEqual({ tickets: 1, netKg: 8_000 });
    expect(opapo.transfers).toEqual({ tickets: 1, netKg: 6_000 });
    const factory = out.centres.find((c) => c.code === 101);
    expect(factory.transfers).toEqual({ tickets: 1, netKg: 5_900 });
    expect(factory.deliveries).toEqual({ tickets: 1, netKg: 10_000 });
  });
});

import { yardAcrossWindow } from "./weighbridgeWindow";

describe("yardAcrossWindow", () => {
  const yard = { centres: [{ code: 102, since: { day: "2026-12-18", netKg: 25_000 }, days: [{ day: "2026-12-18", openingKg: 25_000, counted: true }] }] };
  it("opens on the midnight yard and closes on it plus deliveries less transfers", () => {
    const y = yardAcrossWindow(yard, data.rows, { fromMs: ms("2026-12-18T00:00:00+03:00"), toMs: ms("2026-12-19T00:00:00+03:00"), fromDay: "2026-12-18" });
    expect(y.get(102)).toMatchObject({ openingKg: 25_000, deliveriesKg: 8_000, transfersKg: 6_000, closingKg: 27_000, counted: true });
  });
  it("adds the tickets before a mid-day From time to the opening", () => {
    const y = yardAcrossWindow(yard, data.rows, { fromMs: ms("2026-12-18T06:00:00+03:00"), toMs: ms("2026-12-19T00:00:00+03:00"), fromDay: "2026-12-18" });
    expect(y.get(102)).toMatchObject({ openingKg: 19_000, deliveriesKg: 8_000, transfersKg: 0, closingKg: 27_000, counted: false });
  });
  it("says nothing for a centre without a yard that day", () => {
    expect(yardAcrossWindow(yard, data.rows, { fromMs: 0, toMs: null, fromDay: "2026-12-17" }).size).toBe(0);
  });
});
