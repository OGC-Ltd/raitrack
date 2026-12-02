import { describe, it, expect } from "vitest";
import { zoneFuel, fuelWords, litresText } from "./workPlanFuel";
import { workPlanView, scopeView } from "./workPlanMap";
import { fuelRoster, withWorkConsumption } from "./factoryFuel";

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
/** A Fuel page row as withWorkConsumption leaves it: line id → its shift's figure. */
const row = (consumedByLine) => ({ reference: "X", consumedByLine });
const shift = (used) => ({ used, why: used == null ? "no-probe" : null });

describe("zoneFuel: the Fuel page's Consumed by work location", () => {
  it("puts each shift's litres at its line's own location", () => {
    const v = viewOf({ IRRIGATION: [
      line({ id: "a" }),
      line({ id: "b", machine: "EX-18", vehicleId: "v18", workLocation: "Intake 3", fenceId: null }),
    ] });
    const z = zoneFuel(v.lines, [row({ a: shift(139.8) }), row({ b: shift(40.25) })], NOW);
    expect(z.places.get("f:z4")).toMatchObject({ name: "Zone 4", litres: 139.8, shifts: 1, lines: 1, missing: 0 });
    expect(z.places.get("n:Intake 3")).toMatchObject({ litres: 40.3, shifts: 1 });
    expect(z.total).toEqual({ litres: 180.1, shifts: 2, missing: 0, waiting: 0 });
  });

  it("counts a shift two lines share once", () => {
    const one = shift(96);
    const v = viewOf({ IRRIGATION: [line({ id: "a" }), line({ id: "b", activity: "Backfilling" })] });
    const z = zoneFuel(v.lines, [row({ a: one, b: one })], NOW);
    expect(z.places.get("f:z4")).toMatchObject({ litres: 96, shifts: 1, lines: 2 });
  });

  it("does not split a shift whose lines sit at two locations: it is in the total, in neither location", () => {
    const one = shift(80);
    const v = viewOf({ IRRIGATION: [line({ id: "a" }), line({ id: "b", workLocation: "Intake 3", fenceId: null })] });
    const z = zoneFuel(v.lines, [row({ a: one, b: one })], NOW);
    expect(z.places.get("f:z4").litres).toBe(0);
    expect(z.places.get("n:Intake 3").litres).toBe(0);
    expect(z.across).toEqual({ litres: 80, shifts: 1 });
    expect(z.total).toMatchObject({ litres: 80, shifts: 1 });
  });

  it("counts a line with no figure: not started before its shift, missing once it has started", () => {
    const night = { shiftFrom: "2026-11-23T21:00:00.000Z", shiftTo: "2026-11-24T05:00:00.000Z" };
    const v = viewOf({ IRRIGATION: [
      line({ id: "a" }),                                            // measured
      line({ id: "b", machine: "EX-18", vehicleId: "v18" }),        // no probe reading
      line({ id: "c", machine: "EX-19", vehicleId: "v19" }),        // no tracker: no shift read at all
      line({ id: "d", machine: "EX-20", vehicleId: "v20", ...night }), // later tonight
    ] });
    const z = zoneFuel(v.lines, [row({ a: shift(50), b: shift(null) })], NOW);
    expect(z.places.get("f:z4")).toMatchObject({ litres: 50, shifts: 1, lines: 4, missing: 2, waiting: 1 });
    expect(z.total).toMatchObject({ missing: 2, waiting: 1 });
  });

  it("follows the department tab", () => {
    const v = viewOf({
      IRRIGATION: [line({ id: "a" })],
      ROADS: [line({ id: "b", machine: "GR-01", vehicleId: "g1" })],
    });
    const rows = [row({ a: shift(30), b: shift(70) })];
    expect(zoneFuel(scopeView(v, "ROADS").lines, rows, NOW).places.get("f:z4")).toMatchObject({ litres: 70, shifts: 1 });
    expect(zoneFuel(v.lines, rows, NOW).places.get("f:z4")).toMatchObject({ litres: 100, shifts: 2 });
  });

  it("is null until the Fuel page's figures are read", () => {
    expect(zoneFuel(viewOf({ IRRIGATION: [line({ id: "a" })] }).lines, null, NOW)).toBeNull();
  });

  // The Fuel page's own pipeline (lib/factoryFuel): EX-17 on 23 Nov, its two
  // shifts in Zone 4 and at Intake 3, 576 L issued in the second.
  it("adds up to the Fuel page's Consumed for the same machines and day", () => {
    const fuel = {
      lines: [
        { lineId: "a1", machine: "EX-17", day: DAY, planStatus: "APPROVED", department: "IRRIGATION", workLocation: "Zone 4" },
        { lineId: "a2", machine: "EX-17", day: DAY, planStatus: "APPROVED", department: "IRRIGATION", workLocation: "Intake 3" },
      ],
      issues: [{ id: "i1", machine: "EX-17", day: DAY, litres: 576, done: true, startedAt: "2026-11-23T16:10:19", at: "2026-11-23T16:42:00" }],
      machines: [{ reference: "EX-17", basis: "HOUR", rate: 30 }],
    };
    const shifts = { machines: [{ machine: "EX-17", windows: [
      { start: "2026-11-23T03:00:00.000Z", end: "2026-11-23T11:00:00.000Z", open: false, ahead: false, lineIds: ["a1"], firstTenL: 191.8, endL: 52, hours: 7.6 },
      { start: "2026-11-23T11:00:00.000Z", end: "2026-11-23T19:00:00.000Z", open: false, ahead: false, lineIds: ["a2"], firstTenL: 52.4, endL: 619, hours: 6.2 },
    ] }] };
    const rows = withWorkConsumption(fuelRoster(fuel), shifts, DAY, NOW);
    const v = viewOf({ IRRIGATION: [
      line({ id: "a1" }),
      line({ id: "a2", workLocation: "Intake 3", fenceId: null, shiftFrom: "2026-11-23T11:00:00.000Z", shiftTo: "2026-11-23T19:00:00.000Z" }),
    ] });
    const z = zoneFuel(v.lines, rows, NOW);
    // (191.8 − 52) in Zone 4, (52.4 − 619 + 576) at Intake 3: the page's 149.2 L
    expect(z.places.get("f:z4").litres).toBe(139.8);
    expect(z.places.get("n:Intake 3").litres).toBe(9.4);
    expect(z.total.litres).toBe(rows[0].consumed);
  });
});

describe("the words for a location's fuel", () => {
  it("says what is in the litres and what is not", () => {
    expect(litresText(1239.6)).toBe("1,240 L");
    expect(fuelWords({ litres: 1239.6, shifts: 9, missing: 2, waiting: 1 }))
      .toBe("Fuel consumed 1,240 L over 9 shifts, by the fuel probe, as the Fuel page counts it; 2 lines with no figure (no tracker or probe reading, or readings that disagree); 1 shift not started.");
    expect(fuelWords({ litres: 0, shifts: 0, missing: 1, waiting: 0 })).toBe("No fuel figure yet; 1 line with no figure (no tracker or probe reading, or readings that disagree).");
  });
});
