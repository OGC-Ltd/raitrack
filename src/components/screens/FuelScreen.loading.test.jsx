import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// The Fuel page while its first read is out (operator, 9 Dec 2026: "we don't
// need that type of loading, we need the single loader spinning"). One turning
// ring, the Staffs and Work Plan pages' StaffSpinner, in place of a "Loading…"
// in each card and an empty table saying no machines match.
let read = { data: null, loading: true, error: null, retry: () => {} };
// FactorySuite's read is the one under test; the probe, tank, meter and shift
// reads stand apart and come back empty.
vi.mock("../../hooks/useApiData", () => ({
  useApiData: (_fn, _deps, opts) => (opts?.cacheKey?.startsWith("ft-factory-fuel:") ? read : { data: null, loading: false, error: null }),
}));
vi.mock("../../hooks/useMediaQuery", () => ({ useMediaQuery: () => false, default: () => false }));
vi.mock("../../context/AppContext", () => ({
  useAppSelector: (pick) => pick({ activeCompanyId: "c1" }),
  useCompanies: () => ({ activeCompany: { name: "Mufindi" } }),
}));
vi.mock("../../context/FleetLiveContext", () => ({ useFleetLiveShared: () => ({ vehicles: [] }) }));

const { default: FuelScreen } = await import("./FuelScreen");
const draw = () => renderToStaticMarkup(<FuelScreen />);
const RING = "Reading the Machines";

describe("the Fuel page loading", () => {
  beforeEach(() => { read = { data: null, loading: true, error: null, retry: () => {} }; });

  it("shows one spinner on the first read, and no loading words or empty table", () => {
    const html = draw();
    expect(html.split(RING)).toHaveLength(2);
    expect(html).not.toContain("Loading");
    expect(html).not.toContain("No machines match");
    expect(html).not.toContain("Fuel requested vs issued");
  });

  it("keeps the period picker above the spinner", () => {
    expect(draw()).toContain("7 days");
  });

  it("drops the spinner once the plans are read", () => {
    read = { data: { factory: { name: "Mufindi" }, from: "2026-12-09", to: "2026-12-09", lines: [], issues: [], machines: [] }, loading: false, error: null, retry: () => {} };
    expect(draw()).not.toContain(RING);
  });

  it("keeps the figures, not the spinner, while a later read is out", () => {
    read = { data: { factory: { name: "Mufindi" }, from: "2026-12-09", to: "2026-12-09", lines: [], issues: [], machines: [] }, loading: true, error: null, retry: () => {} };
    const html = draw();
    expect(html).not.toContain(RING);
    expect(html).toContain("Fuel requested vs issued");
  });
});
