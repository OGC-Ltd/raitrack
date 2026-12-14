/**
 * The Units window's own filter (operator, 11 Dec 2026).
 *
 * The machine-type chips and "In transit only" used to sit in the sidebar's
 * Fleets block, where they narrowed the MAP and nothing else — so the units
 * list beside them always showed the whole fleet, whatever the chips said.
 * The operator asked for them inside the Units window instead: "i want us to
 * remove it and put it under units, there we should be able to filter there,
 * and also a checkbox of filter on map as well so when we check it, the
 * filter is applied on the maps".
 *
 * ## Two audiences for one filter
 *
 * So the same filter now answers two questions, and the checkbox says which:
 *
 *   unticked  narrow the LIST only. The map keeps the whole fleet. This is
 *             the default, because the window is a list of units and reading
 *             it should not change what the map is about.
 *   ticked    narrow both. The window's filter becomes the map's filter —
 *             literally: the store fields the map already reads
 *             (`fleetTypes`, `inTransitOnly`), so the map's own funnel menu
 *             and this window cannot disagree about what is filtered.
 *
 * Keeping the predicates here, rather than inline in the window, is what lets
 * the two paths be proved identical: the list and the map narrow by the same
 * rule whichever way the checkbox is set.
 */

import { matchesTypeFilter, isInTransit } from './vehicleMap';
import { reportedSince, startOfDay } from './unitsReportedToday';

/**
 * The units a filter leaves visible.
 *
 * @param vehicles the fleet
 * @param types    machine kinds (lib/vehicleMap fleetType); empty = every kind
 * @param inTransitOnly  only units moving under power
 * @param reportedTodayOnly  only units whose tracker has sent a fix since
 *        local midnight (operator, 14 Dec 2026, from the Fleet size card's
 *        "174 units reported today": a way to see WHICH units those are).
 *        REPORTED, not moved, and not the same thing as the orange REPORTED
 *        badge on a row, which means a fuel probe was reported for repair.
 *
 * An empty filter returns the list unchanged — the absence of a narrowing is
 * never "hide everything", the same rule the ticked-units selection follows.
 */
export function filterUnits(vehicles, { types = [], inTransitOnly = false, reportedTodayOnly = false } = {}, now = Date.now()) {
  const list = vehicles ?? [];
  if (types.length === 0 && !inTransitOnly && !reportedTodayOnly) return list;
  // One midnight for the whole pass, so the list cannot split a fleet across
  // two days midway down it.
  const from = startOfDay(now);
  return list.filter(
    (v) => matchesTypeFilter(v, types)
      && (!inTransitOnly || isInTransit(v))
      && (!reportedTodayOnly || reportedSince(v, from)),
  );
}

/** Is anything actually narrowed? Decides whether "Clear" is offered. */
export function hasUnitsFilter({ types = [], inTransitOnly = false, reportedTodayOnly = false } = {}) {
  return types.length > 0 || Boolean(inTransitOnly) || Boolean(reportedTodayOnly);
}

/**
 * Ticking or unticking "Filter the map too".
 *
 * Ticking hands the window's current filter to the map. Unticking takes the
 * narrowing OFF the map and keeps it in the window — the operator asked to
 * stop filtering the map, not to stop filtering the list, and clearing both
 * would throw away a selection they are still reading.
 *
 * @returns what the MAP's filter should become.
 */
export function mapFilterFor(on, { types = [], inTransitOnly = false, reportedTodayOnly = false } = {}) {
  return on
    ? { types: [...types], inTransitOnly: Boolean(inTransitOnly), reportedTodayOnly: Boolean(reportedTodayOnly) }
    : { types: [], inTransitOnly: false, reportedTodayOnly: false };
}
