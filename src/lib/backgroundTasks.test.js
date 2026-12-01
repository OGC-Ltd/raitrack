import { describe, it, expect, beforeEach, vi } from 'vitest';
import { backgroundTasks, isBusy, resetBackgroundTasks, taskClear, taskEnd, taskUpdate } from './backgroundTasks';

vi.mock('../services/api', () => ({ apiFetch: vi.fn() }));
import { apiFetch } from '../services/api';
import { dropWork, fingerprint, readWork, saveWork } from '../api/workState';

describe('work running out of sight (lib/backgroundTasks)', () => {
  beforeEach(() => resetBackgroundTasks());

  it('a run is busy while it reads, ready when done, gone once seen', () => {
    taskUpdate('report:o1:monthly', { label: 'Monthly report, November 2026', tab: 'reports', report: 'monthly', done: 10, total: 100 });
    taskUpdate('report:o1:monthly', { done: 45 });
    expect(backgroundTasks()).toHaveLength(1);
    expect(backgroundTasks()[0]).toMatchObject({ state: 'running', done: 45, total: 100, label: 'Monthly report, November 2026' });
    expect(isBusy('report:o1:monthly')).toBe(true);
    taskEnd('report:o1:monthly');
    expect(backgroundTasks()[0].state).toBe('ready');
    expect(isBusy('report:o1:monthly')).toBe(false);
    taskClear('report:o1:monthly');
    expect(backgroundTasks()).toEqual([]);
  });

  it('the same progress twice tells nobody', () => {
    const seen = [];
    taskUpdate('a', { done: 1, total: 2 });
    seen.push(backgroundTasks());
    taskUpdate('a', { done: 1, total: 2 });
    expect(backgroundTasks()).toBe(seen[0]);
  });
});

describe('work kept per user (api/workState)', () => {
  const store = new Map();
  beforeEach(() => {
    store.clear();
    vi.mocked(apiFetch).mockReset();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
  });

  it('keeps on the server, and reads it back', async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ data: { key: 'k', savedAt: 'now' } });
    expect(await saveWork('o1', 'monthly2:2026-11:edits', { notes: 'x' })).toBe('server');
    expect(vi.mocked(apiFetch).mock.calls[0][0]).toBe('/api/v1/organisations/o1/work-state/monthly2%3A2026-11%3Aedits');
    expect(JSON.parse(vi.mocked(apiFetch).mock.calls[0][1].body)).toEqual({ data: { notes: 'x' } });
    vi.mocked(apiFetch).mockResolvedValueOnce({ data: { key: 'k', data: { notes: 'x' }, savedAt: '2026-12-01T10:00:00Z' } });
    expect(await readWork('o1', 'monthly2:2026-11:edits')).toEqual({ data: { notes: 'x' }, savedAt: '2026-12-01T10:00:00Z' });
  });

  it('the server cannot keep it: a small piece stays in this browser, a big one is not kept', async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error('503'));
    expect(await saveWork('o1', 'sheet:abc', { doc: { title: 'Speed' } })).toBe('browser');
    expect((await readWork('o1', 'sheet:abc')).data).toEqual({ doc: { title: 'Speed' } });
    expect(await saveWork('o1', 'monthly2:2026-11:report', { report: 'x'.repeat(300_000) })).toBeNull();
    await dropWork('o1', 'sheet:abc');
    expect((await readWork('o1', 'sheet:abc')).data).toBeNull();
  });

  it('the same report gives the same fingerprint; any change gives another', () => {
    const doc = { title: 'Speed report', rows: [['KCH 012A', 95]] };
    expect(fingerprint(doc)).toBe(fingerprint(JSON.parse(JSON.stringify(doc))));
    expect(fingerprint(doc)).not.toBe(fingerprint({ ...doc, rows: [['KCH 012A', 96]] }));
    expect(fingerprint(doc)).toMatch(/^[0-9a-z]+$/);
  });
});
