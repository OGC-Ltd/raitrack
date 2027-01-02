// Which dashcam alarms have been reviewed, by anyone in the organisation
// (operator, 2 Jan 2027: the mark used to live in the browser that made it, so
// the count stayed at zero for everyone else).
//
// The server answers every alarm with feedback or a "Mark reviewed"
// (api/vssAlarms fetchReviewedAlarms). The Alarms screen and the badge on the
// map's rail share the one query, so marking on the screen lowers the badge at
// once, and another person's mark arrives with the next read.

import { useCallback, useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchReviewedAlarms, setAlarmReviewed } from '../api/vssAlarms'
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

/** The reviewed alarms, id → { id, by, at, feedback }, and whether they could be read. */
export function useDashcamReviewed(orgId, enabled = true) {
  const q = useQuery({ ...reviewedQuery(orgId), enabled: Boolean(enabled && orgId) })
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
