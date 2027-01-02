// Which dashcam alarms have been reviewed, by anyone in the organisation
// (operator, 2 Jan 2027: the mark used to live in the browser that made it, so
// the count stayed at zero for everyone else).
//
// The server answers every alarm with feedback or a "Mark reviewed"
// (api/vssAlarms fetchReviewedAlarms). The Alarms screen and the badge on the
// map's rail share the one query, so marking on the screen lowers the badge at
// once, and another person's mark arrives with the next read.

import { useCallback, useEffect, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchReviewedAlarms, fetchVssIncidents, sendOldMarks, setAlarmReviewed } from '../api/vssAlarms'
import { INCIDENTS_REFRESH_MS, sinceFor } from './dashcamIncidents'

/** Always the page's longest window, so its three periods share one read. */
export const reviewedQuery = (orgId) => ({
  queryKey: ['vss', 'reviewed', orgId],
  queryFn: ({ signal }) => fetchReviewedAlarms({ orgId, sinceIso: sinceFor('7d'), signal }),
  enabled: Boolean(orgId),
  refetchInterval: INCIDENTS_REFRESH_MS,
  staleTime: INCIDENTS_REFRESH_MS / 2,
})

/** The list with one alarm reviewed. Feedback outranks a mark. */
export function withReviewed(list, entry) {
  const held = (list ?? []).find((r) => r.id === entry.id)
  if (held && (held.feedback || !entry.feedback)) return list
  return [entry, ...(list ?? []).filter((r) => r.id !== entry.id)]
}

/** The list with one alarm's mark taken off; one with feedback stays reviewed. */
export function withoutReviewed(list, id) {
  return (list ?? []).filter((r) => r.id !== id || r.feedback)
}

// ── marks made before they were shared ──────────────────────────────────────
// They are in the browser that made them and nowhere else. The first time that
// browser opens the site, its marks on the last 7 days' alarms (all the page
// shows) go to the server, once per organisation. They are left in the browser
// too. Every old list is read, and only this organisation's alarms are sent.

const OLD_MARKS = 'ft-dashcam-reviewed:vss:'
const sentKey = (orgId) => `ft-dashcam-reviewed-sent:${orgId}`
const sending = new Set()

/** Every alarm id marked in this browser before the marks were shared. */
export function oldMarks(store) {
  const ids = new Set()
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (!k?.startsWith(OLD_MARKS)) continue
    try { for (const id of JSON.parse(store.getItem(k) || '[]')) ids.add(String(id)) } catch { /* not a list */ }
  }
  return ids
}

/** Send this browser's old marks, once. True when some were sent; a failure is tried again on the next visit. */
export async function carryOverMarks(orgId, store) {
  if (!orgId || !store || sending.has(orgId) || store.getItem(sentKey(orgId))) return false
  const ids = oldMarks(store)
  if (!ids.size) return false
  sending.add(orgId)
  try {
    const alarms = (await fetchVssIncidents({ orgId, sinceIso: sinceFor('7d') })).filter((a) => ids.has(a.id))
    if (alarms.length) await sendOldMarks(orgId, alarms)
    store.setItem(sentKey(orgId), '1')
    return alarms.length > 0
  } finally { sending.delete(orgId) }
}

/** The reviewed alarms, id → { id, by, at, feedback }, and whether they could be read. */
export function useDashcamReviewed(orgId, enabled = true) {
  const qc = useQueryClient()
  const q = useQuery({ ...reviewedQuery(orgId), enabled: Boolean(enabled && orgId) })
  const served = q.isSuccess
  useEffect(() => {
    if (!enabled || !served) return
    let store = null
    try { store = window.localStorage } catch { return }
    carryOverMarks(orgId, store)
      .then((sent) => { if (sent) qc.invalidateQueries({ queryKey: ['vss', 'reviewed', orgId] }) })
      .catch(() => { /* tried again on the next visit */ })
  }, [enabled, served, orgId, qc])
  const reviewed = useMemo(() => new Map((q.data ?? []).map((r) => [r.id, r])), [q.data])
  return { reviewed, ready: q.data != null, isError: q.isError && q.data == null, refetch: q.refetch }
}

/**
 * Mark an alarm, or take its mark off: shown at once, put back if the server
 * refuses. `noteFeedback` shows an alarm as reviewed when its feedback is saved.
 */
export function useMarkReviewed(orgId) {
  const qc = useQueryClient()
  const key = useMemo(() => ['vss', 'reviewed', orgId], [orgId])
  const m = useMutation({
    mutationFn: ({ inc, plate, on }) => setAlarmReviewed(orgId, inc, plate, on),
    onMutate: async ({ inc, on }) => {
      await qc.cancelQueries({ queryKey: key })
      qc.setQueryData(key, (old) => (on
        ? withReviewed(old, { id: inc.id, by: '', at: new Date().toISOString(), feedback: false })
        : withoutReviewed(old, inc.id)))
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  const noteFeedback = useCallback((id, entry) => {
    qc.setQueryData(key, (old) => withReviewed(old, { id, by: entry?.by ?? '', at: entry?.at ?? new Date().toISOString(), feedback: true }))
    qc.invalidateQueries({ queryKey: key })
  }, [qc, key])
  return { mark: m.mutate, failedPlate: m.isError ? m.variables?.plate || 'this alarm' : null, noteFeedback }
}
