import { describe, it, expect } from 'vitest';
import { forKasulu, inWorkshop, workshopLabel, workshopNote, withoutWorkshop } from './probeWorkshop';

const unit = (state, label) => ({ state, label });
const row = (vehicleId) => ({ vehicleId, plate: vehicleId });

describe('forKasulu', () => {
  it('is only Kasulu', () => {
    expect(forKasulu('KASULU')).toBe(true);
    expect(forKasulu('kasulu')).toBe(true);
    expect(forKasulu('SUKARI')).toBe(false);
    expect(forKasulu(null)).toBe(false);
  });
});

describe('workshopLabel', () => {
  it('spells out that work is finished but the unit is not back', () => {
    expect(workshopLabel(unit('done', 'Work done'))).toBe('Repaired, not released');
  });
  it('keeps the hook’s wording for the other states', () => {
    expect(workshopLabel(unit('fixing', 'Being fixed'))).toBe('Being fixed');
    expect(workshopLabel(unit('parts', 'Awaiting parts'))).toBe('Awaiting parts');
  });
  it('has nothing to say about a unit that is not with the workshop', () => {
    expect(workshopLabel(null)).toBeNull();
  });
});

describe('inWorkshop', () => {
  it('counts every state the workshop puts a unit in', () => {
    for (const s of ['booked', 'in', 'fixing', 'parts', 'done']) {
      expect(inWorkshop(unit(s, s))).toBe(true);
    }
  });
  it('is false for a unit the workshop does not have', () => {
    expect(inWorkshop(null)).toBe(false);
    expect(inWorkshop(undefined)).toBe(false);
  });
});

describe('withoutWorkshop', () => {
  const rows = [row('v1'), row('v2'), row('v3'), row('v4')];
  const byVehicle = new Map([
    ['v1', unit('fixing', 'Being fixed')],      // in repair
    ['v3', unit('done', 'Work done')],          // repaired, not released
  ]);

  it('leaves out units in repair and units repaired but not released', () => {
    const r = withoutWorkshop(rows, byVehicle, 'KASULU');
    expect(r.rows.map(x => x.vehicleId)).toEqual(['v2', 'v4']);
    expect(r.excluded).toBe(2);
  });

  it('changes nothing for any other organisation', () => {
    const r = withoutWorkshop(rows, byVehicle, 'SUKARI');
    expect(r.rows).toHaveLength(4);
    expect(r.excluded).toBe(0);
  });

  it('changes nothing when the workshop read came back empty', () => {
    // No repair:read, or nothing open: the report must not quietly shrink.
    const r = withoutWorkshop(rows, new Map(), 'KASULU');
    expect(r.rows).toHaveLength(4);
    expect(r.excluded).toBe(0);
  });

  it('keeps the rows it was given, in order', () => {
    const r = withoutWorkshop(rows, new Map([['v1', unit('in', 'In workshop')]]), 'KASULU');
    expect(r.rows.map(x => x.vehicleId)).toEqual(['v2', 'v3', 'v4']);
  });
});

describe('workshopNote', () => {
  it('accounts for what the report left out, so it can be checked', () => {
    expect(workshopNote(2)).toBe('2 units with the workshop (in repair, or repaired and not released) left out');
    expect(workshopNote(1)).toContain('1 unit with');
  });
  it('says nothing when nothing was left out', () => {
    expect(workshopNote(0)).toBe('');
  });
});
