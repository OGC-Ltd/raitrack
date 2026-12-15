import { describe, it, expect, vi } from "vitest";
import { requestSiteCams, hasSiteCam, bridgeCamFeature } from "./siteCameraPairings";

const answer = { cameras: [{ featureName: "Main Gate" }, { featureName: "" }] };

describe("requestSiteCams", () => {
  it("keeps the answer", async () => {
    const store = {};
    await requestSiteCams(store, "o:sukari", async () => answer);
    expect(hasSiteCam(store, "o:sukari", "Main Gate")).toBe(true);
    expect(hasSiteCam(store, "o:sukari", "Fuel Station")).toBe(false);
  });

  it("asks once per key, even while the first ask is in flight", async () => {
    const store = {};
    const fetch = vi.fn(async () => answer);
    const first = requestSiteCams(store, "o:sukari", fetch);
    expect(requestSiteCams(store, "o:sukari", fetch)).toBeNull();
    await first;
    expect(requestSiteCams(store, "o:sukari", fetch)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the answer when the caller re-runs before it lands (the main gate bug)", async () => {
    const store = {};
    let resolve;
    const pending = requestSiteCams(store, "o:sukari", () => new Promise((r) => { resolve = r; }));
    // The effect re-runs here (a plan switched on, preferences read in): it
    // finds the key claimed and asks nothing.
    expect(requestSiteCams(store, "o:sukari", async () => ({ cameras: [] }))).toBeNull();
    resolve(answer);
    await pending;
    expect(hasSiteCam(store, "o:sukari", "Main Gate")).toBe(true);
  });

  it("drops an answer whose claim was forgotten", async () => {
    const store = {};
    let resolve;
    const pending = requestSiteCams(store, "o:sukari", () => new Promise((r) => { resolve = r; }));
    delete store["o:sukari"];
    resolve(answer);
    await pending;
    expect(store["o:sukari"]).toBeUndefined();
  });

  it("a failed ask leaves no camera on any pin", async () => {
    const store = {};
    await requestSiteCams(store, "o:sukari", async () => { throw new Error("502"); });
    expect(hasSiteCam(store, "o:sukari", "Main Gate")).toBe(false);
  });
});

describe("bridgeCamFeature", () => {
  it("names a scale by its global bridge number", () => {
    expect(bridgeCamFeature({ bridgeNo: 1, centerName: "FACTORY" })).toBe("Weighbridge 1");
    expect(bridgeCamFeature({ bridgeNo: 8 })).toBe("Weighbridge 8");
  });
  it("names an unnumbered scale by its label", () => {
    expect(bridgeCamFeature({ bridgeNo: null, label: "West scale" })).toBe("West scale");
    expect(bridgeCamFeature({ bridgeNo: 2, label: "Bridge 2" })).toBe("Weighbridge 2");
  });
  it("has nothing for a scale with neither", () => {
    expect(bridgeCamFeature({ bridgeNo: null })).toBeNull();
    expect(bridgeCamFeature(null)).toBeNull();
  });
});
