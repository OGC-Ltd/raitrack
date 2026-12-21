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

import { productOf, typeOf, caneOnly } from "./weighbridgeWindow";
import { loadBand } from "./weighbridgeLoadBand";
import { sortTickets } from "./weighbridgeSort";

describe("other weighments: in the grid, out of every figure (21 Dec 2026)", () => {
  const sugar = row(9, "2026-12-18T08:00:00+03:00", 101, 30_080, {
    category: "OTHER_WEIGHMENT", productName: "SUGAR", vehicleNo: "KBR 037P", vehiclePlate: "KBR037P", vehicleId: "v1",
  });
  const withSugar = { ...data, rows: [...data.rows, sugar] };
  const day = { fromMs: ms("2026-12-18T00:00:00+03:00"), toMs: ms("2026-12-19T00:00:00+03:00") };

  it("lists the ticket but leaves the figures and the bridge cards as cane alone made them", () => {
    const before = narrowWeighments(data, day);
    const after = narrowWeighments(withSugar, day);
    expect(after.stats).toEqual(before.stats);
    expect(after.centres).toEqual(before.centres);
    expect(after.rows.map((r) => r.id)).toContain(9);
    expect(after.matched).toBe(before.matched + 1);
  });

  it("shows under its bridge when that bridge is picked, and is found by a search", () => {
    expect(narrowWeighments(withSugar, day, "", 101).rows.map((r) => r.id)).toEqual([1, 9]);
    const found = narrowWeighments(withSugar, day, "KBR 037P");
    expect(found.rows.map((r) => r.id)).toEqual([9]);
    expect(found.stats.weighments).toBe(0);
  });

  it("leaves the yard balance alone", () => {
    const yard = { centres: [{ code: 101, since: { day: "2026-12-18", netKg: 0 }, days: [{ day: "2026-12-18", openingKg: 0, counted: true }] }] };
    const y = yardAcrossWindow(yard, withSugar.rows, { ...day, fromDay: "2026-12-18" });
    expect(y.get(101)).toMatchObject({ deliveriesKg: 10_000, closingKg: 10_000 });
  });

  it("names its type Other and its product, and a cane ticket's product Cane", () => {
    expect(typeOf(sugar)).toBe("Other");
    expect(productOf(sugar)).toBe("SUGAR");
    expect(productOf({ category: "OTHER_WEIGHMENT", productName: null })).toBe("Other");
    expect(typeOf(data.rows[2])).toBe("Transfer");
    expect(typeOf(data.rows[0])).toBe("Delivery");
    expect(productOf(data.rows[0])).toBe("Cane");
    expect(caneOnly(withSugar.rows)).toHaveLength(3);
  });

  it("is not graded against the cane load bands", () => {
    expect(loadBand(sugar)).toBeNull();
    expect(loadBand({ ...sugar, category: "CANE_DELIVERY" })).not.toBeNull();
  });

  it("sorts by product", () => {
    const rows = [sugar, { ...sugar, id: 10, productName: "DIESEL" }, data.rows[0]];
    expect(sortTickets(rows, { key: "product", dir: "asc" }).map(productOf)).toEqual(["Cane", "DIESEL", "SUGAR"]);
  });
});

import { TYPE_FILTERS, productOptions, filterByKind, kindWords } from "./weighbridgeWindow";

describe("the Type and Product filters (21 Dec 2026)", () => {
  const other = (id, productName) => row(id, "2026-12-18T08:00:00+03:00", 101, 1_000, { category: "OTHER_WEIGHMENT", productName });
  const rows = [...data.rows, other(9, "SUGAR"), other(10, "SUGAR"), other(11, "DIESEL")];

  it("offers every type", () => {
    expect(TYPE_FILTERS.map((o) => o.value)).toEqual(["all", "Delivery", "Transfer", "Other"]);
  });

  it("offers the period's products, most tickets first", () => {
    expect(productOptions(rows).map((o) => o.label)).toEqual(["All products", "Cane", "Sugar", "Diesel"]);
    expect(productOptions(rows).map((o) => o.value)).toEqual(["all", "Cane", "SUGAR", "DIESEL"]);
  });

  it("keeps a picked product offered when the period has none of it", () => {
    expect(productOptions(data.rows, "SUGAR").map((o) => o.value)).toEqual(["all", "Cane", "SUGAR"]);
  });

  it("narrows by type, by product, and by both", () => {
    expect(filterByKind(rows, "all", "all")).toBe(rows);
    expect(filterByKind(rows, "Transfer").map((r) => r.id)).toEqual([3]);
    expect(filterByKind(rows, "Delivery").map((r) => r.id)).toEqual([1, 2]);
    expect(filterByKind(rows, "all", "SUGAR").map((r) => r.id)).toEqual([9, 10]);
    expect(filterByKind(rows, "Other", "Cane")).toEqual([]);
    expect(filterByKind(rows, "Other", "DIESEL").map((r) => r.id)).toEqual([11]);
  });

  it("says what was picked", () => {
    expect(kindWords()).toBe("");
    expect(kindWords("Other", "SUGAR")).toBe("Other · Sugar");
    expect(kindWords("all", "FILTER MUD")).toBe("Filter Mud");
  });
});
