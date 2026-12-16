/**
 * The Operational status column on the Wialon faults report (operator,
 * 16 Dec 2026: "when printing the report to have a column of operational
 * status, where we will be showing if its in workshop or whatever").
 *
 * Two status columns now sit on one row and they answer different questions —
 * the unit's, and the fault's — so what each one says is worth pinning.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock('../../context/AppContext', () => ({ useAppActions: () => ({}) }));
vi.mock('../../hooks/useWindowTelemetry', () => ({ useWindowTelemetry: () => ({ pings: [], loading: false, error: null }) }));

const { wialonColumns } = await import('./SensorPanel');
const { fleetListMap } = await import('../../lib/probeHealthReport');

const LIST = fleetListMap({
  'KCN 901F': { driver: 'Thomas Kathanzu Nduva', status: 'Workshop', type: 'TANKER' },
  'KCB 345K': { driver: 'David Nicodemus Aleko', status: 'Accident', type: 'HYUNDAI' },
  'KCH 012A': { driver: 'David Kibet Koskey', status: 'Operational', type: 'TANKER' },
  'KDB 777Q': { driver: 'Nobody', status: '', type: 'TATA' },
});
const col = (cols) => cols.find((c) => c.key === 'opstatus');
const says = (plate, list = LIST) => col(wialonColumns(list)).text({ vehicleId: 'v1', plate });

describe('the Operational status column', () => {
  it('is absent where there is no fleet list to read', () => {
    expect(col(wialonColumns(fleetListMap({})))).toBeUndefined();
    expect(col(wialonColumns(null))).toBeUndefined();
  });

  it('is there, once, where there is one', () => {
    const cols = wialonColumns(LIST);
    expect(cols.filter((c) => c.key === 'opstatus')).toHaveLength(1);
    expect(col(cols).label).toBe('Operational status');
  });

  it('sits straight after the unit, where a reader looks for it', () => {
    const keys = wialonColumns(LIST).map((c) => c.key);
    expect(keys[0]).toBe('plate');
    expect(keys[1]).toBe('opstatus');
  });

  it('never calls itself plain "Status": the fault already owns that heading', () => {
    const cols = wialonColumns(LIST);
    expect(cols.filter((c) => c.label === 'Status')).toHaveLength(1);
    expect(col(cols).label).not.toBe('Status');
  });

  it('says what the list says about the unit', () => {
    expect(says('KCN 901F')).toBe('Workshop');
    expect(says('KCB 345K')).toBe('Accident');
    expect(says('KCH 012A')).toBe('Operational');
  });

  it('matches a plate however it is spaced', () => {
    expect(says('kcn901f')).toBe('Workshop');
    expect(says('KCN  901 F')).toBe('Workshop');
  });

  it('says a unit is not on the list rather than leaving the cell blank', () => {
    // A blank cell reads as "nothing wrong with it", which is not what is known.
    expect(says('KZZ 999Z')).toBe('Not on the list');
  });

  it('separates "on the list with no status" from "not on the list"', () => {
    expect(says('KDB 777Q')).toBe('Not recorded');
  });

  it('prints the same words it shows, so the PDF and the screen agree', () => {
    const c = col(wialonColumns(LIST));
    for (const plate of ['KCN 901F', 'KZZ 999Z', 'KDB 777Q']) {
      const row = { vehicleId: 'v1', plate };
      expect(renderToStaticMarkup(c.render(row))).toContain(c.text(row));
    }
  });

  it('greys only what it could not establish', () => {
    const c = col(wialonColumns(LIST));
    expect(renderToStaticMarkup(c.render({ plate: 'KCN 901F' }))).not.toContain('sp4-muted');
    expect(renderToStaticMarkup(c.render({ plate: 'KZZ 999Z' }))).toContain('sp4-muted');
  });
});
