// Org-level PDF reports, rendered by the fleet-server template engine
// (server/src/modules/reports) — one canonical report design for every
// organisation and section (analytics | drivers | maintenance), matching the
// "Fleet Analytics Report" sample. The per-entity sub-reports (single driver,
// single vehicle, depot) still come from utils/pdfReport.js, which follows the
// same visual system.

import { resolveOrgId } from './org'
import { apiFetch, apiFetchBlob } from '../services/api'
import { saveFile } from './tripReport'

const BASE = import.meta.env.VITE_API_URL || ''

/**
 * Download a server-rendered report PDF for the active company's org.
 * @param {object} o
 * @param {string} o.companyId fleettrack company slug ("sukari")
 * @param {'analytics'|'drivers'|'maintenance'} o.kind
 * @param {number} [o.days]    trailing window (server clamps to 1..366)
 * @param {string} o.filename  save-as name, e.g. "Sukari-Analytics-Report.pdf"
 */
export async function downloadOrgReportPdf({ companyId, kind, days = 30, filename }) {
  const orgId = await resolveOrgId(companyId)
  if (!orgId) throw new Error('This company has no backend organisation to report on')
  const res = await fetch(`${BASE}/api/v1/organisations/${orgId}/reports/pdf/${kind}?days=${days}`)
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.message ?? `Report download failed (HTTP ${res.status})`)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/**
 * The movement report (fleet-server reports/movement-report) as data: where
 * every unit was when the window ended and whether it was heading to or from
 * MORL over it, for the Reports page's Movements table. A window is
 * from–to (epoch ms, a day at most): the last hours, or one day's hours.
 */
export async function loadMovementReport({ orgId, from, to, offline = false }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/movements?from=${Math.round(from)}&to=${Math.round(to)}${offline ? '&offline=1' : ''}`)
  return res.data
}

/** The events picked onto a window of the Movements report (lib/movementEvents): `{ events, notes }`. */
export async function loadMovementEvents({ orgId, from, to, kinds }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/movements/events?from=${Math.round(from)}&to=${Math.round(to)}&kinds=${kinds.join(',')}`)
  return res.data
}

/** Each trip signed back in on a fleet day (YYYY-MM-DD), with its fuel and distance. */
export async function loadTatFuelReport({ orgId, day }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/tat-fuel?day=${encodeURIComponent(day)}`)
  return res.data
}

/**
 * Reports worked out on the server over a range of fleet days, `from` and `to`
 * as YYYY-MM-DD, both included (fleet-server reports/range-reports).
 */
async function rangeReport(path, { orgId, from, to }) {
  if (!orgId) throw new Error('No organisation selected');
  const q = new URLSearchParams({ from, to });
  return (await apiFetch(`/api/v1/organisations/${orgId}/reports/${path}?${q}`)).data;
}
/** Per unit: distance, start and end tank, refills, theft, consumed, km/L and the target. */
export const loadFuelConsumptionRate = (o) => rangeReport('fuel-consumption-rate', o);
/**
 * Each unit's distance over one fleet day by its tracker's odometer (fleet-server
 * reports/unit-distance): read from the stored readings, pulled from Wialon and stored
 * where there are none. `pending` units are still being pulled: ask again.
 * @returns {Promise<{ day, rows: { vehicleId, distanceKm, source, pending }[], pending: number }>}
 */
export async function loadUnitDistance({ orgId, day, vehicleIds }) {
  if (!orgId) throw new Error('No organisation selected');
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/unit-distance`, {
    method: 'POST', body: JSON.stringify({ day, vehicleIds }),
  });
  return res.data;
}
/**
 * Each unit's odometer at each moment (fleet-server reports/odometer-at), for a trip's
 * distance between consecutive tickets. `pending` points are still being pulled: ask again.
 * @returns {Promise<{ readings: { vehicleId, at, odometerM: number|null, pending: boolean }[], pending: number }>}
 */
export async function loadOdometerAt({ orgId, points }) {
  if (!orgId) throw new Error('No organisation selected');
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/odometer-at`, {
    method: 'POST', body: JSON.stringify({ points }),
  });
  return res.data;
}
/** Dashcam alarms per unit by kind; `partial` when the dashcam server gave only part. */
export const loadAlarmDistribution = (o) => rangeReport('alarm-distribution', o);
/** The Unauthorized Passengers incidents, with when each was shared. */
export const loadUnauthorizedPassengers = (o) => rangeReport('unauthorized-passengers', o);

/** The recovery vehicles' daily distance, GPS route, fuel and stops. */
export async function loadRecoveryReport({ orgId, day, vehicle }) {
  if (!orgId) throw new Error('No organisation selected')
  const selectedVehicle = vehicle ? `&vehicle=${encodeURIComponent(vehicle)}` : ''
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/recovery?day=${encodeURIComponent(day)}${selectedVehicle}`)
  return res.data
}

/** Download the server-rendered daily recovery report. */
export async function downloadRecoveryReport({ orgId, day, vehicle, landscape = false }) {
  if (!orgId) throw new Error('No organisation selected')
  const orientation = landscape ? '&landscape=1' : ''
  const selectedVehicle = vehicle ? `&vehicle=${encodeURIComponent(vehicle)}` : ''
  return apiFetchBlob(`/api/v1/organisations/${orgId}/reports/recovery.pdf?day=${encodeURIComponent(day)}${selectedVehicle}${orientation}`)
}

/** A unit's days in 20 km sections, as the server's PDF (YYYY-MM-DD, up to 7 days). `sections: false`: each day's cover and table only. */
export async function downloadTripBreakdown({ orgId, vehicleId, from, to, sections = true }) {
  if (!orgId) throw new Error('No organisation selected')
  const q = `vehicleId=${encodeURIComponent(vehicleId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to ?? from)}${sections ? '' : '&sections=false'}`
  return apiFetchBlob(`/api/v1/organisations/${orgId}/reports/trip-breakdown.pdf?${q}`)
}

/** Each unit that went over its limit on a fleet day (YYYY-MM-DD). */
/** Every dashcam-fitted unit of the organisation, working or not (snapshot). */
export async function loadDashcamHealth({ orgId }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/dashcam-health`)
  return res.data
}

/** Every active unit: GPS tracker and dashcam, fitted and working (snapshot). */
export async function loadFleetRegister({ orgId }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/fleet-register`)
  return res.data
}

/** Each time a unit's fuel probe was disconnected, over fleet days. */
export async function loadProbeReport({ orgId, from, to, vehicleId }) {
  if (!orgId) throw new Error('No organisation selected')
  // vehicleId: that one unit only (the Sensor Monitor's fault history).
  const unit = vehicleId ? `&vehicleId=${encodeURIComponent(vehicleId)}` : ''
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/probe-disconnections?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${unit}`)
  return res.data
}

/** Pages of the fuel ledger read at most for Fuel filled: 200 a page, 6,000 rows. */
const MAX_FILL_PAGES = 30

/**
 * Fuel filled (Movements › Fuel): the fuel ledger's rows over fleet days `from`
 * to `to`, both whole days in Nairobi (fleet-server fuel/fillings, which the
 * page joins into refuels, lib/fuelFilledReport). `capped` when the page limit
 * stopped the read short.
 */
export async function loadFuelFillings({ orgId, from, to }) {
  if (!orgId) throw new Error('No organisation selected')
  const start = new Date(`${from}T00:00:00+03:00`).toISOString()
  // fuel/fillings reads `to` inclusive: stop a millisecond before the next midnight
  const end = new Date(Date.parse(`${to}T00:00:00+03:00`) + 86_400_000 - 1).toISOString()
  const fills = []
  let cursor = null
  for (let page = 0; page < MAX_FILL_PAGES; page++) {
    const q = new URLSearchParams({ from: start, to: end, limit: '200', ...(cursor ? { cursor } : {}) })
    const res = await apiFetch(`/api/v1/organisations/${orgId}/fuel/fillings?${q}`)
    fills.push(...(res.data ?? []))
    cursor = res.meta?.cursor ?? null
    if (!res.meta?.hasNextPage || !cursor) return { fills, capped: false }
  }
  return { fills, capped: true }
}

/**
 * A sheet's units' refuels over whole Nairobi days `from` to `to`, off the
 * fuel ledger (fleet-server fuel/probe-fills, each refuel once):
 * { coveredFrom, units: [{ plate, vehicle, note, fills: [{ at, litres, beforeL, afterL, rows }] }] }.
 */
export async function loadProbeFills({ orgId, plates, from, to }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/fuel/probe-fills`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plates, from, to }),
  })
  return res.data
}

export async function loadSpeedReport({ orgId, day }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/speed?day=${encodeURIComponent(day)}`)
  return res.data
}

/**
 * The Tankers Report at `to` (operator, 2–4 Nov 2026), made on the server:
 * `units` are the tankers off the fleet list, { key, plate, vehicleIds }.
 */
export async function loadTankersReport({ orgId, units, to }) {
  if (!orgId) throw new Error('No organisation selected')
  const res = await apiFetch(`/api/v1/organisations/${orgId}/reports/tankers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ units, ...(to != null ? { to: Math.round(to) } : {}) }),
  })
  return res.data
}

/**
 * A report the page made, drawn on the server (operator, 4 Nov 2026), `{ blob, filename }`.
 * @param {'dormant-assets'|'geofences'|'tat-fuel'|'speed'|'deliveries'} o.kind
 */
export async function makeReportPdf({ orgId, kind, body, landscape = false }) {
  if (!orgId) throw new Error('No organisation selected')
  const { blob, filename } = await apiFetchBlob(`/api/v1/organisations/${orgId}/reports/${kind}.pdf?landscape=${landscape ? 1 : 0}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { blob, filename: filename ?? 'Report.pdf' }
}

/** A report as edited on its page (lib/reportDocs), drawn from the sheet: `{ blob, filename }`. */
export async function makeReportDoc({ orgId, doc, landscape = false }) {
  if (!orgId) throw new Error('No organisation selected')
  const { blob, filename } = await apiFetchBlob(`/api/v1/organisations/${orgId}/reports/document.pdf?landscape=${landscape ? 1 : 0}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(doc),
  })
  return { blob, filename: filename ?? `${doc.filename}.pdf` }
}

/**
 * The PDF of the movement report as the operator edited it (lib/movementReport
 * pdfRequest), or of several ({ reports }: one window a day over a range of
 * days): the server draws it on the letterhead; this saves the file.
 */
/** The PDF of the movement report as edited, `{ blob, filename }`: to preview, then save. */
export async function makeEditedMovementReport({ orgId, request, landscape = false }) {
  if (!orgId) throw new Error('No organisation selected')
  const { blob, filename } = await apiFetchBlob(`/api/v1/organisations/${orgId}/reports/movements.pdf${landscape ? '?landscape=1' : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  return { blob, filename: filename ?? 'Movement report.pdf' }
}

export async function downloadEditedMovementReport({ orgId, request }) {
  const { blob, filename } = await makeEditedMovementReport({ orgId, request })
  saveFile(blob, filename)
}
