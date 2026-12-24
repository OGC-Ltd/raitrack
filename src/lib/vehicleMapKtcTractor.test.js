/**
 * A KTC registration is a tractor, on every fleet (operator, 24 Dec 2026: Nzoia's
 * KTC units were drawn as trucks). Named by plate only and typed TRUCK or not at
 * all, nothing else marked them.
 */
import { describe, it, expect } from "vitest";
import { spriteKind, fleetType, fleetTypeLabel } from "./vehicleMap";

const unit = (name, plate, vehicleType = "TRUCK") => ({ id: plate, name, vehicleType });

describe("a KTC registration", () => {
  it("is a tractor on the map and in the type filter, on every fleet", () => {
    for (const v of [
      unit("WKS - Nzoia Sugar - KTCB 123A", "KTCB 123A"),
      unit("WKS - Nzoia Quarry - KTC 456B", "KTC 456B", "UNSPECIFIED"),
      unit("SUKARI - KTCC 774G", "KTCC 774G"),
      unit("WKS - Kabras - KTCA 905K", "KTCA 905K"),
    ]) {
      expect(spriteKind(v)).toBe("mtr");
      expect(fleetTypeLabel(fleetType(v))).toBe("Tractor");
    }
  });

  it("leaves other plates as they were", () => {
    expect(spriteKind(unit("WKS - Nzoia Sugar - KCB 123A", "KCB 123A"))).toBe("truck");
    expect(spriteKind(unit("WKS - Nzoia Sugar - KDZ 380M", "KDZ 380M", "SALOON"))).toBe("lmv");
    expect(spriteKind(unit("SUKARI - KTDA 123A", "KTDA 123A"))).toBe("truck");
  });
});
