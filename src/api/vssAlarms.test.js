import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../services/api', () => ({ apiFetch: vi.fn(), refreshOnce: vi.fn() }))
import { apiFetch } from '../services/api'
import { toVssIncident, fetchVssIncidents, fetchVssCameraCount, fetchReviewedAlarms, setAlarmReviewed, VSS_BASE } from './vssAlarms'

// One alarm as the backend answers it (the contract at the top of vssAlarms.js).
const row = (over = {}) => ({
  id: 'A1', code: 116, label: 'Phone call', severity: 'critical', category: 'driver',
  occurredAt: '2026-10-22T07:00:01Z', vehicleId: 'cveh1', plate: 'KDR 430Q', deviceId: '111',
  lat: -0.82014, lng: 34.382572, speed: 64,
  videos: [{ key: 'f0', label: 'Road camera', url: `${VSS_BASE}/file?org=o&k=aa`, download: `${VSS_BASE}/file?org=o&k=aa&download=1` }],
  photos: [{ key: 'f1', label: 'In cabin', url: `${VSS_BASE}/file?org=o&k=bb`, download: null }],
  ...over,
})

describe('backend alarm → inbox row', () => {
  it('carries what the screen draws', () => {
    const r = toVssIncident(row())
    expect(r).toMatchObject({
      id: 'A1', label: 'Phone call', initials: 'PC', category: 'driver', severity: 'critical',
      vehicleId: 'cveh1', plate: 'KDR 430Q', lat: -0.82014, lng: 34.382572, speed: 64,
      hasClip: true, hasPhoto: true,
    })
    expect(r.occurredMs).toBe(Date.parse('2026-10-22T07:00:01Z'))
  })

  it('never hands the browser a link that is not the backend’s own file route', () => {
    const r = toVssIncident(row({ videos: [{ url: 'https://vss.controltech-ea.com:9988/fileSrv/fileDown.php?token=SECRET' }] }))
    expect(r.videos).toEqual([])
    expect(r.hasClip).toBe(false)
  })

  it('an unknown category or severity falls back safely', () => {
    const r = toVssIncident(row({ category: 'nonsense', severity: 'loud', label: '' }))
    expect(r.category).toBe('other')
    expect(r.severity).toBe('warning')
    expect(r.label).toBe('Alarm 116')
  })
})

describe('reading alarms and the camera count', () => {
  beforeEach(() => apiFetch.mockReset())

  it('asks for the organisation and window, newest first', async () => {
    apiFetch.mockResolvedValue({ data: { incidents: [row({ id: 'old', occurredAt: '2026-10-22T05:00:00Z' }), row({ id: 'new' })] } })
    const list = await fetchVssIncidents({ orgId: 'org-1', sinceIso: '2026-10-21T21:00:00Z' })
    expect(apiFetch.mock.calls[0][0]).toBe(`${VSS_BASE}/alarms?org=org-1&since=2026-10-21T21%3A00%3A00Z`)
    expect(list.map((i) => i.id)).toEqual(['new', 'old'])
  })

  it('the camera count is 0 on any failure — a backend without the route keeps the tab hidden', async () => {
    apiFetch.mockRejectedValue(Object.assign(new Error('Route not found'), { status: 404 }))
    expect(await fetchVssCameraCount('org-x')).toBe(0)
    apiFetch.mockResolvedValue({ data: { cameras: 52 } })
    expect(await fetchVssCameraCount('org-1')).toBe(52)
    expect(await fetchVssCameraCount(null)).toBe(0)
  })
})

describe('reviewed alarms, for everyone', () => {
  beforeEach(() => apiFetch.mockReset())

  it('reads who reviewed what', async () => {
    apiFetch.mockResolvedValue({ data: { reviewed: [{ id: 'A1', by: 'Fleet 5', at: '2027-01-02T15:47:56Z', feedback: true }, {}] } })
    expect(await fetchReviewedAlarms({ orgId: 'o 1', sinceIso: '2027-01-01T21:00:00Z' }))
      .toEqual([{ id: 'A1', by: 'Fleet 5', at: '2027-01-02T15:47:56Z', feedback: true }])
    expect(apiFetch.mock.calls[0][0]).toBe(`${VSS_BASE}/alarms/reviewed?org=o%201&since=2027-01-01T21%3A00%3A00Z`)
  })

  it('marks an alarm with its unit and time, and takes the mark off', async () => {
    apiFetch.mockResolvedValue({})
    await setAlarmReviewed('o1', { id: 'A1', vehicleId: 'v1', occurredMs: Date.parse('2027-01-02T13:59:49Z') }, 'KBY 428Q', true)
    expect(apiFetch.mock.calls[0][0]).toBe(`${VSS_BASE}/alarms/A1/review?org=o1`)
    expect(apiFetch.mock.calls[0][1].method).toBe('PUT')
    expect(JSON.parse(apiFetch.mock.calls[0][1].body)).toEqual({ vehicleId: 'v1', plate: 'KBY 428Q', alarmAt: '2027-01-02T13:59:49.000Z' })
    await setAlarmReviewed('o1', { id: 'A1' }, 'KBY 428Q', false)
    expect(apiFetch.mock.calls[1][1]).toEqual({ method: 'DELETE' })
  })
})
