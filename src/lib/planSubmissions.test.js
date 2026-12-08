import { describe, it, expect } from "vitest";
import { cellDetail, cellTitle, wallClock, weekday, isWeekend, cellIndex, planStats, unitRows, filterUnitRows, planStatus, dailySent, daysBetween, shortDay, withoutHiddenBoard, mapUnitOf } from "./planSubmissions";

describe("plan submissions words", () => {
  it("reads FactorySuite's wall clock as text", () => {
    expect(wallClock("2026-11-19T15:44:00.624", "2026-11-19")).toBe("15:44");
    expect(wallClock("2026-11-18T20:04:47.2", "2026-11-19")).toBe("18 Nov 20:04");
    expect(wallClock(null, "2026-11-19")).toBeNull();
  });
  it("weekdays do not move with the browser's zone", () => {
    expect(weekday("2026-11-21")).toBe("Sa");
    expect(isWeekend("2026-11-22")).toBe(true);
    expect(isWeekend("2026-11-20")).toBe(false);
  });
  it("says when a plan was sent, by the day before's clock", () => {
    const cell = { day: "2026-11-20", state: "approved_late", submittedAt: "2026-11-19T21:19:52", plans: [] };
    expect(cellDetail(cell)).toBe("Approved, late, sent 21:19");
    expect(cellDetail({ day: "2026-11-20", state: "draft", submittedAt: null, plans: [{}, {}] })).toBe("2 drafts, not sent");
    expect(cellDetail({ day: "2026-11-21", state: "none", submittedAt: null, plans: [] })).toBe("Not started");
  });
  it("lists each plan in the hover", () => {
    const cell = { day: "2026-11-20", state: "approved", submittedAt: "2026-11-19T15:44:00", plans: [
      { planCode: "WP-261120-CIV", status: "APPROVED", submittedAt: "2026-11-19T15:44:00", submittedBy: "Asha", reviewedAt: "2026-11-19T16:12:54", reviewedBy: null, note: null },
    ] };
    expect(cellTitle(cell, "CIVIL")).toBe("CIVIL, Friday 20 Nov: Approved\nWP-261120-CIV, approved, sent 15:44 by Asha, approved 16:12");
  });
  it("names a plan nobody decided before its day, which the board counts as sent", () => {
    const cell = { day: "2026-11-13", state: "sent", submittedAt: "2026-11-12T14:33:28", plans: [
      { planCode: "WP-261113-AGR", status: "MISSED", submittedAt: "2026-11-12T14:33:28", submittedBy: "Hashim", reviewedAt: null, reviewedBy: null, note: "Missed: its day passed before a decision" },
    ] };
    expect(cellTitle(cell, "AGRICULTURE")).toBe('AGRICULTURE, Friday 13 Nov: Sent\nWP-261113-AGR, not decided before its day, sent 14:33 by Hashim, "Missed: its day passed before a decision"');
  });
  it("indexes cells by department and day", () => {
    const idx = cellIndex({ cells: [{ department: "ROADS", day: "2026-11-20", state: "sent" }] });
    expect(idx.get("ROADS").get("2026-11-20").state).toBe("sent");
  });
});

describe("the day's plans, unit by unit", () => {
  const plans = [
    { id: "a", planCode: "WP-1-CIV", department: "CIVIL", status: "APPROVED", lines: [{ id: 1, machine: "EX-20", operator: "WILLIAM CORNEL KAFIPA", shiftNo: 1 }, { id: 2, machine: "EX-20", shiftNo: 2 }] },
    { id: "b", planCode: "WP-1-ROA", department: "ROADS", status: "DRAFT", lines: [{ id: 3, machine: "GR-04", operator: "george heneriko" }] },
    { id: "c", planCode: "WP-1-IRR", department: "IRRIGATION", status: "SUBMITTED", lines: [{ id: 4, machine: "EX-16" }] },
    { id: "d", planCode: "WP-2-IRR", department: "IRRIGATION", status: "REJECTED", lines: [{ id: 5, machine: "EX-08" }] },
    { id: "e", planCode: "WP-3-IRR", department: "IRRIGATION", status: "CANCELLED", lines: [{ id: 6, machine: "EX-09" }] },
  ];
  it("counts the four figures", () => {
    expect(planStats(plans)).toEqual({ approved: 1, waiting: 1, changes: 1, drafts: 1, cancelled: 1, machines: 1, lines: 2, hours: 0, departments: 3, plans: 5 });
  });
  it("lists every line, by department then status", () => {
    const rows = unitRows(plans, { name: (s) => s.toUpperCase() });
    expect(rows.map((r) => `${r.department} ${r.machine} ${r.status}`)).toEqual([
      "CIVIL EX-20 APPROVED", "CIVIL EX-20 APPROVED", "IRRIGATION EX-16 SUBMITTED", "IRRIGATION EX-08 REJECTED", "IRRIGATION EX-09 CANCELLED", "ROADS GR-04 DRAFT",
    ]);
    expect(rows.at(-1).operators).toEqual(["GEORGE HENERIKO"]);
  });
  it("filters by department, status and words", () => {
    const rows = unitRows(plans);
    expect(filterUnitRows(rows, { departments: ["IRRIGATION"] })).toHaveLength(3);
    expect(filterUnitRows(rows, { statuses: ["DRAFT", "CANCELLED"] }).map((r) => r.machine)).toEqual(["EX-09", "GR-04"]);
    expect(filterUnitRows(rows, { q: "heneriko" }).map((r) => r.machine)).toEqual(["GR-04"]);
  });
  it("names a status it does not know as it comes", () => {
    expect(planStatus("cancelled").label).toBe("Cancelled");
    expect(planStatus("ON_HOLD").label).toBe("On hold");
  });
});

describe("the strip's daily series", () => {
  it("counts departments sent and sent on time a day", () => {
    const board = { days: ["2026-11-19", "2026-11-20"], departments: ["CIVIL", "ROADS"], sent: { "2026-11-19": 1, "2026-11-20": 2 },
      cells: [{ department: "CIVIL", day: "2026-11-19", state: "approved_late" }, { department: "CIVIL", day: "2026-11-20", state: "approved" }, { department: "ROADS", day: "2026-11-20", state: "sent" }] };
    expect(dailySent(board)).toEqual([{ day: "2026-11-19", sent: 1, onTime: 0 }, { day: "2026-11-20", sent: 2, onTime: 2 }]);
  });
});

describe("units table date range", () => {
  it("lists every day in the range, both ends included", () => {
    expect(daysBetween("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
  });
  it("takes a backwards range the right way round", () => {
    expect(daysBetween("2026-11-21", "2026-11-20")).toEqual(["2026-11-20", "2026-11-21"]);
  });
  it("stops at the cap and refuses a half-typed day", () => {
    expect(daysBetween("2026-01-01", "2026-12-31")).toHaveLength(31);
    expect(daysBetween("2026-11-2", "2026-11-21")).toEqual([]);
  });
  it("names a row's day short", () => {
    expect(shortDay("2026-11-21")).toBe("Sa 21 Nov");
  });
});

describe("withoutHiddenBoard (operator 2026-12-03: hide Control room)", () => {
  const board = {
    days: ["2026-12-02", "2026-12-03"],
    departments: ["Agriculture", "CONTROL ROOM"],
    cells: [
      { department: "Agriculture", day: "2026-12-02", state: "approved" },
      { department: "CONTROL ROOM", day: "2026-12-02", state: "sent_late" },
      { department: "CONTROL ROOM", day: "2026-12-03", state: "none" },
    ],
    onTime: { Agriculture: 1, "CONTROL ROOM": 0 },
    sent: { "2026-12-02": 2, "2026-12-03": 0 },
  };
  it("drops the department's row, cells and sent count", () => {
    const out = withoutHiddenBoard(board);
    expect(out.departments).toEqual(["Agriculture"]);
    expect(out.cells.every((c) => c.department === "Agriculture")).toBe(true);
    expect(out.onTime).toEqual({ Agriculture: 1 });
    expect(out.sent).toEqual({ "2026-12-02": 1, "2026-12-03": 0 });
  });
  it("returns the same board when nothing is hidden", () => {
    const only = { ...board, departments: ["Agriculture"] };
    expect(withoutHiddenBoard(only)).toBe(only);
    expect(withoutHiddenBoard(null)).toBe(null);
  });
});

describe("a plan line's unit on the map", () => {
  const live = [
    { id: "KDP 365T", vehicleId: "cm9aaa", name: "XNMUFINDI: OPTIM - TR 01" },
    { id: "CM 01", vehicleId: "cms21yy2p0054agv7wiynn31m", name: "XNMUFINDI: OPTIM - CM 01" },
  ];
  it("finds the unit by the line's register id and hands back the map's plate key", () => {
    expect(mapUnitOf({ vehicleId: "cms21yy2p0054agv7wiynn31m" }, live)?.id).toBe("CM 01");
  });
  it("does not take the register id for a plate", () => {
    expect(mapUnitOf({ vehicleId: "CM 01" }, live)).toBeNull();
  });
  it("has nothing for a line with no unit of ours, or a unit this login's map does not carry", () => {
    expect(mapUnitOf({ vehicleId: null }, live)).toBeNull();
    expect(mapUnitOf({}, live)).toBeNull();
    expect(mapUnitOf({ vehicleId: "cmzzz" }, live)).toBeNull();
    expect(mapUnitOf({ vehicleId: "cm9aaa" })).toBeNull();
  });
});
