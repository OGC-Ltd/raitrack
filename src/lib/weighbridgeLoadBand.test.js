import { describe, it, expect } from "vitest";
import {
  loadBand, loadBandClass, bandLegend, BAND_TEXT,
  OWNER_FILTERS, isCompanyUnit, filterByOwner,
} from "./weighbridgeLoadBand";

const own = (netWeightKg) => ({ vehicleId: "veh-1", netWeightKg });

describe("loadBand", () => {
  it("colours nothing at all for a unit that is not ours", () => {
    expect(loadBand({ vehicleId: null, netWeightKg: 1_000 })).toBe(null);
    expect(loadBand({ netWeightKg: 1_000 })).toBe(null);
  });

  it("reds a company load under four tonnes", () => {
    expect(loadBand(own(3_999))).toBe("low");
    expect(loadBand(own(1_600))).toBe("low");
  });

  it("puts four tonnes exactly in the middle band, not the red one", () => {
    expect(loadBand(own(4_000))).toBe("mid");
  });

  it("holds the middle band up to but not including five tonnes", () => {
    expect(loadBand(own(4_999))).toBe("mid");
  });

  it("greens five tonnes exactly and everything over", () => {
    expect(loadBand(own(5_000))).toBe("good");
    expect(loadBand(own(28_500))).toBe("good");
  });

  it("leaves an OPEN ticket uncoloured rather than calling it a light load", () => {
    // Tare taken, gross not yet: net is null, and that is ignorance, not a
    // short load.
    expect(loadBand(own(null))).toBe(null);
    expect(loadBand(own(undefined))).toBe(null);
  });

  it("leaves a zero or negative net uncoloured — that is a scale fault", () => {
    // Seen live on 10 Dec: 0 kg net against a 12,940 kg gross, because the
    // tare stamp is missing. Not the driver's doing.
    expect(loadBand(own(0))).toBe(null);
    expect(loadBand(own(-200))).toBe(null);
  });

  it("ignores a net that is not a number", () => {
    expect(loadBand(own(NaN))).toBe(null);
    expect(loadBand(own("4500"))).toBe(null);
  });

  it("survives a missing row", () => {
    expect(loadBand(null)).toBe(null);
    expect(loadBand(undefined)).toBe(null);
  });
});

describe("loadBandClass", () => {
  it("gives a class only where there is a band", () => {
    expect(loadBandClass(own(3_000))).toBe(" wb-load--low");
    expect(loadBandClass(own(4_500))).toBe(" wb-load--mid");
    expect(loadBandClass(own(9_600))).toBe(" wb-load--good");
    expect(loadBandClass({ vehicleId: null, netWeightKg: 9_600 })).toBe("");
  });
});

describe("bandLegend", () => {
  it("names all three bands, in the order they climb", () => {
    expect(bandLegend().map(b => b.band)).toEqual(["low", "mid", "good"]);
    expect(bandLegend().map(b => b.text)).toEqual([
      BAND_TEXT.low, BAND_TEXT.mid, BAND_TEXT.good,
    ]);
  });

  it("states the thresholds in tonnes, the unit they were given in", () => {
    expect(BAND_TEXT.low).toBe("Under 4 t");
    expect(BAND_TEXT.mid).toBe("4 to under 5 t");
    expect(BAND_TEXT.good).toBe("5 t and over");
  });
});

describe("filterByOwner", () => {
  const rows = [
    { id: "a", vehicleId: "veh-1", netWeightKg: 9_600 },
    { id: "b", vehicleId: null,    netWeightKg: 28_500 },
    { id: "c", vehicleId: "veh-2", netWeightKg: 3_810 },
    { id: "d",                      netWeightKg: 1_600 },
  ];

  it("hands back the SAME array for 'all', so nothing downstream rebuilds", () => {
    expect(filterByOwner(rows, "all")).toBe(rows);
  });

  it("treats an unknown setting as 'all' rather than hiding everything", () => {
    expect(filterByOwner(rows, "nonsense")).toBe(rows);
    expect(filterByOwner(rows, undefined)).toBe(rows);
  });

  it("keeps only our own units", () => {
    expect(filterByOwner(rows, "company").map(r => r.id)).toEqual(["a", "c"]);
  });

  it("keeps only everybody else's — a missing vehicleId counts as theirs", () => {
    expect(filterByOwner(rows, "other").map(r => r.id)).toEqual(["b", "d"]);
  });

  it("splits the day with nothing lost and nothing counted twice", () => {
    const ours = filterByOwner(rows, "company");
    const theirs = filterByOwner(rows, "other");
    expect(ours.length + theirs.length).toBe(rows.length);
  });

  it("survives a missing list", () => {
    expect(filterByOwner(null, "company")).toEqual([]);
    expect(filterByOwner(undefined, "all")).toEqual([]);
  });
});

describe("OWNER_FILTERS", () => {
  it("offers all three, with 'all' leading", () => {
    expect(OWNER_FILTERS.map(o => o.value)).toEqual(["all", "company", "other"]);
    expect(OWNER_FILTERS.map(o => o.label)).toEqual([
      "All units", "Company units", "Non-company units",
    ]);
  });
});

describe("isCompanyUnit", () => {
  it("is the one test the bands and the filter share", () => {
    expect(isCompanyUnit({ vehicleId: "veh-1" })).toBe(true);
    expect(isCompanyUnit({ vehicleId: null })).toBe(false);
    expect(isCompanyUnit({})).toBe(false);
    expect(isCompanyUnit(null)).toBe(false);
  });
});
