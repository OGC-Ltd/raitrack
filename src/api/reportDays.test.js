import { describe, it, expect, vi, beforeEach } from 'vitest';

const apiFetch = vi.fn();
vi.mock('../services/api', () => ({ apiFetch: (...a) => apiFetch(...a) }));
const { weekOr } = await import('./reportDays');

describe('A report opened on the week held on the server', () => {
  beforeEach(() => apiFetch.mockReset());
  const live = () => Promise.resolve({ rows: ['live'] });

  it('opens on the held week when it is the very period asked for', async () => {
    apiFetch.mockResolvedValue({ data: { week: { from: '2026-12-04', to: '2026-12-10', builtAt: 9, data: { rows: ['held'] } } } });
    expect(await weekOr({ orgId: 'o', report: 'probes', from: '2026-12-04', to: '2026-12-10', open: true }, live)).toEqual([{ rows: ['held'] }, 9]);
  });

  it('reads live for another period, no held week, a failed request, or a run that is not the opening', async () => {
    apiFetch.mockResolvedValue({ data: { week: { from: '2026-12-03', to: '2026-12-09', builtAt: 9, data: {} } } });
    expect((await weekOr({ orgId: 'o', report: 'probes', from: '2026-12-04', to: '2026-12-10', open: true }, live))[0]).toEqual({ rows: ['live'] });
    apiFetch.mockResolvedValue({ data: { week: null } });
    expect((await weekOr({ orgId: 'o', report: 'probes', from: '2026-12-04', to: '2026-12-10', open: true }, live))[1]).toBeNull();
    apiFetch.mockRejectedValue(new Error('404'));
    expect((await weekOr({ orgId: 'o', report: 'probes', from: '2026-12-04', to: '2026-12-10', open: true }, live))[0]).toEqual({ rows: ['live'] });
    apiFetch.mockReset();
    await weekOr({ orgId: 'o', report: 'probes', from: '2026-12-04', to: '2026-12-10', open: false }, live);
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
