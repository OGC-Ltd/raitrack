import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { loadActiveTrackers } from "./fleetReports";

// The real apiFetch, with fetch stubbed
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("the trackers with readings in a period", () => {
  it("asks for the period and answers a set of ids", async () => {
    fetchMock.mockResolvedValue(json({ data: { vehicleIds: ["v1", "v3"] } }));
    const ids = await loadActiveTrackers({ orgId: "org-1", from: Date.parse("2026-10-31T21:00:00Z"), to: Date.parse("2026-11-30T21:00:00Z") });
    expect([...ids]).toEqual(["v1", "v3"]);
    const u = new URL(fetchMock.mock.calls[0][0], "http://x");
    expect(u.pathname).toBe("/api/v1/organisations/org-1/telemetry/active-vehicles");
    expect(Object.fromEntries(u.searchParams)).toEqual({ from: "2026-10-31T21:00:00.000Z", to: "2026-11-30T21:00:00.000Z" });
  });

  it("answers null where the server cannot say, so every tracker is read", async () => {
    fetchMock.mockResolvedValue(json({ message: "Not found" }, 404));
    await expect(loadActiveTrackers({ orgId: "o", from: 0, to: 1 })).resolves.toBeNull();
    fetchMock.mockResolvedValue(json({ data: {} }));
    await expect(loadActiveTrackers({ orgId: "o", from: 0, to: 1 })).resolves.toBeNull();
  });
});
