/**
 * The estate drawing's place names (Kasulu): the Live Map's labels on the drawing, and where the
 * Operations performance report's cover map puts a work location that has neither a geofence nor
 * a drawn area (Intake 1 and 3). Moved here from FleetMap, unchanged, so both read one list.
 */

// The drawing's area names — the ones a reader of the sheet navigates by, and
// the only labels on it that no geofence carries.
//
// From ESTATE BOUNDARIES.dwg itself since 2026-10-20 (its own UTM 36S
// coordinates), replacing the PDF-traced plan that was placed to about
// +/-1.5 km: ZONE 3 moved 2.5 km and ZONE 4 1.8 km against the old plates,
// which is that error. Each named zone sits at the centroid of its own outline
// in the drawing (the sheet's text is a callout on a block edge, which reads as
// labelling the next block); the intakes, which have no outline, at the
// drawing's text.
export const PLAN_LABELS = [
  { text: "ZONE 3", lat: -3.99006, lng: 30.40023, minZoom: 11, priority: 3 },
  { text: "ZONE 4", lat: -4.02411, lng: 30.41735, minZoom: 11, priority: 3 },
  { text: "COMMERCIAL AREA", lat: -4.02738, lng: 30.48222, minZoom: 11, priority: 3 },
  { text: "NURSERY B", lat: -4.02092, lng: 30.51427, minZoom: 11, priority: 3 },
  { text: "NURSERY A", lat: -4.03049, lng: 30.54103, minZoom: 12, priority: 2 },
  { text: "FACTORY SITE", lat: -4.03881, lng: 30.41352, minZoom: 13, priority: 2 },
  { text: "INTAKE 1", lat: -4.02183, lng: 30.54110, minZoom: 13, priority: 1 },
  { text: "INTAKE 2", lat: -4.00190, lng: 30.49923, minZoom: 13, priority: 1 },
  { text: "INTAKE 3", lat: -3.98890, lng: 30.45628, minZoom: 13, priority: 1 },
  // The hectare blocks' names, at the operations team's own pins in
  // tools/kasulu-ha-blocks.kml. Below the sheet's zone names in priority:
  // three of them sit a few hundred metres from NURSERY B, COMMERCIAL AREA and
  // ZONE 4, and on a clash the drawing's name wins.
  { text: "700 HA AREA",  lat: -4.02146, lng: 30.51215, minZoom: 12, priority: 2 },
  { text: "1600 HA AREA", lat: -4.03567, lng: 30.49495, minZoom: 12, priority: 2 },
  { text: "2500 HA AREA", lat: -4.04198, lng: 30.43366, minZoom: 12, priority: 2 },
  { text: "2000 HA AREA", lat: -4.06715, lng: 30.40170, minZoom: 12, priority: 2 },
  // The farm areas' pins from the same file. Lowest priority: AREA 3 and
  // AREA 4 sit inside the estate's own names and give way to them.
  { text: "AREA 1 - 210", lat: -3.94868, lng: 30.36570, minZoom: 10, priority: 1 },
  { text: "AREA 3 - 211", lat: -4.03087, lng: 30.39668, minZoom: 10, priority: 1 },
  { text: "AREA 4 - 215", lat: -4.02792, lng: 30.48737, minZoom: 10, priority: 1 },
  { text: "AREA 5 - 214", lat: -4.18161, lng: 30.40715, minZoom: 10, priority: 1 },
  { text: "AREA 6 - 212", lat: -4.00382, lng: 30.23650, minZoom: 10, priority: 1 },
  { text: "AREA 7 - 213", lat: -4.11188, lng: 30.17507, minZoom: 10, priority: 1 },
];
