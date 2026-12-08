import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The sidebar AI card is the fleet's brief at all times (operator, 9 Dec 2026:
// "not llm request per each unit but rather ensure that a fleet summary is
// given and update every 30 minutes"). A pick on the map does not turn it to
// the unit, and it reads nothing per unit.
const asked = [];
vi.mock("../../hooks/useApiData", () => ({
  useApiData: (_fn, _deps, opts) => {
    asked.push(opts?.cacheKey ?? "no-key");
    return {
      data: { msg: "Twelve of the fleet's 40 units are on the road.", risk: "Low", source: "model", generatedAt: "2026-12-09T06:30:00Z" },
      loading: false, error: null, retry: () => {},
    };
  },
}));
vi.mock("../../api/vehicleBrief", () => {
  throw new Error("the fleet card must not read a unit's brief or insight");
});

const { default: FleetAIInsightCard } = await import("./FleetAIInsightCard");

describe("the sidebar AI card", () => {
  it("shows the fleet's brief, read once under the fleet's key", () => {
    asked.length = 0;
    const html = renderToStaticMarkup(<FleetAIInsightCard companyId="c1" />);
    expect(html).toContain("Fleet AI Insight");
    expect(html).toContain("Twelve of the fleet");
    expect(asked).toEqual(["ft-ai-insight:c1"]);
  });

  it("stays the fleet's brief when a unit is passed, as the sidebar once did", () => {
    asked.length = 0;
    const html = renderToStaticMarkup(<FleetAIInsightCard companyId="c1" unit={{ orgId: "o1", vehicleId: "v1", plate: "KDJ 159G" }} />);
    expect(html).toContain("Twelve of the fleet");
    expect(html).not.toContain("KDJ 159G");
    expect(asked).toEqual(["ft-ai-insight:c1"]);
  });
});
