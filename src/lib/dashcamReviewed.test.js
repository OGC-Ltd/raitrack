import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../services/api', () => ({ apiFetch: vi.fn(), refreshOnce: vi.fn() }))
import { apiFetch } from '../services/api'
import { withReviewed, withoutReviewed, oldMarks, carryOverMarks } from './dashcamReviewed'
import { needsAttention } from './dashcamIncidents'

const mark = { id: 'a', by: 'Fleet 9', at: 't1', feedback: false }
const feedback = { id: 'a', by: 'Fleet 5', at: 't2', feedback: true }

describe('reviewed alarms', () => {
  it('a mark or feedback adds the alarm once', () => {
    expect(withReviewed(undefined, mark)).toEqual([mark])
    expect(withReviewed([mark], { ...mark, by: 'Other' })).toEqual([mark])
  })

  it('feedback replaces a mark, a mark never replaces feedback', () => {
    expect(withReviewed([mark], feedback)).toEqual([feedback])
    expect(withReviewed([feedback], mark)).toEqual([feedback])
  })

  it('taking the mark off leaves an alarm with feedback reviewed', () => {
    expect(withoutReviewed([mark, { ...mark, id: 'b' }], 'a').map((r) => r.id)).toEqual(['b'])
    expect(withoutReviewed([feedback], 'a')).toEqual([feedback])
  })

  it('the badge stops counting an alarm another person reviewed', () => {
    const reviewed = new Map([['a', feedback]])
    expect(needsAttention([{ id: 'a', severity: 'critical' }, { id: 'b', severity: 'critical' }], reviewed).map((i) => i.id)).toEqual(['b'])
  })
})

describe('marks made before they were shared', () => {
  const storeOf = (o) => {
    const m = new Map(Object.entries(o))
    return { get length() { return m.size }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
  }
  const alarms = { data: { incidents: [{ id: 'a', vehicleId: 'v1', plate: 'KBY 428Q', occurredAt: '2027-01-02T13:59:49Z' }, { id: 'b' }] } }
  beforeEach(() => apiFetch.mockReset())

  it('reads every old list and skips a broken one', () => {
    expect([...oldMarks(storeOf({ 'ft-dashcam-reviewed:vss:x': '["a"]', 'ft-dashcam-reviewed:vss:y': '["c"]', 'ft-dashcam-reviewed:vss:z': '{', other: '["d"]' }))]).toEqual(['a', 'c'])
  })

  it('sends only this organisation’s alarms, once, and leaves the old list', async () => {
    const store = storeOf({ 'ft-dashcam-reviewed:vss:x': '["a","gone"]' })
    apiFetch.mockResolvedValueOnce(alarms).mockResolvedValueOnce({})
    expect(await carryOverMarks('o1', store)).toBe(true)
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({ alarms: [{ alarmId: 'a', vehicleId: 'v1', plate: 'KBY 428Q', alarmAt: '2027-01-02T13:59:49.000Z' }] })
    expect(store.getItem('ft-dashcam-reviewed:vss:x')).toBe('["a","gone"]')
    expect(await carryOverMarks('o1', store)).toBe(false)
    expect(apiFetch).toHaveBeenCalledTimes(2)
  })

  it('a failure is tried again', async () => {
    const store = storeOf({ 'ft-dashcam-reviewed:vss:x': '["a"]' })
    apiFetch.mockResolvedValueOnce(alarms).mockRejectedValueOnce(new Error('down'))
    await expect(carryOverMarks('o1', store)).rejects.toThrow('down')
    apiFetch.mockResolvedValueOnce(alarms).mockResolvedValueOnce({})
    expect(await carryOverMarks('o1', store)).toBe(true)
  })

  it('asks nothing when the browser has no old marks', async () => {
    expect(await carryOverMarks('o1', storeOf({}))).toBe(false)
    expect(apiFetch).not.toHaveBeenCalled()
  })
})
