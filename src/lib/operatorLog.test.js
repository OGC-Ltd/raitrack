import { describe, it, expect } from 'vitest';
import { clean, upsert, remove, exportJson, importJson, entriesFromForm, COUNTED_KINDS } from './operatorLog';

describe('Log incident form: kinds ticked', () => {
  const form = { other: 'unauthorised passenger', at: 1000, vehicleId: 'v1', plate: 'KCU 770H', driver: 'A', details: 'seen live' };

  it('offers the counted kinds, with Other kept apart', () => {
    expect(COUNTED_KINDS.map((k) => k.key)).toEqual(['phone', 'seatbelt', 'covered']);
  });

  it('saves one new entry per kind ticked, each with the same vehicle and details', () => {
    const list = entriesFromForm(form, new Set(['other', 'seatbelt']));
    expect(list.map((e) => e.kind)).toEqual(['seatbelt', 'other']);
    expect(list.every((e) => e.id === undefined && e.plate === 'KCU 770H' && e.details === 'seen live')).toBe(true);
    expect(list[0].other).toBe('');
    expect(list[1].other).toBe('unauthorised passenger');
    // each gets its own id once saved, so both are kept
    const saved = list.reduce((l, e) => upsert(l, e), []);
    expect(saved).toHaveLength(2);
  });

  it('keeps an edited entry as one, with its id, even when its kind changes', () => {
    const list = entriesFromForm(form, new Set(['phone']), { id: 'e1', kind: 'other' });
    expect(list).toEqual([expect.objectContaining({ id: 'e1', kind: 'phone', other: '' })]);
  });

  it('saves nothing when nothing is ticked', () => {
    expect(entriesFromForm(form, new Set())).toEqual([]);
  });
});

const e = (over) => ({ kind: 'phone', at: 1_793_000_000_000, plate: 'KCA 224M', vehicleId: 'v9', driver: 'Antony Kangethe', ...over });

describe('operator log', () => {
  it('keeps only well-formed entries', () => {
    expect(clean(e())).toMatchObject({ kind: 'phone', plate: 'KCA 224M', status: 'Online' });
    expect(clean(e({ kind: 'harsh' }))).toBeNull();
    expect(clean(e({ at: 'soon' }))).toBeNull();
    expect(clean(e({ plate: '', vehicleId: '' }))).toBeNull();
  });

  it('adds, replaces by id and removes', () => {
    let list = upsert([], e({ id: 'a' }));
    list = upsert(list, e({ id: 'a', details: 'on a call' }));
    expect(list).toHaveLength(1);
    expect(list[0].details).toBe('on a call');
    expect(remove(list, 'a')).toEqual([]);
  });

  it('exports and imports, an entry held already kept once', () => {
    const list = upsert([], e({ id: 'a' }));
    const file = exportJson(list, 'MENENGAI');
    expect(importJson(list, file)).toMatchObject({ added: 0 });
    const merged = importJson([], file);
    expect(merged.added).toBe(1);
    expect(merged.list[0].id).toBe('a');
    expect(() => importJson([], 'not json')).toThrow();
  });
});
