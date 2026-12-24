import { describe, it, expect } from "vitest";
import { assigneeMayVerify, doneInFactorySuite } from "./repairWorkflow.js";

const done = (over = {}) => ({
  stage: "completed", completedById: null, assignedToId: "qa", assignmentStatus: "accepted",
  stageHistory: [
    { stage: "awaiting_assessment", byName: "QA" },
    { stage: "completed", byName: "FactorySuite" },
  ],
  ...over,
});

describe("doneInFactorySuite", () => {
  it("completed by FactorySuite, nobody here", () => {
    expect(doneInFactorySuite(done())).toBe(true);
    expect(assigneeMayVerify(done(), "qa")).toBe(true);
  });

  it("acknowledgements after FactorySuite completed it are notes, not the move (MUFINDI - FT 13, SR-2026-0003)", () => {
    const stageHistory = [
      { stage: "awaiting_assessment", byName: "FactorySuite" },
      { stage: "completed", byName: "FactorySuite" },
      { stage: "completed", byName: "Offgrid" },
      { byName: "Offgrid" },
      { stage: "completed", byName: "Offgrid" },
    ];
    expect(doneInFactorySuite(done({ stageHistory }))).toBe(true);
    expect(assigneeMayVerify(done({ stageHistory }), "qa")).toBe(true);
    expect(assigneeMayVerify(done({ stageHistory }), "someone-else")).toBe(false);
  });

  it("not when completed here, after a send-back, or not completed", () => {
    expect(doneInFactorySuite(done({ completedById: "tech" }))).toBe(false);
    expect(doneInFactorySuite(done({ stageHistory: [
      { stage: "completed", byName: "FactorySuite" }, { stage: "fixing", byName: "Room" },
      { stage: "completed", byName: "QA" }, { stage: "completed", byName: "Offgrid" },
    ] }))).toBe(false);
    expect(doneInFactorySuite(done({ stage: "fixing" }))).toBe(false);
    expect(doneInFactorySuite(done({ stageHistory: null }))).toBe(false);
  });
});
