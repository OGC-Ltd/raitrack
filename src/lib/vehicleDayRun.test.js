import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readDayRun, _resetVehicleDay } from './vehicleDay';

// The real apiFetch, with fetch stubbed
const fetchMock = vi.fn();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => { _resetVehicleDay(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => vi.unstubAllGlobals());

describe('a run of days', () => {
  it('asks for the run and answers each day by its key, undecoded', async () => {
    fetchMock.mockResolvedValue(json({ data: { vehicleId: 'v1', days: [{ day: '2026-11-01', t: [0] }, { day: '2026-11-02', t: [] }] } }));
    const run = await readDayRun('org-1', 'v1', '2026-11-01', '2026-11-10');
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/v1\/organisations\/org-1\/vehicles\/v1\/telemetry\/days\?from=2026-11-01&to=2026-11-10$/);
    expect([...run.keys()]).toEqual(['2026-11-01', '2026-11-02']);
    expect(run.get('2026-11-01')).toEqual({ day: '2026-11-01', t: [0] });
  });

  it('answers null when the server has no such route, and stops asking', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Not found' }, 404));
    await expect(readDayRun('o', 'v1', '2026-11-01', '2026-11-10')).resolves.toBeNull();
    await expect(readDayRun('o', 'v1', '2026-11-11', '2026-11-20')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws other failures, with their status, for the caller to retry or read day by day', async () => {
    fetchMock.mockResolvedValue(json({ message: 'busy' }, 503));
    await expect(readDayRun('o', 'v1', '2026-11-01', '2026-11-10')).rejects.toMatchObject({ status: 503 });
  });
});
