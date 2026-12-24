import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../services/api', async (orig) => ({ ...(await orig()), apiFetchBlob: vi.fn(async () => ({ blob: new Blob(['%PDF-']), filename: 'x.pdf' })) }));

const { default: TripBreakdownReport } = await import('./TripBreakdownReport');
const { downloadTripBreakdown } = await import('../../api/reports');
const { apiFetchBlob } = await import('../../services/api');

afterEach(() => vi.clearAllMocks());

const vehicles = [
  { vehicleId: 'v2', regPlate: 'KCN 913F', name: 'CPO - Menengai - KCN 913F' },
  { vehicleId: 'v1', regPlate: 'KCC 386Z', name: 'CPO - Menengai - KCC 386Z' },
  { vehicleId: 'v1', regPlate: 'KCC 386Z', name: 'CPO - Menengai - KCC 386Z' },
];

describe('Trip breakdown tab', () => {
  it('lists each unit once, by plate, and asks for one before it downloads', () => {
    const out = renderToStaticMarkup(h(TripBreakdownReport, { orgId: 'o1', vehicles }));
    expect(out.indexOf('KCC 386Z')).toBeLessThan(out.indexOf('KCN 913F'));
    expect(out.match(/KCC 386Z/g)).toHaveLength(1);
    expect(out).toContain('Pick a unit');
    expect(out).toContain('Download PDF');
    expect(out).toMatch(/<button[^>]*disabled/);
  });

  it('asks the server for the unit and days picked', async () => {
    await downloadTripBreakdown({ orgId: 'o1', vehicleId: 'v1', from: '2026-12-20', to: '2026-12-24' });
    expect(apiFetchBlob).toHaveBeenCalledWith('/api/v1/organisations/o1/reports/trip-breakdown.pdf?vehicleId=v1&from=2026-12-20&to=2026-12-24');
    await downloadTripBreakdown({ orgId: 'o1', vehicleId: 'v1', from: '2026-12-24' });
    expect(apiFetchBlob).toHaveBeenLastCalledWith('/api/v1/organisations/o1/reports/trip-breakdown.pdf?vehicleId=v1&from=2026-12-24&to=2026-12-24');
  });
});
