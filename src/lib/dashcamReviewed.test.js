import { describe, it, expect, vi } from 'vitest'

vi.mock('../services/api', () => ({ apiFetch: vi.fn(), refreshOnce: vi.fn() }))
import { withReviewed, withoutReviewed } from './dashcamReviewed'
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
