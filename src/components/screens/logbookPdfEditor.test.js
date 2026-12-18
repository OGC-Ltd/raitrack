import { describe, expect, it } from "vitest";
import { changeCount, editsFrom, formFromDraft } from "./LogbookPdfEditor";

const draft = {
  cover: { title: "Vehicle tracking report", subject: "Highlights", driver: "", preparedBy: "Off-Grid Consulting Ltd." },
  findings: [1, 2, 3, 4].map((n) => ({ title: `Title ${n}`, text: `Text ${n}`, stat: `${n}%`, statLabel: "x" })),
  places: [{ id: 3, name: "Kabras Main Gate", hours: 12.5, kind: "work" }, { id: 7, name: "Shell Webuye", hours: 2, kind: "elsewhere" }],
};

describe("editsFrom", () => {
  it("sends nothing for the draft as it came", () => {
    expect(editsFrom(formFromDraft(draft), draft)).toBeNull();
    expect(editsFrom(null, draft)).toBeNull();
  });

  it("sends only what changed, findings by position, places by id", () => {
    const f = formFromDraft(draft);
    f.cover.subject = "  Night runs ";
    f.cover.driver = "Jane Wanjiku";
    f.findings[1].text = "Long days on the Webuye road.";
    f.places[7] = "Fuel stop";
    f.notes = "Checked against the gate book.";
    expect(editsFrom(f, draft)).toEqual({
      subject: "Night runs", driver: "Jane Wanjiku",
      findings: [null, { text: "Long days on the Webuye road." }],
      places: { 7: "Fuel stop" },
      notes: "Checked against the gate book.",
    });
  });

  it("prints an emptied field as computed rather than blank", () => {
    const f = formFromDraft(draft);
    f.cover.title = "   ";
    f.findings[0].title = "";
    f.places[3] = "";
    expect(editsFrom(f, draft)).toBeNull();
  });
});

describe("changeCount", () => {
  it("counts each field changed", () => {
    expect(changeCount(null)).toBe(0);
    expect(changeCount({ subject: "a", findings: [null, { title: "b", text: "c" }], places: { 3: "d" }, notes: "e" })).toBe(5);
  });
});
