// Dashcam Alarms — opened from the camera button on the map's tool rail, for
// organisations whose vehicles carry Control Tech (VSS) cameras.
// usePermissions grants the page ('vss:alarms') only where the backend
// reports at least one camera.
//
// Layout: an inbox. The alarms on the left, the selected one on the right —
// its clip or snapshot first (the evidence is what the page is for), then the
// facts and a small map. Built from the same parts as Alerts and Sensor
// Monitor (TableToolbar, FilterBar, the sp4 chips, pills and EmptyNote), so it
// reads as one of the app's pages rather than a page of its own.
//
// Data: api/vssAlarms — the backend searches VSS for the organisation's
// alarms that came with evidence, and serves each clip and snapshot through
// its own file route (seeking supported), so no VSS link or token ever reaches
// the browser. A file that fails says why. An alarm is reviewed once anyone
// gives feedback on it or marks it (lib/dashcamReviewed), for everyone; the page
// opens on those still waiting.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import '../body/SensorPanel.css'
import './SystemScreen.css'
import './DashcamIncidentsScreen.css'
import { useAppActions, useCompanies } from '../../context/AppContext'
import { useFleetLiveShared } from '../../context/FleetLiveContext'
import { usePlaceName } from '../../hooks/usePlaceName'
import { CATEGORIES, RANGES } from '../../lib/dashcamIncidents'
import { vssIncidentsQuery, ensureVssSession, VERDICTS, verdictWord, fetchAlarmFeedback, postAlarmFeedback } from '../../api/vssAlarms'
import { useDashcamReviewed, useMarkReviewed } from '../../lib/dashcamReviewed'
import { diagnoseMedia } from '../../lib/mediaDiagnose'
import { loadMapEngine, maps as mapsNs } from '../../lib/mapEngine'
import { installOsmBase, OSM_TYPE_ID, OSM_ATTRIBUTION } from '../../lib/osmBase'
import { getSpeedingIncidents } from '../../api/incidents'
import { apiFetch } from '../../services/api'
import { spriteKind } from '../../lib/vehicleMap'
import { markerIconHtml, makeDomMarkerClass } from '../body/FleetMap'
import MapStatusBar from '../body/MapStatusBar'
import TableToolbar from '../body/TableToolbar'
import FilterBar from '../body/FilterBar'
import EmptyNote from '../shared/EmptyNote'

const UPLOAD_GRACE_MS = 15 * 60_000     // a clip younger than this may still be uploading
const NONE = []

// ── small helpers ───────────────────────────────────────────────────────────

const two = (n) => String(n).padStart(2, '0')
const clock = (ms) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}` }
const clockSec = (ms) => { const d = new Date(ms); return `${clock(ms)}:${two(d.getSeconds())}` }
function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate() }
function whenLabel(ms) {
  if (ms == null) return '-'
  const d = new Date(ms), now = new Date()
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (sameDay(d, now)) return `Today ${clockSec(ms)}`
  if (sameDay(d, y)) return `Yesterday ${clockSec(ms)}`
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${clockSec(ms)}`
}
function rowTime(ms) {
  if (ms == null) return ''
  const d = new Date(ms)
  return sameDay(d, new Date()) ? clock(ms) : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${clock(ms)}`
}

/** Each severity as a word and the app's pill tone for it — never colour alone. */
const SEVERITY = {
  critical:      { word: 'Critical', pill: 'inc'  },
  warning:       { word: 'Warning',  pill: 'warn' },
  informational: { word: 'Info',     pill: 'none' },
}

/** Who has looked: the page's third filter. */
const REVIEW = [
  { key: 'all',      label: 'All'      },
  { key: 'waiting',  label: 'Waiting'  },
  { key: 'reviewed', label: 'Reviewed' },
]

/** "Reviewed by Fleet 5 · Today 18:47:56", or just "Reviewed" for a mark from before names were kept. */
const reviewedBy = (r) => (r.by ? [`Reviewed by ${r.by}`, r.at ? whenLabel(Date.parse(r.at)) : null].filter(Boolean).join(' · ') : 'Reviewed')

const EMPTY_REVIEW = {
  all:      { icon: 'ti-video-off',     title: 'No Dashcam Alarms', sub: 'No camera raised an alarm with evidence in this period.' },
  waiting:  { icon: 'ti-circle-check',  title: 'Nothing Waiting',   sub: 'Every alarm in this period has been reviewed.' },
  reviewed: { icon: 'ti-eye-off',       title: 'Nothing Reviewed',  sub: 'No alarm in this period has been marked reviewed yet.' },
}

/** Everything the alarm carries to look at: clips first, then snapshots. */
function mediaOf(inc) {
  const videos = (inc.videos ?? []).map((v) => ({ ...v, kind: 'video' }))
  const photos = (inc.photos ?? []).map((p, i, all) => ({
    ...p, kind: 'photo',
    label: videos.length || all.length > 1 ? `Snapshot · ${p.label}` : 'Snapshot',
  }))
  return [...videos, ...photos]
}

const isFresh = (inc) => inc.occurredMs != null && Date.now() - inc.occurredMs < UPLOAD_GRACE_MS

// ── the screen ──────────────────────────────────────────────────────────────

export default function DashcamIncidentsScreen() {
  const { activeCompany } = useCompanies()
  const company = activeCompany?.short || activeCompany?.name || 'this organisation'
  const { setSelectedVehicleId, setPendingFocusId, setMobileActiveTab, setDesktopActiveTab } = useAppActions()
  const { vehicles = [], orgId } = useFleetLiveShared()

  const [range, setRange] = useState('today')
  const [category, setCategory] = useState('all')
  const [review, setReview] = useState('waiting')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  // Shared with the rail's count (hooks/useVssBadge): a mark here lowers it at once.
  const { reviewed, ready: reviewedReady, isError: reviewedError, refetch: refetchReviewed } = useDashcamReviewed(orgId)
  const { mark, failedPlate, noteFeedback } = useMarkReviewed(orgId)

  // A different organisation is a different inbox.
  useEffect(() => { setSearch(''); setSelectedId(null); setCategory('all'); setReview('waiting') }, [orgId])

  const q = useQuery({
    ...vssIncidentsQuery(orgId, range),
    placeholderData: keepPreviousData,
    retry: 1,
  })
  const all = useMemo(() => q.data ?? NONE, [q.data])

  const byVehicle = useMemo(() => new Map(vehicles.map((v) => [v.vehicleId, v])), [vehicles])
  const plateOf = (inc) => byVehicle.get(inc.vehicleId)?.id ?? inc.plate
  const driverOf = (inc) => {
    const d = byVehicle.get(inc.vehicleId)?.driver
    return d && d !== 'Unassigned' ? d : null
  }

  // Search narrows first; the chips then count within what is left, so every
  // number on a chip is what pressing it would show.
  const term = search.trim().toLowerCase()
  const searched = useMemo(() => (term
    ? all.filter((i) => [plateOf(i), driverOf(i), i.label].some((f) => String(f ?? '').toLowerCase().includes(term)))
    : all), [all, term, byVehicle]) // eslint-disable-line react-hooks/exhaustive-deps
  const inReview = (i, key) => key === 'all' || (key === 'reviewed') === reviewed.has(i.id)
  const counts = useMemo(() => {
    const kind = { all: 0 }, rev = { all: 0, waiting: 0, reviewed: 0 }
    for (const cat of CATEGORIES) kind[cat.key] = 0
    for (const i of searched) {
      if (inReview(i, review)) { kind.all++; kind[i.category] = (kind[i.category] ?? 0) + 1 }
      if (category === 'all' || i.category === category) {
        rev.all++
        rev[reviewed.has(i.id) ? 'reviewed' : 'waiting']++
      }
    }
    return { kind, rev }
  }, [searched, review, category, reviewed]) // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(
    () => searched.filter((i) => (category === 'all' || i.category === category) && inReview(i, review)),
    [searched, category, review, reviewed], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const waiting = list.filter((i) => !reviewed.has(i.id)).length
  const critical = list.filter((i) => i.severity === 'critical' && !reviewed.has(i.id)).length

  // Keep a selection: the first row when nothing (or something filtered away) is picked.
  const selected = list.find((i) => i.id === selectedId) ?? list[0] ?? null
  useEffect(() => { if (selected && selected.id !== selectedId) setSelectedId(selected.id) }, [selected, selectedId])

  // Once reviewed, an alarm leaves the Waiting list: the next one takes its place.
  const stepPast = (id) => {
    if (review !== 'waiting') return
    const at = list.findIndex((i) => i.id === id)
    const next = (list[at + 1] ?? list[at - 1])?.id ?? null
    setSelectedId((now) => (now === id ? next : now))   // not when the person has moved on already
  }
  const onReviewed = (inc) => {
    const on = !reviewed.has(inc.id)
    if (on) stepPast(inc.id)
    mark({ inc, plate: plateOf(inc), on })
  }
  const onFeedback = (inc, entry) => { stepPast(inc.id); noteFeedback(inc.id, entry) }

  // Up and down move through the inbox from anywhere in the list.
  const listRef = useRef(null)
  const onListKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const at = list.findIndex((i) => i.id === selected?.id)
    const next = list[Math.min(list.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]
    if (!next) return
    setSelectedId(next.id)
    listRef.current?.querySelector(`[data-id="${CSS.escape(next.id)}"]`)?.focus()
  }

  const openOnMap = (inc) => {
    const plate = plateOf(inc)
    setSelectedVehicleId(plate)
    setPendingFocusId(plate)
    setMobileActiveTab('map')
    setDesktopActiveTab('fleet')
  }

  const activeCount = (category !== 'all') + (review !== 'waiting') + (range !== 'today')
  const rangeWord = RANGES.find((r) => r.key === range)?.label ?? ''

  let body
  if (q.isPending || (!reviewedReady && !reviewedError)) {
    body = (
      <EmptyNote icon="ti-loader-2" tone="busy" title="Reading the Dashcam Alarms">
        {company}’s cameras, {rangeWord.toLowerCase()}.
      </EmptyNote>
    )
  } else if (q.isError && !all.length) {
    body = (
      <EmptyNote icon="ti-alert-triangle" tone="error" title="The Alarms Could Not Be Loaded"
                 action={{ label: 'Try again', onClick: () => q.refetch() }}>
        {q.error?.message ?? 'The video server did not answer.'}
      </EmptyNote>
    )
  } else if (list.length === 0) {
    const e = EMPTY_REVIEW[all.length ? review : 'all']
    body = (
      <EmptyNote icon={term ? 'ti-search' : e.icon} title={term ? 'No Matching Alarms' : e.title}
                 tone={term ? 'info' : 'ok'}
                 action={term ? { label: 'Clear search', onClick: () => setSearch('') } : null}>
        {term ? `Nothing matches “${search.trim()}” here.` : e.sub}
      </EmptyNote>
    )
  } else {
    body = (
      <div className="dci-bench">
        <div ref={listRef} className={`dci-list${q.isPlaceholderData ? ' dci-list--stale' : ''}`}
             role="list" aria-label="Dashcam alarms" onKeyDown={onListKey}>
          {list.map((i) => (
            <AlarmRow key={i.id} inc={i} on={selected?.id === i.id} reviewed={reviewed.has(i.id)}
                      plate={plateOf(i)} driver={driverOf(i)} onClick={() => setSelectedId(i.id)} />
          ))}
        </div>
        <section className="dci-detail" aria-label="Selected alarm">
          {selected && (
            <Detail key={selected.id} inc={selected} orgId={orgId} company={company}
                    vehicle={byVehicle.get(selected.vehicleId)} plate={plateOf(selected)} driver={driverOf(selected)}
                    reviewed={reviewed.get(selected.id) ?? null} onReviewed={() => onReviewed(selected)}
                    onFeedback={(entry) => onFeedback(selected, entry)}
                    onMap={() => openOnMap(selected)}
                    onUnit={() => setSearch(plateOf(selected))} unitFiltered={term === String(plateOf(selected)).toLowerCase()} />
          )}
        </section>
      </div>
    )
  }

  return (
    <div className="sp4-root sys-root dci-root">
      <div className="sp4-body">
        <TableToolbar
          summary={
            <>
              <b>{list.length}</b> alarm{list.length === 1 ? '' : 's'} · {rangeWord}
              {waiting > 0 && <> · <b>{waiting}</b> waiting</>}
              {critical > 0 && <> · <b className="dci-crit-n">{critical}</b> critical</>}
              {q.isFetching && !q.isPending && <span className="sp4-muted"> · updating…</span>}
              {failedPlate && <span className="dci-fb__err" role="alert"> · The review of {failedPlate} was not saved. Try again.</span>}
              {reviewedError && (
                <span className="dci-fb__err" role="alert"> · Reviewed alarms could not be loaded.{' '}
                  <button type="button" className="dci-fb__link" onClick={() => refetchReviewed()}>Try again</button>
                </span>
              )}
            </>
          }
          loading={q.isFetching}
          onReload={() => { q.refetch(); refetchReviewed() }}
          actions={(
            <button type="button" className="sp4-ghost-btn" onClick={() => setDesktopActiveTab('fleet')}>
              <i className="ti ti-arrow-left" aria-hidden="true" /> Live Map
            </button>
          )}
        />

        <FilterBar
          label="Filters"
          activeCount={activeCount}
          peek={(
            <div className="sp4-search-wrap dci-search">
              <svg className="sp4-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input className="sp4-search" type="text" placeholder="Plate, driver or alarm…" aria-label="Search a plate, driver or alarm"
                     value={search} onChange={(e) => setSearch(e.target.value)} />
              {search && <button type="button" className="sp4-search-clear" aria-label="Clear search" onClick={() => setSearch('')}>✕</button>}
            </div>
          )}
        >
          <div className="sp4-filter-group">
            <span className="sp4-filter-label">Alarm</span>
            <Chip on={category === 'all'} onClick={() => setCategory('all')} n={counts.kind.all}>All</Chip>
            {CATEGORIES.filter((c) => c.key !== 'other' || counts.kind.other > 0).map((c) => (
              <Chip key={c.key} on={category === c.key} onClick={() => setCategory(c.key)} n={counts.kind[c.key]}>{c.label}</Chip>
            ))}
          </div>
          <div className="sp4-filter-group">
            <span className="sp4-filter-label">Review</span>
            {REVIEW.map((r) => (
              <Chip key={r.key} on={review === r.key} onClick={() => setReview(r.key)} n={counts.rev[r.key]}>{r.label}</Chip>
            ))}
          </div>
          <div className="sp4-filter-group">
            <span className="sp4-filter-label">Period</span>
            {RANGES.map((r) => (
              <Chip key={r.key} on={range === r.key} onClick={() => setRange(r.key)}>{r.label}</Chip>
            ))}
          </div>
        </FilterBar>

        {body}
      </div>
    </div>
  )
}

function Chip({ on, onClick, children, n, title }) {
  return (
    <button type="button" className={'sp4-filter-chip' + (on ? ' sp4-filter-chip--on' : '')}
            aria-pressed={on} onClick={onClick} title={title}>
      {children}
      {n != null && <span className="sys-chip-n">{n}</span>}
    </button>
  )
}

function AlarmRow({ inc, on, reviewed, plate, driver, onClick }) {
  const sev = SEVERITY[inc.severity] ?? SEVERITY.warning
  const fresh = isFresh(inc)
  const media = inc.hasClip
    ? (fresh ? { icon: 'ti-clock', word: 'Uploading' } : { icon: 'ti-player-play', word: 'Clip' })
    : inc.hasPhoto ? { icon: 'ti-photo', word: 'Snapshot' } : null
  const sub = [driver, inc.speed != null ? `${inc.speed} km/h` : null].filter(Boolean).join(' · ')
  return (
    <div role="listitem" className="dci-row-wrap">
      <button type="button" data-id={inc.id}
              className={`dci-row dci-row--${inc.severity}${on ? ' dci-row--on' : ''}${reviewed ? ' dci-row--done' : ''}`}
              onClick={onClick} aria-current={on || undefined}
              aria-label={`${inc.label}, ${sev.word}, ${plate}${sub ? `, ${sub}` : ''}, ${whenLabel(inc.occurredMs)}${reviewed ? ', reviewed' : ''}`}>
        <span className="dci-row__main">
          <span className="dci-row__t">{inc.label}</span>
          <span className="dci-row__s">
            <span className="sp4-reg">{plate}</span>
            {sub && <span className="dci-row__who">{sub}</span>}
          </span>
        </span>
        <span className="dci-row__side">
          <span className="dci-row__time">{rowTime(inc.occurredMs)}</span>
          <span className="dci-row__meta">
            {reviewed
              ? <span className="dci-row__done"><i className="ti ti-check" aria-hidden="true" />Reviewed</span>
              : <span className={`dci-row__sev dci-row__sev--${inc.severity}`}>{sev.word}</span>}
            {media && <span className="dci-row__media" title={media.word}><i className={`ti ${media.icon}`} aria-hidden="true" /></span>}
          </span>
        </span>
      </button>
    </div>
  )
}

function Detail({ inc, orgId, company, vehicle, plate, driver, reviewed, onReviewed, onFeedback, onMap, onUnit, unitFiltered }) {
  const place = usePlaceName(inc.lat, inc.lng, { enabled: inc.lat != null && inc.lng != null })
  const where = place ?? (inc.lat != null ? `${inc.lat.toFixed(4)}, ${inc.lng.toFixed(4)}` : null)
  const model = vehicle?.name ? vehicle.name.replace(vehicle.id, '').trim() : ''
  const sev = SEVERITY[inc.severity] ?? SEVERITY.warning
  const items = mediaOf(inc)
  const [shownKey, setShownKey] = useState(items[0]?.key ?? null)
  const shown = items.find((m) => m.key === shownKey) ?? items[0] ?? null

  return (
    <div className="dci-detail__inner">
      <header className="dci-head">
        <div className="dci-head__title">
          <h2 className="dci-head__t">{inc.label}</h2>
          <span className={`sp4-pill sp4-pill--${sev.pill}`}>{sev.word}</span>
        </div>
        <p className="dci-head__when">
          <span className="sp4-reg">{plate}</span> · {whenLabel(inc.occurredMs)}
        </p>
        <div className="dci-head__actions">
          <button type="button" className={`dci-review${reviewed ? ' dci-review--done' : ''}`} onClick={onReviewed}
                  aria-pressed={Boolean(reviewed)} disabled={Boolean(reviewed?.feedback)}
                  title={reviewed ? reviewedBy(reviewed) : 'Marks it reviewed for everyone in the organisation'}>
            <i className={`ti ${reviewed ? 'ti-circle-check' : 'ti-check'}`} aria-hidden="true" />
            {reviewed ? 'Reviewed' : 'Mark reviewed'}
          </button>
          <button type="button" className="sp4-ghost-btn" onClick={onMap}>
            <i className="ti ti-map-pin" aria-hidden="true" /> Open on map
          </button>
          {shown?.download && (
            <a className="sp4-ghost-btn" href={shown.download} download>
              <i className="ti ti-download" aria-hidden="true" /> {shown.kind === 'photo' ? 'Snapshot' : 'Clip'}
            </a>
          )}
        </div>
      </header>

      <div className="dci-evidence">
        <div className="dci-evidence__media">
          {shown
            ? <MediaPlayer inc={inc} orgId={orgId} company={company} items={items} shown={shown} plate={plate} onPick={setShownKey} />
            : (
              <div className="dci-stage dci-stage--empty">
                <i className="ti ti-video-off" aria-hidden="true" />
                <b>No recording for this alarm</b>
                <span>The camera raised it without attaching a clip or a snapshot.</span>
              </div>
            )}
        </div>

        {/* One card: who and when, and the unit's overspeeding beside it (operator, 7 Nov 2026). */}
        <section className="dci-card dci-card--facts" aria-label="Who and when">
          <div className="dci-summary__facts">
            <header className="dci-sum__head"><h3 className="dci-sum__t">Alarm details</h3></header>
            <dl className="dci-facts">
              <dt>Unit</dt><dd><span className="sp4-reg">{plate}</span>{model ? <span className="dci-dim"> · {model}</span> : null}</dd>
              <dt>Driver</dt><dd>{driver ?? <span className="dci-dim">Not assigned</span>}</dd>
              <dt>When</dt><dd>{whenLabel(inc.occurredMs)}</dd>
              <dt>Speed</dt><dd>{inc.speed != null ? `${inc.speed} km/h` : <span className="dci-dim">Not reported</span>}</dd>
              <dt>Where</dt><dd title={where ?? undefined}>{where ?? <span className="dci-dim">No location</span>}</dd>
              <dt>Alarm</dt><dd>{inc.label} <span className="dci-dim">· code {inc.code}</span></dd>
            </dl>
            <button type="button" className="dci-unit-link" onClick={onUnit} disabled={unitFiltered}>
              {unitFiltered ? `Showing ${plate} only` : `Every alarm from ${plate}`}
              {!unitFiltered && <i className="ti ti-arrow-right" aria-hidden="true" />}
            </button>
          </div>
          <AlarmFeedback orgId={orgId} inc={inc} plate={plate} onSaved={onFeedback} />
          <SpeedingByDay orgId={orgId} vehicleId={inc.vehicleId} plate={plate} />
        </section>

        <div className="dci-side">
          <div className="dci-card dci-card--map">
            <AlarmMap orgId={orgId} vehicleId={inc.vehicleId} atMs={inc.occurredMs}
                      lat={inc.lat} lng={inc.lng} severity={inc.severity} title={`${inc.label} · ${plate}`}
                      vehicle={vehicle} plate={plate} />
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Feedback on the alarm, beside its details (operator, 7 Nov 2026): pick what
 * it was, add a note if there is more to say, save. Shared with everyone in
 * the organisation; every entry stays, newest first, with who and when. A
 * saved verdict also makes the alarm reviewed, for everyone.
 */
function AlarmFeedback({ orgId, inc, plate, onSaved }) {
  const qc = useQueryClient()
  const key = ['vss', 'feedback', orgId, inc.id]
  const q = useQuery({ queryKey: key, queryFn: () => fetchAlarmFeedback(orgId, inc.id), enabled: Boolean(orgId && inc.id), staleTime: 30_000 })
  const [verdict, setVerdict] = useState(null)
  const [note, setNote] = useState('')
  const save = useMutation({
    mutationFn: () => postAlarmFeedback(orgId, inc.id, {
      verdict, note: note.trim(), vehicleId: inc.vehicleId ?? null, plate,
      alarmAt: inc.occurredMs != null ? new Date(inc.occurredMs).toISOString() : null,
    }),
    onSuccess: (entry) => {
      if (entry) qc.setQueryData(key, (old) => [entry, ...(old ?? [])])
      setVerdict(null); setNote('')
      onSaved?.(entry)
    },
  })
  const entries = q.data ?? []
  const submit = (e) => { e.preventDefault(); if (verdict && !save.isPending) save.mutate() }

  return (
    <section className="dci-fb" aria-label={`Feedback on this alarm from ${plate}`}>
      <header className="dci-sum__head">
        <h3 className="dci-sum__t">Feedback</h3>
        <span className="dci-sum__aside">{entries.length ? `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` : 'Shared with your team'}</span>
      </header>
      <form className="dci-fb__form" onSubmit={submit}>
        <div className="dci-fb__verdicts" role="group" aria-label="What was it?">
          {VERDICTS.map((v) => (
            <button key={v.key} type="button" className={`dci-fb__verdict dci-fb__verdict--${v.key}`} aria-pressed={verdict === v.key}
                    disabled={save.isPending} onClick={() => setVerdict(verdict === v.key ? null : v.key)}>
              {v.word}
            </button>
          ))}
        </div>
        <div className="dci-fb__row">
          <input className="dci-fb__note" type="text" value={note} maxLength={1000} disabled={save.isPending}
                 onChange={(e) => setNote(e.target.value)} placeholder="Add a note (optional)" aria-label="Note" />
          <button type="submit" className="dci-fb__save" disabled={!verdict || save.isPending} aria-busy={save.isPending || undefined}
                  title={verdict ? undefined : 'Pick what it was first'}>
            {save.isPending ? <><i className="ti ti-loader-2 dci-spin" aria-hidden="true" />Saving…</> : 'Save'}
          </button>
        </div>
        {save.isError && <p className="dci-fb__err" role="alert">Could not save. Check your connection and try again.</p>}
      </form>
      <div className="dci-fb__list" aria-live="polite">
        {q.isPending ? <p className="dci-fb__quiet">Loading feedback…</p>
          : q.isError ? (
            <p className="dci-fb__quiet">Could not load feedback. <button type="button" className="dci-fb__link" onClick={() => q.refetch()}>Try again</button></p>
          ) : !entries.length ? <p className="dci-fb__quiet">No feedback yet.</p>
          : (
            <ol className="dci-fb__entries">
              {entries.map((x) => (
                <li key={x.id} className="dci-fb__entry">
                  <span className={`dci-fb__tag dci-fb__tag--${x.verdict}`}>{verdictWord(x.verdict)}</span>
                  {x.note && <span className="dci-fb__text">{x.note}</span>}
                  <span className="dci-fb__by">{x.by} · {whenLabel(Date.parse(x.at))}</span>
                </li>
              ))}
            </ol>
          )}
      </div>
    </section>
  )
}

/**
 * Why a clip or snapshot failed, in words — from lib/mediaDiagnose, which asks
 * the file route for two bytes after the <video>/<img> gives up.
 */
function FailMessage({ reason, fresh, item, company, onRetry }) {
  const what = item.kind === 'photo' ? 'snapshot' : 'clip'
  const download = item.download
    ? <a className="dci-stage__btn" href={item.download} download><i className="ti ti-download" aria-hidden="true" /> Download {what}</a>
    : null
  const retry = <button type="button" className="dci-stage__btn" onClick={onRetry}><i className="ti ti-refresh" aria-hidden="true" /> Try again</button>
  if (reason === 'checking') return <b>Checking why the {what} didn’t load…</b>
  if (reason === 'codec') return (
    <>
      <b>This clip is in a format your browser can’t play</b>
      <span>The dashcam records in H.265 (HEVC). Download it and open it in VLC, or ask Control Tech to set the cameras to record H.264.</span>
      {download}
    </>
  )
  if (reason === 'missing') return fresh ? (
    <>
      <b>The {what} is probably still uploading</b>
      <span>The camera sends it a few minutes after the alarm.</span>
      {retry}
    </>
  ) : (
    <>
      <b>No footage for this {what}</b>
      <span>VSS has the alarm, but the camera has not uploaded this file, or it was deleted.</span>
    </>
  )
  if (reason === 'session') return <><b>Your sign-in has expired</b><span>Refresh the page and try again.</span></>
  if (reason === 'denied') return <><b>Your account can’t open {company}’s clips</b><span>Ask an administrator for access.</span></>
  if (reason === 'refused') return (
    <>
      <b>The video server refused this {what}</b>
      <span>It may be busy. Try again in a minute.</span>
      {retry}
    </>
  )
  return <><b>This {what} wouldn’t load</b><span>Check your connection and try again.</span>{retry}{download}</>
}

/** The clip or snapshot, with a switch between cameras, and honest failure states. */
function MediaPlayer({ inc, orgId, company, items, shown, plate, onPick }) {
  const [state, setState] = useState('loading')        // loading | ready | failed
  const [reason, setReason] = useState(null)           // why it failed — see FailMessage
  const [attempt, setAttempt] = useState(0)
  const [sessionReady, setSessionReady] = useState(false)
  useEffect(() => { setState('loading'); setReason(null) }, [shown.key, attempt])
  // The login cookie must be fresh before the <video>/<img> asks (it carries no token).
  useEffect(() => {
    let alive = true
    setSessionReady(false)
    ensureVssSession(orgId).finally(() => { if (alive) setSessionReady(true) })
    return () => { alive = false }
  }, [attempt, orgId])

  const src = sessionReady ? shown.url : undefined
  const fresh = isFresh(inc)

  const fail = async () => {
    setState('failed')
    setReason('checking')
    const r = await diagnoseMedia(shown.url)
    // The file arrived but the browser couldn't decode it: the format.
    setReason(r === 'ok' ? (shown.kind === 'photo' ? 'error' : 'codec') : r)
  }
  // Loaded, but with no picture: a codec the browser can't show.
  const checkPicture = (e) => {
    if (e.currentTarget.videoWidth === 0 && e.currentTarget.videoHeight === 0) { setState('failed'); setReason('codec') }
  }

  return (
    <figure className="dci-player">
      <div className={`dci-stage${state === 'loading' ? ' dci-stage--loading' : ''}`}>
        {src && shown.kind === 'video' && (
          <video key={`${src}#${attempt}`} src={src} controls playsInline preload="metadata"
            onLoadedMetadata={checkPicture}
            onLoadedData={() => setState((s) => (s === 'failed' ? s : 'ready'))}
            onError={fail} />
        )}
        {src && shown.kind === 'photo' && (
          <img key={`${src}#${attempt}`} src={src} alt={`${inc.label}, ${shown.label}`}
            onLoad={() => setState((s) => (s === 'failed' ? s : 'ready'))} onError={fail} />
        )}
        {state === 'failed' && (
          <div className="dci-stage__msg" role="status">
            <FailMessage reason={reason} fresh={fresh} item={shown} company={company} onRetry={() => setAttempt((n) => n + 1)} />
          </div>
        )}
      </div>
      <figcaption className="dci-player__bar">
        {items.length > 1 ? (
          <div className="dci-seg" role="group" aria-label="Camera">
            {items.map((m) => (
              <button key={m.key} type="button" className={`dci-seg__btn${shown.key === m.key ? ' dci-seg__btn--on' : ''}`}
                      aria-pressed={shown.key === m.key} onClick={() => onPick(m.key)}>
                <i className={`ti ${m.kind === 'photo' ? 'ti-photo' : 'ti-video'}`} aria-hidden="true" />{m.label}
              </button>
            ))}
          </div>
        ) : <span className="dci-player__cam"><i className={`ti ${shown.kind === 'photo' ? 'ti-photo' : 'ti-video'}`} aria-hidden="true" />{shown.label}</span>}
        <span className="dci-player__stamp">{plate} · {inc.occurredMs != null ? clockSec(inc.occurredMs) : ''}</span>
      </figcaption>
    </figure>
  )
}

/** The live map's marker state for an alarm's severity: red and pulsing for a
 *  critical one, amber and pulsing for a warning, plain green otherwise. */
const ALARM_STATE = { critical: 'theft', warning: 'speeding' }

const ALARM_ZOOM = 13          // no route to frame: a few kilometres round the unit
const ROUTE_MAX_ZOOM = 16      // a route that barely moved still shows its streets
const ROUTE_BEFORE_MIN = 30    // the road that led to the alarm...
const ROUTE_AFTER_MIN = 15     // ...and where the unit went next

/** Compass bearing, degrees, from one fix to the next. */
function bearing(a, b) {
  const r = Math.PI / 180
  const y = Math.sin((b.lng - a.lng) * r) * Math.cos(b.lat * r)
  const x = Math.cos(a.lat * r) * Math.sin(b.lat * r) - Math.sin(a.lat * r) * Math.cos(b.lat * r) * Math.cos((b.lng - a.lng) * r)
  return (Math.atan2(y, x) / r + 360) % 360
}

/** Which way the unit faced at the alarm: from its last fix before to the
 *  alarm point, else from the alarm point to its first fix after. Fixes a few
 *  metres apart are GPS jitter, not a direction. */
function headingAt(pos, before, after) {
  const far = (p) => Math.abs(p.lat - pos.lat) + Math.abs(p.lng - pos.lng) > 0.0002
  const prev = [...before].reverse().find(far)
  if (prev) return bearing(prev, pos)
  const next = after.find(far)
  return next ? bearing(pos, next) : 0
}

/** The unit's recorded fixes round the alarm, oldest first, split at it. */
async function routeAround(orgId, vehicleId, atMs) {
  const from = new Date(atMs - ROUTE_BEFORE_MIN * 60_000).toISOString()
  const to = new Date(Math.min(Date.now(), atMs + ROUTE_AFTER_MIN * 60_000)).toISOString()
  const res = await apiFetch(`/api/v1/organisations/${orgId}/vehicles/${vehicleId}/track?from=${from}&to=${to}`)
  const pts = (res?.data?.points ?? []).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
  const at = (p) => new Date(p.t).getTime()
  return { before: pts.filter((p) => at(p) <= atMs), after: pts.filter((p) => at(p) >= atMs) }
}

/**
 * Where the alarm happened, on the same map as Reports › Vehicle analytics:
 * the pastel OpenStreetMap base on the Leaflet engine (lib/mapEngine), +/−,
 * the scale and attribution strip. Square, so the place reads the same at
 * any window width (operator, 2026-10-29).
 *
 * The unit is drawn as the live map draws it, its own sprite (truck, tractor,
 * bus...) rather than a dot, with the road it drove: solid for the half hour
 * that led to the alarm, dashed for the quarter hour after (operator,
 * 2026-10-29). VSS gives no heading for an alarm, so the sprite is turned
 * along the recorded track into the alarm point, and faces its default way
 * when there is no track.
 */
function AlarmMap({ orgId, vehicleId, atMs, lat, lng, severity, title, vehicle, plate }) {
  const el = useRef(null)
  const map = useRef(null)
  const pin = useRef(null)
  const lines = useRef([])
  const DomMarker = useRef(null)
  const [mapObj, setMapObj] = useState(null)
  const [failed, setFailed] = useState(null)

  const { data: route, isError: routeFailed } = useQuery({
    queryKey: ['dashcam-route', orgId, vehicleId, atMs],
    queryFn: () => routeAround(orgId, vehicleId, atMs),
    enabled: Boolean(orgId && vehicleId && atMs != null),
    staleTime: 5 * 60_000,
  })

  useEffect(() => {
    let alive = true
    loadMapEngine()
      .then((maps) => {
        if (!alive || !el.current || map.current) return
        map.current = new maps.Map(el.current, {
          center: { lat: -0.5, lng: 36.5 }, zoom: 7,
          zoomControl: true, fullscreenControl: false,
        })
        installOsmBase(maps, map.current)
        map.current.setMapTypeId(OSM_TYPE_ID)
        DomMarker.current = makeDomMarkerClass(maps)
        setMapObj(map.current)
        setFailed(false)
      })
      .catch((e) => alive && setFailed(e.message || 'Map unavailable'))
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const m = map.current
    const maps = mapsNs
    if (!m || !maps || !DomMarker.current || failed !== false) return
    pin.current?.setMap(null)
    pin.current = null
    lines.current.forEach((l) => l.setMap(null))
    lines.current = []
    if (lat == null || lng == null) return
    const pos = { lat, lng }

    const ink = getComputedStyle(el.current).getPropertyValue('--sp4-accent').trim() || '#2563eb'
    const before = route?.before ?? []
    const after = route?.after ?? []
    // The line runs into the unit, so the road reads as reaching the alarm.
    if (before.length) {
      lines.current.push(new maps.Polyline({
        map: m, path: [...before, pos], zIndex: 20,
        strokeColor: ink, strokeOpacity: 0.9, strokeWeight: 4,
      }))
    }
    if (after.length) {
      lines.current.push(new maps.Polyline({
        map: m, path: [pos, ...after], zIndex: 19, strokeOpacity: 0,
        icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: ink, strokeOpacity: 0.75, strokeWeight: 3, scale: 3 }, offset: '0', repeat: '12px' }],
      }))
    }

    pin.current = new DomMarker.current({
      position: pos, anchor: 'bottom', zIndex: 60,
      html: `<div title="${title.replace(/"/g, '&quot;')}">${markerIconHtml(ALARM_STATE[severity] ?? 'ok', {
        sprite: spriteKind(vehicle ?? { id: plate }), name: plate ?? '', heading: headingAt(pos, before, after),
      })}</div>`,
    })
    pin.current.setMap(m)

    if (before.length || after.length) {
      const b = new maps.LatLngBounds()
      ;[...before, pos, ...after].forEach((p) => b.extend(p))
      m.fitBounds(b, 36)
      if (m.getZoom() > ROUTE_MAX_ZOOM) m.setZoom(ROUTE_MAX_ZOOM)
    } else {
      m.setView(pos, ALARM_ZOOM)
    }
  }, [lat, lng, severity, title, vehicle, plate, route, failed])

  const hasRoute = Boolean(route?.before?.length || route?.after?.length)
  return (
    <div className="dci-map">
      <div ref={el} className="dci-map__canvas" />
      {lat != null && lng != null && !failed && (
        <div className="dci-map__key">
          {hasRoute ? (
            <>
              <span><i className="dci-map__swatch" aria-hidden="true" />{ROUTE_BEFORE_MIN} min before</span>
              <span><i className="dci-map__swatch dci-map__swatch--after" aria-hidden="true" />{ROUTE_AFTER_MIN} min after</span>
            </>
          ) : routeFailed ? 'Route could not load'
            : route ? 'No route recorded round the alarm' : null}
        </div>
      )}
      <MapStatusBar map={mapObj} attribution={OSM_ATTRIBUTION} className="map-status--panel" />
      {(lat == null || lng == null) && <div className="dci-map__msg">No location</div>}
      {failed && <div className="dci-map__msg">The map could not load: {failed}</div>}
    </div>
  )
}

// ── overspeeding by day ────────────────────────────────────────────────────

const SPEED_DAYS = 30
const AVG_DAYS = 7
const SPEED_PAGES = 5            // 5 × 200 incidents: more than any unit raises in a month

const dayKey = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const dayShort = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Every speeding incident on one unit over the last SPEED_DAYS days. */
async function speedingForUnit(orgId, vehicleId) {
  const from = new Date()
  from.setHours(0, 0, 0, 0)
  from.setDate(from.getDate() - (SPEED_DAYS - 1))
  const rows = []
  let cursor
  for (let i = 0; i < SPEED_PAGES; i += 1) {
    const page = await getSpeedingIncidents({ orgId, vehicleId, from: from.toISOString(), to: new Date().toISOString(), cursor, limit: 200 })
    rows.push(...page.rows)
    if (!page.hasNextPage || !page.cursor) break
    cursor = page.cursor
  }
  return rows
}

/**
 * Overspeeding on this unit, a bar per day for the last 30 days, with the
 * 7-day average as a line over them: the bars say which days, the line
 * whether it is getting better or worse. The same speeding incidents the
 * Alerts page lists, de-escalated ones left out.
 */
function SpeedingByDay({ orgId, vehicleId, plate }) {
  const q = useQuery({
    queryKey: ['dashcam-speeding-by-day', orgId, vehicleId],
    queryFn: () => speedingForUnit(orgId, vehicleId),
    enabled: Boolean(orgId && vehicleId),
    staleTime: 5 * 60_000,
  })

  const { days, total, worst } = useMemo(() => {
    const counts = new Map()
    for (const r of q.data ?? NONE) {
      if (r.reviewStatus === 'DEESCALATED') continue
      const k = dayKey(new Date(r.startedAt))
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    const today = new Date()
    const out = []
    for (let i = SPEED_DAYS - 1; i >= 0; i -= 1) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
      out.push({ key: dayKey(d), label: dayShort(d), n: counts.get(dayKey(d)) ?? 0 })
    }
    out.forEach((x, i) => {
      const win = out.slice(Math.max(0, i - AVG_DAYS + 1), i + 1)
      x.avg = Math.round((win.reduce((t, w) => t + w.n, 0) / win.length) * 10) / 10
    })
    const sum = out.reduce((t, x) => t + x.n, 0)
    const top = out.reduce((b, x) => (x.n > (b?.n ?? 0) ? x : b), null)
    return { days: out, total: sum, worst: top }
  }, [q.data])

  // One body at a time: no unit, loading, could not load, none, or the chart.
  const state = !vehicleId ? 'unlinked' : q.isPending ? 'loading' : q.isError ? 'error' : total === 0 ? 'clear' : 'data'

  return (
    <section className={`dci-speed dci-speed--${state}`} aria-label={`Overspeeding on ${plate}, last ${SPEED_DAYS} days`} aria-busy={state === 'loading' || undefined}>
      <header className="dci-sum__head">
        <h3 className="dci-sum__t">Overspeeding</h3>
        <span className="dci-sum__aside">Last {SPEED_DAYS} days</span>
      </header>
      {state === 'unlinked' && <p className="dci-speed__msg">This camera is not linked to a unit.</p>}
      {state === 'loading' && (
        <div className="dci-speed__skel" aria-hidden="true"><span /><span /></div>
      )}
      {state === 'error' && (
        <p className="dci-speed__msg">
          Could not load the cases.
          <button type="button" className="dci-speed__retry" onClick={() => q.refetch()} disabled={q.isFetching}>
            <i className={`ti ${q.isFetching ? 'ti-loader-2 dci-spin' : 'ti-refresh'}`} aria-hidden="true" />
            {q.isFetching ? 'Trying…' : 'Try again'}
          </button>
        </p>
      )}
      {state === 'clear' && (
        <p className="dci-speed__clear">
          <i className="ti ti-circle-check" aria-hidden="true" />
          <span><b>None</b> on <span className="sp4-reg">{plate}</span> in the last {SPEED_DAYS} days.</span>
        </p>
      )}
      {state === 'data' && (
        <>
          <p className="dci-speed__lead">
            <b className="dci-speed__n">{total}</b>
            <span>{total === 1 ? 'case' : 'cases'}{worst && <span className="dci-dim"> · most on {worst.label} ({worst.n})</span>}</span>
          </p>
          <div className="dci-speed__chart">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={days} margin={{ top: 6, right: 4, bottom: 0, left: -18 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} strokeDasharray="2 4" stroke="var(--sp4-line)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={6}
                       tick={{ fontSize: 10, fill: 'var(--sp4-text-3)' }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40}
                       tick={{ fontSize: 10, fill: 'var(--sp4-text-3)' }} />
                <Tooltip cursor={{ fill: 'var(--sp4-raised)' }} content={<SpeedTip />} />
                <Bar dataKey="n" name="Cases" fill="var(--sp4-warn)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                <Line dataKey="avg" name={`${AVG_DAYS}-day average`} type="monotone" stroke="var(--sp4-text-1)"
                      strokeWidth={1.75} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <ul className="dci-speed__key" aria-hidden="true">
            <li><span className="dci-speed__sw dci-speed__sw--bar" />Cases a day</li>
            <li><span className="dci-speed__sw dci-speed__sw--line" />{AVG_DAYS}-day average</li>
          </ul>
        </>
      )}
    </section>
  )
}

function SpeedTip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="dci-speed__tip">
      <b>{p.label}</b>
      <span>{p.n} {p.n === 1 ? 'case' : 'cases'}</span>
      <span className="dci-dim">{AVG_DAYS}-day average {p.avg}</span>
    </div>
  )
}
