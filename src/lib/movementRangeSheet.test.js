// Proof for the operator, 15 Dec 2026: "if its a tab of a particular site then i
// expect a continuous list of the units of that particular site without those
// breakes". A site tab is one site's units over the range: one overview, one table,
// no day bands.
import { describe, it, expect } from 'vitest';
import { foldDays, pdfRequests } from './movementReport';
import { movementDoc } from './movementDoc';

const D = 86_400_000;
const t0 = Date.parse('2026-11-14T00:00:00+03:00');
const row = (plate, lastAt) => ({ vehicleId: plate, plate, grouping: `WKS - kabaras - ${plate}`, lastAt, state: 'stopped', location: 'Kabras' });
const PLATES = ['KCY 524U', 'KCY 596T', 'KCY 598T', 'KDE 314Q', 'KDE 316Q', 'KDE 317Q', 'KDE 321Q', 'KDE 324Q', 'KDE 567S'];
// A month of one site's nine units, read a day at a time as the page reads it
const days = Array.from({ length: 31 }, (_, i) => ({
  from: t0 + i * D, to: t0 + (i + 1) * D, hours: 24, orgCode: 'WESTSUGAR', site: 'West Kenya', morl: null,
  groups: [{ name: 'Other', rows: PLATES.map((p) => row(p, t0 + i * D + 1000)) }],
}));
const build = (sheets) => movementDoc(pdfRequests(sheets, sheets.map(() => ({})), ['Other']),
  { organisation: 'Kabras', orgCode: 'WESTSUGAR' });

describe('a month on one site’s tab', () => {
  it('was 31 overviews and 31 tables of the same nine units', () => {
    const doc = build(days);
    expect(doc.blocks.filter((b) => b.kind === 'figures')).toHaveLength(31);
    expect(doc.blocks.filter((b) => b.kind === 'table')).toHaveLength(31);
    expect(doc.blocks.filter((b) => b.kind === 'bar')).toHaveLength(31);
  });

  it('is now one overview and one continuous list, with no day bands', () => {
    const doc = build([foldDays(days)]);
    expect(doc.blocks.filter((b) => b.kind === 'figures')).toHaveLength(1);
    expect(doc.blocks.filter((b) => b.kind === 'bar')).toHaveLength(0);
    const tables = doc.blocks.filter((b) => b.kind === 'table');
    expect(tables).toHaveLength(1);
    expect(tables[0].rows).toHaveLength(9);
    expect(tables[0].rows.map((r) => r[0].text)).toEqual(PLATES.map((p) => `WKS - kabaras - ${p}`));
  });

  it('states the whole range at the top, not one day of it', () => {
    const doc = build([foldDays(days)]);
    expect(doc.meta.find((m) => m.label === 'Vehicles').value).toBe('9 listed');
    expect(doc.meta.find((m) => m.label === 'Window').value).toMatch(/14 Nov 2026/);
  });
});
