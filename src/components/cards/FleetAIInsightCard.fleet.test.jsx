import { describe, it, expect, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The sidebar AI card is the fleet's brief at all times (operator, 9 Dec 2026:
// "not llm request per each unit but rather ensure that a fleet summary is
// given and update every 30 minutes"). A pick on the map does not turn it to
// the unit, and it reads nothing per unit.
//
// Since 11 Dec 2026 it also starts SHUT (operator: declutter the sidebar). The
// brief is still READ while shut — asking inside the server's 15-minute window
// is what keeps this organisation on the refresh list — so the cache key
// assertions below matter more than before, not less: a card that stopped
// asking would look identical on screen and go stale in the background.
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

/* The tests run in `node`, where there is no localStorage at all — so the
   card's own try/catch falls back to shut, which is the default we want to
   pin. Opening it needs the store stubbed. */
function withStoredOpen(value, fn) {
  const store = { "ft-fleet-summary-open": value };
  globalThis.localStorage = {
    getItem: (k) => store[k] ?? null,
    setItem: (k, v) => { store[k] = String(v); },
  };
  try { return fn(); } finally { delete globalThis.localStorage; }
}

afterEach(() => { delete globalThis.localStorage; });

describe("the sidebar AI card", () => {
  it("starts shut, showing its header and risk but not the brief", () => {
    asked.length = 0;
    const html = renderToStaticMarkup(<FleetAIInsightCard companyId="c1" />);
    expect(html).toContain("Fleet AI Insight");
    // The risk badge stays visible while shut: a High is the reason to open it.
    expect(html).toContain("Risk: Low");
    expect(html).not.toContain("Twelve of the fleet");
    // Shut, but still read — and still read ONCE, under the fleet's own key.
    expect(asked).toEqual(["ft-ai-insight:c1"]);
  });

  it("offers a control that says it will open the summary", () => {
    const html = renderToStaticMarkup(<FleetAIInsightCard companyId="c1" />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Show the fleet summary");
  });

  it("shows the fleet's brief once the operator has opened it", () => {
    asked.length = 0;
    const html = withStoredOpen("1", () =>
      renderToStaticMarkup(<FleetAIInsightCard companyId="c1" />));
    expect(html).toContain("Twelve of the fleet");
    expect(html).toContain('aria-expanded="true"');
    expect(asked).toEqual(["ft-ai-insight:c1"]);
  });

  it("stays the fleet's brief when a unit is passed, as the sidebar once did", () => {
    asked.length = 0;
    const html = withStoredOpen("1", () =>
      renderToStaticMarkup(<FleetAIInsightCard companyId="c1" unit={{ orgId: "o1", vehicleId: "v1", plate: "KDJ 159G" }} />));
    expect(html).toContain("Twelve of the fleet");
    expect(html).not.toContain("KDJ 159G");
    expect(asked).toEqual(["ft-ai-insight:c1"]);
  });
});
