/**
 * The light-vehicle type (SALOON) groups as a light vehicle (operator, 9 Dec 2026: "KDZ380M -
 * Light vehicle. KDJ159G - Light vehicle."). West Kenya, Kabras and Nzoia's light vehicles are
 * typed SALOON on the platform and named only by plate, so with no SALOON in the type table they
 * fell through to the generic truck, on the map and in the Fleets type filter.
 */
import { describe, it, expect } from "vitest";
import { spriteKind, fleetType, fleetTypeLabel } from "./vehicleMap";

const unit = (plate, vehicleType) => ({ id: plate, name: `WKS - Kabras - ${plate}`, vehicleType });

describe("a Saloon", () => {
  it("is a light vehicle on the map and in the type filter", () => {
    const v = unit("KDZ 380M", "SALOON");
    expect(spriteKind(v)).toBe("lmv");
    expect(fleetTypeLabel(fleetType(v))).toBe("Light Vehicle");
  });

  it("leaves an untyped unit beside it a truck", () => {
    expect(spriteKind(unit("KCB 123A", "UNSPECIFIED"))).toBe("truck");
  });
});
