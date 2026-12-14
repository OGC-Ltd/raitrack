import { describe, it, expect } from 'vitest';
import { filterUnits, hasUnitsFilter, mapFilterFor } from './unitsFilter';

/* isInTransit() wants `online` AND vehicleActivity() === 'transit', which
   reads `engine` and `speed` — the rounded values the UI prints, not the raw
   speedKmh. Fixtures that miss that read as parked and prove nothing. */
const truck = { id: 't1', vehicleType: 'TRUCK', online: true, engine: 'on', speed: 40 };
const parkedTruck = { id: 't2', vehicleType: 'TRUCK', online: true, engine: 'off', speed: 0 };
const tractor = { id: 'r1', vehicleType: 'TRACTOR', online: true, engine: 'off', speed: 0 };
const fleet = [truck, parkedTruck, tractor];

describe('the Units window filter', () => {
  it('shows the whole fleet when nothing is set', () => {
    expect(filterUnits(fleet, {})).toHaveLength(3);
    expect(filterUnits(fleet, { types: [], inTransitOnly: false })).toEqual(fleet);
  });

  it('is safe on a missing fleet', () => {
    expect(filterUnits(null, { inTransitOnly: true })).toEqual([]);
    expect(filterUnits(undefined, {})).toEqual([]);
  });

  it('narrows to the moving units', () => {
    const out = filterUnits(fleet, { inTransitOnly: true });
    expect(out.map((v) => v.id)).toEqual(['t1']);
  });

  it('says when something is narrowed, for the Clear control', () => {
    expect(hasUnitsFilter({})).toBe(false);
    expect(hasUnitsFilter({ types: ['truck'] })).toBe(true);
    expect(hasUnitsFilter({ inTransitOnly: true })).toBe(true);
  });

  /* The checkbox the operator asked for. */
  it('hands the window\'s filter to the map when ticked', () => {
    const f = { types: ['truck'], inTransitOnly: true };
    expect(mapFilterFor(true, f)).toEqual({ types: ['truck'], inTransitOnly: true, reportedTodayOnly: false });
  });

  it('takes the narrowing off the map when unticked', () => {
    expect(mapFilterFor(false, { types: ['truck'], inTransitOnly: true, reportedTodayOnly: true }))
      .toEqual({ types: [], inTransitOnly: false, reportedTodayOnly: false });
  });

  it('copies the types rather than handing the map the same array', () => {
    const f = { types: ['truck'], inTransitOnly: false };
    const sent = mapFilterFor(true, f);
    sent.types.push('tractor');
    // The window's own filter must not change because the map's did.
    expect(f.types).toEqual(['truck']);
  });

  it('leaves the list filtered after the map filter is taken off', () => {
    // Unticking returns the MAP's filter only; the window keeps its own, so
    // the rows in front of the operator do not change under them.
    const f = { types: [], inTransitOnly: true };
    expect(mapFilterFor(false, f)).toEqual({ types: [], inTransitOnly: false, reportedTodayOnly: false });
    expect(filterUnits(fleet, f).map((v) => v.id)).toEqual(['t1']);
  });
});

/* "Reported today" (operator, 14 Dec 2026). `now` is handed in so these do not
   depend on the hour the suite happens to run at. */
describe('the Reported today filter', () => {
  const now = new Date('2026-12-14T14:00:00').getTime();
  const midnight = new Date('2026-12-14T00:00:00').getTime();
  const reported = { id: 'a', vehicleType: 'TRUCK', online: false, capturedAtMs: midnight + 3_600_000 };
  const silent = { id: 'b', vehicleType: 'TRUCK', online: false, capturedAtMs: midnight - 3_600_000 };
  const never = { id: 'c', vehicleType: 'TRUCK', online: false };
  const parkedButReporting = { id: 'd', vehicleType: 'TRACTOR', online: true, engine: 'off', speed: 0, capturedAtMs: now - 60_000 };
  const all = [reported, silent, never, parkedButReporting];

  it('keeps only the units whose tracker sent a fix since midnight', () => {
    expect(filterUnits(all, { reportedTodayOnly: true }, now).map((v) => v.id)).toEqual(['a', 'd']);
  });

  it('counts a parked unit that is still reporting — reported, not moved', () => {
    expect(filterUnits([parkedButReporting], { reportedTodayOnly: true }, now)).toHaveLength(1);
    // and the same unit is NOT in transit, so the two filters are different questions
    expect(filterUnits([parkedButReporting], { inTransitOnly: true }, now)).toHaveLength(0);
  });

  it('drops a unit that has never reported at all', () => {
    expect(filterUnits([never], { reportedTodayOnly: true }, now)).toHaveLength(0);
  });

  it('judges a fix from just before midnight as yesterday', () => {
    const justBefore = { id: 'e', vehicleType: 'TRUCK', capturedAtMs: midnight - 1 };
    const justAfter = { id: 'f', vehicleType: 'TRUCK', capturedAtMs: midnight };
    expect(filterUnits([justBefore, justAfter], { reportedTodayOnly: true }, now).map((v) => v.id)).toEqual(['f']);
  });

  it('narrows together with the type chips, neither overriding the other', () => {
    expect(filterUnits(all, { types: ['truck'], reportedTodayOnly: true }, now).map((v) => v.id)).toEqual(['a']);
  });

  it('narrows together with In transit only', () => {
    const movingYesterday = { id: 'g', vehicleType: 'TRUCK', online: true, engine: 'on', speed: 40, capturedAtMs: midnight - 1 };
    const movingToday = { id: 'h', vehicleType: 'TRUCK', online: true, engine: 'on', speed: 40, capturedAtMs: now };
    expect(filterUnits([movingYesterday, movingToday], { inTransitOnly: true, reportedTodayOnly: true }, now).map((v) => v.id))
      .toEqual(['h']);
  });

  it('offers Clear once it is on', () => {
    expect(hasUnitsFilter({ reportedTodayOnly: true })).toBe(true);
    expect(hasUnitsFilter({ types: [], inTransitOnly: false, reportedTodayOnly: false })).toBe(false);
  });

  it('is handed to the map when "Filter the map too" is ticked, and taken off when it is not', () => {
    expect(mapFilterFor(true, { types: ['truck'], reportedTodayOnly: true }))
      .toEqual({ types: ['truck'], inTransitOnly: false, reportedTodayOnly: true });
    expect(mapFilterFor(false, { types: ['truck'], reportedTodayOnly: true }))
      .toEqual({ types: [], inTransitOnly: false, reportedTodayOnly: false });
  });
});
