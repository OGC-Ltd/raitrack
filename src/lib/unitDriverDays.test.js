import { describe, it, expect } from "vitest";
import { dayLabel, eatTime, heldLabel, nameOf, csvRows, driverTally } from "./unitDriverDays";

describe("unitDriverDays", () => {
  it("labels days and EAT times", () => {
    expect(dayLabel("2026-12-01")).toBe("Tue 1 Dec");
    expect(eatTime("2026-12-01T03:40:00.000Z")).toBe("06:40");
  });

  it("says when on the day the unit was held", () => {
    const day = "2026-12-01";
    expect(heldLabel({ source: "run", from: "2026-11-30T21:00:00.000Z", to: "2026-12-01T21:00:00.000Z" }, day)).toBe("all day");
    expect(heldLabel({ source: "run", from: "2026-12-01T03:40:00.000Z", to: "2026-12-01T15:10:00.000Z" }, day)).toBe("06:40–18:10");
    expect(heldLabel({ source: "run", from: "2026-11-30T21:00:00.000Z", to: "2026-12-01T06:00:00.000Z" }, day)).toBe("until 09:00");
    expect(heldLabel({ source: "posting", from: "2026-12-01T03:40:00.000Z", to: "2026-12-01T21:00:00.000Z" }, day)).toBe("from 06:40");
    expect(heldLabel({ source: "posting", open: true, from: "2026-11-30T21:00:00.000Z", to: "2026-12-01T09:00:00.000Z" }, day)).toBe("all day, still on it");
    expect(heldLabel({ source: "work-plan", shiftStart: "06:00", plannedHours: 8 }, day)).toBe("shift 06:00, 8 h planned");
  });

  it("title-cases a shouted name only", () => {
    expect(nameOf({ name: "EMMANUEL VICENT MTULO" })).toBe("Emmanuel Vicent Mtulo");
    expect(nameOf({ name: "Amina Otieno" })).toBe("Amina Otieno");
  });

  it("writes a CSV row for each driver and for an empty day, and tallies days per driver", () => {
    const days = [
      { day: "2026-12-01", drivers: [{ userId: "u1", name: "Amina", source: "run", from: "2026-11-30T21:00:00.000Z", to: "2026-12-01T21:00:00.000Z" }] },
      { day: "2026-12-02", drivers: [] },
      { day: "2026-12-03", drivers: [{ userId: "u1", name: "Amina", source: "run", from: "2026-12-02T21:00:00.000Z", to: "2026-12-03T05:00:00.000Z" },
                                     { userId: "u2", name: "Brian", source: "run", from: "2026-12-03T05:00:00.000Z", to: "2026-12-03T21:00:00.000Z" }] },
    ];
    expect(csvRows(days)).toEqual([
      ["2026-12-01", "Amina", "", "all day", "Dispatch run"],
      ["2026-12-02", "", "", "No driver recorded", ""],
      ["2026-12-03", "Amina", "", "until 08:00", "Dispatch run"],
      ["2026-12-03", "Brian", "", "from 08:00", "Dispatch run"],
    ]);
    expect(driverTally(days)).toEqual([{ name: "Amina", days: 2 }, { name: "Brian", days: 1 }]);
  });
});

import { periodSummary, tableRows, initialsOf, hasCounts } from "./unitDriverDays";

describe("periodSummary and tableRows", () => {
  const days = [
    { day: "2026-12-01", drivers: [{ userId: "u1", name: "Amina", source: "run", returnedAt: "2026-12-01T15:00:00.000Z" }] },
    { day: "2026-12-02", drivers: [] },
    { day: "2026-12-03", drivers: [{ userId: "u1", name: "Amina", source: "run" }, { userId: "u2", name: "BRIAN WEKESA", source: "posting", open: true }] },
  ];
  it("counts days, gaps, handovers, sources and sign-ins, and names today's holder", () => {
    const s = periodSummary(days);
    expect(s).toMatchObject({ total: 3, covered: 2, gaps: 1, handovers: 1, signIns: 1, sources: { run: 2, posting: 1, "work-plan": 0 }, lastDay: "2026-12-03" });
    expect(s.now.name).toBe("BRIAN WEKESA");
    expect(periodSummary([]).now).toBe(null);
  });
  it("lists rows newest day first, a row for an empty day, and initials", () => {
    expect(tableRows(days).map((r) => [r.day, r.driver?.name ?? null, r.first])).toEqual([
      ["2026-12-03", "Amina", true], ["2026-12-03", "BRIAN WEKESA", false], ["2026-12-02", null, true], ["2026-12-01", "Amina", true],
    ]);
    expect(initialsOf({ name: "BRIAN WEKESA" })).toBe("BW");
  });
});

describe("day counts", () => {
  const days = [
    { day: "2026-12-01", drivers: [{ name: "A", source: "run", from: "2026-11-30T21:00:00Z", to: "2026-12-01T09:00:00Z" }, { name: "B", source: "run", from: "2026-12-01T09:00:00Z", to: "2026-12-01T21:00:00Z" }], signOuts: 2, signIns: 1, dispatches: 2 },
    { day: "2026-12-02", drivers: [], signOuts: null, signIns: null, dispatches: 0 },
  ];
  it("knows whether the server sent them", () => {
    expect(hasCounts(days)).toBe(true);
    expect(hasCounts([{ day: "2026-12-01", drivers: [] }])).toBe(false);
  });
  it("puts them on the day's first row only, blank where the gate was not read", () => {
    const rows = csvRows(days);
    expect(rows[0].slice(5)).toEqual(["2", "1", "2"]);
    expect(rows[1].slice(5)).toEqual(["", "", ""]);
    expect(rows[2].slice(5)).toEqual(["", "", "0"]);
    expect(tableRows(days)[0].counts).toEqual({ signOuts: null, signIns: null, dispatches: 0 });
  });
  it("leaves the CSV as it was for an older server", () => {
    expect(csvRows([{ day: "2026-12-01", drivers: [] }])[0]).toHaveLength(5);
  });
});
