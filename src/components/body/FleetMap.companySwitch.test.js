/**
 * The company-switch reset block runs DURING RENDER, not in a callback.
 *
 * That makes it unlike every other place in this file that calls a setter: a
 * `const` declared after the block is still in its temporal dead zone when the
 * block executes, so the call throws
 * "Cannot access 'setX' before initialization". The Map error boundary catches
 * it, and the whole map is replaced by "Map failed to load" until the boundary
 * is remounted — which is why it looked like a load failure that only Retry
 * could clear.
 *
 * That shipped in v3.6.5 as `setSiteCam`, declared 129 lines below the block.
 * ESLint did not catch it: `no-use-before-define` is not configured, and the
 * other seven use-before-define sites in this file are all inside callbacks or
 * effects, where it is harmless.
 *
 * So this asserts the one property that actually matters: every setter the
 * block calls is declared above it.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = readFileSync(fileURLToPath(new URL('./FleetMap.jsx', import.meta.url)), 'utf8')

describe('the company-switch reset block', () => {
  const start = src.indexOf('if (selectionCompanyId !== activeCompanyId) {')

  it('is still there and still runs during render', () => {
    expect(start).toBeGreaterThan(-1)
    // Not inside a useEffect/useCallback: the nearest hook opening before it
    // must not be unclosed. Cheap proxy: the line itself is at component body
    // indentation (two spaces), not nested in a callback.
    expect(src.slice(start - 3, start)).toBe('\n  ')
  })

  it('calls only setters declared above it', () => {
    const block = src.slice(start, src.indexOf('\n  }', start))
    const setters = [...block.matchAll(/\b(set[A-Z]\w*)\(/g)].map((m) => m[1])
    expect(setters.length).toBeGreaterThan(5)   // guard against matching nothing

    const late = setters.filter((fn) => {
      // declarations align their setters, e.g. `[playbackId,  setPlaybackId]`
      const decl = src.search(new RegExp(`,\\s*${fn}\\s*\\]`))
      return decl === -1 || decl > start
    })
    expect(late, `declared after the block, so they throw on a company switch: ${late.join(', ')}`).toEqual([])
  })
})
