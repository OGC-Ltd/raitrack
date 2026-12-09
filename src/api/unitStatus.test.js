import { describe, it, expect, vi, beforeEach } from 'vitest';

// apiFetch resolves to the PARSED BODY and throws on failure. Treating it as a
// Response (checking res.ok) silently discarded a good answer and reported
// "could not be read (success)" — hence this file.
vi.mock('../services/api', () => ({ apiFetch: vi.fn() }));

const { apiFetch } = await import('../services/api');
const { fetchUnitStatus } = await import('./unitStatus');

const envelope = (data) => ({ statusCode: 200, status: 'success', data });

beforeEach(() => { apiFetch.mockReset(); });

describe('fetchUnitStatus', () => {
  it('reads the rows out of the envelope apiFetch returns', async () => {
    apiFetch.mockResolvedValue(envelope({
      organisation: { id: 'o1', name: 'Sukari', code: 'SUKARI' },
      generatedAt: '2026-12-09T10:00:00.000Z',
      sweptAt: '2026-12-09T09:07:47.000Z',
      vssReachable: true,
      rows: [{
        vehicleId: 'v1', registration: 'KCV 071A', name: 'SUKARI - KCV 071A',
        trackerSource: 'wialon', trackerOnline: true, trackerLastAt: '2026-12-09T09:58:00.000Z',
        trackerDot: 'online', dashcamFitted: true, vssDeviceId: '75132364', vssChannels: 2,
        vssOnline: false, vssLastOnlineAt: '2026-12-09T08:16:43.000Z', vssDot: 'quiet',
      }],
      totals: { units: 1, fitted: 1 },
    }));
    const got = await fetchUnitStatus('o1');
    expect(got.rows).toHaveLength(1);
    expect(got.rows[0]).toMatchObject({ registration: 'KCV 071A', vssDot: 'quiet', dashcamFitted: true });
    expect(got.organisation.name).toBe('Sukari');
    expect(got.sweptAt).toBe('2026-12-09T09:07:47.000Z');
    // Totals fill in from zero, so a field the server omits is 0, not undefined.
    expect(got.totals).toMatchObject({ units: 1, fitted: 1, vssNever: 0 });
  });

  // The live list is cached for ten minutes, so the page shows the list's own
  // age rather than the time of the request.
  it('carries the live list own fetch time', async () => {
    apiFetch.mockResolvedValue(envelope({ vssListAt: '2026-12-09T10:05:00.000Z', rows: [] }));
    expect((await fetchUnitStatus('o1')).vssListAt).toBe('2026-12-09T10:05:00.000Z');
  });

  it('leaves the list time blank when the server does not send one', async () => {
    apiFetch.mockResolvedValue(envelope({ rows: [] }));
    expect((await fetchUnitStatus('o1')).vssListAt).toBeNull();
  });

  it('passes the organisation and the abort signal through', async () => {
    apiFetch.mockResolvedValue(envelope({ rows: [] }));
    const ctl = new AbortController();
    await fetchUnitStatus('org-123', { signal: ctl.signal });
    expect(apiFetch).toHaveBeenCalledWith('/api/v1/vss/unit-status?org=org-123', { signal: ctl.signal });
  });

  it('lets the API error through rather than inventing one', async () => {
    apiFetch.mockRejectedValue(new Error('Session expired'));
    await expect(fetchUnitStatus('o1')).rejects.toThrow('Session expired');
  });

  it('refuses without an organisation instead of calling', async () => {
    await expect(fetchUnitStatus('')).rejects.toThrow('No organisation chosen');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('survives a reply with nothing in it', async () => {
    apiFetch.mockResolvedValue({});
    const got = await fetchUnitStatus('o1');
    expect(got.rows).toEqual([]);
    expect(got.totals.units).toBe(0);
    // Absent is not a VSS failure: only an explicit false raises the warning.
    expect(got.vssReachable).toBe(true);
  });

  it('treats an unknown dot as unknown rather than passing it on', async () => {
    apiFetch.mockResolvedValue(envelope({ rows: [{ vehicleId: 'v1', trackerDot: 'weird', vssDot: null }] }));
    const [r] = (await fetchUnitStatus('o1')).rows;
    expect(r.trackerDot).toBe('unknown');
    expect(r.vssDot).toBe('unknown');
  });

  it('flags VSS being unreachable', async () => {
    apiFetch.mockResolvedValue(envelope({ vssReachable: false, rows: [] }));
    expect((await fetchUnitStatus('o1')).vssReachable).toBe(false);
  });
});
