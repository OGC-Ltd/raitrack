import { describe, it, expect } from 'vitest';
import { OFF_PLAN, fromSource, planSource, sourceCounts } from './fuellingPlanList';

// Rows as the page lists them: the server's planned machines, then off plan
const rows = [
  { machine: 'EX-12', status: 'Short', request: false },
  { machine: 'FTT-06', status: 'As planned', request: true },
  { machine: 'T776EUM', status: 'Not fuelled', request: true },
  { machine: 'DZ-14', status: 'As planned', request: false },
  { machine: 'GR-04', status: OFF_PLAN, fuelledL: 76 },
];
const names = (rs) => rs.map((m) => m.machine);

describe('the Fuelling plan list by what planned each machine (operator 2026-12-04)', () => {
  it('a vehicle request no work plan names is a request, a machine fuelled with no plan is off plan', () => {
    expect(rows.map(planSource)).toEqual(['plan', 'request', 'request', 'plan', 'off']);
  });

  it('Vehicle requests keeps only those; Work plans leaves out requests and off plan; All keeps every row', () => {
    expect(names(fromSource(rows, 'request'))).toEqual(['FTT-06', 'T776EUM']);
    expect(names(fromSource(rows, 'plan'))).toEqual(['EX-12', 'DZ-14']);
    expect(fromSource(rows, null)).toBe(rows);
  });

  it('counts the planned machines by source: on 3 Dec 149 on work plans and 27 on vehicle requests', () => {
    const day = [
      ...Array.from({ length: 149 }, (_, i) => ({ machine: `M-${i}`, status: 'Short', request: false })),
      ...Array.from({ length: 27 }, (_, i) => ({ machine: `V-${i}`, status: 'Not fuelled', request: true })),
    ];
    expect(sourceCounts(day)).toEqual({ plan: 149, request: 27 });
    expect(sourceCounts([])).toEqual({ plan: 0, request: 0 });
  });
});
