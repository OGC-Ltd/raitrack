// The Alarms tab badge: today's warning and critical dashcam alarms not yet
// reviewed by anyone in the organisation.
//
// Same query as the Alarms screen on "Today" (api/vssAlarms vssIncidentsQuery),
// so the two never disagree and the backend is asked once. Returns null when
// disabled, not known yet, or the reviewed alarms could not be read — the caller shows no badge.

import { useQuery } from '@tanstack/react-query'
import { vssIncidentsQuery } from '../api/vssAlarms'
import { needsAttention } from '../lib/dashcamIncidents'
import { useDashcamReviewed } from '../lib/dashcamReviewed'

export function useVssBadge(orgId, enabled) {
  const { reviewed, ready } = useDashcamReviewed(orgId, enabled)
  const { data } = useQuery({ ...vssIncidentsQuery(orgId, 'today'), enabled: Boolean(enabled && orgId) })
  if (!enabled || !data || !ready) return null
  const waiting = needsAttention(data, reviewed)
  return { open: waiting.length, critical: waiting.filter((i) => i.severity === 'critical').length }
}
