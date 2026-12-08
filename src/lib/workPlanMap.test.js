import { describe, it, expect } from "vitest";
import { workPlanView, withoutHiddenDepartments, withoutWithdrawnPlans, lineApproved, factorySuiteFigures, planLineTally, scopeView, planStage, fitDepartments, byDepartmentThenHere, drawingAreas, drawingAreaFor, lineNow, shiftText } from "./workPlanMap";

// A 0.01° square around (-4, 30): Zone 4 for these tests
const zone4 = {
  type: "Feature",
  properties: { id: "z4", name: "ZONE 4" },
  geometry: { type: "Polygon", coordinates: [[[30, -4], [30.01, -4], [30.01, -3.99], [30, -3.99], [30, -4]]] },
};

const line = (over) => ({
  id: "l", taskId: "T", machine: "EX-01", machineName: "Excavator", activity: "GRP Backfilling",
  workLocation: "Zone 4", shiftNo: 1, shiftStart: "06:00:00",
  shiftFrom: "2026-11-14T03:00:00.000Z", shiftTo: "2026-11-14T13:00:00.000Z",
  vehicleId: "v1", plate: "EX 01", fenceId: "z4", ...over,
});

const data = (lines) => ({
  day: "2026-11-14",
  plans: [{ id: "p", planCode: "WP-1", department: "IRRIGATION", status: "APPROVED", lines }],
  locations: [{ name: "Zone 4", fenceId: "z4", fenceName: "ZONE 4" }, { name: "Intake 3", fenceId: null, fenceName: null }],
  unplacedMachines: ["T896DSZ"],
});

const NOON_EAT = Date.parse("2026-11-14T09:00:00Z");

describe("workPlanView", () => {
  it("tags each planned machine by where its live unit is now", () => {
    const vehicles = [
      { vehicleId: "v1", id: "EX 01", lat: -3.995, lng: 30.005, online: true },   // inside Zone 4
      { vehicleId: "v2", id: "EX 02", lat: -3.9, lng: 30.2, online: true },       // elsewhere
      { vehicleId: "v3", id: "EX 03", lat: -3.995, lng: 30.005, online: false },  // inside, but offline
    ];
    const v = workPlanView(data([
      line({ id: "a" }),
      line({ id: "b", machine: "EX-02", vehicleId: "v2" }),
      line({ id: "c", machine: "EX-03", vehicleId: "v3" }),
      line({ id: "d", machine: "EX-04", vehicleId: "v4", workLocation: "Intake 3", fenceId: null }),
    ]), vehicles, [zone4], NOON_EAT);
    const tone = Object.fromEntries(v.units.map((u) => [u.machine, u.tone]));
    expect(tone).toEqual({ "EX-01": "here", "EX-02": "away", "EX-03": "silent", "EX-04": "silent" });
    expect(v.counts).toMatchObject({ units: 4, here: 1, away: 1, silent: 2, onShift: 4 });
    expect(v.places).toEqual([expect.objectContaining({ fenceId: "z4", planned: 3, here: 1 })]);
    expect(v.unplacedLocations).toEqual(["Intake 3"]);
    expect(v.noGps).toEqual(["T896DSZ"]);
  });

  it("calls a unit away from its location before its shift off shift, not elsewhere", () => {
    const at3am = Date.parse("2026-11-14T00:00:00Z");
    const v = workPlanView(data([line()]), [{ vehicleId: "v1", lat: -3.9, lng: 30.2, online: true }], [zone4], at3am);
    expect(v.units[0]).toMatchObject({ tone: "offshift", onShift: false });
    expect(v.counts).toMatchObject({ away: 0, offshift: 1 });
  });

  it("says a reporting unit with no geofence for its location cannot be judged", () => {
    const v = workPlanView(data([line({ fenceId: null })]), [{ vehicleId: "v1", lat: -3.995, lng: 30.005, online: true }], [zone4], NOON_EAT);
    expect(v.units[0].tone).toBe("unplaced");
  });

  it("draws a machine with two shifts once, judged by the shift on now", () => {
    const night = line({ id: "n", shiftNo: 2, shiftStart: "18:00:00", shiftFrom: "2026-11-14T15:00:00.000Z", shiftTo: "2026-11-15T01:00:00.000Z", workLocation: "Intake 3", fenceId: null });
    const v = workPlanView(data([line(), night]), [{ vehicleId: "v1", lat: -3.995, lng: 30.005, online: true }], [zone4], Date.parse("2026-11-14T20:00:00Z"));
    expect(v.units).toHaveLength(1);
    expect(v.units[0]).toMatchObject({ onShift: true, tone: "unplaced" });
    expect(v.units[0].line.id).toBe("n");
  });

  it("is null until there is data", () => {
    expect(workPlanView(null, [], [])).toBeNull();
  });

  it("keys every line by its own location, as the card lists it, whatever the machine's line now", () => {
    const night = line({ id: "n", shiftNo: 2, shiftStart: "18:00:00", shiftFrom: "2026-11-14T15:00:00.000Z", shiftTo: "2026-11-15T01:00:00.000Z", workLocation: "Intake 3", fenceId: null });
    const v = workPlanView(data([line(), night, line({ id: "x", machine: "EX-09", vehicleId: "v9", workLocation: null, fenceId: null })]), [], [zone4], NOON_EAT);
    expect(Object.fromEntries(v.lines.map((l) => [l.id, l.placeKey]))).toEqual({ l: "f:z4", n: "n:Intake 3", x: null });
  });
});

// The estate drawing's shapes: c = class, n = name, a = hectares
const sq = (x, y, d = 0.01) => ({ type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const drawn = (c, n, a, geometry) => ({ type: "Feature", properties: { c, n, a }, geometry });
const drawing = drawingAreas({ features: [
  drawn("zone", "Commercial area (1600)", 896.1, sq(30.1, -4)),
  drawn("headcontrol", "Commercial area (1600)", 224.2, sq(30.3, -4)),
  drawn("zone", "Zone", 423.9, sq(30.2, -4)),
  drawn("zone", "Zone", 905.4, sq(30.4, -4)),
  drawn("planted", "Irrigation block", 2.9, sq(30.5, -4)),
  drawn("road", "Intake 3", null, { type: "LineString", coordinates: [[30, -4], [30.1, -4]] }),
] });

describe("the estate drawing for locations with no geofence", () => {
  it("keeps only the drawing's area polygons", () => {
    expect(drawing.map((f) => f.properties.c)).toEqual(["zone", "headcontrol", "zone", "zone"]);
  });

  it("finds an area by its name, the zone before a head-control block of that name", () => {
    expect(drawingAreaFor("Commercial Area (1600)", drawing).properties).toMatchObject({ c: "zone", a: 896.1 });
  });

  it("finds an unnamed zone by the size the plan gives it, within 1 ha", () => {
    expect(drawingAreaFor("Zone (424 ha)", drawing).properties.a).toBe(423.9);
    expect(drawingAreaFor("Zone (600 ha)", drawing)).toBeNull();
  });

  it("leaves a size two zones could be unmatched", () => {
    const twins = [...drawing, drawn("zone", "Zone", 424.4, sq(30.6, -4))];
    expect(drawingAreaFor("Zone (424 ha)", twins)).toBeNull();
  });

  it("matches nothing for a name the drawing does not hold", () => {
    expect(drawingAreaFor("Intake 3", drawing)).toBeNull();
    expect(drawingAreaFor("Irrigation room 2B-2", drawing)).toBeNull();
  });

  it("judges machines against the drawn area and draws it as a place", () => {
    const d = data([
      line({ id: "c", machine: "TR-01", vehicleId: "v1", workLocation: "Commercial Area (1600)", fenceId: null }),
      line({ id: "z", machine: "TR-02", vehicleId: "v2", workLocation: "Zone (424 ha)", fenceId: null }),
      line({ id: "i", machine: "TR-03", vehicleId: "v3", workLocation: "Intake 3", fenceId: null }),
    ]);
    d.locations = [
      { name: "Commercial Area (1600)", fenceId: null }, { name: "Zone (424 ha)", fenceId: null }, { name: "Intake 3", fenceId: null },
    ];
    const vehicles = [
      { vehicleId: "v1", lat: -3.995, lng: 30.105, online: true },   // inside Commercial
      { vehicleId: "v2", lat: -3.9, lng: 30.9, online: true },       // away from Zone (424 ha)
      { vehicleId: "v3", lat: -3.995, lng: 30.005, online: true },
    ];
    const v = workPlanView(d, vehicles, [zone4], NOON_EAT, drawing);
    const tone = Object.fromEntries(v.units.map((u) => [u.machine, u.tone]));
    expect(tone).toEqual({ "TR-01": "here", "TR-02": "away", "TR-03": "unplaced" });
    expect(v.places.map((p) => [p.name, p.drawn, p.planned, p.here])).toEqual([
      ["Commercial Area (1600)", true, 1, 1], ["Zone (424 ha)", true, 1, 0],
    ]);
    expect(v.unplacedLocations).toEqual(["Intake 3"]);
  });

  it("prefers the geofence when a location has one", () => {
    const named = drawingAreas({ features: [drawn("zone", "Zone 4", 516.2, sq(30.7, -4))] });
    const v = workPlanView(data([line()]), [{ vehicleId: "v1", lat: -3.995, lng: 30.005, online: true }], [zone4], NOON_EAT, named);
    expect(v.units[0]).toMatchObject({ tone: "here", fenceId: "z4" });
    expect(v.places[0].drawn).toBe(false);
  });
});

describe("scopeView: one department", () => {
  const twoDepts = () => {
    const d = data([
      line({ id: "a" }),
      line({ id: "b", machine: "EX-02", vehicleId: "v2", workLocation: "Intake 3", fenceId: null }),
    ]);
    d.plans.push({ id: "q", planCode: "WP-2", department: "ROADS", status: "DRAFT", lines: [
      line({ id: "r", machine: "GR-01", vehicleId: "v5", department: undefined }),
      line({ id: "s", machine: "T896DSZ", vehicleId: null, fenceId: "z4" }),
    ] });
    d.unplacedMachines = ["T896DSZ"];
    const vehicles = [
      { vehicleId: "v1", lat: -3.995, lng: 30.005, online: true },
      { vehicleId: "v2", lat: -3.9, lng: 30.2, online: true },
      { vehicleId: "v5", lat: -3.9, lng: 30.2, online: true },
    ];
    return workPlanView(d, vehicles, [zone4], NOON_EAT);
  };

  it("lists each department with its plan lines and machines", () => {
    expect(twoDepts().departments).toEqual([
      { name: "IRRIGATION", lines: 2, pending: 0, units: 2 },
      { name: "ROADS", lines: 2, pending: 2, units: 2 },
    ]);
  });

  it("counts plan lines as FactorySuite does: a machine on the day and the night shift is two (19 Nov: 96 lines, 80 machines)", () => {
    const d = data([
      line({ id: "a", shiftNo: 1 }),
      line({ id: "b", shiftNo: 2, shiftStart: "18:00:00" }),
      line({ id: "c", machine: "EX-02", vehicleId: "v2" }),
    ]);
    const v = workPlanView(d, [], [zone4], NOON_EAT);
    expect(v.counts).toMatchObject({ units: 2, lines: 3, pendingLines: 0 });
    expect(v.departments).toEqual([{ name: "IRRIGATION", lines: 3, pending: 0, units: 2 }]);
    expect(scopeView(v, "IRRIGATION").counts).toMatchObject({ units: 2, lines: 3 });
  });

  it("counts machines on approved plans and those at their assigned place (operator 2026-11-19), apart from plan lines", () => {
    const d = data([
      line({ id: "a", shiftNo: 1 }),                                                  // EX-01 day, Zone 4
      line({ id: "b", shiftNo: 2, shiftStart: "18:00:00" }),                           // EX-01 night: one machine, two lines
      line({ id: "c", machine: "EX-02", vehicleId: "v2" }),                             // EX-02, elsewhere
    ]);
    d.plans.push({ id: "q", planCode: "WP-2", department: "ROADS", status: "DRAFT", lines: [line({ id: "r", machine: "GR-01", vehicleId: "v5" })] });
    const inside = { lat: -3.995, lng: 30.005, online: true };
    const v = workPlanView(d, [{ vehicleId: "v1", ...inside }, { vehicleId: "v2", lat: -3.9, lng: 30.2, online: true }, { vehicleId: "v5", ...inside }], [zone4], NOON_EAT);
    // GR-01 stands inside Zone 4 but its plan is pending: not approved, not counted at its place
    expect(v.counts).toMatchObject({ lines: 4, units: 3, approvedUnits: 2, here: 1, pending: 1 });
    expect(scopeView(v, "IRRIGATION").counts).toMatchObject({ approvedUnits: 2, here: 1 });
    expect(scopeView(v, "ROADS").counts).toMatchObject({ approvedUnits: 0, here: 0 });
  });

  it("a machine with lines in two departments is in both", () => {
    const d = data([line({ id: "a" })]);
    d.plans.push({ id: "q", planCode: "WP-2", department: "ROADS", status: "APPROVED", lines: [line({ id: "r", shiftNo: 2, shiftStart: "18:00:00" })] });
    const v = workPlanView(d, [], [zone4], NOON_EAT);
    expect(scopeView(v, "ROADS").units.map((u) => u.machine)).toEqual(["EX-01"]);
    expect(scopeView(v, "IRRIGATION").units.map((u) => u.machine)).toEqual(["EX-01"]);
  });

  it("keeps only the department's machines, plans and locations, recounted", () => {
    const v = scopeView(twoDepts(), "ROADS");
    expect(v.units.map((u) => u.machine)).toEqual(["GR-01", "T896DSZ"]);
    expect(v.counts).toMatchObject({ plans: 1, units: 2, here: 0, away: 0, pending: 2, silent: 0 });
    expect(v.statuses).toEqual({ PENDING: 1 });
    expect(v.places).toEqual([expect.objectContaining({ fenceId: "z4", planned: 2, here: 0 })]);
    expect(v.unplacedLocations).toEqual([]);
    expect(v.noGps).toEqual(["T896DSZ"]);
  });

  it("keeps a location without a shape when the department plans it", () => {
    const v = scopeView(twoDepts(), "IRRIGATION");
    expect(v.unplacedLocations).toEqual(["Intake 3"]);
    expect(v.places).toEqual([expect.objectContaining({ planned: 1, here: 1 })]);
    expect(v.noGps).toEqual([]);
  });

  it("is the whole view with no department, or one the day does not plan", () => {
    const all = twoDepts();
    expect(scopeView(all, null)).toBe(all);
    expect(scopeView(all, "WORKSHOP")).toBe(all);
  });
});

describe("lineNow", () => {
  const a = line({ id: "a" });
  const b = line({ id: "b", shiftFrom: "2026-11-14T15:00:00.000Z", shiftTo: "2026-11-15T01:00:00.000Z" });
  it("takes the next shift before any has started, and the last after all have ended", () => {
    expect(lineNow([a, b], Date.parse("2026-11-14T01:00:00Z"))).toMatchObject({ line: a, onShift: false });
    expect(lineNow([a, b], Date.parse("2026-11-14T14:00:00Z"))).toMatchObject({ line: b, onShift: false });
    expect(lineNow([a, b], Date.parse("2026-11-15T05:00:00Z"))).toMatchObject({ line: b, onShift: false });
  });
});

describe("shiftText", () => {
  it("prints the shift in East Africa time", () => {
    expect(shiftText(line())).toBe("06:00–16:00");
  });
});

describe("planStage: one word for waiting on approval", () => {
  it("folds drafts and submitted plans into PENDING", () => {
    expect(planStage("DRAFT")).toBe("PENDING");
    expect(planStage("SUBMITTED")).toBe("PENDING");
    expect(planStage("submitted")).toBe("PENDING");
    expect(planStage(null)).toBe("PENDING");
  });
  it("keeps every other status", () => {
    expect(planStage("APPROVED")).toBe("APPROVED");
    expect(planStage("REJECTED")).toBe("REJECTED");
  });
  it("counts a draft and a submitted plan together", () => {
    const d = data([line({ id: "a" })]);
    d.plans[0].status = "SUBMITTED";
    d.plans.push({ id: "q", planCode: "WP-2", department: "IRRIGATION", status: "DRAFT", lines: [line({ id: "b", machine: "EX-02" })] });
    d.plans.push({ id: "r", planCode: "WP-3", department: "ROADS", status: "APPROVED", lines: [line({ id: "c", machine: "GR-01" })] });
    expect(workPlanView(d, [], [zone4], NOON_EAT).statuses).toEqual({ PENDING: 2, APPROVED: 1 });
  });
});

describe("machine order inside a department", () => {
  const u = (department, machine, tone) => ({ machine, tone, line: { department } });
  it("puts machines at their location first, each part A to Z", () => {
    const list = [
      u("ROADS", "GR-02", "here"), u("IRRIGATION", "EX-10", "away"), u("IRRIGATION", "EX-2", "silent"),
      u("IRRIGATION", "EX-9", "here"), u("IRRIGATION", "EX-03", "here"), u("ROADS", "GR-01", "away"),
    ].sort(byDepartmentThenHere);
    expect(list.map((x) => `${x.line.department} ${x.machine}`)).toEqual([
      "IRRIGATION EX-03", "IRRIGATION EX-9", "IRRIGATION EX-2", "IRRIGATION EX-10",
      "ROADS GR-02", "ROADS GR-01",
    ]);
  });
});

describe("pending: a machine whose plan is not approved yet", () => {
  const far = { vehicleId: "v1", lat: -3.9, lng: 30.2, online: true };
  const near = { vehicleId: "v1", lat: -3.995, lng: 30.005, online: true };
  const with_ = (status, vehicle) => {
    const d = data([line({ id: "a" })]);
    d.plans[0].status = status;
    return workPlanView(d, [vehicle], [zone4], NOON_EAT);
  };
  it("takes a pending machine out of Elsewhere", () => {
    const v = with_("DRAFT", far);
    expect(v.units[0].tone).toBe("pending");
    expect(v.counts).toMatchObject({ away: 0, pending: 1 });
  });
  it("leaves an approved machine Elsewhere", () => {
    expect(with_("APPROVED", far).units[0].tone).toBe("away");
  });
  it("counts a pending machine at its location as pending too", () => {
    const v = with_("SUBMITTED", near);
    expect(v.units[0].tone).toBe("pending");
    expect(v.counts).toMatchObject({ here: 0, pending: 1 });
  });
  it("counts a pending machine that is not reporting as pending", () => {
    expect(with_("DRAFT", { ...far, online: false }).units[0].tone).toBe("pending");
  });
  it("counts a machine on a plan sent back (rejected) as pending, not approved", () => {
    const v = with_("REJECTED", far);
    expect(v.units[0].tone).toBe("pending");
    expect(v.counts).toMatchObject({ approvedUnits: 0, pending: 1, pendingLines: 1 });
  });
});

// A day of several plans, for the approval rule and FactorySuite's figures
const plan = (planCode, status, lines, department = "IRRIGATION") => ({ id: planCode, planCode, department, status, lines });
const day = (...plans) => ({
  day: "2026-11-14", plans,
  locations: [{ name: "Zone 4", fenceId: "z4", fenceName: "ZONE 4" }, { name: "Intake 3", fenceId: null, fenceName: null }],
  unplacedMachines: ["T896DSZ"],
});
const pump = (status) => ({ status, issues: [] });

describe("approved as the Fuelling plan report counts it (operator 2026-12-04: the numbers do not match)", () => {
  const tones = (v) => Object.fromEntries(v.units.map((u) => [u.machine, u.tone]));

  it("a line counts once its plan and its fuel request are approved, or the request is not released yet", () => {
    expect(lineApproved({ planStatus: "APPROVED", pump: null })).toBe(true);
    expect(lineApproved({ planStatus: "APPROVED", pump: pump("APPROVED") })).toBe(true);
    expect(lineApproved({ planStatus: "approved ", pump: pump("") })).toBe(true);
    expect(lineApproved({ planStatus: "APPROVED", pump: pump("PENDING") })).toBe(false);
    expect(lineApproved({ planStatus: "APPROVED", pump: pump("REJECTED") })).toBe(false);
    for (const s of ["DRAFT", "SUBMITTED", "PENDING", "REJECTED", "CANCELLED", "WITHDRAWN", "", null]) {
      expect(lineApproved({ planStatus: s, pump: pump("APPROVED") })).toBe(false);
    }
  });

  it("leaves out cancelled and withdrawn plans, their machines and the places only they name (4 Dec: WL-07, FTT-10)", () => {
    const d = day(
      plan("WP-A", "APPROVED", [line({ id: "a" })]),
      plan("WP-C", "CANCELLED", [
        line({ id: "c", machine: "WL-07", vehicleId: "v7", workLocation: "Intake 3", fenceId: null }),
        line({ id: "e", machine: "EX-01" }),
      ]),
      plan("WP-W", "WITHDRAWN", [line({ id: "w", machine: "FTT-10", vehicleId: "v10" }), line({ id: "t", machine: "T896DSZ", vehicleId: null })]),
    );
    const v = workPlanView(d, [], [zone4], NOON_EAT);
    expect(v.units.map((u) => u.machine)).toEqual(["EX-01"]);
    expect(v.units[0].lines.map((l) => l.id)).toEqual(["a"]);
    expect(v.counts).toMatchObject({ plans: 1, lines: 1, units: 1, approvedUnits: 1, pending: 0, pendingLines: 0 });
    expect(v.statuses).toEqual({ APPROVED: 1 });
    expect(v.departments).toEqual([{ name: "IRRIGATION", lines: 1, pending: 0, units: 1 }]);
    expect(v.unplacedLocations).toEqual([]);
    expect(v.noGps).toEqual([]);
  });

  it("drops withdrawn plans from the day, and gives the same day back when there are none", () => {
    const d = day(plan("WP-A", "APPROVED", [line({ id: "a" })]), plan("WP-C", "Cancelled", [line({ id: "c", machine: "T896DSZ", workLocation: "Intake 3" })]));
    const out = withoutWithdrawnPlans(d);
    expect(out.plans.map((p) => p.planCode)).toEqual(["WP-A"]);
    expect(out.locations.map((l) => l.name)).toEqual(["Zone 4"]);
    expect(out.unplacedMachines).toEqual([]);
    const kept = day(plan("WP-A", "APPROVED", [line({ id: "a" })]), plan("WP-R", "REJECTED", [line({ id: "r" })]));
    expect(withoutWithdrawnPlans(kept)).toBe(kept);
    expect(withoutWithdrawnPlans(null)).toBe(null);
  });

  it("a machine on an approved plan whose fuel request is pending or sent back awaits approval (4 Dec: EX-04, FT-03)", () => {
    const d = day(plan("WP-A", "APPROVED", [
      line({ id: "a", pump: pump("APPROVED") }),
      line({ id: "b", machine: "EX-04", vehicleId: "v4", pump: pump("PENDING") }),
      line({ id: "c", machine: "FT-03", vehicleId: "v3", pump: pump("REJECTED") }),
      line({ id: "d", machine: "EX-05", vehicleId: "v5", pump: null }),
    ]));
    const near = { lat: -3.995, lng: 30.005, online: true };
    const vehicles = ["v1", "v3", "v4", "v5"].map((vehicleId) => ({ vehicleId, ...near }));
    const v = workPlanView(d, vehicles, [zone4], NOON_EAT);
    expect(tones(v)).toEqual({ "EX-01": "here", "EX-04": "pending", "EX-05": "here", "FT-03": "pending" });
    expect(v.counts).toMatchObject({ units: 4, lines: 4, approvedUnits: 2, here: 2, pending: 2, pendingLines: 2 });
    expect(v.departments).toEqual([{ name: "IRRIGATION", lines: 4, pending: 2, units: 4 }]);
    expect(v.places).toMatchObject([{ fenceId: "z4", planned: 4, here: 2 }]);
  });

  it("a machine with an approved line is approved, judged by that line, whatever its other plans (4 Dec: CM-04)", () => {
    // Approved for tonight at Zone 4; also on a submitted plan for the day shift on now at Intake 3
    const night = { shiftNo: 2, shiftStart: "18:00:00", shiftFrom: "2026-11-14T15:00:00.000Z", shiftTo: "2026-11-15T03:00:00.000Z" };
    const d = day(
      plan("WP-A", "APPROVED", [line({ id: "n", machine: "CM-04", vehicleId: "v9", ...night })], "CIVIL"),
      plan("WP-S", "SUBMITTED", [line({ id: "s", machine: "CM-04", vehicleId: "v9", workLocation: "Intake 3", fenceId: null })], "CIVIL"),
    );
    const v = workPlanView(d, [{ vehicleId: "v9", lat: -3.995, lng: 30.005, online: true }], [zone4], NOON_EAT);
    expect(v.units).toHaveLength(1);
    expect(v.units[0]).toMatchObject({ machine: "CM-04", tone: "here", onShift: false, fenceId: "z4" });
    expect(v.units[0].line.id).toBe("n");
    expect(v.units[0].lines.map((l) => l.id)).toEqual(["n", "s"]);
    expect(v.counts).toMatchObject({ plans: 2, units: 1, lines: 2, approvedUnits: 1, pending: 0, pendingLines: 1 });
    expect(v.statuses).toEqual({ APPROVED: 1, PENDING: 1 });
  });

  it("a department tab counts the lines that are not approved as pending, and its machines as the whole view does", () => {
    const d = day(
      plan("WP-A", "APPROVED", [line({ id: "a" }), line({ id: "b", machine: "EX-04", vehicleId: "v4", pump: pump("PENDING") })]),
      plan("WP-R", "APPROVED", [line({ id: "r", machine: "GR-01", vehicleId: "v5" })], "ROADS"),
      plan("WP-X", "CANCELLED", [line({ id: "x", machine: "GR-02", vehicleId: "v6" })], "ROADS"),
    );
    const v = workPlanView(d, [], [zone4], NOON_EAT);
    expect(v.departments).toEqual([
      { name: "IRRIGATION", lines: 2, pending: 1, units: 2 },
      { name: "ROADS", lines: 1, pending: 0, units: 1 },
    ]);
    expect(scopeView(v, "IRRIGATION").counts).toMatchObject({ units: 2, approvedUnits: 1, pending: 1, pendingLines: 1 });
    expect(scopeView(v, "ROADS").counts).toMatchObject({ plans: 1, units: 1, approvedUnits: 1, pendingLines: 0 });
  });
});

describe("FactorySuite's own figures: plan lines, one per machine per shift (operator 2026-12-04: 145, 148)", () => {
  it("counts the lines on approved plans, those approved for the day and those awaiting a fuel decision (4 Dec: 148, 145, 3)", () => {
    const d = day(
      plan("WP-A", "APPROVED", [
        line({ id: "a", shiftNo: 1, pump: pump("APPROVED") }),
        line({ id: "b", shiftNo: 2, shiftStart: "18:00:00", pump: pump("APPROVED") }), // EX-01 on both shifts: two lines, one machine
        line({ id: "c", machine: "EX-04", vehicleId: "v4", pump: pump("PENDING") }),
        line({ id: "d", machine: "FT-03", vehicleId: "v3", pump: pump("REJECTED") }),
        line({ id: "e", machine: "EX-05", vehicleId: "v5", pump: null }),
      ]),
      plan("WP-S", "SUBMITTED", [line({ id: "s", machine: "GR-01", vehicleId: "v6" })], "ROADS"),
      plan("WP-C", "CANCELLED", [line({ id: "x", machine: "WL-07", vehicleId: "v7" })], "ROADS"),
    );
    const v = workPlanView(d, [], [zone4], NOON_EAT);
    expect(v.counts).toMatchObject({
      lines: 6, units: 5, approvedUnits: 2, pendingLines: 3,
      linesOnApproved: 5, linesForDay: 3, linesAwaiting: 1, linesSentBack: 1, linesNotApproved: 1,
    });
    expect(scopeView(v, "ROADS").counts).toMatchObject({ lines: 1, linesOnApproved: 0, linesForDay: 0, linesAwaiting: 0, linesNotApproved: 1 });
    expect(scopeView(v, "IRRIGATION").counts).toMatchObject({ lines: 5, linesOnApproved: 5, linesForDay: 3, linesAwaiting: 1 });
  });

  it("tallies the day's lines and machines, the lines the figures leave out, and the machines on shift", () => {
    const words = (t) => t.items.map((i) => `${i.n} ${i.words}`);
    expect(words(planLineTally({ lines: 163, units: 149, linesNotApproved: 23, linesSentBack: 0, onShift: 3 })))
      .toEqual(["163 plan lines", "149 machines", "23 on plans not approved yet", "3 on shift now"]);
    expect(words(planLineTally({ lines: 1, units: 1, linesNotApproved: 1, linesSentBack: 1, onShift: 1 })))
      .toEqual(["1 plan line", "1 machine", "1 on a plan not approved yet", "1 with the fuel request sent back", "1 on shift now"]);
    expect(words(planLineTally({ lines: 4, units: 3, linesNotApproved: 0, linesSentBack: 0, onShift: 0 })))
      .toEqual(["4 plan lines", "3 machines", "0 on shift now"]);
  });

  it("says what a line is, and that Approved for the day includes the vehicle requests the map cannot show (3 Dec: 32), never naming the source", () => {
    const c = { lines: 170, units: 153, linesNotApproved: 1, linesSentBack: 0, onShift: 0 };
    expect(planLineTally(c).note).toBe("A plan line is one machine on one shift.");
    expect(planLineTally(c, { approvedVehicleRequests: 32 }).note)
      .toBe("A plan line is one machine on one shift. Approved for the day includes 32 vehicle requests no plan names; the map does not show them.");
    expect(planLineTally(c, { approvedVehicleRequests: 1 }).note).toContain("includes 1 vehicle request no plan names; the map does not show it.");
    const all = planLineTally(c, { approvedVehicleRequests: 32 });
    expect(JSON.stringify(all)).not.toMatch(/factorysuite/i);
  });

  it("takes FactorySuite's figures from the server's read, through the hidden departments, else the view's own lines", () => {
    const fs = { linesOnApproved: 148, approvedForDay: 145, approvedVehicleRequests: 0, awaitingDecision: 3, vehicleRequests: 8 };
    const d = { ...day(plan("WP-A", "APPROVED", [line({ id: "a" })]), plan("WP-K", "APPROVED", [line({ id: "k", machine: "LV-09" })], "Control Room")), factorySuite: fs };
    const v = workPlanView(withoutHiddenDepartments(d), [], [zone4], NOON_EAT);
    expect(v.factorySuite).toBe(fs);
    expect(factorySuiteFigures(v)).toBe(fs);
    expect(factorySuiteFigures(scopeView(v, "IRRIGATION"))).toBe(fs);
    const own = workPlanView(day(plan("WP-A", "APPROVED", [line({ id: "a" }), line({ id: "b", machine: "EX-04", vehicleId: "v4", pump: pump("PENDING") })])), [], [zone4], NOON_EAT);
    expect(own.factorySuite).toBeNull();
    expect(factorySuiteFigures(own)).toEqual({ linesOnApproved: 2, approvedForDay: 1, approvedVehicleRequests: 0, awaitingDecision: 1, vehicleRequests: null });
    expect(factorySuiteFigures(null)).toBeNull();
  });
});

describe("fitDepartments: tabs that fit, the rest under More", () => {
  const base = { all: 40, more: 50, gap: 20 };
  it("shows every tab when they all fit", () => {
    expect(fitDepartments({ ...base, depts: [80, 80, 80], avail: 340 })).toEqual([0, 1, 2]);
  });
  it("keeps the first tabs that fit beside More", () => {
    // 40 + 20 + 50 = 110 spent; 100 each leaves room for two in 340
    expect(fitDepartments({ ...base, depts: [80, 80, 80, 80, 80, 80], avail: 340 })).toEqual([0, 1]);
  });
  it("always shows the picked department", () => {
    expect(fitDepartments({ ...base, depts: [80, 80, 80, 80, 80, 80], avail: 340, current: 4 })).toEqual([0, 4]);
  });
  it("shows only the picked one when space is tight", () => {
    expect(fitDepartments({ ...base, depts: [80, 80, 80, 80], avail: 220, current: 3 })).toEqual([3]);
  });
});

describe("hidden departments (operator 2026-12-03: hide Control room)", () => {
  const data = {
    day: "2026-12-03",
    plans: [
      { planCode: "P1", department: "Agriculture", status: "APPROVED", lines: [{ machine: "TR-01", workLocation: "Zone 4" }] },
      { planCode: "P2", department: "Control Room", status: "APPROVED", lines: [{ machine: "LV-09", workLocation: "Control room" }] },
    ],
    locations: [{ name: "Zone 4", fenceId: null }, { name: "Control room", fenceId: null }],
    unplacedMachines: ["LV-09", "TR-01"],
  };
  it("drops the department's plans, its own locations and machines", () => {
    const out = withoutHiddenDepartments(data);
    expect(out.plans.map((p) => p.planCode)).toEqual(["P1"]);
    expect(out.locations.map((l) => l.name)).toEqual(["Zone 4"]);
    expect(out.unplacedMachines).toEqual(["TR-01"]);
    expect(workPlanView(out, [], []).departments.map((d) => d.name)).toEqual(["Agriculture"]);
  });
  it("returns the same object when nothing is hidden", () => {
    const only = { ...data, plans: [data.plans[0]] };
    expect(withoutHiddenDepartments(only)).toBe(only);
    expect(withoutHiddenDepartments(null)).toBe(null);
  });
});
