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
    expect(mapFilterFor(true, f)).toEqual({ types: ['truck'], inTransitOnly: true });
  });

  it('takes the narrowing off the map when unticked', () => {
    expect(mapFilterFor(false, { types: ['truck'], inTransitOnly: true }))
      .toEqual({ types: [], inTransitOnly: false });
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
    expect(mapFilterFor(false, f)).toEqual({ types: [], inTransitOnly: false });
    expect(filterUnits(fleet, f).map((v) => v.id)).toEqual(['t1']);
  });
});
