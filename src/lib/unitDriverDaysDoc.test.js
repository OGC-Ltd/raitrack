import { describe, it, expect } from "vitest";
import { unitDaysDoc } from "./unitDriverDaysDoc";

const who = { one: "driver", many: "drivers", title: "Driver" };
const data = {
  plate: "KDR 427Q", from: "2026-12-01", to: "2026-12-02", workPlansOk: null,
  days: [
    { day: "2026-12-01", drivers: [
      { name: "JOHN LUBALE", source: "run", userId: "u1", employeeId: "TK-56", from: "2026-11-30T21:00:00Z", to: "2026-12-01T21:00:00Z" },
    ], signOuts: 2, signIns: 1, dispatches: 2 },
    { day: "2026-12-02", drivers: [], signOuts: 0, signIns: 1, dispatches: 0 },
  ],
};

describe("unitDaysDoc", () => {
  const doc = unitDaysDoc(data, { fleet: "Sukari", orgCode: "SUKARI", who, now: Date.parse("2026-12-22T10:00:00Z") });
  it("names the unit and the period", () => {
    expect(doc.title).toBe("DRIVERS BY UNIT");
    expect(doc.meta.find((m) => m.label === "Unit").value).toBe("KDR 427Q");
    expect(doc.filename).toBe("Drivers by unit KDR427Q 2026-12-01 to 2026-12-02");
  });
  it("totals the counts and lists every day, a day without a driver included", () => {
    const fig = Object.fromEntries(doc.blocks.find((b) => b.kind === "figures").items.map((i) => [i.label, i.value]));
    expect(fig["Days with a driver"]).toBe("1 of 2");
    expect(fig["Sign-outs"]).toBe("2");
    expect(fig["Sign-ins"]).toBe("2");
    expect(fig.Dispatches).toBe("2");
    const table = doc.blocks.filter((b) => b.kind === "table")[1];
    expect(table.head).toEqual(["Date", "Driver", "On the unit", "Source", "Sign-outs", "Sign-ins", "Dispatches"]);
    expect(table.rows.map((r) => r[1].text)).toEqual(["John Lubale #TK-56", "No driver recorded", ""]);
    expect(table.rows.at(-1).slice(4).map((c) => c.text)).toEqual(["2", "2", "2"]);
  });
  it("leaves the count columns out for an older server", () => {
    const old = unitDaysDoc({ ...data, days: data.days.map(({ day, drivers }) => ({ day, drivers })) }, { fleet: "F", orgCode: null, who });
    expect(old.blocks.filter((b) => b.kind === "table")[1].head).toHaveLength(4);
  });
});

describe("unitDaysDoc notes", () => {
  it("carries no advisory notes", () => {
    const doc = unitDaysDoc({ plate: "KDR 427Q", from: "2026-12-01", to: "2026-12-01", days: [{ day: "2026-12-01", drivers: [], signOuts: 0, signIns: 0, dispatches: 0 }] },
      { fleet: "F", orgCode: null, who: { one: "driver", many: "drivers", title: "Driver" } });
    expect(doc.blocks.filter((b) => b.kind === "note")).toEqual([]);
  });
});
