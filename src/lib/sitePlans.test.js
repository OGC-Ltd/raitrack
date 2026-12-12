import { describe, it, expect } from "vitest";
import { setSitePlanOn, onlyFirstSitePlanOn } from "./sitePlans";

const plans = [{ id: "sukari" }, { id: "oyani" }, { id: "nyaondo" }];

describe("setSitePlanOn", () => {
  it("turning one on turns the others off", () => {
    const { next, changed } = setSitePlanOn(plans, { sukari: true, oyani: false, nyaondo: true }, "oyani", true);
    expect(next).toEqual({ sukari: false, oyani: true, nyaondo: false });
    expect(changed.map((p) => p.id)).toEqual(["sukari", "oyani", "nyaondo"]);
  });

  it("turning one off leaves the others as they were", () => {
    const { next, changed } = setSitePlanOn(plans, { sukari: true, oyani: false }, "sukari", false);
    expect(next).toEqual({ sukari: false, oyani: false, nyaondo: false });
    expect(changed.map((p) => p.id)).toEqual(["sukari"]);
  });

  it("reports nothing changed when the survey is already the only one on", () => {
    const { changed } = setSitePlanOn(plans, { oyani: true }, "oyani", true);
    expect(changed).toEqual([]);
  });

  it("keeps ids it does not know about (a guest that just left)", () => {
    const { next } = setSitePlanOn(plans, { raiply: true }, "sukari", true);
    expect(next.raiply).toBe(true);
  });
});

describe("onlyFirstSitePlanOn", () => {
  it("keeps the first in table order", () => {
    expect(onlyFirstSitePlanOn(plans, { nyaondo: true, oyani: true }))
      .toEqual({ oyani: true, nyaondo: false });
  });

  it("leaves a single on alone", () => {
    expect(onlyFirstSitePlanOn(plans, { nyaondo: true })).toEqual({ nyaondo: true });
  });
});
