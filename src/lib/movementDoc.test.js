import { describe, it, expect } from 'vitest';
import { movementDoc, locationFill, FILL, MOVEMENT_COLUMNS, ALL_MOVEMENT_COLUMNS } from './movementDoc';
import { findDepots } from './movementDepots';

const D = 0.00016; const LAT = -1.3; const LNG = 36.85;
const zones = { features: [{ type: 'Feature', properties: { name: 'MENENGAI_FG: NAIROBI DEPOT' },
  geometry: { type: 'Polygon', coordinates: [[[LNG - D, LAT - D], [LNG + D, LAT - D], [LNG + D, LAT + D], [LNG - D, LAT + D], [LNG - D, LAT - D]]] } }] };
const depots = findDepots('MENENGAI', zones).found;
const now = Date.parse('2026-11-04T12:00:00+03:00');
const row = (i, state, lat, lng, speedKmh, location) => ({ vehicleId: `v${i}`, plate: `P${i}`, grouping: `CPO - Menengai - P${i}`, lastAt: now - 600_000, lat, lng, location, speedKmh, state, kmToMorl: null, closerKm: null, stale: false });
const req = (groups, from = now - 3600_000, to = now) => ({ hours: 1, from, to, morl: 'MORL', site: 'MORL', edits: { changed: 0, removed: 0 }, groups });

describe('Movements PDF laid out on the page', () => {
  it('fills the Location cell as the screen does, blue for Van Sales at the Nairobi depot', () => {
    expect(locationFill(row(1, 'from', -4.046, 39.652, 0), 'Tankers', depots)).toBe(FILL.loading);
    expect(locationFill(row(2, 'at', -0.33, 36.07, 0), 'Tankers', depots)).toBe(FILL.morl);
    expect(locationFill(row(3, 'stopped', LAT, LNG, 0), 'Van Sales', depots)).toBe('#9cc7f5');
    expect(locationFill(row(4, 'moving', LAT, LNG, 20), 'Tankers', depots)).toBe(FILL.moving);
    expect(locationFill(row(5, 'stopped', 0, 35, 0), 'Van Sales', depots)).toBeUndefined();
  });

  it('builds the sheet the server draws: details, overview, a section per group', () => {
    const doc = movementDoc([req([
      { name: 'Tankers', rows: [row(1, 'to', -0.9, 36.4, 62, 'Naivasha')] },
      { name: 'Van Sales', rows: [row(2, 'stopped', LAT, LNG, 0, 'Industrial Area, Nairobi')] },
    ])], { organisation: 'Menengai Oil Refineries Ltd', orgCode: 'MENENGAI', depots });
    expect(doc.title).toBe('MOVEMENT REPORT');
    expect(doc.reportNo).toBe('MV-MENENGAI-20261104-1200');
    expect(doc.blocks.map((b) => b.kind)).toEqual(['h2', 'figures', 'h2', 'table', 'h2', 'table', 'note']);
    expect(doc.blocks[4].title).toBe('3. Van Sales');
    expect(doc.blocks[5].rows[0][2]).toMatchObject({ text: 'Industrial Area, Nairobi', fill: '#9cc7f5' });
    expect(doc.blocks[3].rows[0][5]).toMatchObject({ text: 'To MORL', bold: true, fill: '#e3f1dc' });
    expect(doc.blocks[3].head).toEqual(['Grouping', 'Last coordinates', 'Location', 'Speed', 'Distance', 'Direction']);
    expect(doc.filename).toBe('Movement Report Menengai Oil Refineries Ltd 20261104-1200 1 hour');
  });

  it('puts several days in one PDF, a bar over each', () => {
    const day = 86_400_000;
    const doc = movementDoc([req([{ name: 'Tankers', rows: [row(1, 'to', -0.9, 36.4, 62, 'X')] }], now - day - 3600_000, now - day),
      req([{ name: 'Tankers', rows: [row(1, 'to', -0.9, 36.4, 62, 'X')] }])], { organisation: 'M', orgCode: 'MENENGAI' });
    expect(doc.blocks.filter((b) => b.kind === 'bar')).toHaveLength(2);
    expect(doc.filename).toBe('Movement Report M 20261103 to 20261104 1100-1200');
  });
});

describe('the columns the operator picked', () => {
  const sheet = (columns) => {
    const doc = movementDoc([req([{ name: 'Tankers', rows: [row(1, 'to', -0.9, 36.4, 62, 'Naivasha')] }])],
      { organisation: 'Menengai', orgCode: 'MENENGAI', depots, ...(columns ? { columns } : {}) });
    return doc.blocks.find((b) => b.kind === 'table');
  };

  it('keeps every column when none are picked, so an older run is unchanged', () => {
    expect(sheet(null).head).toEqual(['Grouping', 'Last coordinates', 'Location', 'Speed', 'Distance', 'Direction']);
    expect(sheet(ALL_MOVEMENT_COLUMNS).head).toEqual(sheet(null).head);
  });

  it('drops the columns left unticked, from the heading and every row alike', () => {
    const t = sheet(['distance', 'direction']);
    expect(t.head).toEqual(['Grouping', 'Distance', 'Direction']);
    expect(t.rows[0]).toHaveLength(3);
    expect(t.rows[0][1].text).toBe('-');
    expect(t.rows[0][2].text).toBe('To MORL');
    expect(t.cols).toHaveLength(3);
  });

  it('never drops Grouping, which names the row, even when it is not ticked', () => {
    expect(sheet([]).head).toEqual(['Grouping']);
    expect(MOVEMENT_COLUMNS.some((c) => c.key === 'grouping')).toBe(false);
  });

  it('leaves one column to take up the slack, so the PDF still fills the page', () => {
    for (const picked of [ALL_MOVEMENT_COLUMNS, ['distance'], ['speed', 'direction'], []]) {
      expect(sheet(picked).cols.filter((c) => c.w === 0)).toHaveLength(1);
    }
  });

  it('keeps the cells under their own headings when Location goes', () => {
    const t = sheet(['lastAt', 'speed']);
    expect(t.head).toEqual(['Grouping', 'Last coordinates', 'Speed']);
    expect(t.rows[0][2].text).toBe('62 km/h');
  });
});

describe('the state colours switched off', () => {
  const sheet = (opts) => {
    const doc = movementDoc([req([{ name: 'Van Sales', rows: [
      row(1, 'to', -0.9, 36.4, 62, 'Naivasha'),
      row(2, 'at', -0.33, 36.07, 0, null),
      row(3, 'stopped', LAT, LNG, 0, 'Industrial Area, Nairobi'),
    ] }])], { organisation: 'Menengai', orgCode: 'MENENGAI', depots, ...opts });
    return { doc, table: doc.blocks.find((b) => b.kind === 'table') };
  };

  it('fills the rows and the Location cell while it is on, as it always has', () => {
    const { table } = sheet({});
    expect(table.rows[0].some((c) => c.fill)).toBe(true);
    expect(table.rows[2][2].fill).toBe('#9cc7f5');
  });

  it('prints every cell plain when it is off', () => {
    const { table } = sheet({ highlight: false });
    expect(table.rows.flat().some((c) => c.fill)).toBe(false);
  });

  it('keeps the words, so a plain sheet still says where each unit was going', () => {
    const { table } = sheet({ highlight: false });
    expect(table.rows[0][0].bold).toBe(true);
    expect(table.rows[0][5].text).toBe('To MORL');
    expect(table.rows[1][2].text).toBe('MORL');
  });

  it('drops the note explaining the blue, there being no blue left', () => {
    expect(sheet({}).doc.blocks.some((b) => b.kind === 'note' && /^Blue:/.test(b.text))).toBe(true);
    expect(sheet({ highlight: false }).doc.blocks.some((b) => b.kind === 'note' && /^Blue:/.test(b.text))).toBe(false);
  });
});
