import { describe, it, expect, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../services/api", () => ({ apiFetch: vi.fn(async () => ({ data: null })) }));
vi.mock("../../context/FleetLiveContext", () => ({
  useFleetLiveShared: () => ({ orgId: "o1", vehicles: [{ vehicleId: "v1", id: "KDA 123A" }] }),
}));
vi.mock("../body/UnitPicker", () => ({ default: () => h("div", null, "unit picker") }));
vi.mock("../layout/DateRangePicker", () => ({ default: () => h("div", null, "dates") }));
vi.mock("../shared/DownloadReportButton", () => ({ default: ({ label }) => h("button", null, label) }));
const state = vi.hoisted(() => ({ data: null }));
vi.mock("../../hooks/useApiData", () => ({ useApiData: () => ({ data: state.data, loading: false, error: null, retry: () => {} }) }));

import UnitDriverDaysView from "./UnitDriverDaysView";

const who = { one: "driver", many: "drivers", title: "Driver" };

describe("Drivers › By unit", () => {
  it("asks for a unit first", () => {
    state.data = null;
    expect(renderToStaticMarkup(h(UnitDriverDaysView, { who }))).toContain("Pick a unit to see who it was assigned to");
  });

  it("lists every day, newest first, an empty day included", () => {
    state.data = {
      plate: "KDA 123A", from: "2026-12-01", to: "2026-12-03", coveredDays: 2, workPlansOk: null,
      days: [
        { day: "2026-12-01", drivers: [{ userId: "u1", name: "Amina Otieno", source: "run", from: "2026-11-30T21:00:00.000Z", to: "2026-12-01T21:00:00.000Z" }] },
        { day: "2026-12-02", drivers: [] },
        { day: "2026-12-03", drivers: [{ userId: "u2", name: "BRIAN WEKESA", employeeId: "E77", source: "posting", open: true, from: "2026-12-02T21:00:00.000Z", to: "2026-12-03T09:00:00.000Z" }] },
      ],
    };
    const html = renderToStaticMarkup(h(UnitDriverDaysView, { who, initialUnit: "v1" }));
    expect(html).toContain("a driver on 2 of 3 days");
    expect(html).toContain("Amina Otieno (1 day)");
    expect(html).toContain("No driver recorded");
    expect(html).toContain("Brian Wekesa");
    expect(html).toContain("all day, still on it");
    expect(html.indexOf("Thu 3 Dec")).toBeLessThan(html.indexOf("Tue 1 Dec"));
  });
});
