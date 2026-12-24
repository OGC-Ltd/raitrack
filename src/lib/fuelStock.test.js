import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { byDay, cards, closedReasons, daysOf, dipPoints, filterRows, hasFuelStock, isEmpty, lists, sortRows, tanksIn, when, word } from './fuelStock';
import { FuelStockBody } from '../components/screens/FuelStockView';

// The shape GET /fuel/stock gave for Mufindi on 24 Dec 2026, a few rows of it
const D = {
  from: '2026-12-22', to: '2026-12-24',
  tanks: [
    { tank: 'Log 1 Filling Station Tank 1', kind: 'TANK', capacityLitres: 40000, litres: 30000, percent: 75, low: false, lastDipAt: '2026-12-24T14:39' },
    { tank: 'DB - 01', kind: 'BOWSER', capacityLitres: 10000, litres: 24, percent: 0.2, low: true, lastDipAt: '2026-12-17T09:38:00' },
  ],
  days: [{ tank: 'DB - 01', kind: 'BOWSER', fuelType: 'DIESEL', openingDip: null, transfersIn: 390, closingDip: 24, variance: null, flagged: false }],
  dips: [
    { tank: 'Log 1 Filling Station Tank 1', readAt: '2026-12-24T14:39', litres: 30000 },
    { tank: 'Log 1 Filling Station Tank 1', readAt: '2026-12-22T08:00', litres: 34000 },
    { tank: 'DB - 01', readAt: 'bad', litres: 24 },
  ],
  deliveries: [
    { tank: 'Log 1 Filling Station Tank 1', dropDate: '2026-12-22', supplier: 'MELAKA', litresOnNote: 35000, litresReceived: 34950, flagged: false },
    { tank: 'Log 1 Filling Station Tank 1', dropDate: '2026-12-24', supplier: 'MELAKA', litresOnNote: 20000, litresReceived: 19000, flagged: true, flagNotes: 'Short by 1000 L' },
  ],
  transfers: [
    { fromTank: 'DB - 02', toTank: 'Fuel Drums', litres: 99, transferredAt: '2026-12-24T13:08', status: 'PENDING' },
    { fromTank: 'Log 1 Filling Station Tank 1', toTank: 'DB - 01', litres: 390, transferredAt: '2026-12-23T10:00', status: 'VERIFIED' },
  ],
  differences: [
    { tank: 'DB - 02', kind: 'METER_DIPS', dipAt: '2026-12-24T13:22', variance: 176, status: 'OPEN' },
    { tank: 'DB - 01', kind: 'DIP', dipAt: '2026-12-23T09:00', variance: -20, status: 'CLOSED', reason: 'Meter error' },
    { tank: 'DB - 01', kind: 'DIP', dipAt: '2026-12-23T10:00', variance: -5, status: 'CLOSED', reason: 'Meter error' },
    { tank: 'DB - 01', kind: 'DIP', dipAt: '2026-12-22T10:00', variance: 3, status: 'CLOSED', reason: null },
  ],
};

describe('Fuel Stock figures', () => {
  it('is Mufindi’s (KASULU) only', () => {
    expect(hasFuelStock('KASULU')).toBe(true);
    expect(hasFuelStock('kasulu')).toBe(true);
    expect(hasFuelStock('SUKARI')).toBe(false);
    expect(hasFuelStock(null)).toBe(false);
  });

  it('adds up FactorySuite’s rows for the cards, and estimates nothing', () => {
    const c = cards(D);
    expect(c).toMatchObject({
      onHand: 30024, capacity: 50000, inTanks: 30000, inBowsers: 24, lastDip: '2026-12-24T14:39',
      received: 53950, deliveries: 2, flagged: 1, moved: 489, transfers: 2, pending: 1, differences: 4, open: 1, closed: 3,
    });
    expect(c.receivedByDay).toEqual([34950, 0, 19000]);
    expect(c.differencesByDay).toEqual([1, 2, 1]);
  });

  it('counts closed differences by reason, the missing reason named', () => {
    expect(closedReasons(D.differences)).toEqual([{ label: 'Meter error', count: 2 }, { label: 'No reason given', count: 1 }]);
  });

  it('reads the days, dips and words as FactorySuite writes them', () => {
    expect(daysOf('2026-12-30', '2027-01-01')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(byDay(['2026-12-23'], D.transfers, (r) => r.transferredAt, (r) => r.litres)).toEqual([390]);
    expect(dipPoints(D.dips, 'Log 1 Filling Station Tank 1').map((p) => p.litres)).toEqual([34000, 30000]);
    expect(dipPoints(D.dips, 'DB - 01')).toEqual([]);
    expect(when('2026-12-24T13:08')).toBe('24 Dec 13:08');
    expect(when('2026-12-24')).toBe('24 Dec');
    expect(word('diff', 'METER_DIPS')).toBe('Meter vs dip');
    expect(word('status', 'SOMETHING_NEW')).toBe('Something new');
  });

  it('filters by tank (either end of a transfer) and status, and sorts blanks last', () => {
    expect(tanksIn(D.transfers)).toEqual(['DB - 01', 'DB - 02', 'Fuel Drums', 'Log 1 Filling Station Tank 1']);
    expect(filterRows(D.transfers, 'DB - 01', '')).toHaveLength(1);
    expect(filterRows(D.transfers, '', 'PENDING')).toHaveLength(1);
    const rows = [{ v: 2 }, { v: null }, { v: 1 }];
    expect(sortRows(rows, (r) => r.v, 1).map((r) => r.v)).toEqual([1, 2, null]);
    expect(sortRows(rows, (r) => r.v, -1).map((r) => r.v)).toEqual([2, 1, null]);
  });

  it('knows a read with no rows, and a read missing a list', () => {
    expect(isEmpty({ ...lists({}), from: 'a', to: 'b' })).toBe(true);
    expect(isEmpty(D)).toBe(false);
    expect(lists({ tanks: null }).tanks).toEqual([]);
  });
});

describe('Fuel Stock page', () => {
  const html = renderToStaticMarkup(h(FuelStockBody, { d: D }));
  it('draws the four cards, the tanks now, the charts and the rows', () => {
    for (const s of ['Stock on hand', '30,024', 'of 50,000 L capacity', 'Deliveries received', '53,950', '2 deliveries · 1 flagged',
      'Transfers between tanks', '1 to verify', 'Stock differences', '1 open · 3 closed', 'Tanks now', '1 low',
      'Closed differences by reason', 'Meter error', 'Needs attention', 'Dip readings', 'Deliveries per day', 'Period balance']) {
      expect(html).toContain(s);
    }
  });
  it('opens on each tank’s balance over the period', () => {
    expect(html).toContain('Opening dip L');
    expect(html).toContain('DB - 01');
  });
});
