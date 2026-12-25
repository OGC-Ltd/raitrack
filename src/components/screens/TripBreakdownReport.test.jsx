import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../services/api', async (orig) => ({ ...(await orig()), apiFetchBlob: vi.fn(async () => ({ blob: new Blob(['%PDF-']), filename: 'x.pdf' })) }));

const { default: TripBreakdownReport, findUnits } = await import('./TripBreakdownReport');
const { downloadTripBreakdown } = await import('../../api/reports');
const { apiFetchBlob } = await import('../../services/api');

afterEach(() => vi.clearAllMocks());

const vehicles = [
  { vehicleId: 'v2', regPlate: 'KCN 913F', name: 'CPO - Menengai - KCN 913F' },
  { vehicleId: 'v1', regPlate: 'KCC 386Z', name: 'CPO - Menengai - KCC 386Z' },
  { vehicleId: 'v1', regPlate: 'KCC 386Z', name: 'CPO - Menengai - KCC 386Z' },
];

describe('Trip breakdown tab', () => {
  it('is a search box, not a list, and asks for a unit before it downloads', () => {
    const out = renderToStaticMarkup(h(TripBreakdownReport, { orgId: 'o1', vehicles }));
    expect(out).toContain('type="search"');
    expect(out).toContain('placeholder="Find a unit, e.g. KCN 913F"');
    expect(out).not.toContain('<select');
    expect(out).toContain('Pick a unit');
    expect(out).toMatch(/<button[^>]*disabled/);
  });

  it('finds a unit by part of its plate, spaces and case ignored, plates that start with it first', () => {
    const units = [
      { id: 'a', plate: 'CIVIL - Menengai - EXCAVATOR 002', name: '' },
      { id: 'b', plate: 'KCC 386Z', name: 'CPO - Menengai - KCC 386Z' },
      { id: 'c', plate: 'KCN 913F', name: 'CPO - Menengai - KCN 913F' },
      { id: 'd', plate: 'KAT 913K', name: '' },
    ];
    expect(findUnits(units, 'kcn913').map((u) => u.id)).toEqual(['c']);
    expect(findUnits(units, '913').map((u) => u.id)).toEqual(['c', 'd']);
    expect(findUnits(units, 'K').map((u) => u.id)).toEqual(['b', 'c', 'd']);
    expect(findUnits(units, 'excavator').map((u) => u.id)).toEqual(['a']);
    expect(findUnits(units, '').map((u) => u.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(findUnits(units, 'zzz')).toEqual([]);
  });

  it('asks the server for the unit and days picked', async () => {
    await downloadTripBreakdown({ orgId: 'o1', vehicleId: 'v1', from: '2026-12-20', to: '2026-12-24' });
    expect(apiFetchBlob).toHaveBeenCalledWith('/api/v1/organisations/o1/reports/trip-breakdown.pdf?vehicleId=v1&from=2026-12-20&to=2026-12-24');
    await downloadTripBreakdown({ orgId: 'o1', vehicleId: 'v1', from: '2026-12-24' });
    expect(apiFetchBlob).toHaveBeenLastCalledWith('/api/v1/organisations/o1/reports/trip-breakdown.pdf?vehicleId=v1&from=2026-12-24&to=2026-12-24');
  });

  it('offers the section pages, ticked by default', () => {
    const out = renderToStaticMarkup(h(TripBreakdownReport, { orgId: 'o1', vehicles }));
    expect(out).toContain('Include section pages');
    expect(out).toMatch(/<input type="checkbox" checked=""/);
  });

  it('asks for the summary only when the section pages are left out', async () => {
    await downloadTripBreakdown({ orgId: 'o1', vehicleId: 'v1', from: '2026-12-25', sections: false });
    expect(apiFetchBlob).toHaveBeenLastCalledWith('/api/v1/organisations/o1/reports/trip-breakdown.pdf?vehicleId=v1&from=2026-12-25&to=2026-12-25&sections=false');
    await downloadTripBreakdown({ orgId: 'o1', vehicleId: 'v1', from: '2026-12-25', sections: true });
    expect(apiFetchBlob).toHaveBeenLastCalledWith('/api/v1/organisations/o1/reports/trip-breakdown.pdf?vehicleId=v1&from=2026-12-25&to=2026-12-25');
  });
});
