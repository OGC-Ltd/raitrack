import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// "Show on the map" on a plan line (operator, 9 Dec 2026: "the second card
// shows text in gibberish"). The button selected the line's register id, which
// the map does not key units by, so the unit card opened with the cuid as its
// title. It is offered only for a unit the map carries (lib/planSubmissions mapUnitOf).
const live = [{ id: "CM 01", vehicleId: "cms21yy2p0054agv7wiynn31m", name: "XNMUFINDI: OPTIM - CM 01" }];
vi.mock("../../context/AppContext", () => ({
  useAppActions: () => ({ setSelectedVehicleId: () => {}, setDesktopActiveTab: () => {}, setPendingFocusId: () => {} }),
}));
vi.mock("../../context/FleetLiveContext", () => ({ useFleetLiveShared: () => ({ vehicles: live }) }));

const { default: PlanLinePanel } = await import("./PlanLinePanel");

const row = (vehicleId) => ({
  machine: "CM-01", machineName: "Concrete Mixer", day: "2026-12-10", shift: "06:00–14:00",
  status: "DRAFT", line: { vehicleId, plate: null }, plan: { code: "WP-261210-CIV" },
});
const draw = (vehicleId) => renderToStaticMarkup(
  <PlanLinePanel row={row(vehicleId)} lines={[]} onPick={() => {}} onClose={() => {}} />,
);

describe("a plan line's Show on the map", () => {
  it("is offered for a unit the map carries", () => {
    expect(draw("cms21yy2p0054agv7wiynn31m")).toContain("Show on the map");
  });

  it("is not offered for a unit the map does not carry, nor one with no tracker of ours", () => {
    expect(draw("cmzzz")).not.toContain("Show on the map");
    expect(draw(null)).not.toContain("Show on the map");
  });

  it("never prints the register id", () => {
    expect(draw("cms21yy2p0054agv7wiynn31m")).not.toContain("cms21yy2p0054agv7wiynn31m");
  });
});
