import { describe, expect, it } from "vitest";
import { viewOnly, WORKSHOP_LIVE_VERBS } from "./repairWorkflow";

const holds = (...perms) => (p) => perms.includes(p);

describe("viewOnly", () => {
  it("keeps read verbs and refuses every other one", () => {
    const can = viewOnly(holds("repair:read", "repair:book", "repair:assess"));
    expect(can("repair:read")).toBe(true);
    expect(can("repair:book")).toBe(false);
    expect(can("repair:assess")).toBe(false);
  });

  it("keeps the Workshop's live verbs for whoever holds them", () => {
    const tech = viewOnly(holds("repair:read", "repair:assess", "repair:claim"), WORKSHOP_LIVE_VERBS);
    expect(tech("repair:assess")).toBe(true);
    expect(tech(["repair:book", "repair:assess"])).toBe(true);
    expect(tech("repair:claim")).toBe(false);
    expect(tech("repair:book")).toBe(false);
    const driver = viewOnly(holds("repair:read"), WORKSHOP_LIVE_VERBS);
    expect(driver("repair:assess")).toBe(false);
  });
});
