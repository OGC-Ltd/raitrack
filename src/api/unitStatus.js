// Unit Status — every unit in one organisation with how its tracker and its
// dashcam are each doing (operator, 9 Dec 2026). Users › IAM › Unit Status.
//
// THE CONTRACT (fleet-server modules/dashcam/unit-status.service):
//
//   GET /api/v1/vss/unit-status?org=<orgId>
//     → { data: { organisation: { id, name, code } | null,
//                 generatedAt:  ISO,
//                 sweptAt:      ISO | null,   when the stored VSS readings were refreshed
//                 vssListAt:    ISO | null,   when the LIVE device list was fetched
//                 vssReachable: boolean,      false = dashcam columns unknown, not "no"
//                 rows: [ { vehicleId, registration, name,
//                           trackerSource, trackerOnline, trackerLastAt, trackerDot,
//                           dashcamFitted, vssDeviceId, vssChannels,
//                           vssOnline, vssLastOnlineAt, vssDot,
//                           probeFitted, probeLastAt, probeDot } ],
//                 totals: { units, trackerOnline, trackerQuiet, trackerStale,
//                           fitted, notFitted,
//                           vssOnline, vssQuiet, vssStale, vssNever,
//                           probeFitted, probeOnline, probeQuiet,
//                           probeStale, probeNever,
//                           trackerOverdue } } }   last message over a week old,
//                                                  however the dot reads
//
// It shares the dashcam mount, so the organisation travels as ?org= and the
// server decides access exactly as on every /organisations/:orgId route — the
// caller sees only the vehicles in its own scope.
//
// ## Two states per row, never one verdict
//
// A unit's TRACKER and its DASHCAM are different systems that fail
// independently, so each keeps its own dot. The useful management row is the
// one whose tracker is fine and whose camera is dead.
//
// ## Two different ages, both shown
//
// `vssListAt` is when the live device list was fetched — it is cached for ten
// minutes, so the Camera column can be that much behind, and the request time
// would overstate it. `sweptAt` is when the last-connected times were read.
//
// ## vssLastOnlineAt is not live
//
// The last-connected time comes from a nightly sweep: VSS has no bulk call for
// it, so a full pass takes about 11.5 minutes and runs at 03:00. `sweptAt` is
// how old the readings are, and the page shows it so nobody reads the column
// as "now". `vssOnline` IS live.

import { apiFetch } from '../services/api'

/** Where the server serves it. One line to change if the mount moves. */
export const UNIT_STATUS_BASE = '/api/v1/vss'

/** The five states a dot can take, worst last: drives ordering and the legend. */
export const DOTS = ['online', 'quiet', 'stale', 'never', 'unknown']

const DOT_SET = new Set(DOTS)
const dot = (v) => (DOT_SET.has(v) ? v : 'unknown')
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const bool = (v) => (typeof v === 'boolean' ? v : null)
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null)

/** One server row → one table row, every field a known shape. */
const row = (r, i) => ({
  vehicleId:       String(r?.vehicleId ?? `row-${i}`),
  registration:    str(r?.registration),
  name:            String(r?.name ?? '').trim() || '—',
  trackerSource:   String(r?.trackerSource ?? '').trim() || 'unknown',
  trackerOnline:   bool(r?.trackerOnline),
  trackerLastAt:   str(r?.trackerLastAt),
  trackerDot:      dot(r?.trackerDot),
  dashcamFitted:   r?.dashcamFitted === true,
  vssDeviceId:     str(r?.vssDeviceId),
  vssChannels:     num(r?.vssChannels),
  vssOnline:       bool(r?.vssOnline),
  vssLastOnlineAt: str(r?.vssLastOnlineAt),
  vssDot:          dot(r?.vssDot),
  // The fuel probe (operator, 17 Dec 2026): fitted from Wialon's sensor list,
  // and the last frame that carried a level — months back if need be, so a
  // probe silent since October still names its date rather than reading blank.
  probeFitted:     r?.probeFitted === true,
  probeLastAt:     str(r?.probeLastAt),
  probeDot:        dot(r?.probeDot),
})

const ZERO = {
  units: 0,
  trackerOnline: 0, trackerQuiet: 0, trackerStale: 0,
  fitted: 0, notFitted: 0,
  vssOnline: 0, vssQuiet: 0, vssStale: 0, vssNever: 0,
  probeFitted: 0, probeOnline: 0, probeQuiet: 0, probeStale: 0, probeNever: 0,
  trackerOverdue: 0,
}

/**
 * The organisation's unit status.
 * @param {string} orgId
 * @param {{ signal?: AbortSignal }} [o]
 */
export async function fetchUnitStatus(orgId, o = {}) {
  if (!orgId) throw new Error('No organisation chosen')
  // apiFetch resolves to the PARSED BODY and throws an ApiError itself on a
  // failure, so there is no Response to check here.
  const body = await apiFetch(
    `${UNIT_STATUS_BASE}/unit-status?org=${encodeURIComponent(orgId)}`,
    o.signal ? { signal: o.signal } : undefined,
  )
  const d = body?.data ?? {}
  const rows = Array.isArray(d.rows) ? d.rows.map(row) : []
  return {
    organisation: d.organisation ?? null,
    generatedAt:  str(d.generatedAt),
    sweptAt:      str(d.sweptAt),
    vssListAt:    str(d.vssListAt),
    // Absent is treated as reachable: only an explicit false is the warning.
    vssReachable: d.vssReachable !== false,
    rows,
    totals: { ...ZERO, ...(d.totals && typeof d.totals === 'object' ? d.totals : {}) },
  }
}
