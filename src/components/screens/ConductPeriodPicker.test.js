import { describe, it, expect, vi } from 'vitest';

vi.mock('../../services/api', () => ({ apiFetch: vi.fn(async () => ({ data: {} })) }));
const { customText } = await import('./ConductPeriodPicker');
const { getConductDashboard } = await import('../../api/conductDashboard');
const { apiFetch } = await import('../../services/api');

describe('the custom dates field', () => {
  it('reads what was picked', () => {
    expect(customText({ kind: 'days', days: 7 })).toBe('Custom dates');
    expect(customText({ kind: 'range', from: '2026-12-08', to: '2026-12-15' })).toBe('8–15 December 2026');
    expect(customText({ kind: 'range', from: '2026-12-08', to: '2026-12-08' })).toBe('8 December 2026');
    expect(customText({ kind: 'dates', dates: ['2026-12-02', '2026-11-30'] })).toBe('30 November, 2 December 2026');
  });
});

describe('the request for a period', () => {
  const asked = async (p) => { await getConductDashboard('org_1', p); return apiFetch.mock.calls.at(-1)[0].split('?')[1]; };
  it('asks for days, a range or separate days', async () => {
    expect(await asked(7)).toBe('days=7');
    expect(await asked({ from: '2026-12-01', to: '2026-12-10' })).toBe('from=2026-12-01&to=2026-12-10');
    expect(decodeURIComponent(await asked({ dates: ['2026-12-04', '2026-12-01'] }))).toBe('dates=2026-12-01,2026-12-04');
  });
});
