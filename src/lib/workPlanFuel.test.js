import { describe, it, expect } from "vitest";
import { zoneFuel, fuelWords, litresText, NOT_RECORDED } from "./workPlanFuel";
import { workPlanView, scopeView } from "./workPlanMap";

// A 0.01° square around (-4, 30): Zone 4 for these tests
const zone4 = {
  type: "Feature",
  properties: { id: "z4", name: "ZONE 4" },
  geometry: { type: "Polygon", coordinates: [[[30, -4], [30.01, -4], [30.01, -3.99], [30, -3.99], [30, -4]]] },
};
const DAY = "2026-11-23";
const NOW = Date.parse("2026-11-23T20:00:00Z"); // 23:00 EAT

const line = (over) => ({
  id: "l", taskId: "T", machine: "EX-17", machineName: "Excavator", activity: "Trenching",
  workLocation: "Zone 4", shiftNo: 1, shiftStart: "06:00:00",
  shiftFrom: "2026-11-23T03:00:00.000Z", shiftTo: "2026-11-23T11:00:00.000Z",
  vehicleId: "v17", plate: "EX 17", fenceId: "z4", ...over,
});
const plans = (byDept) => ({
  day: DAY,
  plans: Object.entries(byDept).map(([department, lines], i) => ({ id: `p${i}`, planCode: `WP-${i}`, department, status: "APPROVED", lines })),
  locations: [{ name: "Zone 4", fenceId: "z4", fenceName: "ZONE 4" }, { name: "Intake 3", fenceId: null, fenceName: null }],
  unplacedMachines: [],
});
const viewOf = (byDept) => workPlanView(plans(byDept), [], [zone4], NOW);
/** A pump fill as the Fuel page reads it (getFactoryFuel issues): `pump` is the location it records. */
let n = 0;
const fill = (pump, litres, over = {}) => ({ id: `i${++n}`, machine: "EX-17", day: DAY, pump, litres, done: litres != null, department: "IRRIGATION", ...over });

describe("zoneFuel: the litres the pumps issued, by the location each fill records", () => {
  it("puts each fill's litres at the place its location names", () => {
    const v = viewOf({ IRRIGATION: [
      line({ id: "a" }),
      line({ id: "b", machine: "EX-18", vehicleId: "v18", workLocation: "Intake 3", fenceId: null }),
    ] });
    const z = zoneFuel(v.lines, [fill("Zone 4", 139.8), fill("Zone 4", 100), fill("Intake 3", 40.25)]);
    expect(z.places.get("f:z4")).toMatchObject({ name: "Zone 4", litres: 239.8, fills: 2, noLitres: 0 });
    expect(z.places.get("f:z4").names).toEqual([{ name: "Zone 4", litres: 239.8, fills: 2, noLitres: 0 }]);
    expect(z.places.get("n:Intake 3")).toMatchObject({ litres: 40.3, fills: 1 });
    expect(z.apart).toEqual([]);
    expect(z.total).toEqual({ litres: 280.1, fills: 3, noLitres: 0 });
  });

  it("matches a fill to its place by the folded name, and keeps each name FactorySuite gave", () => {
    const v = viewOf({ IRRIGATION: [line({ id: "a" })] });
    const z = zoneFuel(v.lines, [fill("Zone 4", 1000), fill(" ZONE 4 ", 239.6)]);
    expect(z.places.get("f:z4")).toMatchObject({ litres: 1239.6, fills: 2 });
    expect(z.places.get("f:z4").names.map((x) => [x.name, x.litres])).toEqual([["Zone 4", 1000], ["ZONE 4", 239.6]]);
  });

  it("keeps a location no plan line names under its own name, and fills with no location under Not recorded", () => {
    const v = viewOf({ IRRIGATION: [line({ id: "a" })] });
    const z = zoneFuel(v.lines, [
      fill("Zone 4", 50),
      fill("Logistics Centre 1", 300), fill("Logistics Centre 1", 120.5),
      fill("Nursery B", 600),
      fill(null, 60), fill("  ", 10),
    ]);
    expect(z.apart.map((p) => [p.name, p.litres, p.fills])).toEqual([["Nursery B", 600, 1], ["Logistics Centre 1", 420.5, 2]]);
    expect(z.none).toMatchObject({ name: NOT_RECORDED, none: true, litres: 70, fills: 2 });
    expect(z.total).toEqual({ litres: 1140.5, fills: 6, noLitres: 0 });
  });

  it("counts a fill with no litres yet, and adds nothing for it", () => {
    const v = viewOf({ IRRIGATION: [line({ id: "a" })] });
    const z = zoneFuel(v.lines, [fill("Zone 4", 80), fill("Zone 4", null), fill(null, null)]);
    expect(z.places.get("f:z4")).toMatchObject({ litres: 80, fills: 1, noLitres: 1 });
    expect(z.none).toMatchObject({ litres: 0, fills: 0, noLitres: 1 });
    expect(z.total).toEqual({ litres: 80, fills: 1, noLitres: 2 });
  });

  it("follows the department tab by the department FactorySuite books each fill to", () => {
    const v = viewOf({
      IRRIGATION: [line({ id: "a" })],
      ROADS: [line({ id: "b", machine: "GR-01", vehicleId: "g1", workLocation: "Intake 3", fenceId: null })],
    });
    const fills = [
      fill("Zone 4", 30),
      fill("Intake 3", 70, { department: "ROADS" }),
      fill("Zone 4", 45, { department: "Roads" }),        // a ROADS fill where no ROADS line works
      fill("Zone 4", 200, { department: "TRANSPORT" }),   // a vehicle request: no tab, All only
    ];
    const roads = zoneFuel(scopeView(v, "ROADS").lines, fills, "ROADS");
    expect(roads.places.get("n:Intake 3")).toMatchObject({ litres: 70, fills: 1 });
    expect(roads.places.has("f:z4")).toBe(false);
    expect(roads.apart.map((p) => [p.name, p.litres])).toEqual([["Zone 4", 45]]);
    expect(roads.total.litres).toBe(115);
    const all = zoneFuel(v.lines, fills);
    expect(all.places.get("f:z4")).toMatchObject({ litres: 275, fills: 3 });
    expect(all.total.litres).toBe(345);
  });

  it("is null until the fills are read", () => {
    expect(zoneFuel(viewOf({ IRRIGATION: [line({ id: "a" })] }).lines, null)).toBeNull();
  });

  // FactorySuite's Consumption by location for one day: each location's litres,
  // added up by the name its fills record, and the day's litres issued in all
  it("adds up, location by location, to the day's litres issued", () => {
    const v = viewOf({ IRRIGATION: [
      line({ id: "a" }),
      line({ id: "b", machine: "EX-18", vehicleId: "v18", workLocation: "Intake 3", fenceId: null }),
    ] });
    const fills = [
      fill("Zone 4", 250.5), fill("Logistics Centre 2", 412), fill("Zone 4", 96), fill("Intake 3", 40),
      fill("Logistics Centre 2", 180.3), fill("Factory Site", 55), fill(null, 60), fill("Zone 4", 333.3),
    ];
    const z = zoneFuel(v.lines, fills);
    const byName = new Map();
    for (const f of fills) {
      const k = f.pump ?? NOT_RECORDED;
      byName.set(k, Math.round(((byName.get(k) ?? 0) + f.litres) * 10) / 10);
    }
    const shown = new Map([
      ...[...z.places.values()].flatMap((p) => p.names.map((x) => [x.name, x.litres])),
      ...z.apart.map((p) => [p.name, p.litres]),
      [NOT_RECORDED, z.none.litres],
    ]);
    expect(shown).toEqual(byName);
    expect(z.total.litres).toBe(Math.round(fills.reduce((s, f) => s + f.litres, 0) * 10) / 10);
    expect(z.total.fills).toBe(fills.length);
  });
});

describe("the words for a location's fuel", () => {
  it("prints litres to the tenth where there is one, as FactorySuite does", () => {
    expect(litresText(1239.6)).toBe("1,239.6 L");
    expect(litresText(27763)).toBe("27,763 L");
    expect(litresText(null)).toBe("0 L");
  });

  it("says the litres were issued at the pump, by the location the fills record", () => {
    expect(fuelWords({ key: "f:z4", name: "Zone 4", litres: 1239.6, fills: 9, noLitres: 1, names: [{ name: "Zone 4", litres: 1239.6, fills: 9 }] }))
      .toBe("1,239.6 L issued at the pump on 9 fills recorded at Zone 4, as FactorySuite's Consumption by location counts them; 1 fill with no litres yet.");
    expect(fuelWords({ key: "f:z4", name: "Zone 4", litres: 1239.6, fills: 2, noLitres: 0, names: [{ name: "Zone 4", litres: 1000 }, { name: "ZONE 4", litres: 239.6 }] }))
      .toBe("1,239.6 L issued at the pump on 2 fills recorded at Zone 4 (1,000 L) and ZONE 4 (239.6 L), as FactorySuite's Consumption by location counts them.");
    expect(fuelWords({ key: null, name: NOT_RECORDED, none: true, litres: 60, fills: 1, noLitres: 0, names: [] }))
      .toBe("60 L issued at the pump on 1 fill that records no location.");
    expect(fuelWords({ key: "f:z4", name: "Zone 4", litres: 0, fills: 0, noLitres: 0, names: [] })).toBe("No fill records this location yet.");
    expect(fuelWords({ key: "f:z4", name: "Zone 4", litres: 0, fills: 0, noLitres: 1, names: [{ name: "Zone 4", litres: 0, fills: 0, noLitres: 1 }] }))
      .toBe("1 fill with no litres yet.");
    expect(fuelWords(null)).toBe("");
  });

  it("no longer describes the probe's burn", () => {
    const words = fuelWords({ key: "f:z4", name: "Zone 4", litres: 10, fills: 1, noLitres: 0, names: [{ name: "Zone 4", litres: 10 }] });
    expect(words).not.toMatch(/probe|shift|Consumed/);
  });
});
