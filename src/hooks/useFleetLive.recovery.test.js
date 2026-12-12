/**
 * A failed live read must heal itself.
 *
 * The map's Fleet status panel reads `useFleetLive().error`, and with the
 * QueryClient's `retry: 1`, `refetchOnWindowFocus: false` and no interval, an
 * error was permanent until somebody pressed Retry. Every fleet-server deploy
 * swaps the container and serves ~40 s of 502s, so a routine deploy left the
 * map showing a load error indefinitely. Reported from the live site,
 * 12 Dec 2026.
 *
 * These assert the wiring on the two live queries, not the helpers in
 * isolation: a predicate that is correct but not attached fixes nothing.
 */
import { describe, it, expect } from 'vitest'
import { orgIdQuery, vehiclesQuery } from './useFleetLive'

const err = (status) => Object.assign(new Error(`HTTP ${status}`), { status })
const errored = { state: { status: 'error' } }
const ok = { state: { status: 'success' } }

describe.each([
  ['orgIdQuery', () => orgIdQuery('menengai')],
  ['vehiclesQuery', () => vehiclesQuery('menengai', 'org-1')],
])('%s recovers on its own', (_name, make) => {
  it('rides out a container swap instead of showing an error', () => {
    const { retry } = make()
    // 1+2+4+8+16s of backoff ~= 31s, which covers the ~40s swap closely
    // enough that the first attempts land after it.
    expect(retry(0, err(502))).toBe(true)
    expect(retry(4, err(502))).toBe(true)
    expect(retry(5, err(502))).toBe(false)
  })

  it('retries a network failure with no status at all', () => {
    const { retry } = make()
    expect(retry(0, new TypeError('Failed to fetch'))).toBe(true)
    expect(retry(0, undefined)).toBe(true)
  })

  it.each([400, 401, 403, 404, 422])('does not retry a %i', (status) => {
    // 401 has its own refresh-and-replay inside apiFetch; 403 and 404 will not
    // become a different answer however often they are asked.
    expect(make().retry(0, err(status))).toBe(false)
  })

  it('keeps asking while the error is showing', () => {
    expect(make().refetchInterval(errored)).toBe(15_000)
  })

  it('does not poll once it is healthy', () => {
    // The stream keeps the snapshot current; a standing interval here would be
    // a second source of truth and a needless read every 15s per tab.
    expect(make().refetchInterval(ok)).toBe(false)
  })
})
