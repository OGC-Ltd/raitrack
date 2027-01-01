/*
 * Monthly report (Reports › Monthly report): the executive monthly report
 * (operator, 30 Nov 2026), five pages. Built as "Monthly report 2" beside the
 * first monthly report, and put in its place the same day (operator).
 * Only what holds for a whole month: fleet use, overspeeding and night
 * driving, harsh driving as indicative, dashcam for a month covered whole,
 * confirmed theft, fuel filled, probes, trackers and repairs. Fuel against
 * target, last month and operations are blanks until their server steps.
 *
 * Each report is read with its own loader, one after another (never all at
 * once: a month of every unit is heavy), with the progress shown. The figures
 * are lib/monthlyReport's; the pages lib/monthlyReportDoc's, shown here in a
 * frame and drawn to the PDF from the same HTML.
 *
 * Never run on opening: only on Run report.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import ChoicePicker from './ChoicePicker';
import EmptyNote from '../shared/EmptyNote';
import TableToolbar from '../body/TableToolbar';
import ReportIcon from '../shared/ReportIcon';
import { loadUsage, loadActiveTrackers, loadOverspeeds, loadConductPeriod, loadFuelDrains, DASHCAM_MONTH_DAYS } from '../../api/fleetReports';
import { loadFuelFillings } from '../../api/reports';
import { loadTickets } from '../../api/weighbridgeTonnage';
import { getProbeHealth } from '../../api/probeHealth';
import { getFaultDetails, getFaultEpisodes, getFaultSummary } from '../../api/incidents';
import { listAllRepairItems } from '../../api/repairs';
import { fetchJobCardsBetween } from '../../api/repairWorkflow';
import * as conductApi from '../../api/driverConduct';
import { fetchExcludedAlarmIds } from '../../api/vssAlarms';
import { excludeFakeAlarms } from '../../lib/followUp';
import { letterheadLogos, saveLetterheadPdf } from '../../api/letterheadPdf';
import { behaviourRows, seatbeltGap, fleetDay, daysCovering } from '../../lib/fleetReports';
import { monthPeriod, monthUnits, lastCompleteMonth, previousMonth } from '../../lib/monthlyReport';
import { buildExecReport, trendPoint, TREND_FROM, TREND_MONTHS, reportGroups, groupVehicles, reportTitle, titleOfGroup, scopeReads, faultDetailRows } from '../../lib/execReport';
import { templateFor } from '../../lib/reportTemplates';
import { fleetTypeLabel } from '../../lib/vehicleMap';
import { findStorages, storageAt } from '../../lib/deliveriesReport';
import { MOMBASA_LOADING } from '../../lib/movementReport';
import { loadZones } from '../../hooks/useEstateZones';
import { getFactoryFuel, getKeptShifts } from '../../api/factoryFuel';
import { MACHINERY_ORGS } from '../../lib/reportNav';

/** The Mombasa loading point, as the Tankers report has it: a trip starts on leaving it. */
const DEPOT = { key: 'depot', label: 'Mombasa depot', marginM: 0,
  feature: { type: 'Feature', properties: { name: 'Mombasa depot', radiusM: MOMBASA_LOADING.radiusM }, geometry: { type: 'Point', coordinates: [MOMBASA_LOADING.lng, MOMBASA_LOADING.lat] } } };

/**
 * The tankers' places, for an organisation with the Tankers report: the depot, and MORL as the
 * Deliveries report finds it (the yard's geofences, else its point). Null for any other.
 */
async function tankerWatch(orgId, orgCode, units) {
  const group = templateFor('tankers', orgCode)?.group;
  if (!group) return null;
  const ids = new Set(units.filter((u) => fleetTypeLabel(u.kind) === group).flatMap((u) => u.vehicles.map((v) => v.vehicleId)));
  if (!ids.size) return null;
  const zones = await loadZones(orgId).catch(() => null);
  const morl = findStorages(zones).find((x) => x.key === 'morl');
  const places = [DEPOT, morl].filter(Boolean);
  return { group, ids, placeOf: (p) => storageAt(p, places)?.key ?? null };
}
import { execReportHtml } from '../../lib/execReportDoc';
import { execReport2Html } from '../../lib/execReport2Doc';
import { applyEdits, parseTyped } from '../../lib/execEdits';
import { listDrafts, openDraft, saveDraft, deleteDraft } from '../../api/reportDrafts';
import { listReportFiles, fileReport, reportFileLink } from '../../api/reportFiles';
import SaveToReportsConfirm from './SaveToReportsConfirm';
import { dropWork, readWork, saveWork } from '../../api/workState';
import { taskClear, taskEnd, taskUpdate } from '../../lib/backgroundTasks';
import './MonthlyReport.css';
import ReportStrip from './ReportStrip';

/** What is kept for the user (api/workState), a month and a fleet group at a time; `kind` null: the whole fleet. */
const workKey = (month, kind, part) => `monthly2:${month}${kind ? `:group:${kind}` : ''}:${part}`;

/** The months offered: this one (to date) and the eleven before it. */
const MONTHS_BACK = 12;
const WIALON_FAULT_KINDS = ['fuel_probe_status', 'fuel_probe_battery', 'gnss_fault', 'fuel_probe_fault', 'power_cut'];

async function faultSummaryRows({ orgId, from, to, kind, signal }) {
  const rows = [];
  let cursor;
  for (;;) {
    if (signal.aborted) throw signal.reason ?? new Error('Report cancelled');
    const page = await getFaultSummary({ orgId, from, to, kind, cursor, limit: 200 });
    rows.push(...page.rows);
    if (!page.hasNextPage) return rows;
    if (page.cursor == null || page.cursor === cursor) throw new Error('Wialon fault summary paging did not advance');
    cursor = page.cursor;
  }
}

async function faultEpisodeRows({ orgId, vehicleId, from, to, signal, state = 'open' }) {
  const rows = [];
  let cursor;
  for (;;) {
    if (signal.aborted) throw signal.reason ?? new Error('Report cancelled');
    const page = await getFaultEpisodes({
      orgId,
      vehicleId,
      from,
      to,
      kind: WIALON_FAULT_KINDS.join(','),
      state: state ?? undefined,
      cursor,
      limit: 200,
    });
    rows.push(...page.rows);
    if (!page.hasNextPage) return rows;
    if (page.cursor == null || page.cursor === cursor) throw new Error('Open Wialon fault paging did not advance');
    cursor = page.cursor;
  }
}

/**
 * `only`: a fleet group's vehicle ids. Its report counts their faults alone, and its open and resolved
 * error types come from their own cases (the organisation's error-type summary cannot be kept to
 * a group), read unit by unit; its open cases come with them.
 */
async function loadWialonFaultData({ orgId, from, to, signal, only = null }) {
  // The insights endpoint excludes the Wialon-only kinds; query each kind through the Wialon summary API.
  if (signal.aborted) throw signal.reason ?? new Error('Report cancelled');
  const [byKindRows, openDetails, resolvedDetails] = await Promise.all([
    Promise.all(WIALON_FAULT_KINDS.map(async (kind) => ({
      kind,
      rows: await faultSummaryRows({ orgId, from, to, kind, signal }),
    }))),
    only ? null : getFaultDetails({
      orgId,
      from,
      to,
      kind: WIALON_FAULT_KINDS.join(','),
      state: 'open',
    }),
    only ? null : getFaultDetails({
      orgId,
      from,
      to,
      kind: WIALON_FAULT_KINDS.join(','),
      state: 'resolved',
    }),
  ]);
  if (signal.aborted) throw signal.reason ?? new Error('Report cancelled');

  if (only) for (const k of byKindRows) k.rows = k.rows.filter((row) => only.has(row.vehicleId));
  const allRows = byKindRows.flatMap(({ rows }) => rows);
  const uniqueUnits = new Set(allRows.map((row) => row.vehicleId));
  const openUnits = [...new Map(allRows
    .filter((row) => row.openNow > 0)
    .map((row) => [row.vehicleId, { vehicleId: row.vehicleId, plate: row.plate }])).values()];
  const probeUnits = new Set(byKindRows
    .filter(({ kind }) => kind.startsWith('fuel_probe'))
    .flatMap(({ rows }) => rows.map((row) => row.vehicleId)));
  const byKind = byKindRows.map(({ kind, rows }) => ({
    kind,
    episodes: rows.reduce((sum, row) => sum + row.episodes, 0),
    seconds: rows.reduce((sum, row) => sum + row.totalSeconds, 0),
    units: rows.length,
    // The unit with most of them, which the report names where it has the better part
    top: rows.reduce((best, row) => (row.episodes > (best?.episodes ?? 0) ? { plate: row.plate, episodes: row.episodes } : best), null),
  })).filter((row) => row.episodes > 0)
    .sort((a, b) => b.episodes - a.episodes || a.kind.localeCompare(b.kind));

  let groupCases = null;
  if (only) {
    const units = [...new Map(allRows.map((row) => [row.vehicleId, { vehicleId: row.vehicleId, plate: row.plate }])).values()];
    const all = [];
    for (let i = 0; i < units.length; i += 8) {
      const batch = await Promise.all(units.slice(i, i + 8).map(async (unit) => (
        await faultEpisodeRows({ orgId, vehicleId: unit.vehicleId, from, to, signal, state: null })
      ).map((fault) => ({ ...fault, plate: unit.plate }))));
      all.push(...batch.flat());
    }
    groupCases = all;
  }
  return {
    ...(groupCases ? {
      openDetails: faultDetailRows(groupCases.filter((c) => c.recoveredAt == null)),
      resolvedDetails: faultDetailRows(groupCases.filter((c) => c.recoveredAt != null)),
      openCases: groupCases.filter((c) => c.recoveredAt == null)
        .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.plate.localeCompare(b.plate, 'en', { numeric: true })),
    } : {}),
    insights: {
      episodes: allRows.reduce((sum, row) => sum + row.episodes, 0),
      units: uniqueUnits.size,
      totalSeconds: allRows.reduce((sum, row) => sum + row.totalSeconds, 0),
      longestSeconds: allRows.reduce((longest, row) => Math.max(longest, row.longestSeconds), 0),
      openNow: allRows.reduce((sum, row) => sum + row.openNow, 0),
      byKind,
    },
    ...(groupCases ? {} : { openDetails, resolvedDetails }),
    openUnits,
    probeUnits: probeUnits.size,
  };
}

async function loadOpenFaultCases({ orgId, from, to, signal, units }) {
  const cases = [];
  for (let i = 0; i < units.length; i += 8) {
    if (signal.aborted) throw signal.reason ?? new Error('Report cancelled');
    const batch = await Promise.all(units.slice(i, i + 8).map(async (unit) => (
      await faultEpisodeRows({ orgId, vehicleId: unit.vehicleId, from, to, signal })
    ).map((fault) => ({ ...fault, plate: unit.plate }))));
    cases.push(...batch.flat());
  }
  return cases.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt) || a.plate.localeCompare(b.plate, 'en', { numeric: true }));
}

/** What the viewer may read, for the steps. */
function blocksFor(can, orgCode) {
  return {
    thefts: can('fuel_theft:read'), fills: can('fuel_filling:read'), probes: can('sensor:read'), repairs: can('repair:read'),
    // Machinery against the work plan: FactorySuite's plans and fuel, where the organisation keeps them (Mufindi)
    plans: MACHINERY_ORGS.has(String(orgCode ?? '').toUpperCase()) && can('fuel_filling:read'),
    // The scales, for the organisations that have them (operator, 3 Dec 2026). Gated on the right
    // alone: whether there are any scales is only known once the tickets come back, and an
    // organisation with none simply gets no weighbridge page.
    weighbridge: can('weighbridge:read'),
  };
}

/** The run's steps for this organisation, in order; each says what it reads. */
function stepsFor(blocks) {
  return [
    { key: 'usage', words: 'Reading each unit’s days' },
    { key: 'overspeed', words: 'Reading overspeeds, unit' },
    { key: 'conduct', words: 'Reading driver conduct (no seatbelt), day' },
    blocks.thefts && { key: 'thefts', words: 'Reading fuel drains' },
    blocks.fills && { key: 'fills', words: 'Reading fuel filled' },
    blocks.probes && { key: 'probes', words: 'Reading fuel probes' },
    blocks.probes && { key: 'wialon', words: 'Reading Wialon faults' },
    blocks.probes && { key: 'openCases', words: 'Reading open fault cases' },
    blocks.repairs && { key: 'repairs', words: 'Reading repairs' },
    blocks.plans && { key: 'plans', words: 'Reading work plans and fuel plans' },
    blocks.weighbridge && { key: 'weighbridge', words: 'Reading weighbridge tickets, day' },
  ].filter(Boolean);
}

/** "Reading overspeeds, unit" → "Overspeeds": a step as the run sheet names it. */
const stepName = (words) => {
  const w = words.replace(/^Reading /, '').replace(/, (unit|day)$/, '');
  return w.charAt(0).toUpperCase() + w.slice(1);
};
const n0 = (n) => n.toLocaleString('en-GB');
const STATE_WORDS = { waiting: 'Waiting', reading: 'Reading', read: 'Read' };

function monthOptions(now) {
  const out = [];
  let key = fleetDay(now).slice(0, 7);
  for (let i = 0; i < MONTHS_BACK; i++) {
    const p = monthPeriod(key, now);
    out.push({ value: key, label: p.complete ? p.label : `${p.label} (to date)` });
    key = previousMonth(key);
  }
  return out;
}

/**
 * `variant`: which document the same figures are laid out as. 'v1' (the default) is the live
 * Monthly report, A4 landscape (lib/execReportDoc). 'v2' is the layout being tried out on
 * Reports › Monthly report 2, A4 portrait with the sentences and the week-by-week page
 * (lib/execReport2Doc, operator 3 Dec 2026). Everything above this line — every loader, every
 * figure, the drafts and the corrections — is shared, so the two cannot drift apart on data.
 */
export default function MonthlyReport({ orgId, orgCode, companyName, vehicles, can, variant = 'v1' }) {
  const v2 = variant === 'v2';
  // Monthly report 2 prints portrait or landscape, the operator's choice (3 Dec 2026). It lasts
  // while the page is open; the PDF follows whatever is on screen.
  const [wide, setWide] = useState(false);
  const [now] = useState(() => Date.now());
  const options = useMemo(() => monthOptions(now), [now]);
  const [month, setMonth] = useState(() => lastCompleteMonth(now));
  // The whole fleet, or one fleet group (operator, 23 Dec 2026): the group's kind, null for the whole fleet
  const [groupKind, setGroupKind] = useState(null);
  const fleetGroups = useMemo(() => reportGroups(vehicles, orgCode), [vehicles, orgCode]);
  const group = fleetGroups.find((g) => g.kind === groupKind) ?? null;
  /** The group as drafts, saved reports and the month-by-month points carry it: its label, null for the whole fleet. */
  const groupLabel = group?.label ?? null;
  const ofThisGroup = (title) => titleOfGroup(title, groupLabel);
  const [run, setRunState] = useState({ status: 'idle' });
  /** The run as last set, read where a render may not have caught up (the restore below). */
  const runNow = useRef(run);
  // The run told to the header as it changes (lib/backgroundTasks), from here rather than from an
  // effect: while another tab shows, this page is frozen (lib/Freeze) and commits nothing, so an
  // effect would not hear of it until the user came back
  const taskId = `report:${orgId}:monthly`;
  const tellRef = useRef(null);
  tellRef.current = (r) => {
    if (r.status === 'loading') {
      const parts = Object.values(r.prog ?? {});
      const share = parts.length ? parts.reduce((t, x) => t + (x.state === 'read' ? 1 : x.total > 0 ? Math.min(1, x.done / x.total) : 0), 0) / parts.length : 0;
      taskUpdate(taskId, { label: `${v2 ? 'Monthly report 2' : 'Monthly report'}, ${reportTitle(monthPeriod(month, now).label, group)}`, tab: 'reports', report: v2 ? 'monthly2' : 'monthly', done: Math.round(share * 100), total: 100 });
    } else if (r.status === 'done') taskEnd(taskId, 'ready');
    else if (r.status === 'error') taskEnd(taskId, 'failed');
    else taskClear(taskId);
  };
  /** The run's state, told to the header too (a value, never an updater: those wait for a render). */
  const setRun = (next) => {
    setRunState(next);
    if (typeof next !== 'function') { runNow.current = next; tellRef.current(next); }
  };
  const ctl = useRef(null);
  const stop = () => { ctl.current?.abort(); ctl.current = null; };
  useEffect(() => stop, []);
  useEffect(() => { stop(); setRun({ status: 'idle' }); }, [orgId]);
  /** Stop: the reads are dropped and the steps go back to waiting. */
  const halt = () => { stop(); setRun({ status: 'idle' }); };

  // Corrections (operator, 30 Nov 2026: "when one changes something the figures and charts should
  // update accordingly", "correct any figure"): a click on a figure or a line in the preview opens a
  // box to correct it, and the report is worked out again from the corrections (lib/execEdits). The
  // report as read is kept as it was; a correction can always be reset. A new run asks first.
  const frameRef = useRef(null);
  const wrapRef = useRef(null);
  const scrollRef = useRef({ x: 0, y: 0 });
  const NO_EDITS = { figures: {}, texts: {} };
  const [edits, setEdits] = useState(NO_EDITS);
  const [box, setBox] = useState(null);            // { key, kind: 'fig' | 'txt', value, top, left, error }
  const [confirm, setConfirm] = useState(null);    // { words, go }
  const editCount = Object.keys(edits.figures).length + Object.keys(edits.texts).length;
  const edited = editCount > 0;
  // Notes are retained for the legacy report variant; Monthly report 2 no longer prints them.
  const [notes, setNotes] = useState('');

  // Saved drafts (operator, 30 Nov 2026: "people should be able to access a saved draft so that they
  // dont have to keep running the same thing"): the report as it stood, corrections and key notes, kept
  // on the server for the organisation (api/reportDrafts). A draft opened, or a report made, starts
  // from its own corrections and notes.
  const [drafts, setDrafts] = useState({ status: 'idle', items: [] });   // status: idle | ready | unavailable
  const [draftId, setDraftId] = useState(null);
  const [draftMsg, setDraftMsg] = useState(null);
  const opening = useRef(null);   // the draft's data while it is being opened
  const loadDrafts = () => {
    if (!orgId) return;
    listDrafts({ orgId, kind: 'monthly2', period: month })
      .then((items) => setDrafts({ status: 'ready', items: items.filter((d) => ofThisGroup(d.title)) }))
      .catch(() => setDrafts({ status: 'unavailable', items: [] }));
  };
  useEffect(loadDrafts, [orgId, month, groupKind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Saved reports (operator, 1 Dec 2026: "ensure we can save the report in an s3 bucket"): Save to
  // reports files the PDF as shown, kept in S3 under ndoo/reports/ (api/reportFiles), listed here for
  // the month with who saved it, and downloaded again from the list. A saved report is not changed.
  const [filed, setFiled] = useState({ status: 'idle', items: [] });     // status: idle | ready | unavailable
  const loadFiled = () => {
    if (!orgId) return;
    listReportFiles({ orgId, kind: 'monthly2', period: month })
      .then((items) => setFiled({ status: 'ready', items: items.filter((f) => ofThisGroup(f.title)) }))
      .catch(() => setFiled({ status: 'unavailable', items: [] }));
  };
  useEffect(loadFiled, [orgId, month, groupKind]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (run.status === 'loading') return;
    const d = opening.current;
    opening.current = null;
    setEdits(d?.edits ? { figures: d.edits.figures ?? {}, texts: d.edits.texts ?? {} } : NO_EDITS);
    if (d) setNotes(d.notes ?? '');
    setBox(null);
    scrollRef.current = { x: 0, y: 0 };
  }, [run.status, run.made]); // eslint-disable-line react-hooks/exhaustive-deps
  const frameDoc = () => frameRef.current?.contentDocument ?? null;
  /** One correction set, or cleared (value null). */
  const correct = (kind, key, value) => setEdits((e) => {
    const part = kind === 'fig' ? 'figures' : 'texts';
    const next = { ...e[part] };
    if (value == null) delete next[key]; else next[key] = value;
    return { ...e, [part]: next };
  });
  // The preview is drawn again after each correction: it keeps its place, and a click on a figure opens the box
  const armFrame = () => {
    const d = frameDoc();
    const win = d?.defaultView;
    if (!d || !win) return;
    win.scrollTo(scrollRef.current.x, scrollRef.current.y);
    win.addEventListener('scroll', () => { scrollRef.current = { x: win.scrollX, y: win.scrollY }; });
    d.addEventListener('click', (ev) => {
      const delEl = ev.target?.closest?.('[data-del-case],[data-restore-case]');
      if (delEl) {
        ev.stopPropagation();
        const idx = delEl.getAttribute('data-del-case') ?? delEl.getAttribute('data-restore-case');
        const hide = delEl.hasAttribute('data-del-case');
        correct('fig', `fuel.case.${idx}.hidden`, hide ? 1 : null);
        return;
      }
      const el = ev.target?.closest?.('[data-fig],[data-txt]');
      if (!el || !wrapRef.current || !frameRef.current) return;
      const fig = el.getAttribute('data-fig');
      const r = el.getBoundingClientRect();
      const f = frameRef.current.getBoundingClientRect();
      const w = wrapRef.current.getBoundingClientRect();
      setBox({
        key: fig ?? el.getAttribute('data-txt'), kind: fig ? 'fig' : 'txt', value: el.hasAttribute('data-empty') ? '' : el.textContent.trim(), error: null,
        top: f.top - w.top + r.bottom + 6, left: Math.max(4, f.left - w.left + r.left + wrapRef.current.scrollLeft),
      });
    });
  };
  const saveBox = (raw) => {
    if (!box) return;
    // Words: a line emptied on purpose stays empty (a feedback line), rather than going back to what was read
    if (box.kind === 'txt') { const v = String(raw).trim(); correct('txt', box.key, v || (box.key.endsWith('.feedback') ? '' : null)); setBox(null); return; }
    const n = parseTyped(box.key, raw);
    if (n == null) { setBox((b) => ({ ...b, error: 'Type a number' })); return; }
    correct('fig', box.key, n);
    setBox(null);
  };
  const boxEdited = box ? Object.hasOwn(box.kind === 'fig' ? edits.figures : edits.texts, box.key) : false;
  useEffect(() => {
    if (!edited) return undefined;
    const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [edited]);
  const guard = (words, go) => (edited ? setConfirm({ words, go }) : go());

  const blocks = useMemo(() => blocksFor(can, orgCode), [can, orgCode]);

  const execute = async () => {
    if (!orgId || !vehicles.length) return;
    stop();
    setDraftId(null);
    setDraftMsg(null);
    setRestored(null);
    setDelStep(0);
    const ac = new AbortController();
    ctl.current = ac;
    const { signal } = ac;
    const live = () => ctl.current === ac;
    const period = monthPeriod(month, Date.now());
    const { from, to } = period;
    const fromISO = new Date(from).toISOString();
    const toISO = new Date(to).toISOString();
    const firstDay = fleetDay(from);
    const lastDay = fleetDay(to - 1);
    // A group's report is made over its units alone, and the organisation's reads kept to them (scopeReads)
    const made = group;
    const fleet = groupVehicles(vehicles, made?.kind, orgCode);
    const { units } = monthUnits(fleet);
    const trackers = units.flatMap((u) => u.vehicles);
    const only = made ? new Set(trackers.map((v) => v.vehicleId).filter(Boolean)) : null;
    const missed = [];

    // The steps, each with its own state: each unit's days are read alongside the rest, which
    // follow one another (1 Dec 2026: the rest took 18 s after a 3 min 50 s first step)
    const steps = stepsFor(blocks);
    let prog = Object.fromEntries(steps.map((st) => [st.key, { state: 'waiting', done: 0, total: 0 }]));
    setRun({ status: 'loading', prog });
    // Over once the report is made or has failed: a late tick must not put the steps back
    let over = false;
    const mark = (key, patch) => {
      if (!live() || over) return;
      prog = { ...prog, [key]: { ...prog[key], ...patch } };
      setRun({ status: 'loading', prog });
    };
    const at = (key) => steps.findIndex((s) => s.key === key);
    const progress = (key) => ({ done, total }) => mark(key, { state: 'reading', done, total });
    /** A step that fails is said on the page, and the report is made without it. */
    const attempt = async (key, fn, fallback) => {
      if (at(key) < 0) return fallback;
      mark(key, { state: 'reading' });
      try {
        return await fn();
      } catch (err) {
        if (signal.aborted) throw err;
        missed.push(`${steps[at(key)].words.replace(/^Reading /, '').replace(/, (unit|day)$/, '')}: ${err?.message ?? err}`);
        return fallback;
      } finally {
        mark(key, { state: 'read' });
      }
    };

    try {
      // Menengai's tankers: their visits to the depot and MORL as their days are read, for the trips
      let watch = null;
      const usageRead = attempt('usage', async () => {
        const [w, active] = await Promise.all([tankerWatch(orgId, orgCode, units), loadActiveTrackers({ orgId, from, to, signal })]);
        watch = w;
        // Trackers that sent nothing all period are summed as empty without asking for their days
        const quiet = active ? new Set(trackers.map((v) => v.vehicleId).filter((id) => !active.has(id))) : null;
        const r = await loadUsage({ orgId, vehicles: trackers, from, to, signal, onProgress: progress('usage'), watch, quiet, limit: 12 });
        if (r.failed) missed.push(`${r.failed} tracker${r.failed === 1 ? '' : 's'} could not be read for every day`);
        return r.usage;
      }, new Map());
      // A failure there must not leave the rest unread before it is seen
      usageRead.catch(() => {});
      // The work plans' machine-shifts with their fuel against the pump, and the hours each machine ran
      // in its shift as the server kept them once each day settled (measuring a month again from the
      // telemetry ran past the server's minute, 1 Dec 2026). Read alongside the rest.
      const plansRead = attempt('plans', async () => {
        const [fuel, kept] = await Promise.all([
          getFactoryFuel({ companyId: orgCode, from: firstDay, to: lastDay }),
          getKeptShifts({ companyId: orgCode, from: firstDay, to: lastDay }),
        ]);
        return { fuel, kept };
      }, null);
      plansRead.catch(() => {});
      const overspeeds = await attempt('overspeed', async () => {
        const r = await loadOverspeeds({ orgId, from, to, vehicleIds: trackers.map((v) => v.vehicleId), onProgress: progress('overspeed') });
        if (r.failed) missed.push(`${r.failed} unit${r.failed === 1 ? '' : 's'}’ overspeeds could not be read`);
        return r.byVehicle;
      }, new Map());
      // No seatbelt: from when the dashcams' alarms reach in the month (null: no dashcams, or not read)
      let dashcam = null;
      const conduct = await attempt('conduct', async () => {
        const [{ harsh, cam }, logged, falseIds] = await Promise.all([
          loadConductPeriod({ orgId, from, to, signal, reachDays: DASHCAM_MONTH_DAYS, onHarsh: progress('conduct'), onDashcam: progress('conduct') }),
          conductApi.listIncidents(orgId).catch(() => []),
          fetchExcludedAlarmIds(orgId),
        ]);
        const gap = seatbeltGap(cam.alarms, Math.min(to, Date.now()));
        dashcam = cam.cameras > 0 && !cam.failed ? { from: Number.isFinite(cam.reach) ? Math.max(from, cam.reach) : from, beltStop: gap?.from ?? null, beltResumed: gap?.to ?? null } : null;
        // Harsh cornering is not counted over more than a day (Driver conduct's own rule, #155)
        // An alarm marked "False alarm" on the Dashcam Alarms page is not a breach, as on Driver conduct
        return behaviourRows(units, harsh.events, excludeFakeAlarms(cam.alarms, falseIds), { from, to, dashcams: cam.cameras > 0 && !cam.failed, logged, runs: null });
      }, []);
      const thefts = await attempt('thefts', () => loadFuelDrains({ orgId, from, to, signal, onProgress: progress('thefts') }), []);
      const fills = await attempt('fills', async () => {
        const r = await loadFuelFillings({ orgId, from: firstDay, to: lastDay });
        if (r.capped) missed.push('fuel filled: more fills than one read takes, so the total is short');
        return r.fills;
      }, null);
      const probesRead = attempt('probes', async () => (await getProbeHealth({ orgId }))?.rows ?? [], []);
      const wialonRead = blocks.probes
        ? attempt('wialon', () => loadWialonFaultData({
          orgId, from: fromISO, to: toISO, signal, only,
        }), null)
        : Promise.resolve(null);
      const wialonDataRead = wialonRead.then(async (wialon) => {
        if (!wialon) return null;
        // A group's open cases came with its faults
        if (wialon.openCases) mark('openCases', { state: 'read' });
        const openCases = wialon.openCases ?? await attempt('openCases', () => loadOpenFaultCases({
          orgId, from: fromISO, to: toISO, signal, units: wialon.openUnits,
        }), null);
        return {
          insights: wialon.insights,
          openDetails: wialon.openDetails,
          resolvedDetails: wialon.resolvedDetails,
          probeUnits: wialon.probeUnits,
          openCases,
        };
      });
      wialonDataRead.catch(() => {});
      const probes = await probesRead;
      const repairs = await attempt('repairs', () => listAllRepairItems({ orgId, signal }), null);
      // Where FactorySuite keeps the workshop (Mufindi), repairs are its job cards; our own jobs
      // stand in while the server has no range read of them
      const jobCards = blocks.plans && blocks.repairs
        ? await attempt('repairs', () => fetchJobCardsBetween(orgId, firstDay, lastDay).catch(() => null), null)
        : null;
      // The scales. A fallback of null, like every other optional read: an organisation with no
      // weighbridge, or a day that could not be read, costs the report its tonnage page and nothing else.
      const weighbridge = blocks.weighbridge
        ? await attempt('weighbridge', () => loadTickets(orgId, daysCovering(from, to), progress('weighbridge')), null)
        : null;
      const usage = await usageRead;
      const plans = await plansRead;
      const wialon = await wialonDataRead;
      if (!live()) return;

      const reads = made ? scopeReads({ thefts, fills, probes, repairs, jobCards, weighbridge, plans }, fleet) : { thefts, fills, probes, repairs, jobCards, weighbridge, plans };
      const report = buildExecReport({ month, now: Date.now(), orgCode, vehicles: fleet, usage, overspeeds, conduct, dashcam, ...reads, checkProbes: v2, wialon, tankerGroup: watch?.group ?? null, group: made ? { kind: made.kind, label: made.label } : null });
      over = true;
      setRun({ status: 'done', report, missed, made: Date.now() });
    } catch (err) {
      over = true;
      if (live()) setRun({ status: 'error', message: err?.message ?? String(err) });
    } finally {
      if (ctl.current === ac) ctl.current = null;
    }
  };

  // The report with its corrections, and its pages: the preview marks what can be corrected, the PDF does not
  const shown = useMemo(() => (run.status === 'done' ? applyEdits(run.report, edits) : null), [run, edits]);
  // Month by month (from 1 Nov 2026): the months saved before this one, a point each from its newest draft as corrected
  const [history, setHistory] = useState([]);
  const period = run.status === 'done' ? run.report.period.key : null;
  useEffect(() => {
    setHistory([]);
    if (!orgId || !period) return undefined;
    let live = true;
    (async () => {
      const all = await listDrafts({ orgId, kind: 'monthly2' }).catch(() => []);
      const newest = new Map();
      // A group's months against its own earlier reports only
      for (const d of all) if (ofThisGroup(d.title) && d.period >= TREND_FROM && d.period < period && !newest.has(d.period)) newest.set(d.period, d);
      const pick = [...newest.values()].sort((a, b) => b.period.localeCompare(a.period)).slice(0, TREND_MONTHS - 1);
      const points = [];
      for (const d of pick) {
        try {
          const full = await openDraft({ orgId, id: d.id });
          if (full?.data?.report) points.push(trendPoint(applyEdits(full.data.report, full.data.edits ?? {})));
        } catch { /* a month that cannot be opened is left off the trend */ }
      }
      if (live) setHistory(points);
    })();
    return () => { live = false; };
  }, [orgId, period, groupKind]); // eslint-disable-line react-hooks/exhaustive-deps
  const pagesOf = (marks) => {
    const o = { companyName: companyName ?? orgCode ?? 'Fleet', orgCode, logos: letterheadLogos(), now: run.made, marks, history };
    // Monthly report 2 writes sentences from the figures; a sentence rewritten in Edit is kept
    // with the draft like any correction, so the document is given what was typed.
    return v2
      ? execReport2Html(shown, { ...o, texts: edits.texts, landscape: wide })
      : execReportHtml(shown, { ...o, notes: notes.split('\n') });
  };
  const doc = useMemo(() => (shown ? pagesOf(true) : null), [shown, companyName, orgCode, notes, history, v2, edits]); // eslint-disable-line react-hooks/exhaustive-deps

  // The PDF: the pages as shown, edits and all (the frame's document once edited), drawn
  // A4 landscape on the letterhead path the other reports use (api/letterheadPdf)
  const [pdf, setPdf] = useState({ busy: false, words: '', error: null });
  useEffect(() => { setPdf({ busy: false, words: '', error: null }); }, [run]);
  const makePdf = (keep) => saveLetterheadPdf(pagesOf(false).html, {
    filename: doc.filename, landscape: !v2 || wide, keep,
    onProgress: (words) => setPdf((p) => (p.busy ? { ...p, words } : p)),
  });
  const downloadPdf = async () => {
    if (!doc || pdf.busy) return;
    setBox(null);
    setPdf({ busy: true, words: 'Making the PDF', error: null });
    try {
      await makePdf(false);
      setPdf({ busy: false, words: '', error: null });
    } catch (err) {
      setPdf({ busy: false, words: '', error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };
  // Save to reports: the same PDF as the PDF button, sent to the server and kept in S3. Asked once
  // first, since a saved report stays for everyone and is not changed afterwards.
  const [fileAsk, setFileAsk] = useState(false);
  const fileIt = async () => {
    setFileAsk(false);
    if (!doc || pdf.busy) return;
    setBox(null);
    setDraftMsg(null);
    setPdf({ busy: true, words: 'Making the PDF', error: null });
    try {
      const { blob, filename } = await makePdf(true);
      setPdf((p) => ({ ...p, words: 'Saving to reports' }));
      const saved = await fileReport({
        orgId, kind: 'monthly2', period: run.report.period.key, title: reportTitle(run.report.period.label, run.report.group),
        fileName: filename, draftId: draftId ?? undefined, blob,
      });
      setPdf({ busy: false, words: '', error: null });
      setDraftMsg(`Saved to reports at ${new Date(saved.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}: anyone here can download it from Saved reports`);
      loadFiled();
    } catch (err) {
      setPdf({ busy: false, words: '', error: `The report could not be saved to reports: ${err?.message ?? err}` });
    }
  };
  const getFiled = async (id) => {
    setDraftMsg(null);
    try {
      const { url } = await reportFileLink({ orgId, id });
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setDraftMsg(`The saved report could not be downloaded: ${err?.message ?? err}`);
    }
  };
  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  const filedWords = (f) => `${f.title || f.period} · ${f.savedBy}, ${new Date(f.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${mb(f.fileSize)}`;

  const busy = run.status === 'loading';
  const done = run.status === 'done';
  const progOf = (key) => (busy ? run.prog?.[key] ?? null : null);

  // ── Out of sight, and kept (operator, 1 Dec 2026: "I am generating a report and switch tab ...
  // the task [should] continue running and my data or progress not lost") ────────────────────────
  // The Reports tab keeps this page while another shows (ReportsScreen KeptReports, App keptPanel),
  // so a run goes on. The header says how far it has got meanwhile (setRun, lib/backgroundTasks).
  useEffect(() => () => taskClear(taskId), [taskId]);

  // The report as made, its corrections and key notes are kept for this user as they change
  // (api/workState, in Redis), so a reload, a browser tab put to sleep or another machine picks up
  // where they were. The report once a run (or a draft) gives it; the corrections a second after
  // the last one. Each month on its own.
  const [restored, setRestored] = useState(null);   // { savedAt } once picked up again
  useEffect(() => {
    if (run.status !== 'done' || run.restored || !orgId) return;
    saveWork(orgId, workKey(run.report.period.key, run.report.group?.kind, 'report'), { v: 1, report: run.report, missed: run.missed, leftOut: run.leftOut ?? null, made: run.made, draft: run.draft ?? null });
  }, [run, orgId]);
  useEffect(() => {
    if (run.status !== 'done' || !orgId) return undefined;
    const key = workKey(run.report.period.key, run.report.group?.kind, 'edits');
    const t = setTimeout(() => saveWork(orgId, key, { made: run.made, edits, notes, draftId }), 1000);
    return () => clearTimeout(t);
  }, [edits, notes, draftId, run, orgId]);
  // Nothing on the page for the month: what was kept comes back, with its corrections and notes
  useEffect(() => {
    if (!orgId || run.status !== 'idle') return undefined;
    let live = true;
    (async () => {
      const kept = await readWork(orgId, workKey(month, groupKind, 'report'));
      const d = kept.data;
      if (!live || !d?.report || ctl.current) return;
      const ed = (await readWork(orgId, workKey(month, groupKind, 'edits'))).data;
      if (!live || ctl.current) return;
      const mine = ed && ed.made === d.made ? ed : null;
      // Asked of the run as last set, not inside an updater: React may run that only at the next
      // render, after the corrections and the notice below were already skipped (1 Dec 2026)
      if (runNow.current.status !== 'idle') return;
      setRun({ status: 'done', report: d.report, missed: d.missed ?? [], leftOut: d.leftOut ?? undefined, made: d.made, draft: d.draft ?? undefined, restored: true });
      opening.current = { edits: mine?.edits, notes: mine?.notes ?? '' };
      setDraftId(mine?.draftId ?? d.draft ?? null);
      setRestored({ savedAt: (mine && ed.savedAt) || kept.savedAt || null });
    })().catch(() => {});
    return () => { live = false; };
  }, [orgId, month, groupKind]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Let go of what was kept for the month, and of the report on the page. */
  const clearKept = () => guard('Clear this report', () => {
    const m = run.status === 'done' ? run.report.period.key : month;
    const k = run.status === 'done' ? run.report.group?.kind : groupKind;
    dropWork(orgId, workKey(m, k, 'report'));
    dropWork(orgId, workKey(m, k, 'edits'));
    setRestored(null);
    setDraftId(null);
    setRun({ status: 'idle', cleared: Date.now() });
  });

  // What the month will read, before, during and after a run
  const steps = useMemo(() => stepsFor(blocks), [blocks]);
  const scope = useMemo(() => {
    const p = monthPeriod(month, now);
    const trackers = monthUnits(groupVehicles(vehicles, groupKind, orgCode)).units.reduce((n, u) => n + u.vehicles.length, 0);
    const days = daysCovering(p.from, p.to).length;
    return { label: reportTitle(p.complete ? p.label : `${p.label} to date`, group), trackers, days, unitDays: trackers * days };
  }, [month, now, vehicles, groupKind, orgCode]); // eslint-disable-line react-hooks/exhaustive-deps
  const stateOf = (i) => {
    if (done) return 'read';
    if (!busy) return 'waiting';
    return progOf(steps[i].key)?.state ?? 'waiting';
  };
  const readCount = done ? steps.length : busy ? steps.filter((_, i) => stateOf(i) === 'read').length : 0;
  const missedCount = done ? run.missed.length : null;

  // The figures strip, as Movements has it: what the month covers, and how far the run has got
  // Driver conduct's cards (operator, 10 Dec 2026): what the month covers, and how far the run has read it
  const waiting = Math.max(0, steps.length - readCount - (missedCount ?? 0));
  const cells = [
    { kind: 'lead', title: 'Trackers', figure: n0(scope.trackers), caption: <>in the month,<br />{n0(scope.days)} days</>,
      facts: [
        { label: 'Days', value: n0(scope.days) },
        { label: 'Unit-days', value: n0(scope.unitDays) },
      ] },
    { kind: 'figure', title: 'Steps read', figure: `${readCount} of ${steps.length}`, caption: done ? 'the report is made' : busy ? 'reading now' : 'run the report to read them',
      tone: done ? 'ok' : undefined,
      facts: [
        { label: 'Not read', value: missedCount == null ? '-' : n0(missedCount), tone: missedCount ? 'crit' : undefined },
        { label: 'Waiting', value: n0(waiting) },
      ] },
  ];

  // The two months most runs want, one click each, as Movements has its windows; the picker holds the year
  const lastKey = lastCompleteMonth(now);
  const quick = [options.find((o) => o.value === lastKey), options[0].value !== lastKey ? options[0] : null].filter(Boolean);
  const pick = (v) => { if (!busy) setMonth(v); };
  // Another group: its own report, drafts and saved reports; what is on the page goes (asked first if corrected)
  const pickGroup = (kind) => {
    if (busy || (kind ?? null) === groupKind) return;
    guard('Change the fleet group', () => {
      stop();
      setDraftId(null);
      setDraftMsg(null);
      setRestored(null);
      setRun({ status: 'idle' });
      setGroupKind(kind ?? null);
    });
  };

  const openIt = async (id) => {
    setDraftMsg(null);
    setDelStep(0);
    try {
      const d = await openDraft({ orgId, id });
      const data = d?.data ?? {};
      if (!data.report) throw new Error('This draft holds no report');
      stop();
      opening.current = data;
      setDraftId(d.id);
      setMonth(d.period);
      setRun({ status: 'done', report: data.report, missed: data.missed ?? [], leftOut: data.leftOut, made: data.made ?? Date.now(), draft: d.id });
      setDraftMsg(`Opened the draft saved by ${d.savedBy} on ${new Date(d.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
    } catch (err) {
      setDraftMsg(`The draft could not be opened: ${err?.message ?? err}`);
    }
  };
  const [saving, setSaving] = useState(false);
  const saveIt = async () => {
    if (!done || saving) return;
    setSaving(true);
    setDraftMsg(null);
    try {
      const period = run.report.period.key;
      const saved = await saveDraft({
        orgId, id: draftId, kind: 'monthly2', period, title: reportTitle(run.report.period.label, run.report.group),
        data: { v: 1, report: run.report, edits, notes, missed: run.missed, leftOut: run.leftOut, made: run.made },
      });
      setDraftId(saved.id);
      setDraftMsg(`Saved at ${new Date(saved.updatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}: anyone here can open it from Drafts`);
      loadDrafts();
    } catch (err) {
      setDraftMsg(`The draft could not be saved: ${err?.message ?? err}`);
    } finally {
      setSaving(false);
    }
  };
  // Deleting a draft asks twice (operator, 30 Nov 2026: "so not to delete a good progress by mistake")
  const [delStep, setDelStep] = useState(0);   // 0 none, 1 asked once, 2 asked twice
  const openDraftRow = drafts.items.find((d) => d.id === draftId) ?? null;
  const deleteIt = async () => {
    try {
      await deleteDraft({ orgId, id: draftId });
      setDraftId(null);
      setDelStep(0);
      setDraftMsg('The draft was deleted. The report stays on screen until you leave or run again.');
      loadDrafts();
    } catch (err) {
      setDelStep(0);
      setDraftMsg(`The draft could not be deleted: ${err?.message ?? err}`);
    }
  };
  const draftWords = (d) => `${d.title || d.period} · ${d.savedBy}, ${new Date(d.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;

  // While running: the steps being read, and how far the longest of them has got
  const readingNow = busy ? steps.filter((_, i) => stateOf(i) === 'reading') : [];
  const lead = readingNow.map((st) => progOf(st.key)).find((pr) => pr?.total > 0) ?? null;
  const summary = done ? (
    <><strong>Monthly report</strong><span className="rpt-sub"> for {scope.label}, made at {new Date(run.made).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span></>
  ) : busy ? (
    <><strong>{readCount} of {steps.length} steps read</strong><span className="rpt-sub">{readingNow.length ? `: reading ${readingNow.map((st) => stepName(st.words).toLowerCase()).join(' and ')}` : ''}{lead ? `, ${n0(lead.done)} of ${n0(lead.total)}` : ''}</span></>
  ) : (
    <><strong>{steps.length} steps</strong><span className="rpt-sub"> for {scope.label}: each unit’s days are read alongside the others. Nothing is read until you run it; a month of every unit takes a minute or more.</span></>
  );

  return (
    <>
      <ReportStrip label="The month and the run" status="done" cells={cells} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <div className="sp4-filter-group" role="group" aria-label="Month">
          {quick.map((o) => (
            <button key={o.value} type="button" aria-pressed={month === o.value} disabled={busy}
                    className={`sp4-filter-chip${month === o.value ? ' sp4-filter-chip--on' : ''}`}
                    onClick={() => pick(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
        {drafts.status === 'ready' && drafts.items.length > 0 && (
          <ChoicePicker icon="ti-file-description" label="Drafts" value={draftId}
                        options={drafts.items.map((d) => ({ value: d.id, label: draftWords(d) }))}
                        onChange={(id) => { if (id && !busy) guard('Open the draft', () => openIt(id)); }} />
        )}
        {filed.status === 'ready' && filed.items.length > 0 && (
          <ChoicePicker icon="ti-archive" label="Saved reports" value={null}
                        options={[{ value: null, label: `${filed.items.length} saved` }, ...filed.items.map((f) => ({ value: f.id, label: filedWords(f) }))]}
                        onChange={(id) => { if (id) getFiled(id); }} />
        )}
        <ChoicePicker icon="ti-calendar-month" label="Month" value={month}
                      options={options} onChange={(v) => pick(v ?? lastKey)} />
        {fleetGroups.length > 1 && (
          <ChoicePicker icon="ti-users-group" label="Fleet group" value={groupKind}
                        options={[{ value: null, label: 'Whole fleet' }, ...fleetGroups.map((g) => ({ value: g.kind, label: g.label }))]}
                        onChange={pickGroup} />
        )}
        <button type="button" className="sp4-submit-btn frp-run rpt-run"
                onClick={busy ? halt : () => guard('Run the report again', execute)}
                disabled={!orgId || !vehicles.length}>
          {busy ? 'Stop' : done ? 'Run again' : 'Run report'}
        </button>
      </div>

      <div className="sp4-body rpt-body mr-body">
        {run.status === 'error' ? (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        ) : (
          <>
            <TableToolbar
              summary={summary}
              actions={done ? (
                <>
                  <span className="rpt-sub">Click any figure or line on the report to correct it.</span>
                  {edited && (
                    <button type="button" className="sp4-ghost-btn" onClick={() => { setEdits(NO_EDITS); setBox(null); }}
                            title="Back to the figures as read">
                      <i className="ti ti-arrow-back-up" aria-hidden="true" /> Reset {editCount} correction{editCount === 1 ? '' : 's'}
                    </button>
                  )}
                  {pdf.busy ? <span className="rpt-sub" role="status">{pdf.words}…</span>
                    : pdf.error ? <span className="rpt-warn" role="status">{pdf.error}</span> : null}
                  {drafts.status !== 'unavailable' && (
                    <button type="button" className="sp4-ghost-btn" onClick={saveIt} disabled={saving}
                            title={draftId ? 'Save over the draft you opened' : 'Save the report as it stands, for anyone here to open'}>
                      <i className="ti ti-device-floppy" aria-hidden="true" /> {saving ? 'Saving…' : draftId ? 'Save draft' : 'Save as draft'}
                    </button>
                  )}
                  {draftId && drafts.status === 'ready' && (
                    <button type="button" className="sp4-ghost-btn" onClick={() => setDelStep(1)} title="Delete this draft for everyone">
                      <i className="ti ti-trash" aria-hidden="true" /> Delete draft
                    </button>
                  )}
                  {v2 && (
                    <button type="button" className="sp4-ghost-btn" onClick={() => setWide((x) => !x)}
                            title={wide ? 'Print the report upright' : 'Print the report on its side, A4 landscape'}>
                      <i className={`ti ti-${wide ? 'layout-align-middle' : 'layout-align-center'}`} aria-hidden="true" /> {wide ? 'Portrait' : 'Landscape'}
                    </button>
                  )}
                  <button type="button" className="sp4-ghost-btn" onClick={downloadPdf} disabled={pdf.busy}
                          title={edited ? 'The report as a PDF, with your corrections' : 'The report as a PDF'}>
                    <i className="ti ti-file-type-pdf" aria-hidden="true" /> PDF
                  </button>
                  {filed.status !== 'unavailable' && (
                    <button type="button" className="sp4-ghost-btn" onClick={() => setFileAsk(true)} disabled={pdf.busy}
                            title="Keep this PDF in the organisation's saved reports, for anyone here to download">
                      <i className="ti ti-cloud-upload" aria-hidden="true" /> Save to reports
                    </button>
                  )}
                </>
              ) : null}
            />
            {fileAsk && (
              <SaveToReportsConfirm
                periodLabel={run.report?.period?.label}
                corrections={editCount}
                alreadySaved={filed.status === 'ready' && run.report?.period?.key === month ? filed.items.length : 0}
                onCancel={() => setFileAsk(false)}
                onSave={fileIt}
              />
            )}
            {delStep === 1 && (
              <div className="mvr-confirm" role="alertdialog" aria-labelledby="mr2-del1">
                <span id="mr2-del1">Delete the draft {openDraftRow ? `“${draftWords(openDraftRow)}”` : 'you opened'}?</span>
                <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setDelStep(0)} autoFocus>Keep it</button>
                <button type="button" className="sp4-submit-btn frp-run mvr-confirm__go" onClick={() => setDelStep(2)}>Delete</button>
              </div>
            )}
            {delStep === 2 && (
              <div className="mvr-confirm" role="alertdialog" aria-labelledby="mr2-del2">
                <span id="mr2-del2">This cannot be undone, and the draft goes for everyone. Delete it for good?</span>
                <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setDelStep(0)} autoFocus>Keep it</button>
                <button type="button" className="sp4-submit-btn frp-run mvr-confirm__go" onClick={deleteIt}>Delete for good</button>
              </div>
            )}
            {confirm && (
              <div className="mvr-confirm" role="alertdialog" aria-labelledby="mr-confirm-words">
                <span id="mr-confirm-words">{confirm.words} and lose your corrections?</span>
                <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setConfirm(null)} autoFocus>Keep them</button>
                <button type="button" className="sp4-submit-btn frp-run mvr-confirm__go"
                        onClick={() => { const { go } = confirm; setConfirm(null); go(); }}>Discard corrections</button>
              </div>
            )}
            <div className="mr-scroll">
              {draftMsg && <p className="rpt-sub mr2-draftmsg" role="status">{draftMsg}</p>}
              {restored && done && (
                <p className="rpt-sub mr2-draftmsg mr2-restored" role="status">
                  Picked up where you left off: the {run.report.period.label} report made {new Date(run.made).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, with your corrections{v2 ? '' : ' and notes'}
                  {restored.savedAt ? ` as at ${new Date(restored.savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}.
                  {' '}<button type="button" className="sp4-ghost-btn mr2-restored__clear" onClick={clearKept}>Clear it</button>
                </p>
              )}
              {done && run.missed.length > 0 && (
                <div className="mr-missed" role="status">
                  <p className="mr-missed__title">Not all of the month could be read</p>
                  <ul>{run.missed.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}
              {done && !v2 && (
                <label className="mr2-notes">
                  <span className="mr2-notes__l">Key notes</span>
                  <textarea className="rpt-select mr2-notes__t" rows={3} value={notes}
                            placeholder="One note per line; they print numbered at the end of the report."
                            onChange={(e) => setNotes(e.target.value)} />
                </label>
              )}
              {done ? (
                <div ref={wrapRef} className="mr-frame-wrap mr2-wrap" tabIndex={0} role="region" aria-label="Report pages, scroll sideways">
                  <iframe ref={frameRef} onLoad={armFrame} className={`mr-frame${v2 && !wide ? ' mr-frame--portrait' : ''}`} title="Monthly report: click a figure to correct it" srcDoc={doc.html} />
                  {box && (
                    <form className="mr2-box" style={{ top: box.top, left: box.left }} role="dialog" aria-label="Correct this figure"
                          onSubmit={(e) => { e.preventDefault(); saveBox(e.currentTarget.elements.v.value); }}
                          onKeyDown={(e) => { if (e.key === 'Escape') setBox(null); }}>
                      <span className="mr2-box__l">{box.kind === 'fig' ? 'Correct this figure' : 'Correct this line'}</span>
                      {box.kind === 'txt'
                        ? <textarea name="v" className="rpt-select" rows={3} defaultValue={box.value} autoFocus />
                        : <input name="v" className="rpt-select" defaultValue={box.value} autoFocus onFocus={(e) => e.target.select()} />}
                      {box.error && <span className="rpt-warn" role="status">{box.error}</span>}
                      <span className="mr2-box__b">
                        <button type="submit" className="sp4-submit-btn frp-run">Save</button>
                        {boxEdited && <button type="button" className="sp4-ghost-btn" onClick={() => { correct(box.kind, box.key, null); setBox(null); }}>Reset</button>}
                        <button type="button" className="sp4-ghost-btn" onClick={() => setBox(null)}>Cancel</button>
                      </span>
                    </form>
                  )}
                </div>
              ) : (
                <table className="sp4-table rpt-table mr-steps">
                  <thead>
                    <tr>
                      <th scope="col" className="mr-steps__n"><span className="mr-sr">Step</span></th>
                      <th scope="col">What it reads</th>
                      <th scope="col" className="rpt-num">State</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="rpt-group">
                      <th colSpan={3} scope="rowgroup">
                        <span className="rpt-group__name"><ReportIcon name="monthly" className="mr-mark" /> {scope.label}</span>
                        <span className="rpt-group__meta">{n0(scope.trackers)} trackers over {scope.days} days</span>
                      </th>
                    </tr>
                    {steps.map((st, i) => {
                      const state = stateOf(i);
                      const reading = state === 'reading';
                      const pr = reading ? progOf(st.key) : null;
                      return (
                        <tr key={st.key} className="sp4-tr mr-step" data-state={state} aria-current={reading ? 'step' : undefined}>
                          <td className="mr-steps__n">
                            <span className="mr-step__n" aria-hidden="true">{state === 'read' ? <i className="ti ti-check" /> : i + 1}</span>
                          </td>
                          <td>
                            <span className="mr-step__name">{stepName(st.words)}</span>
                            {pr?.total > 0 && (
                              <span className="mr-step__bar" aria-hidden="true">
                                <span style={{ transform: `scaleX(${Math.min(1, pr.done / pr.total)})` }} />
                              </span>
                            )}
                          </td>
                          <td className="rpt-num mr-step__state" role={reading ? 'status' : undefined}>
                            {pr?.total ? `${n0(pr.done)} of ${n0(pr.total)}` : pr?.done ? n0(pr.done) : STATE_WORDS[state]}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
