import { describe, it, expect } from 'vitest';
import { addVisits, visitsOf, tripsOf } from './tankerTrips';

const H = 3_600_000;
const DEPOT = { lat: -4.04579, lng: 39.65165 };
const ROAD = { lat: -2.0, lng: 37.5 };
const MORL = { lat: -0.2906, lng: 36.0446 };
const placeOf = (p) => (p.lat === DEPOT.lat ? 'depot' : p.lat === MORL.lat ? 'morl' : null);
const ping = (h, at) => ({ t: h * H, ...at });

describe('tanker trips', () => {
  it('a visit runs from its first to its last reading, and carries over midnight', () => {
    const state = { visits: [], open: null };
    addVisits([ping(1, DEPOT), ping(2, DEPOT)], placeOf, state);
    addVisits([ping(3, DEPOT), ping(4, ROAD), ping(20, MORL)], placeOf, state);
    expect(visitsOf(state)).toEqual([{ place: 'depot', in: 1 * H, out: 3 * H }, { place: 'morl', in: 20 * H, out: 20 * H }]);
  });

  it('depot then MORL is a trip; its time is from leaving the depot to reaching MORL', () => {
    const visits = [{ place: 'depot', in: 0, out: 2 * H }, { place: 'morl', in: 22 * H, out: 30 * H }];
    expect(tripsOf(visits, 0, 100 * H)).toEqual([{ left: 2 * H, arrived: 22 * H, hours: 20 }]);
  });

  it('MORL with no depot before it, or two MORL visits, is one trip at most', () => {
    const visits = [
      { place: 'morl', in: 0, out: H },
      { place: 'depot', in: 10 * H, out: 12 * H }, { place: 'morl', in: 30 * H, out: 31 * H }, { place: 'morl', in: 40 * H, out: 41 * H },
      { place: 'depot', in: 60 * H, out: 61 * H }, { place: 'depot', in: 70 * H, out: 72 * H }, { place: 'morl', in: 90 * H, out: 91 * H },
    ];
    expect(tripsOf(visits, 0, 100 * H).map((t) => t.hours)).toEqual([18, 18]);
  });

  it('counts a trip in the month it reached MORL', () => {
    const visits = [{ place: 'depot', in: 0, out: 2 * H }, { place: 'morl', in: 22 * H, out: 23 * H }];
    expect(tripsOf(visits, 24 * H, 48 * H)).toEqual([]);
    expect(tripsOf(visits, 20 * H, 48 * H)).toHaveLength(1);
  });
});
