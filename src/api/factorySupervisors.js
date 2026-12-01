// The Scorecard's Supervisors view: each FactorySuite supervisor's work plan
// lines with what the machine ran in each, through fleet-server
// planner/factory-supervisors, for `from`..`to` (both inclusive, at most 31
// days). `{ factory: null }` for an organisation whose FactorySuite factory
// keeps no work plans.

import { apiFetch } from '../services/api'
import { resolveOrgId } from './org'

export async function getFactorySupervisors({ companyId, from, to }) {
  const orgId = await resolveOrgId(companyId)
  if (!orgId) return { factory: null, from, to }
  const q = new URLSearchParams({ from, to })
  const res = await apiFetch(`/api/v1/organisations/${orgId}/planner/factory-supervisors?${q}`)
  return res.data ?? { factory: null, from, to }
}

/** Days a part of a long read covers: a month in one read ran past the server's minute (1 Dec 2026: 61 s, a 500; two weeks 15 s). */
export const SUPERVISOR_PART_DAYS = 7

/**
 * The same over a long range (the Monthly report's month), read a week at a time, one after
 * another, the parts' records put side by side: each line is in one part only. A part that
 * fails fails the read, rather than giving a month with weeks missing.
 */
export async function getFactorySupervisorsInParts({ companyId, from, to, onProgress }) {
  const parts = []
  for (let d = from; d <= to;) {
    const end = new Date(Date.parse(`${d}T00:00:00Z`) + (SUPERVISOR_PART_DAYS - 1) * 86_400_000).toISOString().slice(0, 10)
    parts.push([d, end < to ? end : to])
    d = new Date(Date.parse(`${end}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  }
  const out = { factory: null, from, to, supervisors: [] }
  for (const [i, [a, b]] of parts.entries()) {
    const r = await getFactorySupervisors({ companyId, from: a, to: b })
    if (r.factory) out.factory = r.factory
    out.supervisors.push(...(r.supervisors ?? []))
    onProgress?.({ done: i + 1, total: parts.length })
  }
  return out
}
