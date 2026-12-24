import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  balanceRows, daysOf, daysSince, dipPoints, filterRows, hasFuelStock, isEmpty, lists, needsAction, notDipped, nowLocal,
  sortRows, stockRows, tanksIn, when, word,
} from './fuelStock';
import { FuelStockBody } from '../components/screens/FuelStockView';

const AS_OF = '2026-12-24T16:08';

// The shape GET /fuel/stock gave for Mufindi on 24 Dec 2026, a few rows of it
const D = {
  from: '2026-12-22', to: '2026-12-24',
  tanks: [
    { tank: 'Log 2 Filling Station Tank 3', kind: 'TANK', capacityLitres: 50000, litres: 33425, percent: 66.8, low: false, lastDipAt: '2026-12-24T14:39:00', tolerance: 250, openReconciliation: null, fuelingNow: 0 },
    { tank: 'Log 1 Filling Station Tank 1', kind: 'TANK', capacityLitres: 35000, litres: 200, percent: 0.5, low: true, lastDipAt: '2026-12-24T13:34:00', tolerance: 175, openReconciliation: null, fuelingNow: 0 },
    { tank: 'DB - 02', kind: 'BOWSER', capacityLitres: 10000, litres: 7417, percent: 74.1, low: false, lastDipAt: '2026-12-24T13:22:00', tolerance: 50, openReconciliation: { kind: 'METER_DIPS', variance: 176 }, fuelingNow: 1 },
    { tank: 'DB - 01', kind: 'BOWSER', capacityLitres: 10000, litres: 24, percent: 0.2, low: true, lastDipAt: '2026-12-17T09:38:00', tolerance: 50, openReconciliation: null, fuelingNow: 0 },
    { tank: 'DB-04', kind: 'BOWSER', capacityLitres: 10000, litres: 0, percent: 0, low: true, lastDipAt: '2026-12-10T10:58:00', tolerance: 50, openReconciliation: null, fuelingNow: 0 },
  ],
  days: [
    { tank: 'DB - 01', kind: 'BOWSER', openingDip: null, dropsReceived: 0, transfersIn: 390, transfersOut: 40, fuelIssued: 0, calculatedClosing: null, closingDip: 24, variance: null, flagged: false },
    { tank: 'Log 1 Filling Station Tank 1', kind: 'TANK', openingDip: 5380, dropsReceived: 69540, transfersIn: 0, transfersOut: 22380, fuelIssued: 33246, calculatedClosing: 19294, closingDip: 200, variance: -19094, flagged: true },
  ],
  dips: [
    { tank: 'Log 2 Filling Station Tank 3', readAt: '2026-12-24T14:39', litres: 33570 },
    { tank: 'Log 2 Filling Station Tank 3', readAt: '2026-12-22T08:00', litres: 34000 },
    { tank: 'DB - 01', readAt: 'bad', litres: 24 },
  ],
  deliveries: [
    { tank: 'Log 1 Filling Station Tank 1', dropDate: '2026-12-19', supplier: 'MELAKA', litresOnNote: 35000, litresReceived: 34950, flagged: false },
    { tank: 'Log 2 Filling Station Tank 3', dropDate: '2026-11-28', supplier: 'MELAKA', litresOnNote: 38000, litresReceived: 4000, flagged: true },
    { tank: 'Log 2 Filling Station Tank 3', dropDate: '2026-11-25', supplier: 'MELAKA', litresOnNote: 35000, litresReceived: 140, flagged: true },
  ],
  transfers: [
    { fromTank: 'DB - 02', toTank: 'Fuel Drums', litres: 99, transferredAt: '2026-12-24T13:08', status: 'PENDING' },
    { fromTank: 'Log 1 Filling Station Tank 1', toTank: 'DB - 01', litres: 390, transferredAt: '2026-12-23T10:00', status: 'VERIFIED' },
  ],
  differences: [
    { tank: 'DB - 02', kind: 'METER_DIPS', dipAt: '2026-12-24T13:22', variance: 176, status: 'OPEN' },
    { tank: 'DB - 01', kind: 'DIP', dipAt: '2026-12-23T09:00', variance: -20, status: 'CLOSED', reason: 'Meter error' },
  ],
};

describe('Fuel Stock: what needs action', () => {
  it('is Mufindi’s (KASULU) only', () => {
    expect(hasFuelStock('KASULU')).toBe(true);
    expect(hasFuelStock('SUKARI')).toBe(false);
  });

  it('counts FactorySuite’s own flags and statuses', () => {
    const a = needsAction(D, AS_OF);
    expect(a.balanceOff.map((r) => r.tank)).toEqual(['Log 1 Filling Station Tank 1']);
    expect(a.openDifferences).toHaveLength(1);
    expect(a.toVerify).toHaveLength(1);
    // The shortest delivery first: 140 of 35,000 before 4,000 of 38,000
    expect(a.flaggedDeliveries.map((x) => x.litresReceived)).toEqual([140, 4000]);
    // The emptiest first
    expect(a.low.map((t) => t.tank)).toEqual(['DB-04', 'DB - 01', 'Log 1 Filling Station Tank 1']);
  });

  it('names a tank not dipped for over 24 hours, the oldest first (operator: keep 24 hours)', () => {
    expect(needsAction(D, AS_OF).notDipped.map((t) => t.tank)).toEqual(['DB-04', 'DB - 01']);
    expect(notDipped({ lastDipAt: '2026-12-23T16:08' }, AS_OF)).toBe(false);
    expect(notDipped({ lastDipAt: '2026-12-23T16:07' }, AS_OF)).toBe(true);
    expect(notDipped({ lastDipAt: null }, AS_OF)).toBe(true);
    expect(daysSince('2026-12-17T09:38:00', AS_OF)).toBe(7);
  });

  it('reads now in Nairobi time, as FactorySuite writes its times', () => {
    expect(nowLocal(Date.parse('2026-12-24T13:08:00Z'))).toBe('2026-12-24T16:08');
  });
});

describe('Fuel Stock: the tables', () => {
  it('lists the stock with the problems first: an open difference, not dipped, low, then the emptiest', () => {
    expect(stockRows(D.tanks, AS_OF).map((t) => t.tank)).toEqual(['DB - 02', 'DB-04', 'DB - 01', 'Log 1 Filling Station Tank 1', 'Log 2 Filling Station Tank 3']);
  });

  it('puts a tank whose stock does not add up first in the balance', () => {
    expect(balanceRows(D.days).map((r) => r.tank)).toEqual(['Log 1 Filling Station Tank 1', 'DB - 01']);
  });

  it('reads the days, dips and words as FactorySuite writes them', () => {
    expect(daysOf('2026-12-30', '2027-01-01')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(dipPoints(D.dips, 'Log 2 Filling Station Tank 3').map((p) => p.litres)).toEqual([34000, 33570]);
    expect(dipPoints(D.dips, 'DB - 01')).toEqual([]);
    expect(when('2026-12-24T13:08')).toBe('24 Dec 13:08');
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
  const html = renderToStaticMarkup(h(FuelStockBody, { d: D, asOf: AS_OF })).replace(/<!-- -->/g, '');
  const plain = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  it('opens on what needs action, in order', () => {
    const order = ['Needs action', 'Stock now', 'Stock does not add up', 'Deliveries', 'Activity in the period'];
    const at = order.map((s) => html.indexOf(`<h3 class="fst-title">${s}</h3>`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const s of ['Stock does not add up', 'Log 1 Filling Station Tank 1: −19,094 L', 'Open differences', 'Flagged deliveries of 3',
      '25 Nov · 140 of 35,000 L', 'Transfers to verify', 'DB - 02 → Fuel Drums · 99 L', 'Low tanks of 5', 'Not dipped in 24 h', 'DB-04 · since 10 Dec']) {
      expect(plain).toContain(s);
    }
  });
  it('shows the stock now with its totals and late dips', () => {
    expect(plain).toContain('41,066 L in stock, of 115,000 L capacity');
    expect(plain).toContain('17 Dec 09:38 · 7 days ago');
    expect(plain).toContain('+176');
  });
  it('shows FactorySuite’s period balance with an all-tanks row', () => {
    expect(plain).toContain('Calculated closing L');
    expect(plain).toContain('All tanks');
    expect(plain).toContain('−19,094');
  });
  it('says “See more” on a count with rows behind it, and leaves a count of none inert', () => {
    // Every count in D has rows, so six; a read with no open differences has five, the empty one disabled
    expect(plain.match(/See more/g)).toHaveLength(6);
    const quiet = renderToStaticMarkup(h(FuelStockBody, { d: { ...D, differences: [] }, asOf: AS_OF }));
    expect(quiet.match(/See more/g)).toHaveLength(5);
    expect(quiet).toMatch(/<button type="button" class="fst-act__cell" disabled="">/);
  });
  it('has no small charts or donut of the first version', () => {
    expect(html).not.toContain('fst-spark');
    expect(html).not.toContain('fst-donut');
  });
});
