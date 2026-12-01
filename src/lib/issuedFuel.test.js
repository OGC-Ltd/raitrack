import { describe, it, expect } from 'vitest';
import { fuelWindow, issuedFuel } from './issuedFuel';

// FactorySuite's fuel feed as lib/factoryFuel reads it
const DATA = {
  from: '2026-11-29', to: '2026-12-01',
  machines: [
    { reference: 'MUFINDI - EX 10', category: 'Excavator', vehicleId: 'v-ex10' },
    { reference: 'MUFINDI: DG-12', category: 'Diesel Generators', vehicleId: 'v-dg12' },
  ],
  lines: [
    { machine: 'MUFINDI - EX 10', day: '2026-11-30', needLitres: 300, litresRequested: 300, planStatus: 'APPROVED' },
    { machine: 'MUFINDI: DG-12', day: '2026-12-01', needLitres: 900, litresRequested: 900, planStatus: 'APPROVED' },
  ],
  issues: [
    { machine: 'MUFINDI - EX 10', day: '2026-11-30', litres: 250 },
    { machine: 'MUFINDI: DG-12', day: '2026-12-01', litres: 800 },
    { machine: 'MUFINDI: DG-12', day: '2026-12-01', litres: 100 },
  ],
};

describe('fuel off the pump', () => {
  it('gives every day of the window, issued litres priced at the rate passed in', () => {
    const out = issuedFuel(DATA, { pricePerLitre: 2 });
    expect(out.byDay.map((d) => d.day)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01']);
    expect(out.byDay.map((d) => d.litres)).toEqual([0, 250, 900]);
    expect(out.byDay[2].cost).toBe(1800);
    expect(out.totals).toMatchObject({ litresFilled: 1150, fillings: 3, cost: 2300 });
  });

  it('says nothing drained: that is a probe reading and the pump has no view of it', () => {
    const out = issuedFuel(DATA, { pricePerLitre: 2 });
    expect(out.totals.litresLost).toBe(0);
    expect(out.totals.thefts).toBe(0);
    expect(out.byDay.every((d) => d.lost === 0 && d.theft === 0)).toBe(true);
  });

  it('honours the page filter by vehicle id, machine by machine', () => {
    const out = issuedFuel(DATA, { allow: new Set(['v-ex10']), pricePerLitre: 1 });
    expect(out.totals).toMatchObject({ litresFilled: 250, fillings: 1 });
    expect(out.byDay.map((d) => d.litres)).toEqual([0, 250, 0]);
  });

  it('leaves out a machine the platform has no unit for, rather than guessing', () => {
    const noId = { ...DATA, machines: [{ reference: 'MUFINDI - EX 10', vehicleId: null }] };
    const out = issuedFuel(noId, { allow: new Set(['v-ex10']), pricePerLitre: 1 });
    expect(out.totals.litresFilled).toBe(0);
  });

  it('has nothing to say without a feed', () => {
    expect(issuedFuel(null, {})).toBe(null);
    expect(issuedFuel({ lines: [] }, {})).toBe(null);
  });
});

describe('the window the feed is asked for', () => {
  it('is the trailing span ending today when the filter names no anchor', () => {
    expect(fuelWindow({ days: 3 }, '2026-12-01')).toEqual({ from: '2026-11-29', to: '2026-12-01' });
  });

  it('ends on the anchored day for a month already closed', () => {
    expect(fuelWindow({ days: 30, to: '2026-11-30T12:00:00+03:00' }, '2026-12-01'))
      .toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('is one day for a month picked on its first', () => {
    expect(fuelWindow({ days: 1 }, '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
  });
});
