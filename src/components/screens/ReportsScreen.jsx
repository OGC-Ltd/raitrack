/*
 * Reports (operator, 1 Nov 2026): four fleet reports on one page, each for a
 * period the reader picks, by the organisation's groups where it has them.
 *
 *   Driver conduct       harsh acceleration, harsh braking, no seatbelt and on phone, per vehicle
 *   Night driving        distance covered in the night hours (22:00–04:00 unless changed)
 *   Overspeeding         overspeeds lasting more than 5 seconds unbroken, and their distance
 *   Vehicle utilisation  every vehicle's distance, time moving and fuel, stationary ones included
 *
 * The figures come from records the server already keeps (api/fleetReports);
 * how each report reads as a table is lib/reportTables, so the screen, the PDF
 * and the CSV are the same rows. The PDF is the End of shift letterhead (lib/letterhead).
 *
 * A report runs when Run is pressed, not on every change: the distance
 * reports read every unit's day of readings, which is a minute or two for a
 * large fleet, and a half-chosen period should not start that.
 */

import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDrawnRows } from '../../hooks/useDrawnRows';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { useCompanies } from '../../context/AppContext';
import { ORG_CODE_BY_COMPANY } from '../../api/org';
import { loadConductPeriod, loadOverspeeds, loadDistances, loadPeakTimes, loadDispatchRuns, loadPings } from '../../api/fleetReports';
import { reportGroupsFor, scopeUnits, vehicleKeys } from '../../lib/fleetGroups';
import {
  presetRange, nightWindows, behaviourDayRows, vehicleCount, cornerAsHarsh, overspeedRows, overspeedEvents, nightRows, utilisationRows, sections, RATED_SECTIONS,
  machineKind, machineryRowsSliced, machineWindows, MACHINE_SECTIONS,
  NIGHT, shiftPeriod, periodWords as periodText, fleetDay, dayStart, toLocalInput, fromLocalInput, lastSevenDays } from '../../lib/fleetReports';
import { addDays } from '../../lib/dayRange';
import { FollowUpControl, ShareDialog } from './ConductShare';
import { loggedShareKeys, withLoggedShare } from '../../lib/conductShare';
import { REPORTS, csvTable, RATES, DEFAULT_RATE, isFigure, shownColumns, overStandard, overspeedEventTable, SHOW_FOLLOW_UP, conductMatch, followUpOf, noDispatchDriver, noDispatchKey, dashcamReachWords, dashcamWindowWords, CORNER_SKIPPED_WORDS, CORNER_MAX_MS } from '../../lib/reportTables';
import { reportHtml } from '../../lib/reportLetterhead';
import { saveLetterheadPdf, saveLetterheadJpeg, letterheadLogos } from '../../api/letterheadPdf';
import { downloadTableCsv } from '../../utils/tableExport';
import { docCsv, docTabs, docSlug } from '../../lib/docCsv';
import TableToolbar from '../body/TableToolbar';
import EmptyNote from '../shared/EmptyNote';
import ConductStrip from './ConductStrip';
import ReportStrip from './ReportStrip';
import { IncidentDialog, LoggedIncidents } from './OperatorIncidents';
import { upsert, remove } from '../../lib/operatorLog';
import * as conductApi from '../../api/driverConduct';
import { moveBrowserFollowUp } from '../../lib/conductMove';
import { CONDUCT_TABS, casesInPeriod, entriesInPeriod, inGroup, ownCases, tabCounts } from '../../lib/conductTabs';
import { ActionDialog, FollowUpPanel } from './FollowUp';
import { casesFromRun, falseAlarmCases, periodCases, ACTIONS as FOLLOW_UP_ACTIONS, SERVER_CASES_MAX, excludeFakeAlarms, caseTypes } from '../../lib/followUp';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import Freeze from '../../lib/Freeze';
import { isBusy, taskClear, taskEnd, taskUpdate } from '../../lib/backgroundTasks';
import { loadEndOfShiftDoc, downloadEditedEndOfShift, makeEditedEndOfShift } from '../../api/endOfShiftReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import { saveFile } from '../../api/tripReport';
import { isEdited as isDocEdited, pdfDoc } from '../../lib/shiftDoc';
import { withCornering, withoutDrainsBox } from '../../lib/shiftCornering';
import ShiftDocument from './ShiftDocument';
import { useReportEditor } from './ReportEditor';
import { flowDoc } from '../../lib/reportDocs';
import TankersReport from './TankersReport';
import HourWindow, { hh, hoursText } from './HourWindow';
import GeofenceReport from './GeofenceReport';
import GeofenceDayReport from './GeofenceDayReport';
import { DeliveriesReports } from './DeliveriesReport';
import ChoicePicker from './ChoicePicker';
import { useSitePick } from '../../hooks/useSitePick';
import TatFuelReport from './TatFuelReport';
import AlarmDistributionReport from './AlarmDistributionReport';
import MonthlyReport from './MonthlyReport';
import OpsPerformanceReport from './OpsPerformanceReport';
import UnauthorizedPassengersReport from './UnauthorizedPassengersReport';
import FuelConsumptionRateReport from './FuelConsumptionRateReport';
import FuelGraphReport from './FuelGraphReport';
import RecoveryReport from './RecoveryReport';
import TripBreakdownReport from './TripBreakdownReport';
import SpeedReport from './SpeedReport';
import ProbeReport from './ProbeReport';
import DashcamHealthReport from './DashcamHealthReport';
import FleetRegisterReport from './FleetRegisterReport';
import FuelFilledReport from './FuelFilledReport';
import FuellingPlanReport from './FuellingPlanReport';
import OfflineReport from './OfflineReport';
import { loadMovementReport, loadMovementEvents, makeReportDoc } from '../../api/reports';
import { EVENTS, eventKeys, pickedEvents, countByUnit, countCell, eventsFor, eventSections, eventNotes } from '../../lib/movementEvents';
import ReportIcon from '../shared/ReportIcon';
// The report-type control at the top of the page (13 Dec 2026). A listbox of
// our own: a native select's option list is drawn by the browser and cannot
// be styled.
import ReportPicker from '../shared/ReportPicker';
import DailyOutput from './DailyOutput';
import { DAILY_OUTPUT } from '../../hooks/usePermissions';
import PdfPreview from '../shared/PdfPreview';
import { loadZones } from '../../hooks/useEstateZones';
import { depotsFor, findDepots, depotAt } from '../../lib/movementDepots';
import { withStoDirections } from '../../lib/stoUnits';
import { movementDoc, MOVEMENT_COLUMNS, ALL_MOVEMENT_COLUMNS } from '../../lib/movementDoc';
import { docHtml } from '../../lib/docHtml';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import CheckPicker from './CheckPicker';
import DateRangePicker, { pickedText } from '../layout/DateRangePicker';
import { DAILY_OUTPUT_TAB, previousReport, REPORT_NODES, chooseReport, currentReport, reportKeysFor, useCurrentReport, firstReport, hasDeliveriesTab, hasTankersTab, hasDormantTab, hasGeofencesTab, hasTatFuelTab, hasRecoveryTab, hasTripBreakdownTab, hasSpeedTab, hasProbeTab, hasAlarmDistTab, hasUnauthorizedPassengersTab, hasFuelConsumptionTab, hasFuelFilledTab, hasFuellingPlanTab, hasMachineryTab, hasShiftHoursTab, hasDashcamHealthTab, hasFleetRegisterTab, groupMovementsTabs, groupOfTab, isSoloGroup } from '../../lib/reportNav';
// Shift hours: the day's approved shifts (FactorySuite) against the engine hours run in them
import { dayShifts, shiftHoursRows } from '../../lib/shiftHours';
import { getFactoryFuel } from '../../api/factoryFuel';
import { placeNameAt } from '../../hooks/usePlaceName';
import { loadHeldDays, movementsHeld } from '../../api/reportDays';
import { fetchVssCameraCount, fetchExcludedAlarmIds } from '../../api/vssAlarms';
import { HELD_AS, HELD_REPORTS, allHeld, heldAsOf, conductFromDays, overspeedFromDays, peakKey, dayWindows, distancesFromDays, rangeTrips } from '../../lib/reportDays';
import { directionWords, byFleetList, splitsByType, statesFor, TINT, stamp, applyEdits, pdfRequest, pdfRequests, isEdited, isMoving, isLoading, locationChanged, distanceText, fuelText, consumptionText, SHOW_CONSUMPTION, SHOW_FUEL_USED, withTrips, foldDays, withPlaceSwaps, withEventPlaceSwaps, LAST_HOURS, MAX_MOVEMENT_DAYS, SLOW_MOVEMENT_DAYS, movementWindows, windowsProblem, vehicleTypes, defaultTypes, onlyTypes, bySiteKind } from '../../lib/movementReport';
import { SITE_KINDS, SITE_LISTS, siteKind } from '../../lib/siteLists';
import '../body/SensorPanel.css';
import './FuelReportScreen.css';
import './ReportsScreen.css';
import './OperatorIncidents.css';
// The Driver conduct tables, on the Drivers roster's grid (Hallmark redesign, 25 Nov 2026)
import './DriverConduct.css';
import './ReportStats.css';

const DAY = 86_400_000;
/** One unit's overspeeds, each on its own row, under its totals. */
function OverspeedEvents({ events, unit }) {
  const t = overspeedEventTable(events);
  return (
    <section className="rpt-events" aria-label="Each overspeed">
      <h3 className="rpt-events__title">Each overspeed <span className="rpt-sub">· {events.length} · {unit}</span></h3>
      <table className="sp4-table rpt-table">
        <thead>
          <tr>{t.head.map((h, i) => <th key={h} scope="col" className={t.num(i) ? 'rpt-num' : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r[0]} className="sp4-tr">
              {r.map((c, i) => <td key={i} className={t.num(i) ? 'rpt-num' : undefined}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** "Reading harsh driving, day 4 of 31." for a step of a run, or what it is doing. */
const stepWords = (l) => (l.note ? `${l.note}.` : l.total ? `${l.words} ${Math.min(l.done + 1, l.total)} of ${l.total}.` : `${l.words ?? 'Starting'}…`);
/** How far a run has got, across its lines. */
function progressOf(run) {
  const ls = run.lines ? Object.values(run.lines) : [run];
  const total = ls.reduce((n, l) => n + (l.total || 0), 0);
  return total ? ls.reduce((n, l) => n + Math.min(l.done || 0, l.total || 0), 0) / total : null;
}

/** Driver conduct's Follow-up in the Excel file: a pick list of the actions, any words taken too. */
const FOLLOW_UP_INPUT = {
  // Wide, with its own heading, for the onsite team's feedback (operator, 24 Nov 2026)
  heading: 'Follow-up (Record your response)',
  width: 60,
  list: ['Pending', ...FOLLOW_UP_ACTIONS],
  promptTitle: 'Follow-up',
  prompt: 'Pick the action taken, or type the response',
};

/** The reports that can be made for one unit (operator, 2 Nov 2026: Overspeeding "by the unit"). */
const UNIT_REPORTS = new Set(['overspeed']);


/** The End of Shift and Movements tabs: made by the server, not from REPORTS. */
const SHIFT = 'shift';
const MOVEMENTS = 'movements';
const MONTHLY = 'monthly';
const OPSPERF = 'opsperf';
/** The pages with a form of their own, not made from REPORTS (never made on opening). */
const SERVER_TABS = {
  [SHIFT]: { label: 'Shift' },
  [MOVEMENTS]: { label: 'Movements' },
  [MONTHLY]: { label: 'Monthly report' },
  [OPSPERF]: { label: 'Operations performance' },
};


/** The days and hours a report's period stands for, for the picker. */
function daysOf(key, span, night) {
  if (key === 'night') return { fromDay: fleetDay(span.from), toDay: fleetDay(Math.max(span.from, span.to - 1 - 12 * HOUR_MS)), start: night.start, end: night.end || 24 };
  return { fromDay: fleetDay(span.from), toDay: fleetDay(Math.max(span.from, span.to - 1)), start: 0, end: 24 };
}

const spanFor = (key, night = NIGHT, orgCode = null) => {
  const def = REPORTS[key] ?? REPORTS.behaviour;
  // An organisation may read a report over its own period (Mufindi: overspeeding by the week)
  const id = def.presetFor?.[String(orgCode ?? '').toUpperCase()] ?? def.preset;
  const range = presetRange(id);
  // Night driving: the night itself, which is what the report then says it covers
  if (key === 'night') {
    const { from, to } = shiftPeriod(daysOf(key, range, night));
    return { id, from, to };
  }
  return { id, ...range };
};


/** The longest period the server makes it for (fleet-server END_OF_SHIFT_MAX_DAYS). */
const SHIFT_MAX_DAYS = 7;
/** End-of-shift sheets and their edits, by organisation, while this browser tab is open. */
const shiftKept = new Map();

/** The shifts the picker offers in one click; Day is the default (operator, 2 Nov: "the default shift is 7:30hrs to 19:30hrs"). */
/** Night driving's nights in one click: the report's own (22:00–04:00) and the night shift. */
const NIGHT_PRESETS = [
  { key: 'night', label: 'Night', start: NIGHT.start, end: NIGHT.end || 24 },
  { key: 'shift', label: 'Night shift', start: 19.5, end: 7.5 },
];
const SHIFT_PRESETS = [
  { key: 'day', label: 'Day', start: 7.5, end: 19.5 },
  { key: 'night', label: 'Night', start: 19.5, end: 7.5 },
  { key: 'whole', label: 'Whole day', start: 0, end: 24 },
];
/**
 * Today, midnight to midnight (operator, 13 Nov 2026: every picker opens on the
 * current day at midnight; it was the 07:30-19:30 day shift). Day and Night stay one click away.
 */
// Every report opens on the last 7 days, today included (operator, 10 Dec 2026)
const SHIFT_TODAY = () => { const w = lastSevenDays(); return { fromDay: w.from, toDay: w.to, start: 0, end: 24 }; };
const HOUR_MS = 3_600_000;

/** Why a period cannot be made, or null. */
function shiftProblem(orgId, span, now = Date.now()) {
  return !orgId ? 'Waiting for the organisation to load'
    : span.from >= now ? 'These hours have not begun yet'
    : !(span.to > span.from) ? 'The period ends before it starts'
    : span.to > now + 60_000 ? 'The period cannot end in the future'
    : span.to - span.from > SHIFT_MAX_DAYS * DAY ? `${SHIFT_MAX_DAYS} days at most for this report`
    : null;
}

/**
 * The end-of-shift report (moved here from the sidebar, operator 1 Nov 2026).
 * It opens made: today from midnight up to the current time, painted as the
 * page it prints as (ShiftDocument), every text on it editable. Picking
 * another period, a week at most, makes it again; Download PDF has the server
 * draw the sheet as edited (operator, 2 Nov 2026).
 */
/** An A4 page at full size, px: the sheet is 210 mm wide and reads a page at a time. */
const SHEET_PX = { width: 794, height: 1123 };

/**
 * The shift sheet as it sits on the page (operator, 2 Nov: "zoomed out by
 * default but when I need to edit it I will click on it and fully open on a
 * dim layer then edit it"): scaled down so a whole A4 page is in view, and
 * not editable here. A click, or Enter, opens it at full size on the dimmed
 * page to edit; Done, Escape or a click on the dim layer puts it back with
 * the edits on it.
 *
 * A sheet longer than the view is cut where the view ends, faded, rather than
 * scrolled (operator: "cut it to about a section"): opening it shows all of
 * it, and Download PDF prints all of it, cut here or not.
 */
function ShiftSheet({ doc, version, onChange }) {
  const deskRef = useRef(null);
  const [fit, setFit] = useState(null);           // { scale, height }: the view, in the sheet's own px
  const [cut, setCut] = useState(false);
  const sheetRef = useRef(null);
  const [open, setOpen] = useState(false);
  // Opened, it is zoomed out too (operator, 2 Nov: "zoom-out the shift report
  // when open full report"): a whole page in the window's height, the rest a
  // scroll away, every text still editable.
  const openRef = useRef(null);
  const [openScale, setOpenScale] = useState(1);
  useEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const el = openRef.current;
      if (!el) return;
      setOpenScale(Math.min(1, (el.clientHeight - 24) / SHEET_PX.height, el.clientWidth / SHEET_PX.width));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);
  useEffect(() => {
    const measure = () => {
      const el = deskRef.current;
      if (!el) return;
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      // A phone's page scrolls, so the desk has no height of its own (0, and a
      // zoom of 0 is ignored: the sheet drew at full A4 width, cut off at the
      // right). There the sheet fits the width and shows its first page.
      const tall = h >= 240;
      const scale = Math.max(0.1, Math.min(1, w / SHEET_PX.width, tall ? h / SHEET_PX.height : 1));
      setFit({ scale, height: tall ? h / scale : SHEET_PX.height });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  // Cut when the sheet runs past the view
  useEffect(() => {
    if (fit && sheetRef.current) setCut(sheetRef.current.scrollHeight > fit.height + 1);
  }, [fit, doc, version, open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open]);

  return (
    <div className="sdoc-fit" ref={deskRef}>
      {fit != null && (
        <div className={`sdoc-thumb${cut ? ' sdoc-thumb--cut' : ''}`} role="button" tabIndex={0}
             aria-label={cut ? 'Open the full shift report to read and edit it' : 'Open the shift report to edit it'}
             title="Click to open and edit" style={{ zoom: fit.scale, maxHeight: `${fit.height}px` }}
             onClick={() => setOpen(true)}
             onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}>
          <div inert="" ref={sheetRef}>
            <ShiftDocument key={version} doc={doc} onChange={onChange} />
          </div>
          {cut && (
            // Where the sheet is cut: a perforation, and the way to the rest (operator: only "Open the full report")
            <div className="sdoc-tear" aria-hidden="true">
              <span className="sdoc-tear__go">Open the full report <i className="ti ti-arrow-up-right" /></span>
            </div>
          )}
        </div>
      )}
      {open && (
        <div className="sp4-modal-overlay sdoc-open" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="sdoc-open__frame" role="dialog" aria-modal="true" aria-labelledby="sdoc-open-title">
            <header className="mvr-pv__head sdoc-open__head">
              <i className="ti ti-file-text mvr-pv__icon" aria-hidden="true" />
              <div className="mvr-pv__what">
                <h2 id="sdoc-open-title" className="mvr-pv__title">Shift report</h2>
                <p className="mvr-pv__facts"><span>Click any text to change it</span></p>
              </div>
              <button type="button" className="sp4-submit-btn frp-run mvr-pv__save" onClick={() => setOpen(false)} autoFocus>
                <i className="ti ti-check" aria-hidden="true" /> Done
              </button>
            </header>
            <div className="sdoc-open__scroll" ref={openRef} onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
              <div className="sdoc-open__sheet" style={{ zoom: openScale }}>
                <ShiftDocument key={version} doc={doc} onChange={onChange} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ShiftReport({ orgId, vehicles, groups }) {
  // Mounted afresh for each organisation (key={orgId}), from what was kept for it.
  const [saved] = useState(() => shiftKept.get(orgId));
  // A fleet with a list (Menengai) makes it per category (operator, 2 Nov:
  // "the shift has to be generated per the categories"): the first one to start
  const [category, setCategory] = useState(() => saved?.category ?? groups?.[0]?.name ?? null);
  const categoryOf = (name) => {
    if (!name || !groups) return null;
    const ids = scopeUnits(vehicles, groups, name).units.flatMap((u) => u.vehicles.map((v) => v.vehicleId)).filter(Boolean);
    return { name, vehicleIds: [...new Set(ids)] };
  };
  // The live list fills after the page opens: wait for it before a category's first run
  const vehiclesReady = !groups || vehicles.length > 0;
  const today = fleetDay(Date.now());
  const [draft, setDraft] = useState(() => saved?.draft ?? SHIFT_TODAY());   // the days and hours on the picker
  const [span, setSpan] = useState(() => saved?.span ?? shiftPeriod(saved?.draft ?? SHIFT_TODAY()));
  const [run, setRun] = useState(() => (saved ? { status: 'done', original: saved.original } : { status: 'idle' }));
  const [doc, setDoc] = useState(saved?.doc ?? null);
  const [version, setVersion] = useState(0);              // a new sheet: the editable texts start over
  const [confirm, setConfirm] = useState(null);           // { words, go }
  const [pdf, setPdf] = useState({ busy: false, error: null });
  const runId = useRef(0);
  const edited = run.status === 'done' && isDocEdited(run.original, doc);

  const load = async (days, cat = category) => {
    // A period reaching now is made up to the moment it is asked for.
    const period = shiftPeriod(days);
    setDraft(days);
    setCategory(cat);
    setSpan(period);
    if (shiftProblem(orgId, period)) return;
    const id = ++runId.current;
    setRun({ status: 'loading' }); setPdf({ busy: false, error: null });
    try {
      const scope = categoryOf(cat);
      const [sheet, turns] = await Promise.all([
        loadEndOfShiftDoc({ orgId, from: period.from, to: period.to, category: scope }),
        // Harsh cornering, which the server's sheet leaves out, read as the Movements report reads it (lib/shiftCornering)
        loadMovementEvents({ orgId, from: period.from, to: period.to, kinds: ['cornering'] }).catch(() => null),
      ]);
      if (id !== runId.current) return;
      const answer = withoutDrainsBox(withCornering(sheet, turns ? turns.events ?? [] : null, { vehicleIds: scope?.vehicleIds ?? null }));
      setRun({ status: 'done', original: answer }); setDoc(answer); setVersion((v) => v + 1);
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };
  // Opens made, unless a sheet was kept for this organisation.
  useEffect(() => { if (!saved && orgId && vehiclesReady) load(draft); }, [orgId, vehiclesReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!orgId) return;
    if (run.status === 'done') shiftKept.set(orgId, { draft, span, category, original: run.original, doc });
    else shiftKept.delete(orgId);
  }, [orgId, draft, span, category, run, doc]);

  // Closing or reloading the browser tab would lose the edits: the browser asks first.
  useEffect(() => {
    if (!edited) return undefined;
    const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [edited]);

  // A new period replaces the sheet: with edits on it, ask first.
  const guard = (words, go) => (edited ? setConfirm({ words, go }) : go());
  const pick = (days, words) => guard(words, () => load(days));
  const problem = shiftProblem(orgId, span);
  // What the picker holds, before it is made
  const [picking, setPicking] = useState(null);
  const shown = picking ?? draft;
  const pickingProblem = shiftProblem(orgId, shiftPeriod(shown));
  // A one-day shift picked for today that has not begun yet (Night at 10:00)
  // is last night's: move it back a day rather than refuse it
  const onlyBegun = (d) => (!d.custom && d.fromDay === d.toDay && d.toDay === today && shiftPeriod(d).from >= Date.now()
    ? { ...d, fromDay: fleetDay(dayStart(today) - 12 * HOUR_MS), toDay: fleetDay(dayStart(today) - 12 * HOUR_MS) }
    : d);

  const download = async (landscape = false) => {
    if (pdf.busy || !doc) return;
    setPdf({ busy: true, error: null });
    try {
      await downloadEditedEndOfShift({ orgId, doc: pdfDoc(doc), landscape });
      setPdf({ busy: false, error: null });
    } catch (err) {
      setPdf({ busy: false, error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };
  const preview = usePdfPreview((landscape) => makeEditedEndOfShift({ orgId, doc: pdfDoc(doc), landscape }));
  const downloadJpeg = async (landscape) => {
    if (pdf.busy || !doc) return;
    setPdf({ busy: 'jpeg', error: null });
    try {
      const { blob, filename } = await makeEditedEndOfShift({ orgId, doc: pdfDoc(doc), landscape });
      await savePdfAsJpeg(blob, filename);
      setPdf({ busy: false, error: null });
    } catch (err) {
      setPdf({ busy: false, error: `The JPEG could not be made: ${err?.message ?? err}` });
    }
  };

  return (
    <>
      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        {/* One field for the period: the days on the calendar, the hours under it, as Movements has it */}
        <DateRangePicker
          from={shown.fromDay} to={shown.toDay} today={today} maxDays={SHIFT_MAX_DAYS} spans={[SHIFT_MAX_DAYS]}
          label="Shift period" on
          text={draft.custom ? customText(span) : `${pickedText(draft.fromDay, draft.toDay, today)} · ${span.live ? `${hh(draft.start)}/now` : hoursText(draft.start, draft.end)}`}
          onChange={(f, t) => setPicking({ ...shown, fromDay: f, toDay: t, custom: undefined })}
        >
          {({ close }) => (
            <>
              <ShiftTime start={shown.start} end={shown.end} custom={Boolean(shown.custom)} onChange={(a, b) => setPicking(onlyBegun({ ...shown, start: a, end: b, custom: undefined }))} />
              <CustomRange period={shiftPeriod(shown)} on={Boolean(shown.custom)}
                           onChange={(a, b) => setPicking({ ...shown, fromDay: fleetDay(a), toDay: fleetDay(Math.max(a, (b ?? Date.now()) - 1)), custom: { from: a, to: b } })} />
              <div className="mvr-hours__foot">
                {pickingProblem && <span className="rpt-problem" role="status">{pickingProblem}</span>}
                <button type="button" className="sp4-submit-btn frp-run"
                        disabled={run.status === 'loading' || Boolean(pickingProblem)}
                        onClick={() => { close(); setPicking(null); pick(shown, 'Make the report for the new period'); }}>
                  Make report
                </button>
              </div>
            </>
          )}
        </DateRangePicker>
        {groups && (
          <ChoicePicker icon="ti-users-group" label="Category" value={category}
                        options={[{ value: null, label: 'All categories', note: groups.reduce((n, g) => n + g.units.length, 0) },
                          ...groups.map((g) => ({ value: g.name, label: g.name, note: g.units.length }))]}
                        onChange={(v) => guard('Make the report for another category', () => load(draft, v))} />
        )}
        <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => pick(draft, span.live ? 'Make it again up to now' : 'Make it again')}
                disabled={Boolean(problem) || run.status === 'loading'} title={span.live ? 'Make it again, up to the current time' : 'Make it again'}>
          <i className="ti ti-refresh" aria-hidden="true" /> Refresh
        </button>
        {edited && (
          <button type="button" className="sp4-ghost-btn rpt-log"
                  onClick={() => { setDoc(run.original); setVersion((v) => v + 1); }}>
            Undo edits
          </button>
        )}
        <button type="button" className="sp4-ghost-btn rpt-log" disabled={run.status !== 'done' || !doc}
                onClick={() => doc && downloadTableCsv({ ...docCsv(pdfDoc(doc)), filenameSlug: docSlug(doc) })}
                title="The report as a CSV (opens in Excel), with your edits">
          <i className="ti ti-file-spreadsheet" aria-hidden="true" /> CSV
        </button>
        <JpegButton className="sp4-ghost-btn rpt-log" onSave={downloadJpeg}
                    disabled={Boolean(pdf.busy) || run.status !== 'done'} busy={pdf.busy === 'jpeg'} />
        <JpegButton className="sp4-submit-btn frp-run rpt-run" word="PDF" text="Download PDF" icon="ti-file-type-pdf" onSave={download}
                    disabled={Boolean(pdf.busy) || run.status !== 'done'} busy={pdf.busy === true} title="The report as a PDF" />
        <PreviewButton className="sp4-ghost-btn rpt-log" onPreview={preview.open} disabled={Boolean(pdf.busy) || run.status !== 'done' || !doc}
                       title="See the PDF, with your edits, before you download it" />
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
        {pdf.error && <span className="rpt-problem" role="alert">{pdf.error}</span>}
      </div>

      {confirm && (
        <div className="mvr-confirm" role="alertdialog" aria-labelledby="sdoc-confirm-words">
          <span id="sdoc-confirm-words">{confirm.words} and lose your edits?</span>
          <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setConfirm(null)} autoFocus>Keep editing</button>
          <button type="button" className="sp4-submit-btn frp-run mvr-confirm__go"
                  onClick={() => { const { go } = confirm; setConfirm(null); go(); }}>Discard edits</button>
        </div>
      )}

      <div className="sp4-body rpt-body sdoc-desk">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name={SHIFT} />} title="Shift">
            {problem ?? 'Pick the period.'}
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">
            The server is gathering the shift. It takes a few seconds.
          </EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made"
                     action={{ label: 'Try again', onClick: () => load(draft) }}>
            {run.message}
          </EmptyNote>
        )}
        {run.status === 'done' && doc && <ShiftSheet doc={doc} version={version} onChange={setDoc} />}
      </div>
      {preview.state && <PdfPreview state={preview.state} title="Shift report" edited={edited ? 1 : 0} onRetry={preview.retry} onClose={preview.close} />}
    </>
  );
}

/** Movements tables and their edits, by organisation, while this browser tab is open. */
const movementsKept = new Map();

/** "5 vehicles", or "4 of 5 vehicles" once some are left out. */
function groupWords(g, edits) {
  const kept = g.rows.filter((r) => !edits[r.vehicleId]?.removed).length;
  const all = g.rows.length;
  return `${kept === all ? all : `${kept} of ${all}`} vehicle${all === 1 ? '' : 's'}`;
}

const lastWords = (h) => (h === 1 ? 'Last hour' : `Last ${h} hours`);
/** "1 hour", "8 hours 30 min", over midnight or not. */
const spanWords = (start, end) => {
  let min = Math.round(((end - start) % 24 + 24) % 24 * 60) || 24 * 60;
  const h = Math.floor(min / 60); min %= 60;
  return [h ? `${h} hour${h === 1 ? '' : 's'}` : null, min ? `${min} min` : null].filter(Boolean).join(' ');
};

const pad2 = (n) => String(n).padStart(2, '0');
/** 7.5 → { h: 7, m: 30 }; the end's 24 reads 00:00. */
const hm = (x) => { const t = Math.round(x * 60) % (24 * 60); return { h: Math.floor(t / 60), m: t % 60 }; };

const dmyHm = (ms) => { const s = toLocalInput(ms); return `${s.slice(8, 10)}/${s.slice(5, 7)} ${s.slice(11, 16)}`; };
/** "02/11 14:00 → 03/11 10:00", or "→ now". */
const customText = (span) => `${dmyHm(span.from)} → ${span.live ? 'now' : dmyHm(span.to)}`;

/**
 * A custom range under the shift's hours (operator, 3 Nov 2026: "able to have
 * it a custom range"): the start and the end each a date and a time, to the
 * minute, rather than the same hours on each day. The end may be left at now.
 * Picking a day or a shift above puts it back to days and hours.
 */
export function CustomRange({ period, on, onChange }) {
  const now = Date.now();
  const end = on && period.live ? null : period.to;
  return (
    <div className={`stp stp-custom${on ? ' stp-custom--on' : ''}`} role="group" aria-label="Custom range">
      <div className="stp__head">
        <span className="stp__title">Custom range</span>
        <span className="stp__span">{on ? customText(period) : 'Any start and end, to the minute'}</span>
      </div>
      <div className="stp__clocks">
        <label className="stp-clock stp-custom__f">
          <span className="stp-clock__l">From</span>
          <input type="datetime-local" className="rpt-select tkr-when" value={toLocalInput(period.from)} max={toLocalInput(now)}
                 onChange={(e) => { const t = fromLocalInput(e.target.value); if (Number.isFinite(t)) onChange(t, end); }} />
        </label>
        <label className="stp-clock stp-custom__f">
          <span className="stp-clock__l">To</span>
          <input type="datetime-local" className="rpt-select tkr-when" value={toLocalInput(period.to)} max={toLocalInput(now)}
                 onChange={(e) => { const t = fromLocalInput(e.target.value); if (Number.isFinite(t)) onChange(period.from, t >= now - 60_000 ? null : t); }} />
        </label>
      </div>
      <button type="button" className={`drp-chip stp-custom__now${on && period.live ? ' drp-chip--on' : ''}`}
              onClick={() => onChange(period.from, null)}>Up to now</button>
    </div>
  );
}

/**
 * One time of day as an hour and a minute, each its own dropdown, set in
 * large figures so 07:30 reads as a clock (operator, 2 Nov: "the ability to
 * pick the minutes too"). The dropdowns are native: type "19" to jump.
 */
function ClockField({ label, value, isEnd = false, onChange }) {
  const { h, m } = hm(value);
  const set = (nh, nm) => {
    const x = nh + nm / 60;
    onChange(isEnd && x === 0 ? 24 : x);
  };
  return (
    <fieldset className="stp-clock">
      <legend className="stp-clock__l">{label}</legend>
      <div className="stp-clock__face">
        <select className="stp-clock__sel" value={h} aria-label={`${label}, hour`} onChange={(e) => set(Number(e.target.value), m)}>
          {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{pad2(i)}</option>)}
        </select>
        <span className="stp-clock__colon" aria-hidden="true">:</span>
        <select className="stp-clock__sel" value={m} aria-label={`${label}, minutes`} onChange={(e) => set(h, Number(e.target.value))}>
          {Array.from({ length: 60 }, (_, i) => <option key={i} value={i}>{pad2(i)}</option>)}
        </select>
      </div>
    </fieldset>
  );
}

/**
 * The shift's start and end, to the minute (operator, 2 Nov 2026): Day,
 * Night and Whole day in one click; Starts and Ends as clock fields; under
 * them the day's 24 hours with the shift drawn on it, so a shift over
 * midnight shows as two pieces.
 */
export function ShiftTime({ start, end, onChange, title = 'Shift time', presets = SHIFT_PRESETS, custom = false }) {
  const over = end <= start;
  // A custom range below is picked: no shift is
  const on = custom ? null : presets.find((p) => p.start === start && p.end === end)?.key;
  const pieces = over ? [[start, 24], [0, end]] : [[start, end]];
  return (
    <div className="stp" role="group" aria-label={title}>
      <div className="stp__head">
        <span className="stp__title">{title}</span>
        <span className="stp__span">{spanWords(start, end)}{over && end !== 24 ? ', ends next day' : ''}</span>
      </div>
      <div className="stp__presets" style={{ gridTemplateColumns: `repeat(${presets.length}, minmax(0, 1fr))` }}>
        {presets.map((p) => (
          <button key={p.key} type="button" className={`drp-chip stp__preset${on === p.key ? ' drp-chip--on' : ''}`}
                  aria-pressed={on === p.key} onClick={() => onChange(p.start, p.end)}>
            {p.label}<span className="stp__preset-t">{p.key === 'whole' ? '24 h' : `${hh(p.start)}/${hh(p.end)}`}</span>
          </button>
        ))}
      </div>
      <div className="stp__clocks">
        <ClockField label="Starts" value={start} onChange={(x) => onChange(x, end)} />
        <i className="ti ti-arrow-right stp__arrow" aria-hidden="true" />
        <ClockField label="Ends" value={end} isEnd onChange={(x) => onChange(start, x)} />
      </div>
      <div className="stp__day" aria-hidden="true">
        <div className="stp__track">
          {pieces.map(([a, b], i) => (
            <span key={i} className="stp__fill" style={{ left: `${(a / 24) * 100}%`, width: `${((b - a) / 24) * 100}%` }} />
          ))}
        </div>
        <div className="stp__ticks"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
      </div>
    </div>
  );
}

/**
 * The hours each day, as a ruler of the day's 24 hours (operator, 2 Nov: "a
 * single date picker ... and select a hour window period"). It works as the
 * calendar above it does: click an hour for that one hour, then a second hour
 * for the span between them, both hours included. Hours that run past
 * midnight (20:00–06:00) are set in the From and To boxes under it.
 */
/** "Sat 1 Nov", in Nairobi time. */
const dayWords = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' }).format(ms);

/** The vehicle types to show: a dropdown of checkboxes, with All and CPO only. */
function TypePicker({ types, picked, counts, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const set = new Set(picked);
  const cpo = defaultTypes(types);
  const all = picked.length === types.length;
  const onlyCpo = picked.length === cpo.length && cpo.every((t) => set.has(t));
  const label = !picked.length ? 'No types' : all ? 'All types' : picked.length === 1 ? picked[0] : `${picked.length} of ${types.length} types`;
  const vehicles = picked.reduce((n, t) => n + (counts[t] ?? 0), 0);

  // A press outside closes it, and Escape, as the calendar beside it does.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const toggle = (t) => onChange(set.has(t) ? picked.filter((x) => x !== t) : types.filter((x) => set.has(x) || x === t));
  return (
    <div className="drp drp--right mvr-types" ref={rootRef}>
      <button type="button" className={`drp-field${open ? ' drp-field--open' : ''}`}
              onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open}
              aria-label={`Vehicle types: ${label}`}>
        <i className="ti ti-truck" aria-hidden="true" />
        <span className="drp-text mvr-types__v">{label}</span>
        <i className="ti ti-chevron-down drp-caret" aria-hidden="true" />
      </button>

      {open && (
        <div className="drp-pop mvr-types__pop" role="group" aria-label="Vehicle types">
          <div className="drp-quick">
            <button type="button" className={`drp-chip${all ? ' drp-chip--on' : ''}`} onClick={() => onChange(types)}>All types</button>
            {cpo.length < types.length && (
              <button type="button" className={`drp-chip${onlyCpo && !all ? ' drp-chip--on' : ''}`} onClick={() => onChange(cpo)}>CPO only</button>
            )}
            <button type="button" className="drp-chip" onClick={() => onChange([])} disabled={!picked.length}>Clear</button>
          </div>
          <ul className="mvr-types__list">
            {types.map((t) => (
              <li key={t}>
                <button type="button" role="menuitemcheckbox" aria-checked={set.has(t)}
                        className={`mvr-type${set.has(t) ? ' mvr-type--on' : ''}`} onClick={() => toggle(t)}>
                  <span className="mvr-type__box" aria-hidden="true"><i className="ti ti-check" /></span>
                  <span className="mvr-type__name">{t}</span>
                  <span className="mvr-type__n">{counts[t] ?? 0}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="drp-hint" aria-live="polite">
            {picked.length ? `${vehicles.toLocaleString('en-GB')} vehicle${vehicles === 1 ? '' : 's'} in the table and the PDF.` : 'Pick a type to fill the table.'}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Movements (operator, 2 Nov 2026): where every unit was and whether it
 * was heading to or from MORL over a window, as a table first. The page opens
 * made for the last hour; the last 2 or 4 hours, or the same hours on every
 * day of a range (07:00 to 08:00, 07:00 to 20:00…, a week at most) make it
 * again, one table a day. The vehicle types (the units' groupings, CPO by
 * default) pick what the table and the PDF show. The operator may correct a
 * row's location or direction, or leave a row out, before the PDF; the server
 * draws the PDF from the tables as edited (lib/movementReport), one day after
 * another, counting each overview again from what is kept.
 */
/**
 * Movements, with Tankers, Geofences, TAT and Fuel and Dormant Assets as tabs
 * beside it for the organisations that have them (operator, 3 Nov 2026: "the
 * Tankers page should be a tab under movements", then Dormant Assets too;
 * 4 Nov 2026, Geofences and TAT and Fuel). Every tab stays mounted so a run on
 * one survives a look at another.
 */
function MovementsPage(props) {
  const { orgId, orgCode, tankers, deliveries, geofences, tatFuel, recovery, tripBreakdown, speed, probes, dormant, alarmDist, unauthorizedPassengers, fuelConsumption, fuelFilled, fuellingPlan, machinery, shiftHours, dashcamHealth, fleetRegister } = props;
  const [tab, setTab] = useState('hourly');
  const [lastTab, setLastTab] = useState({});
  if (!tankers && !deliveries && !geofences && !tatFuel && !recovery && !tripBreakdown && !speed && !probes && !dormant && !alarmDist && !unauthorizedPassengers && !fuelConsumption && !fuelFilled && !fuellingPlan && !machinery && !shiftHours && !dashcamHealth && !fleetRegister) return <MovementsReport orgId={orgId} orgCode={orgCode} />;
  const TABS = [
    { key: 'hourly', label: 'Movements' },
    tankers && { key: 'tankers', label: 'Tankers' },
    // One Deliveries tab; its Van Sales and Finished Goods reports are picked inside it (operator, 13 Nov 2026)
    deliveries && { key: 'deliveries', label: 'Deliveries' },
    geofences && { key: 'geofences', label: 'Geofences' },
    // One day, a section a geofence; beside Geofences until it takes its place (operator, 22 Dec 2026)
    geofences && { key: 'geofences2', label: 'Geofence 2' },
    tatFuel && { key: 'tatFuel', label: 'TAT and Fuel' },
    recovery && { key: 'recovery', label: 'Recovery' },
    // A unit's day in 20 km sections, as a PDF, every organisation (operator, 24 Dec 2026)
    tripBreakdown && { key: 'tripBreakdown', label: 'Trip breakdown' },
    speed && { key: 'speed', label: 'Speed Report' },
    probes && { key: 'probes', label: 'Probe Disconnection' },
    dormant && { key: 'dormant', label: 'Dormant Assets' },
    alarmDist && { key: 'alarmDist', label: 'Alarm Distribution' },
    unauthorizedPassengers && { key: 'unauthorizedPassengers', label: 'Unauthorized Passengers' },
    fuelConsumption && { key: 'fuelConsumption', label: 'Fuel Consumption Rate' },
    // Each unit's fuel graph on a page, its figures under it (operator, 13 Nov 2026)
    fuelConsumption && { key: 'fuelGraphs', label: 'Fuel Graphs' },
    // Each refuel and the litres the probe saw go in (Aquamist's sheet, 27 Nov 2026)
    fuelFilled && { key: 'fuelFilled', label: 'Fuel Filled' },
    // A day's work plans and vehicle requests against the pumps, Mufindi only (operator, 27 Nov 2026)
    fuellingPlan && { key: 'fuellingPlan', label: 'Fuelling Plan' },
    // Excavators and dozers against the burn rate, after Fuel Graphs (operator, 16 Nov 2026)
    machinery && { key: 'machinery', label: 'Machinery' },
    // Each machine's engine hours against its shift so far, after Machinery (operator, 17 Nov 2026)
    shiftHours && { key: 'shiftHours', label: 'Work Plans Updates' },
    dashcamHealth && { key: 'dashcamHealth', label: 'Dashcam Health' },
    fleetRegister && { key: 'fleetRegister', label: 'Fleet Register' },
  ].filter(Boolean);
  // A row of headings over a row of the picked heading's tabs (operator, 18 Nov 2026). Going back to
  // a heading opens the tab last looked at under it.
  const groups = groupMovementsTabs(TABS);
  const group = groupOfTab(groups, tab);
  const pickGroup = (g) => setTab(lastTab[g.key] && g.tabs.some((t) => t.key === lastTab[g.key]) ? lastTab[g.key] : g.tabs[0].key);
  const pickTab = (key) => { setTab(key); setLastTab((m) => ({ ...m, [groupOfTab(groups, key)]: key })); };
  const panels = <MovementsPanels {...props} tab={tab} />;
  const tabButton = (t, chip) => (
    <button key={t.key} type="button" role="tab" id={`mvt-${t.key}`} aria-selected={tab === t.key} aria-controls={`mvt-${t.key}-panel`}
            className={chip ? `sp4-filter-chip${tab === t.key ? ' sp4-filter-chip--on' : ''}` : `sp4-tab${tab === t.key ? ' sp4-tab--on' : ''}`}
            onClick={() => pickTab(t.key)}>{t.label}</button>
  );
  if (groups.length < 2) {
    return (
      <>
        <div className="sp4-tabs" role="tablist" aria-label="Movements">{TABS.map((t) => tabButton(t, false))}</div>
        {panels}
      </>
    );
  }
  return (
    <>
      <div className="sp4-tabs mvt-groups" role="tablist" aria-label="Movements">
        {/* A heading that is its one report (Deliveries) is that report's own tab: its id and panel */}
        {groups.map((g) => (isSoloGroup(g) ? tabButton(g.tabs[0], false) : (
          <button key={g.key} type="button" role="tab" id={`mvt-grp-${g.key}`} aria-selected={group === g.key} aria-controls={`mvt-grp-${g.key}-panel`}
                  className={`sp4-tab${group === g.key ? ' sp4-tab--on' : ''}`} onClick={() => pickGroup(g)}>{g.label}</button>
        )))}
      </div>
      {/* Heading › its reports as chips, as Deliveries › Van Sales | Finished Goods (operator, 18 Nov 2026) */}
      {groups.filter((g) => !isSoloGroup(g)).map((g) => (
        <nav key={g.key} className="mvt-crumbs" role="tabpanel" id={`mvt-grp-${g.key}-panel`} aria-labelledby={`mvt-grp-${g.key}`} hidden={group !== g.key}>
          <span className="mvt-crumbs__root">{g.label}</span>
          <i className="ti ti-chevron-right mvt-crumbs__sep" aria-hidden="true" />
          <span className="sp4-filter-group mvt-crumbs__tabs" role="tablist" aria-label={`${g.label} reports`}>
            {g.tabs.map((t) => tabButton(t, true))}
          </span>
        </nav>
      ))}
      {panels}
    </>
  );
}

/** Movements' panels, one a tab, every one mounted; MovementsPage shows the picked one. */
function MovementsPanels({ tab, orgId, vehicles, orgCode, companyName, tankers, deliveries, geofences, tatFuel, recovery, tripBreakdown, speed, probes, dormant, alarmDist, unauthorizedPassengers, fuelConsumption, fuelFilled, fuellingPlan, machinery, shiftHours, dashcamHealth, fleetRegister, whoAmI }) {
  return (
    <>
      <div className="mvt-panel" role="tabpanel" id="mvt-hourly-panel" aria-labelledby="mvt-hourly" hidden={tab !== 'hourly'}>
        <MovementsReport orgId={orgId} orgCode={orgCode} />
      </div>
      {tankers && (
      <div className="mvt-panel" role="tabpanel" id="mvt-tankers-panel" aria-labelledby="mvt-tankers" hidden={tab !== 'tankers'}>
        <TankersReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} active={tab === 'tankers'} />
      </div>
      )}
      {deliveries && (
      <div className="mvt-panel" role="tabpanel" id="mvt-deliveries-panel" aria-labelledby="mvt-deliveries" hidden={tab !== 'deliveries'}>
        <DeliveriesReports orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} />
      </div>
      )}
      {geofences && (
      <div className="mvt-panel" role="tabpanel" id="mvt-geofences-panel" aria-labelledby="mvt-geofences" hidden={tab !== 'geofences'}>
        <GeofenceReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} />
      </div>
      )}
      {geofences && (
      <div className="mvt-panel" role="tabpanel" id="mvt-geofences2-panel" aria-labelledby="mvt-geofences2" hidden={tab !== 'geofences2'}>
        <GeofenceDayReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} />
      </div>
      )}
      {tatFuel && (
      <div className="mvt-panel" role="tabpanel" id="mvt-tatFuel-panel" aria-labelledby="mvt-tatFuel" hidden={tab !== 'tatFuel'}>
        <TatFuelReport orgId={orgId} orgCode={orgCode} companyName={companyName} active={tab === 'tatFuel'} />
      </div>
      )}
      {recovery && (
      <div className="mvt-panel" role="tabpanel" id="mvt-recovery-panel" aria-labelledby="mvt-recovery" hidden={tab !== 'recovery'}>
        <RecoveryReport orgId={orgId} orgCode={orgCode} companyName={companyName} active={tab === 'recovery'} />
      </div>
      )}
      {tripBreakdown && (
      <div className="mvt-panel" role="tabpanel" id="mvt-tripBreakdown-panel" aria-labelledby="mvt-tripBreakdown" hidden={tab !== 'tripBreakdown'}>
        <TripBreakdownReport orgId={orgId} vehicles={vehicles} />
      </div>
      )}
      {speed && (
      <div className="mvt-panel" role="tabpanel" id="mvt-speed-panel" aria-labelledby="mvt-speed" hidden={tab !== 'speed'}>
        <SpeedReport orgId={orgId} orgCode={orgCode} companyName={companyName} active={tab === 'speed'} />
      </div>
      )}
      {probes && (
      <div className="mvt-panel" role="tabpanel" id="mvt-probes-panel" aria-labelledby="mvt-probes" hidden={tab !== 'probes'}>
        <ProbeReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} active={tab === 'probes'} />
      </div>
      )}
      {dormant && (
      <div className="mvt-panel" role="tabpanel" id="mvt-dormant-panel" aria-labelledby="mvt-dormant" hidden={tab !== 'dormant'}>
        <OfflineReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} active={tab === 'dormant'} />
      </div>
      )}
      {alarmDist && (
      <div className="mvt-panel" role="tabpanel" id="mvt-alarmDist-panel" aria-labelledby="mvt-alarmDist" hidden={tab !== 'alarmDist'}>
        <AlarmDistributionReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} active={tab === 'alarmDist'} />
      </div>
      )}
      {unauthorizedPassengers && (
      <div className="mvt-panel" role="tabpanel" id="mvt-unauthorizedPassengers-panel" aria-labelledby="mvt-unauthorizedPassengers" hidden={tab !== 'unauthorizedPassengers'}>
        <UnauthorizedPassengersReport orgId={orgId} orgCode={orgCode} vehicles={vehicles} companyName={companyName} whoAmI={whoAmI} active={tab === 'unauthorizedPassengers'} />
      </div>
      )}
      {fuelConsumption && (
      <div className="mvt-panel" role="tabpanel" id="mvt-fuelConsumption-panel" aria-labelledby="mvt-fuelConsumption" hidden={tab !== 'fuelConsumption'}>
        <FuelConsumptionRateReport orgId={orgId} orgCode={orgCode} companyName={companyName} active={tab === 'fuelConsumption'} />
      </div>
      )}
      {fuelConsumption && (
      <div className="mvt-panel" role="tabpanel" id="mvt-fuelGraphs-panel" aria-labelledby="mvt-fuelGraphs" hidden={tab !== 'fuelGraphs'}>
        <FuelGraphReport orgId={orgId} orgCode={orgCode} companyName={companyName} active={tab === 'fuelGraphs'} />
      </div>
      )}
      {fuelFilled && (
      <div className="mvt-panel" role="tabpanel" id="mvt-fuelFilled-panel" aria-labelledby="mvt-fuelFilled" hidden={tab !== 'fuelFilled'}>
        <FuelFilledReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={companyName} active={tab === 'fuelFilled'} />
      </div>
      )}
      {fuellingPlan && (
      <div className="mvt-panel" role="tabpanel" id="mvt-fuellingPlan-panel" aria-labelledby="mvt-fuellingPlan" hidden={tab !== 'fuellingPlan'}>
        <FuellingPlanReport orgId={orgId} orgCode={orgCode} companyName={companyName} active={tab === 'fuellingPlan'} />
      </div>
      )}
      {machinery && (
      <div className="mvt-panel" role="tabpanel" id="mvt-machinery-panel" aria-labelledby="mvt-machinery" hidden={tab !== 'machinery'}>
        <ReportsScreen only="machinery" active={tab === 'machinery'} />
      </div>
      )}
      {shiftHours && (
      <div className="mvt-panel" role="tabpanel" id="mvt-shiftHours-panel" aria-labelledby="mvt-shiftHours" hidden={tab !== 'shiftHours'}>
        <ReportsScreen only="shiftHours" active={tab === 'shiftHours'} />
      </div>
      )}
      {dashcamHealth && (
      <div className="mvt-panel" role="tabpanel" id="mvt-dashcamHealth-panel" aria-labelledby="mvt-dashcamHealth" hidden={tab !== 'dashcamHealth'}>
        <DashcamHealthReport orgId={orgId} vehicles={vehicles} orgCode={orgCode} active={tab === 'dashcamHealth'} />
      </div>
      )}
      {fleetRegister && (
      <div className="mvt-panel" role="tabpanel" id="mvt-fleetRegister-panel" aria-labelledby="mvt-fleetRegister" hidden={tab !== 'fleetRegister'}>
        <FleetRegisterReport orgId={orgId} vehicles={vehicles} active={tab === 'fleetRegister'} />
      </div>
      )}
    </>
  );
}

/**
 * Movements narrowed to the sites picked, under their name. A group left with none of them goes
 * (no "Saloons 0 vehicles"). Under Naitiri the rows are grouped by the kind on the client's Excel
 * files, so the types menu reads Trucks, Tractors... The direction words stay the server's
 * ("At West Kenya"): they name the factory fence the direction is read against, not the fleet.
 */
function movementsForSite(reports, sitePick) {
  if (!reports || !sitePick.site) return reports;
  const site = sitePick.site;
  const kindOf = (row) => [row.plate, row.name, row.grouping].reduce((k, l) => k ?? (l ? siteKind(site, l) : null), null);
  return reports.map((r) => bySiteKind({ ...r, organisation: sitePick.fleetWords(r.organisation),
    groups: (r.groups ?? [])
      .map((g) => ({ ...g, rows: (g.rows ?? []).filter((row) => sitePick.keepRow(row.grouping, row.plate, row.name)) }))
      .filter((g) => g.rows.length > 0) }, kindOf, SITE_KINDS));
}

function MovementsReport({ orgId, orgCode = null }) {
  // Mounted afresh for each organisation (key={orgId}), from what was kept for it.
  const [saved] = useState(() => movementsKept.get(orgId));
  // West Kenya's Naitiri from the client's lists (hooks/useSitePick): rows kept, and the title.
  // The site picked is kept with the tables, so coming back shows them as they were.
  const sitePick = useSitePick(orgCode, saved?.site ?? null);
  const today = fleetDay(Date.now());
  // The last 7 days, today included, midnight to midnight (operator, 10 Dec 2026: every report opens on them)
  const [draft, setDraft] = useState(() => saved?.draft ?? SHIFT_TODAY());
  const [sel, setSel] = useState(() => saved?.sel ?? { mode: 'days', ...draft });
  const [daysOpen, setDaysOpen] = useState(saved ? saved.sel?.mode === 'days' : true);
  const [run, setRun] = useState(saved ? { status: 'done', reports: saved.reports } : { status: 'idle' });
  const [edits, setEdits] = useState(saved?.edits ?? []);   // per day: by vehicleId { location?, state?, removed? }
  const [day, setDay] = useState(saved?.day ?? 0);
  // Find a unit by its plate (operator, 3 Nov 2026): narrows the table only;
  // the PDF and JPEG keep every unit
  const [plateSearch, setPlateSearch] = useState('');
  const [types, setTypes] = useState(saved?.types ?? null);
  // The events picked onto the report (operator, 5 Nov 2026), none to begin with: the report as it was
  const [eventKinds, setEventKinds] = useState(saved?.eventKinds ?? []);
  // The columns to put in the PDF, Excel and CSV (operator, 15 Dec 2026). Every one
  // to begin with, so the report is what it always was until a column is unticked.
  // The table on this page keeps all of them: it is also where the sheet is edited.
  const [cols, setCols] = useState(saved?.cols ?? ALL_MOVEMENT_COLUMNS);
  // The state colours — green to, pink from, yellow at, and the filled Location cell
  // — on the page and in what is generated (operator, 15 Dec 2026: "in case i dont
  // want the yellow and greenish colors"). On, as the report has always been.
  const [highlight, setHighlight] = useState(saved?.highlight ?? true);
  const [eventRead, setEventRead] = useState({ status: 'idle', list: [], notes: [], message: null });
  const eventsHeld = useRef(new Map());                      // by window and kind: ticking one more reads only that
  const [pdf, setPdf] = useState({ busy: false, error: null });
  const [confirm, setConfirm] = useState(null);              // { words, go }: waits for the operator's yes
  const runId = useRef(0);

  // The tables and their edits outlive this page: another report or page and
  // back finds them as they were. Only finished tables are kept.
  useEffect(() => {
    if (!orgId) return;
    if (run.status === 'done') movementsKept.set(orgId, { sel, draft, reports: run.reports, edits, day, types, eventKinds, cols, highlight, site: sitePick.site });
    else movementsKept.delete(orgId);
  }, [orgId, sel, draft, run, edits, day, types, eventKinds, cols, highlight, sitePick.site]);

  const execute = async (next, { held: openHeld = false } = {}) => {
    if (!orgId) return;
    const windows = movementWindows(next);
    if (!windows.length) return;
    const id = ++runId.current;
    setSel(next);
    setRun({ status: 'loading', done: 0, of: windows.length });
    try {
      // Opening: each whole day's sheet and its units' distance and fuel, built ahead on the
      // server, when every day is held (lib/reportDays); otherwise each day is read as before
      const held = openHeld ? await movementsHeld(orgId, windows) : null;
      if (id !== runId.current) return;
      const reports = [];
      for (const [i, w] of windows.entries()) {
        const r = held ? held.sheets[i] : await loadMovementReport({ orgId, from: w.from, to: w.to });
        // Menengai by its fleet list (Tankers, Finished Goods, …); the others come by vehicle type
        // Aquamist: Mvita / Liwatoni read "Aquamist Mombasa" (lib/movementReport PLACE_SWAPS)
        reports.push(withPlaceSwaps(splitsByType(r) ? r : byFleetList(r, reportGroupsFor(r.orgCode))));
        if (id !== runId.current) return;
        setRun({ status: 'loading', done: reports.length, of: windows.length });
      }
      // Menengai: a unit at the Nairobi depot reads At STO (operator, 4 Nov 2026: "units that are at
      // Nairobi depot current location to just show At STO rather than from/to or stopped")
      if (/^MENENGAI$/i.test(String(reports[0]?.orgCode ?? ''))) {
        const fc = await loadZones(orgId).catch(() => null);
        if (id !== runId.current) return;
        const fence = (fc?.features ?? []).find((f) => /nairobi\s*depot/i.test(String(f?.properties?.name ?? '')) && f?.geometry) ?? null;
        for (let i = 0; i < reports.length; i++) reports[i] = withStoDirections(reports[i], fence);
      }
      // Distance and fuel over the WHOLE range picked, not each day of it (operator,
      // 15 Dec 2026: "if i run the report for a specific range then i should get the
      // total distance covered in that specific timerange and nothing else" — a month's
      // report was showing each day's kilometres). Read once over [first.from, last.to]
      // and put on every day's sheet, so the column means the same wherever it is read.
      // A range that cannot be read keeps its rows, the columns blank.
      const seen = new Map();
      for (const r of reports) for (const g of r.groups) for (const row of g.rows) seen.set(row.vehicleId, { vehicleId: row.vehicleId });
      const vehicles = [...seen.values()];
      if (vehicles.length) {
        const range = [reports[0].from, reports[reports.length - 1].to];
        const words = 'Reading each unit’s distance and fuel';
        const trips = held
          ? rangeTrips(held.units, vehicles)
          : await loadDistances({
            orgId, vehicles, windows: [range],
            onProgress: ({ done, total }) => { if (id === runId.current) setRun({ status: 'loading', done: windows.length, of: windows.length, words: `${words}, ${done} of ${total}` }); },
          }).then((got) => got.perVehicle).catch(() => null);
        if (id !== runId.current) return;
        if (trips) for (let i = 0; i < reports.length; i++) reports[i] = withTrips(reports[i], trips);
      }
      // A range is ONE sheet, each unit once (lib/movementReport foldDays): the days are
      // how the report is read, not how it is shown. One day folds to itself.
      const sheets = reports.length > 1 ? [foldDays(reports)] : reports;
      const all = vehicleTypes(movementsForSite(sheets, sitePick));
      setTypes((t) => (t?.some((x) => all.includes(x)) ? t.filter((x) => all.includes(x)) : defaultTypes(all)));
      setEdits(sheets.map(() => ({})));
      setDay(sheets.length - 1);
      setRun({ status: 'done', reports: sheets, heldAt: held?.at ?? null });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };
  // Opens made for the last hour, unless tables were kept for this organisation.
  useEffect(() => { if (!saved && orgId) execute(sel, { held: true }); }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const reportsAll = run.status === 'done' ? run.reports : null;
  // On screen and in every file: only the picked sites' units (movementsForSite)
  const reports = useMemo(() => movementsForSite(reportsAll, sitePick), [reportsAll, sitePick]);
  const allTypes = useMemo(() => (reports ? vehicleTypes(reports) : []), [reports]);
  // Another site picked: the types are its own (Trucks, Tractors... under Naitiri), every one of them
  // ticked (CPO only where there are CPO types). Not when the page opens with what was kept.
  const siteKey = (sitePick.site ?? []).join('|');
  const typesSite = useRef(siteKey);
  useEffect(() => {
    if (typesSite.current === siteKey || !allTypes.length) return;
    typesSite.current = siteKey;
    setTypes(defaultTypes(allTypes));
  }, [siteKey, allTypes]);
  const picked = useMemo(() => types ?? [], [types]);
  // Menengai's fleet list, when its report is grouped by it: the menu lists every group of it
  const fleetList = reports?.some((r) => r.byList) ? reportGroupsFor(reports[0].orgCode) : null;
  // Vehicles of each type on the day shown, before the type filter
  const typeCounts = useMemo(() => Object.fromEntries((reports?.[day] ?? reports?.[0])?.groups.map((g) => [g.name, g.rows.length]) ?? []), [reports, day]);
  const report = useMemo(() => (reports ? onlyTypes(reports[day] ?? reports[0], picked) : null), [reports, day, picked]);
  // Depots marked blue (operator, 4 Nov 2026: Menengai's Van Sales at the
  // Nairobi depot): the organisation's fences, found by name (lib/movementDepots)
  const depotOrg = reports?.[0]?.orgCode ?? null;
  const [depots, setDepots] = useState({ code: null, found: [], missing: [] });
  useEffect(() => {
    if (!orgId || !depotsFor(depotOrg).length || depots.code === depotOrg) return undefined;
    let live = true;
    loadZones(orgId)
      .then((z) => { if (live) setDepots({ code: depotOrg, ...findDepots(depotOrg, z) }); })
      .catch(() => { if (live) setDepots({ code: depotOrg, found: [], missing: depotsFor(depotOrg), failed: true }); });
    return () => { live = false; };
  }, [orgId, depotOrg]); // eslint-disable-line react-hooks/exhaustive-deps
  const dayEdits = useMemo(() => edits[day] ?? {}, [edits, day]);
  const kept = useMemo(() => (report ? applyEdits(report, dayEdits) : null), [report, dayEdits]);
  // "kcb 101", "KCB101A" and "101a" all find KCB 101A; the grouping name ("CPO - Menengai 12") too
  const needle = plateSearch.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const shownGroups = useMemo(() => {
    if (!report) return [];
    if (!needle) return report.groups;
    const hit = (row) => [row.plate, row.grouping].some((t) => String(t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').includes(needle));
    return report.groups.map((g) => ({ ...g, rows: g.rows.filter(hit) })).filter((g) => g.rows.length);
  }, [report, needle]);
  const shownCount = shownGroups.reduce((n, g) => n + g.rows.length, 0);
  const changed = reports
    ? reports.reduce((n, r, i) => n + r.groups.reduce((m, g) => m + g.rows.filter((x) => isEdited(x, edits[i]?.[x.vehicleId])).length, 0), 0)
    : 0;
  // The events of the kinds picked over the windows run. A slow or failed read waits beside the table, never in front of it
  useEffect(() => {
    if (!orgId || !reports || !eventKinds.length) { setEventRead({ status: 'idle', list: [], notes: [], message: null }); return undefined; }
    let live = true;
    const held = eventsHeld.current;
    const key = (r, kind) => `${r.from}|${r.to}|${kind}`;
    const gather = () => {
      const parts = reports.flatMap((r) => eventKinds.map((k) => held.get(key(r, k))).filter(Boolean));
      return { list: parts.flatMap((x) => x.events), notes: parts.flatMap((x) => x.notes) };
    };
    setEventRead({ status: 'loading', ...gather(), message: null });
    (async () => {
      try {
        for (const r of reports) {
          const missing = eventKinds.filter((k) => !held.has(key(r, k)));
          if (!missing.length) continue;
          const got = await loadMovementEvents({ orgId, from: r.from, to: r.to, kinds: missing });
          // Their places read as the table's do (Aquamist: Mvita / Liwatoni → Aquamist Mombasa)
          for (const k of missing) held.set(key(r, k), { events: withEventPlaceSwaps(got.events.filter((e) => e.kind === k), r.orgCode), notes: got.notes });
          if (live) setEventRead({ status: 'loading', ...gather(), message: null });
        }
        if (live) setEventRead({ status: 'done', ...gather(), message: null });
      } catch (err) {
        if (live) setEventRead({ status: 'error', ...gather(), message: err?.message ?? String(err) });
      }
    })();
    return () => { live = false; };
  }, [orgId, reports, eventKinds]);
  const eventBusy = eventRead.status === 'loading';
  const pickedKinds = useMemo(() => pickedEvents(eventKinds), [eventKinds]);

  // A table edit starts the edited sheet over: with sheet edits, it asks first
  const edit = (vehicleId, patch) => editor.guard('Change the table', () => setEdits((all) => all.map((e, i) => (i === day ? { ...e, [vehicleId]: { ...e[vehicleId], ...patch } } : e))));

  // Closing or reloading the browser tab would lose them: the browser asks first.
  useEffect(() => {
    if (!changed) return undefined;
    const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [changed]);

  // A new run replaces the tables: with edits on them, ask first.
  const guard = (words, go) => (changed ? setConfirm({ words, go }) : go());
  const daysProblem = windowsProblem({ mode: 'days', ...draft });
  /** How many days the draft covers, and a warning once that is a long run. */
  const slowRun = useMemo(() => {
    if (!draft.fromDay || !draft.toDay) return '';
    const days = movementWindows({ mode: 'days', ...draft }).length;
    return days > SLOW_MOVEMENT_DAYS
      ? `${days} days: this reads each day in turn and takes a few minutes.`
      : '';
  }, [draft]);
  const problem = daysOpen ? daysProblem : null;
  const runDays = () => guard('Make the report for these days', () => execute({ mode: 'days', ...draft }));

  // The PDF is laid out here and drawn by the server from the document
  // (operator, 4 Nov 2026), so the depots' blue is in it (lib/movementDoc)
  const movementSheet = () => movementDoc(pdfRequests(reports, edits, picked), {
    organisation: reports?.[0]?.organisation, orgCode: reports?.[0]?.orgCode, depots: depots.found, columns: cols, highlight,
    events: eventKinds.length ? { kinds: eventKinds, list: eventRead.list } : null,
    notes: eventKinds.length ? eventNotes(eventRead.notes) : [],
  });
  // Every text on the sheet editable before the PDF or JPEG (operator, 5 Nov 2026: "make each data
  // editable before generating a PDF or JPEG"), in the editor the other reports use (ReportEditor).
  // A new run, a table edit, another type or other events start the sheet over.
  const sheetSource = useMemo(() => ({}), [reports, edits, picked, eventKinds, eventRead, depots, cols, highlight]); // eslint-disable-line react-hooks/exhaustive-deps
  const editor = useReportEditor({ orgId, source: sheetSource, build: () => movementSheet() });
  const theSheet = () => (editor.edited ? pdfDoc(editor.doc) : movementSheet());

  /**
   * The Excel file's tabs: ONE PER SITE — Kabras, Olepito, Naitiri … — not one per day
   * (operator, 15 Dec 2026: "these tabs should be what i have shared in the snip and
   * not dates"). A month by day and type was 279 tabs; by site it is as many tabs as
   * the Sites picker lists, each holding that site's units over the whole range.
   *
   * Each site's sheet is built from the report again, narrowed to that site, so its
   * overview counts the site's own vehicles. Splitting the finished sheet by the
   * grouping text would be quicker and would leave every tab showing the whole
   * fleet's figures, which is worse than useless.
   *
   * Two cases fall back to the bands (a day and type each), as before: an
   * organisation with no sites, and a sheet changed by hand in the editor, whose
   * typed words live on the document and not in the report behind it.
   */
  const excelSheets = () => {
    const sheet = theSheet();
    const keys = sitePick.site ?? sitePick.picker?.options.map((o) => o.value) ?? [];
    if (editor.edited || keys.length < 2 || !reports) return docTabs(sheet);
    const parts = [];
    for (const key of keys) {
      const list = SITE_LISTS[key];
      if (!list) continue;
      // The site's own units, within what the Sites and Unit types pickers already keep
      const only = {
        site: [key],
        keepRow: (...labels) => sitePick.keepRow(...labels) && labels.some((l) => l && list.test.test(l)),
        fleetWords: () => list.label,
      };
      // ONE list on a site's tab: its units together, not split again into Saloons,
      // Plant and Other with an overview apiece (operator, 15 Dec 2026: "i expect a
      // continuous list of the units of that particular site without those breakes").
      // The tab already says which site it is, so the vehicle type is not a heading
      // worth a break; the PDF still splits by type, where there is no tab to say it.
      const forSite = movementsForSite(reportsAll, only).map((r) => {
        const kept = onlyTypes(r, picked);
        const rows = (kept.groups ?? []).flatMap((g) => g.rows ?? []);
        return { ...kept, groups: rows.length ? [{ name: list.label, rows }] : [] };
      });
      const requests = forSite.map((r, i) => pdfRequest(r, edits[i] ?? {}));
      if (!requests.some((q) => q.groups?.some((g) => g.rows.length))) continue;   // a site with no unit gets no tab
      parts.push({ name: list.label, doc: movementDoc(requests, {
        organisation: list.label, orgCode: reports?.[0]?.orgCode, depots: depots.found, columns: cols, highlight,
        events: eventKinds.length ? { kinds: eventKinds, list: eventRead.list } : null,
        notes: eventKinds.length ? eventNotes(eventRead.notes) : [],
      }) });
    }
    if (parts.length < 2) return docTabs(sheet);
    // The CSV keeps the whole report as one flat sheet, a CSV having no tabs
    return { ...docCsv(sheet), doc: parts[0].doc, sheetName: parts[0].name, sheets: parts.slice(1) };
  };
  const makeMovementPdf = (landscape) => (editor.edited ? editor.make(landscape) : makeReportDoc({ orgId, landscape, doc: movementSheet() }));
  const downloadPdf = async (landscape = false) => {
    if (!reports || pdf.busy) return;
    setPdf({ busy: true, error: null });
    try {
      const made = await makeMovementPdf(landscape);
      saveFile(made.blob, made.filename);
      setPdf({ busy: false, error: null });
    } catch (err) {
      setPdf({ busy: false, error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };
  const downloadJpeg = async (landscape) => {
    if (!reports || pdf.busy) return;
    setPdf({ busy: 'jpeg', error: null });
    try {
      // One continuous list, not A4 pages one under another (operator, 4 Nov 2026):
      // the same sheet, laid out here on one long letterhead page; the edited one when it was edited
      const sheet = theSheet();
      const wide = landscape;
      await saveLetterheadJpeg(docHtml(sheet, { logos: letterheadLogos(), landscape: wide }), { filename: `${sheet.filename}.pdf`, landscape: wide, continuous: true });
      setPdf({ busy: false, error: null });
    } catch (err) {
      setPdf({ busy: false, error: `The JPEG could not be made: ${err?.message ?? err}` });
    }
  };
  const preview = usePdfPreview(makeMovementPdf);
  const previewCaption = !reports ? null : reports.length === 1
    ? periodText(reports[0].from, reports[0].to)
    : `${reports.length} days, ${dayWords(reports[0].from)} – ${dayWords(reports[reports.length - 1].from)}`;

  // The events of the day on screen, for the units it shows and keeps
  const dayRows = useMemo(() => (shownGroups ?? []).flatMap((g) => g.rows).filter((r) => !dayEdits[r.vehicleId]?.removed), [shownGroups, dayEdits]);
  const dayEvents = useMemo(() => (report ? eventsFor(eventRead.list.filter((e) => e.at >= report.from && e.at <= report.to), dayRows, eventKinds) : []), [report, eventRead.list, dayRows, eventKinds]);
  const dayCounts = useMemo(() => countByUnit(dayEvents), [dayEvents]);
  const dayNotes = eventBusy ? [] : eventNotes(eventRead.notes);

  // The site the directions read against: MORL for Menengai, the organisation's own elsewhere
  const site = report?.site ?? 'MORL';
  const words = directionWords(site);
  const n = kept?.counts;
  const silentCount = n ? n.stale + n['no-fix'] : 0;
  const kpis = [
    { label: 'Vehicles', value: n?.total },
    { label: `To ${site}`, value: n?.to, tone: n?.to ? 'live' : undefined },
    { label: `From ${site}`, value: n?.from },
    { label: `At ${site}`, value: n?.at },
    { label: 'Not reporting', value: silentCount, tone: silentCount ? 'speed' : undefined },
  ];

  return (
    <>
      <ReportStrip label="Vehicles and their direction" status={n ? 'done' : 'idle'} empty={['Vehicles', 'Not reporting']}
                   cells={n ? [
                     { kind: 'lead', title: 'Vehicles', figure: n.total, caption: <>{site} and<br />its roads</>,
                       facts: kpis.slice(1, 4).map((k) => ({ label: k.label, value: k.value, tone: k.tone === 'live' ? 'ok' : undefined })),
                       mix: { label: 'Direction', unit: ['vehicle', 'vehicles'], parts: [
                         { label: `To ${site}`, n: n.to, tone: 'good' },
                         { label: `From ${site}`, n: n.from, tone: 'done' },
                         { label: `At ${site}`, n: n.at, tone: 'fair' },
                         { label: 'Not reporting', n: silentCount, tone: 'low' },
                       ] } },
                     { kind: 'figure', title: 'Not reporting', figure: silentCount, unit: silentCount === 1 ? 'vehicle' : 'vehicles', caption: 'no recent position',
                       tone: silentCount ? 'warn' : undefined,
                       facts: [{ label: 'Stale', value: n.stale }, { label: 'No GPS fix', value: n['no-fix'] }] },
                   ] : null} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <div className="sp4-filter-group" role="group" aria-label="Window">
          {LAST_HOURS.map((h) => {
            const on = !daysOpen && sel.mode === 'last' && sel.hours === h;
            return (
              <button key={h} type="button" aria-pressed={on}
                      className={`sp4-filter-chip${on ? ' sp4-filter-chip--on' : ''}`}
                      onClick={() => { setDaysOpen(false); guard(`Show the ${lastWords(h).toLowerCase()}`, () => execute({ mode: 'last', hours: h })); }}>
                {lastWords(h)}
              </button>
            );
          })}
        </div>

        {/* One field for the days and the hours: a day or a range on the calendar, the hours under it */}
        <DateRangePicker
          from={draft.fromDay} to={draft.toDay} today={today} maxDays={MAX_MOVEMENT_DAYS} spans={[7, MAX_MOVEMENT_DAYS]}
          label="Days and hours" on={daysOpen} disabled={!orgId}
          text={`${pickedText(draft.fromDay, draft.toDay, today)} · ${hoursText(draft.start, draft.end)}`}
          onChange={(f, t) => { setDaysOpen(true); setDraft((d) => ({ ...d, fromDay: f, toDay: t })); }}
        >
          {({ close }) => (
            <>
              <HourWindow start={draft.start} end={draft.end}
                          onChange={(s, e) => { setDaysOpen(true); setDraft((d) => ({ ...d, start: s, end: e })); }} />
              <div className="mvr-hours__foot">
                {daysProblem && <span className="rpt-problem" role="status">{daysProblem}</span>}
                {/* A long range reads one day at a time and most of them are
                    not cached, so it takes minutes. Said before the run, not
                    discovered during it. */}
                {!daysProblem && slowRun && (
                  <span className="rpt-note" role="status">{slowRun}</span>
                )}
                <button type="button" className="sp4-submit-btn frp-run"
                        disabled={run.status === 'loading' || Boolean(daysProblem)}
                        onClick={() => { close(); runDays(); }}>
                  {run.status === 'loading' ? 'Running…' : 'Run report'}
                </button>
              </div>
            </>
          )}
        </DateRangePicker>

        {fleetList ? (
          // Menengai: one group at a time from its fleet list, every group listed even with no
          // unit tracked (operator, 2 Nov: "ensure the list has these items"); All groups also
          // shows the units the list does not name, last
          <ChoicePicker icon="ti-users-group" label="Group" align="right"
                        value={picked.length === 1 && fleetList.some((g) => g.name === picked[0]) ? picked[0] : null}
                        options={[{ value: null, label: 'All groups', note: Object.values(typeCounts).reduce((a, b) => a + b, 0) },
                          ...fleetList.map((g) => ({ value: g.name, label: g.name, note: typeCounts[g.name] ?? 0 }))]}
                        onChange={(v) => setTypes(v == null ? allTypes : [v])} />
        ) : allTypes.length > 0 && <TypePicker types={allTypes} picked={picked} counts={typeCounts} onChange={setTypes} />}

        {sitePick.picker && <CheckPicker {...sitePick.picker} />}

        <CheckPicker icon="ti-alert-triangle" label="Events" noun="events" noAll
                     options={EVENTS.map((e) => ({ value: e.key, label: e.label }))} picked={eventKinds}
                     onChange={(v) => setEventKinds(v ?? eventKeys)} />

        {/* The columns to put in the PDF, Excel and CSV. Grouping names each row and is
            always in, so it is not on the list. The table below keeps every column. */}
        <CheckPicker icon="ti-columns-3" label="Columns" noun="columns" allWord="All columns" minOne
                     options={MOVEMENT_COLUMNS.map((c) => ({ value: c.key, label: c.label }))} picked={cols}
                     onChange={(v) => setCols(v ?? ALL_MOVEMENT_COLUMNS)} />

        {/* The state colours, on the page and in the PDF, Excel and CSV alike, so what is
            seen here is what comes out. Off prints plain; Direction still says in words
            what the colour said. */}
        <ChoicePicker icon="ti-palette" label="Highlight" align="right" value={highlight ? 'on' : 'off'}
                      options={[{ value: 'on', label: 'State colours' }, { value: 'off', label: 'No highlight' }]}
                      onChange={(v) => setHighlight(v !== 'off')} />

        <button type="button" className="sp4-submit-btn frp-run rpt-run"
                onClick={daysOpen ? runDays : () => guard('Run the report again', () => execute(sel))}
                disabled={!orgId || run.status === 'loading' || Boolean(problem)} title={problem ?? 'Make the report'}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      {editor.overlay}
      {confirm && (
        <div className="mvr-confirm" role="alertdialog" aria-labelledby="mvr-confirm-words">
          <span id="mvr-confirm-words">{confirm.words} and lose your {changed} edit{changed === 1 ? '' : 's'}?</span>
          <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setConfirm(null)} autoFocus>Keep editing</button>
          <button type="button" className="sp4-submit-btn frp-run mvr-confirm__go"
                  onClick={() => { const { go } = confirm; setConfirm(null); go(); }}>Discard edits</button>
        </div>
      )}

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name={MOVEMENTS} />} title="Movements">
            {orgId ? 'Choose the window, then press Run report.' : 'Waiting for the organisation to load.'}
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report"
                     progress={run.of > 1 ? run.done / run.of : null}>
            {run.of > 1 ? `Day ${Math.min(run.done + 1, run.of)} of ${run.of}. ` : ''}{run.words ? `${run.words}…` : 'Reading where every unit was. Up to half a minute while new places are named.'}
          </EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made"
                     action={{ label: 'Try again', onClick: () => execute(sel) }}>
            {run.message}
          </EmptyNote>
        )}

        {report && (
          <>
            {reports.length > 1 && (
              <div className="sp4-filter-group mvr-daytabs" role="tablist" aria-label="Day">
                {reports.map((r, i) => (
                  <button key={r.from} type="button" role="tab" aria-selected={i === day}
                          className={`sp4-filter-chip${i === day ? ' sp4-filter-chip--on' : ''}`} onClick={() => setDay(i)}>
                    {dayWords(r.from)}
                  </button>
                ))}
              </div>
            )}
            <TableToolbar
              summary={<>
                <strong>{kept.counts.total.toLocaleString('en-GB')}</strong> vehicle{kept.counts.total === 1 ? '' : 's'}
                <span className="rpt-sub"> · {periodText(report.from, report.to)}{report.morl ? ` · ${report.morl} geofence` : ''}</span>
                {changed > 0 && <span className="rpt-edited"> · {changed} edited</span>}
              </>}
              onCsv={kept.counts.total ? () => { const sheet = theSheet(); downloadTableCsv({ ...excelSheets(), filenameSlug: docSlug(sheet) }); } : undefined}
              actions={<>
                {eventBusy && <span className="rpt-sub" role="status">Reading the events…</span>}
                {eventRead.status === 'error' && <span className="rpt-warn" role="status">The events could not all be read: {eventRead.message}</span>}
                {changed > 0 && <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => editor.guard('Undo the table edits', () => setEdits((all) => all.map(() => ({}))))}>Undo edits</button>}
                {kept.counts.total > 0 && !eventBusy && editor.button}
                {pdf.busy ? <span className="rpt-sub">{pdf.busy === 'jpeg' ? 'Making the JPEG…' : 'Making the PDF…'}</span> : pdf.error ? <span className="rpt-warn">{pdf.error}</span> : null}
                <JpegButton onSave={downloadJpeg} disabled={Boolean(pdf.busy) || eventBusy || !kept.counts.total}
                            title="The PDF report, with your edits, as an image" />
                <JpegButton word="PDF" icon="ti-file-type-pdf" onSave={downloadPdf} disabled={Boolean(pdf.busy) || eventBusy || !kept.counts.total}
                            title="The report as a PDF, with your edits, upright or on its side" />
                <PreviewButton onPreview={preview.open} disabled={Boolean(pdf.busy) || eventBusy || !kept.counts.total}
                               title="See the PDF, with your edits, before you download it" />
              </>}
            />
            {preview.state && <PdfPreview state={preview.state} caption={previewCaption} edited={changed} onRetry={preview.retry} onClose={preview.close} />}
            {Number.isFinite(run.heldAt) && (
              <p className="rpt-sub" role="note">Built ahead on the server, as of {new Date(run.heldAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. Run the report again for the latest.</p>
            )}
            {depots.code === depotOrg && (depots.found.length > 0 || depots.missing.length > 0) && (
              <p className="mvr-depots" role="note">
                {depots.found.map((d) => (
                  <span key={d.key}><span className="mvr-depots__sw" style={{ background: d.fill }} aria-hidden="true" />
                    Blue: {d.who} units at the {d.label}, inside its geofence or within {d.radiusM / 1000} km.</span>
                ))}
                {depots.missing.map((d) => (
                  <span key={d.key} className="rpt-warn">The {d.label} geofence {depots.failed ? 'could not be read' : 'is not on the platform yet'}, so no unit is marked blue.</span>
                ))}
              </p>
            )}
            {report.groups.length > 0 && (
              <div className="mvr-find">
                <div className="sp4-search-wrap mvr-find__box">
                  <i className="ti ti-search sp4-search-icon" aria-hidden="true" />
                  <input className="sp4-search" type="search" value={plateSearch} placeholder="Find a unit by plate, e.g. KCB 101A"
                         aria-label="Find a unit by its registration plate" onChange={(e) => setPlateSearch(e.target.value)} />
                  {plateSearch && <button type="button" className="sp4-search-clear" aria-label="Clear the search" onClick={() => setPlateSearch('')}>✕</button>}
                </div>
                {needle && (
                  <span className={`mvr-find__note${shownCount ? '' : ' mvr-find__note--none'}`} role="status">
                    {shownCount ? `${shownCount} of ${report.groups.reduce((n, g) => n + g.rows.length, 0)} units shown. The PDF keeps them all.` : 'No unit matches that plate.'}
                  </span>
                )}
              </div>
            )}
            {!report.groups.length ? (
              <EmptyNote icon="ti-circle-check" title="Nothing to Report">
                {fleetList && picked.length === 1 && !typeCounts[picked[0]]
                  ? `None of the ${picked[0]} units on the list is tracked on the platform.`
                  : picked.length ? 'No units of the types picked.' : 'Pick a vehicle type.'}
              </EmptyNote>
            ) : (
              <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
                <table className="sp4-table rpt-table mvr-table">
                  <thead>
                    <tr>
                      <th scope="col">Grouping</th>
                      <th scope="col">Last coordinates</th>
                      <th scope="col">Location</th>
                      <th scope="col" className="rpt-num">Speed</th>
                      <th scope="col" className="rpt-num">Distance</th>
                      {SHOW_FUEL_USED && <th scope="col" className="rpt-num">Fuel used</th>}
                      {SHOW_CONSUMPTION && <th scope="col" className="rpt-num" title="Kilometres per litre, over at least 5 km in the window">Consumption</th>}
                      <th scope="col">Direction</th>
                      {pickedKinds.map((k) => <th key={k.key} scope="col" className="rpt-num mvr-count-th">{k.label}</th>)}
                      <th scope="col"><span className="mvr-sr">Keep or leave out</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownGroups.map((g) => (
                      <Fragment key={g.name}>
                        <tr className="rpt-group">
                          <th colSpan={7 + (SHOW_FUEL_USED ? 1 : 0) + (SHOW_CONSUMPTION ? 1 : 0) + pickedKinds.length} scope="rowgroup">
                            <span className="rpt-group__name">{g.name}</span>
                            <span className="rpt-group__meta">{groupWords(g, dayEdits)}</span>
                          </th>
                        </tr>
                        {g.rows.map((row) => {
                          const e = dayEdits[row.vehicleId];
                          const out = Boolean(e?.removed);
                          const state = e?.state ?? row.state;
                          const location = e?.location ?? row.location ?? '';
                          const silent = row.stale || row.state === 'no-fix';
                          return (
                            <tr key={row.vehicleId} className={`sp4-tr${out ? ' mvr-row--out' : ''}`}
                                style={highlight && !out && TINT[state] ? { background: TINT[state] } : undefined}>
                              <td className={`rpt-unit${silent ? ' mvr-silent' : ''}`}>{row.grouping}</td>
                              <td className={row.stale ? 'mvr-silent' : undefined}>{stamp(row.lastAt)}</td>
                              <td className={!highlight || out ? undefined : isLoading(row) ? 'mvr-cell--loading' : state === 'at' ? 'mvr-cell--morl'
                                : depotAt(row, g.name, depots.found) ? 'mvr-cell--depot' : isMoving({ ...row, state }) ? 'mvr-cell--moving' : undefined}
                                  title={!out && depotAt(row, g.name, depots.found) ? `At the ${depotAt(row, g.name, depots.found).label} (within ${depotAt(row, g.name, depots.found).radiusM / 1000} km)` : undefined}>
                                <input type="text" className={`mvr-edit${locationChanged(row, location) ? ' mvr-edit--changed' : ''}`}
                                       value={location} placeholder="-" maxLength={200} disabled={out}
                                       aria-label={`Location of ${row.plate}`}
                                       onChange={(ev) => edit(row.vehicleId, { location: ev.target.value })} />
                              </td>
                              <td className="rpt-num">{row.speedKmh != null ? `${row.speedKmh} km/h` : '-'}</td>
                              <td className="rpt-num">{distanceText(row)}</td>
                              {SHOW_FUEL_USED && <td className={`rpt-num${fuelText(row) === 'No probe' ? ' rpt-sub' : ''}`}>{fuelText(row)}</td>}
                              {SHOW_CONSUMPTION && <td className={`rpt-num${consumptionText(row) === 'No probe' ? ' rpt-sub' : ''}`}>{consumptionText(row)}</td>}
                              <td>
                                <select className={`rpt-select mvr-edit${state !== row.state ? ' mvr-edit--changed' : ''}`}
                                        value={state} disabled={out} aria-label={`Direction of ${row.plate}`}
                                        onChange={(ev) => edit(row.vehicleId, { state: ev.target.value })}>
                                  {statesFor(row).map((s) => <option key={s} value={s}>{words[s]}</option>)}
                                </select>
                              </td>
                              {pickedKinds.map((k) => <td key={k.key} className="rpt-num">{countCell(dayCounts, row.vehicleId, k.key)}</td>)}
                              <td className="mvr-keep">
                                <button type="button" className="mvr-keep__btn"
                                        onClick={() => edit(row.vehicleId, { removed: !out })}
                                        title={out ? 'Put this unit back in the report' : 'Leave this unit out of the PDF'}
                                        aria-label={out ? `Put ${row.plate} back` : `Leave ${row.plate} out`}>
                                  <i className={`ti ${out ? 'ti-arrow-back-up' : 'ti-x'}`} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pickedKinds.length > 0 && report.groups.length > 0 && (
              <section className="mvr-events" aria-label="Events">
                <h3 className="mvr-events__title">Events <span className="rpt-sub">{dayEvents.length.toLocaleString('en-GB')}{eventBusy ? ' so far' : ''}</span></h3>
                {dayNotes.map((text) => <p key={text} className="rpt-warn mvr-events__note">{text}</p>)}
                {dayEvents.length > 0 ? eventSections(dayEvents, eventKinds).map((s) => (
                  <div key={s.key} className="mvr-events__kind">
                    <h4 className="mvr-events__sub">{s.label} <span className="rpt-sub">{s.events.length.toLocaleString('en-GB')}</span></h4>
                    {s.events.length > 0 ? (
                      <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
                        <table className="sp4-table rpt-table">
                          <thead><tr>{s.heads.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                          <tbody>
                            {s.events.map((e) => (
                              <tr key={`${e.vehicleId}|${e.at}|${e.source}`} className="sp4-tr">
                                {s.cells(e).map((text, i) => <td key={s.heads[i]} className={i === 0 ? 'rpt-unit' : undefined}>{text}</td>)}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : !eventBusy && <p className="rpt-sub mvr-events__note">None recorded in this window.</p>}
                  </div>
                )) : !eventBusy && eventRead.status !== 'error' && <p className="rpt-sub mvr-events__note">None of the events picked in this window.</p>}
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** A report with no strip of its own: its first figure leads, the next three under it, the rest a cell each. */
function kpiCells(kpis) {
  const tone = (t) => (t === 'speed' ? 'crit' : t === 'fuel' ? 'warn' : t === 'live' ? 'ok' : undefined);
  const [first, ...rest] = kpis;
  if (!first) return [];
  return [
    { kind: 'lead', title: first.label, figure: first.value, facts: rest.slice(0, 3).map((k) => ({ label: k.label, value: k.value, tone: tone(k.tone) })) },
    ...rest.slice(3, 6).map((k) => ({ kind: 'figure', title: k.label, figure: k.value, tone: tone(k.tone) })),
  ];
}


/**
 * A report's key under its table (operator, 17 Nov 2026): a swatch for each
 * row colour and what it means, then a line for each column. From the
 * report's `legend` (lib/reportTables), which the PDF prints too.
 */
function ReportLegend({ legend }) {
  return (
    <section className="rpt-legend" aria-label="Key">
      <h3 className="rpt-legend__h">Key</h3>
      {legend.tones?.length > 0 && (
        <ul className="rpt-legend__tones">
          {legend.tones.map(([tone, name, words]) => (
            <li key={name}>
              <span className={`rpt-legend__swatch${tone ? ` rpt-legend__swatch--${tone}` : ''}`} aria-hidden="true" />
              <b>{name}</b> {words}
            </li>
          ))}
        </ul>
      )}
      {legend.columns?.length > 0 && (
        <dl className="rpt-legend__cols">
          {legend.columns.map(([col, words]) => (
            <div key={col}><dt>{col}</dt><dd>{words}</dd></div>
          ))}
        </dl>
      )}
    </section>
  );
}

/**
 * The Reports page, or, with `only`, one report of REPORTS on its own: the
 * Machinery tab under Movements is this, fixed to Machinery. `active`: the
 * tab is in view; a report on a tab not yet opened is not made, so opening
 * Movements does not read every machine's day behind it.
 */
/**
 * The report table's rows. Drawn again only when the report or its columns
 * change, not on every live update of the page: re-drawing a fleet's 634 rows
 * on each one held the page for ~200 ms every few seconds (25 Nov 2026).
 * `upTo`: how many rows are drawn so far (hooks/useDrawnRows).
 */
const ReportRows = memo(function ReportRows({ secs, def, ctx, columns, shown, reportKey: key, conduct, upTo, onCase, onShare }) {
  let drawn = 0;
  return (
    <>
    {secs.map((s) => (
      <Fragment key={s.name ?? 'all'}>
        {s.name && (
          <tr className="rpt-group">
            <th colSpan={shown.length} scope="rowgroup">
              <span className="rpt-group__name">{s.name}</span>
              <span className="rpt-group__meta">{def.countWords ? def.countWords(s.rows) : `${s.rows.length} vehicle${s.rows.length === 1 ? '' : 's'}`} · {def.sumWords(s.total)}</span>
            </th>
          </tr>
        )}
        {s.rows.map((r) => {
          if (drawn++ >= upTo) return null;
          const cells = def.cells(r, ctx);
          const noDriver = conduct && noDispatchDriver(r);
          return (
            <tr key={r.key ?? r.unit.key} className={`sp4-tr${r.noData ? ' rpt-row--nodata' : ''}${noDriver ? ' rpt-row--nodriver' : ''}${def.rowTone?.(r) ? ` rpt-row--${def.rowTone(r)}` : ''}`}
                style={def.rowDepth ? { '--rpt-depth': def.rowDepth(r) } : undefined}>
              {shown.map((i) => {
                const c = cells[i];
                if (i === 0) {
                  return (
                    <td key={i} className="rpt-unit">
                      {r.unit.plate}
                      {key === 'utilisation' && overStandard(r) && <span className="rpt-tag rpt-tag--warn" title="More than 15% over the standard on the register">Over standard</span>}
                      {r.suspect && <span className="rpt-tag rpt-tag--warn" title="More than 100 harsh events a day, far more than a driver makes: most likely a faulty sensor">Check sensor</span>}
                    </td>
                  );
                }
                if (key === 'behaviour' && columns[i] === 'Follow-up' && r.day) {
                  // A row per vehicle per day: that day's case, shared on WhatsApp first (ConductShare)
                  return (
                    <td key={i}>
                      <FollowUpControl kase={followUpOf(ctx, r)?.[0] ?? null}
                                       onShare={(kase) => onShare(kase, r)} onOpen={(kase) => onCase(kase.id)} />
                    </td>
                  );
                }
                if (key === 'behaviour' && columns[i] === 'Follow-up') {
                  return (
                    <td key={i}>
                      {c === 'No case' ? <span className="rpt-fu-none">No case</span> : (
                        <button type="button" className={`rpt-fu rpt-fu--${c === 'Overdue' ? 'overdue' : c === 'Pending' ? 'pending' : 'done'}`}
                                onClick={() => onCase(r.unit.key)}
                                title={c === 'Action taken' ? 'See or change the action taken' : 'Record the action taken'}>{c}</button>
                      )}
                    </td>
                  );
                }
                const cls = [isFigure(def, columns, i) && 'rpt-num',
                  conduct && columns[i] === 'Driver' && 'rpt-driver',
                  conduct && isFigure(def, columns, i) && c === '0' && 'rpt-zero',
      conduct && columns[i] === 'Total' && 'conduct-total'].filter(Boolean).join(' ');
                return <td key={i} className={cls || undefined}>{c}</td>;
              })}
            </tr>
          );
        })}
      </Fragment>
    ))}
    </>
  );
});

/** The tab beside the report type. */
const OUTPUT_TAB = { label: 'Daily Output', icon: 'ti-clipboard-check', onPick: () => chooseReport(DAILY_OUTPUT_TAB) };

/** Reports kept at once on the Reports tab: the rest go, oldest first, unless still running. */
const KEPT_REPORTS = 6;

/**
 * The Reports tab. Each report opened stays (operator, 1 Dec 2026: "I am generating a report and
 * switch tab ... the task [should] continue running and my data or progress not lost"): picking
 * another freezes it (lib/Freeze) rather than starting it over, so a run goes on and a report made
 * or corrected is there on return. A report given by name (`only`) is that report alone.
 */
export default function ReportsScreen(props = {}) {
  if (props.only) return <ReportPage {...props} />;
  return <KeptReports />;
}

function KeptReports() {
  const { orgId } = useFleetLiveShared();
  const { activeCompany } = useCompanies();
  const orgCode = activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id] ?? null;
  const { can } = usePermissions();
  const output = can(DAILY_OUTPUT);
  const tabs = [...reportKeysFor(can, orgCode), ...(output ? [DAILY_OUTPUT_TAB] : [])];
  const chosen = useCurrentReport() ?? firstReport(tabs);
  const key = tabs.includes(chosen) ? chosen : firstReport(tabs);
  const [kept, setKept] = useState([]);
  const allowed = tabs.join('|');
  useEffect(() => {
    setKept((had) => {
      const list = [...had.filter((k) => k !== key && tabs.includes(k)), key];
      // Over the limit: the oldest that is not running goes
      while (list.length > KEPT_REPORTS) {
        const i = list.findIndex((k) => k !== key && !isBusy(`report:${orgId}:${k}`));
        if (i < 0) break;
        list.splice(i, 1);
      }
      return list;
    });
  }, [key, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  // The report showing is the one picked, even before any was (the header's note of a report
  // running elsewhere tells them apart by it)
  useEffect(() => { if (key && currentReport() == null) chooseReport(key); }, [key]);
  const shown = kept.includes(key) ? kept : [...kept, key];
  return shown.map((k) => (
    <div key={k} className="rpt-kept" hidden={k !== key}>
      <Freeze frozen={k !== key}>
        {k === DAILY_OUTPUT_TAB ? (
          <div className="sp4-root rpt-root" aria-label="Daily Output">
            <ReportPicker value={previousReport() ?? firstReport(tabs)} options={REPORT_NODES.filter((n) => tabs.includes(n.key))}
                          onChange={chooseReport} tab={{ ...OUTPUT_TAB, on: true }} />
            <DailyOutput key={orgId ?? 'none'} orgId={orgId} />
          </div>
        ) : <ReportPage only={k} active={k === key} picker />}
      </Freeze>
    </div>
  ));
}

function ReportPage({ only = null, active = true, picker = false } = {}) {
  const { vehicles = [], orgId } = useFleetLiveShared();
  const { activeCompany } = useCompanies();
  const orgCode = activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id] ?? null;
  const groups = useMemo(() => reportGroupsFor(orgCode), [orgCode]);
  // Each case's vehicle type, as the Report shows it (operator, 21 Dec 2026)
  const caseType = useMemo(() => caseTypes(scopeUnits(vehicles, groups).units), [vehicles, groups]);
  // Mufindi (KASULU) has the machine register: utilization reads each unit
  // against its own rated burn, L/h or L/km, rather than one picked unit.
  const rated = String(orgCode ?? '').toUpperCase() === 'KASULU';

  const { can } = usePermissions();
  // Which tabs the grants allow (lib/reportNav); the sidebar's Reports tree
  // lists the same and picks among them too.
  const tabs = reportKeysFor(can, orgCode);
  // End of shift first, where the grants allow it.
  const chosen = useCurrentReport() ?? firstReport(tabs);
  const key = only ?? (tabs.includes(chosen) ? chosen : firstReport(tabs));
  const isServer = Boolean(SERVER_TABS[key]);
  const def = REPORTS[isServer ? 'behaviour' : key];
  const [span, setSpan] = useState(() => spanFor(key, NIGHT, orgCode));
  const [group, setGroup] = useState(null);
  // West Kenya's Naitiri from the client's lists (hooks/useSitePick): the units, and the title
  const sitePick = useSitePick(orgCode);
  const siteVehicles = useMemo(() => vehicles.filter(sitePick.keepVehicle), [vehicles, sitePick]);
  // One unit, on the reports that take it (UNIT_REPORTS); null = every unit in the group
  const [unit, setUnit] = useState(null);
  // Driver conduct: narrow the report to a vehicle or a driver (operator, 25 Nov 2026)
  const [find, setFind] = useState('');
  const [night, setNight] = useState(NIGHT);
  const [rate, setRate] = useState(DEFAULT_RATE);
  // Machinery: a row per hour (the default: operator, 16 Nov 2026, "an hourly report") or per day
  const [per, setPer] = useState('hour');
  const [run, setRunState] = useState({ status: 'idle' });
  // The run told to the header as it changes (lib/backgroundTasks): from here, not from an effect,
  // since a report kept out of sight (KeptReports, App keptPanel) is frozen and commits nothing.
  // Only the Reports tab's own reports (`picker`), not one shown inside another page.
  const taskId = `report:${orgId}:${key}`;
  const tellRef = useRef(null);
  tellRef.current = (r) => {
    if (!picker || key === MONTHLY) return;
    if (r.status === 'loading') {
      const parts = r.lines ? Object.values(r.lines) : [r];
      taskUpdate(taskId, { label: (SERVER_TABS[key] ?? REPORTS[key])?.label ?? 'Report', tab: 'reports', report: key,
        done: parts.reduce((t, x) => t + (x?.done || 0), 0), total: parts.reduce((t, x) => t + (x?.total || 0), 0) });
    } else if (r.status === 'done') taskEnd(taskId, 'ready');
    else if (r.status === 'error') taskEnd(taskId, 'failed');
    else taskClear(taskId);
  };
  /** The run's state, told to the header too (a value, never an updater: those wait for a render). */
  const setRun = (next) => {
    setRunState(next);
    if (typeof next !== 'function') tellRef.current(next);
  };
  const runId = useRef(0);
  // The run's requests: a new run, a cancel, another report or organisation, or
  // leaving the page stops them, so a month's dashcam days do not keep going
  // behind the next run (review of #157, 25 Nov 2026)
  const runCtl = useRef(null);
  const stopRun = () => { runCtl.current?.abort(); runCtl.current = null; };
  useEffect(() => stopRun, []);

  // Incidents operators logged by hand (lib/operatorLog), kept in this browser.
  const me = useAuth().user;
  const by = me?.name || me?.email || '';

  // The follow-up cases and the incidents operators logged, on the server
  // (api/driverConduct) so every machine sees the same; what this browser
  // kept before is moved there first (lib/conductMove). Read again when the
  // window comes back into view and every minute, for other machines' work.
  const [entries, setEntries] = useState([]);
  const [cases, setCases] = useState([]);
  // The cases have been read from the server: until then a run's cases are not
  // sent, since a day the dashcam did not reach takes its counts from them
  const [casesRead, setCasesRead] = useState(false);
  const [storeError, setStoreError] = useState(null);
  const [dialog, setDialog] = useState(null);   // null | { entry? }
  const [acting, setActing] = useState(null);   // the case id in the action form
  // The names "Feedback provided by" offers. Read once per organisation, not
  // on the live tick; if it cannot be read the dialog falls back to its plain
  // text box, so recording an action never depends on this request.
  const [people, setPeople] = useState([]);
  const [now, setNow] = useState(() => Date.now());
  const activeRef = useRef(active);
  activeRef.current = active;
  const failed = (what) => (err) => setStoreError(`${what}: ${err?.message ?? err}`);
  useEffect(() => {
    setCasesRead(false);
    if (!orgId) { setEntries([]); setCases([]); return undefined; }
    let live = true;
    const read = () => Promise.all([conductApi.listCases(orgId), conductApi.listIncidents(orgId)])
      .then(([c, e]) => { if (live) { setCases(c); setEntries(e); setCasesRead(true); setStoreError(null); } })
      .catch((err) => { if (live) failed('The follow-up could not be read')(err); });
    moveBrowserFollowUp(orgId).catch((err) => { if (live) failed('What this browser kept could not be moved to the server; it is kept here and tried again next time')(err); })
      .finally(read);
    // A report kept out of sight (KeptReports) does not keep asking
    const onShow = () => { if (document.visibilityState === 'visible' && activeRef.current) read(); };
    const tick = setInterval(() => { if (!activeRef.current) return; setNow(Date.now()); read(); }, 60_000);
    document.addEventListener('visibilitychange', onShow);
    return () => { live = false; clearInterval(tick); document.removeEventListener('visibilitychange', onShow); };
  }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setPeople([]);
    if (!orgId) return undefined;
    const stop = new AbortController();
    conductApi.listSupervisors(orgId, stop.signal)
      .then((list) => setPeople(Array.isArray(list) ? list : []))
      .catch(() => {});   // the dialog manages without it
    return () => stop.abort();
  }, [orgId]);

  const saveEntry = (e) => {
    const entry = upsert([], e)[0];   // checked, with an id
    if (!entry) return;
    conductApi.saveIncident(orgId, entry).then((saved) => setEntries((l) => upsert(l, saved))).catch(failed('The incident could not be saved'));
  };
  const dropEntry = (id) => {
    conductApi.deleteIncident(orgId, id).then(() => setEntries((l) => remove(l, id))).catch(failed('The incident could not be deleted'));
  };
  const importEntries = (list) => {
    conductApi.importIncidents(orgId, list).then((r) => setEntries(r.entries)).catch(failed('The incidents could not be imported'));
  };
  // Kept the same between renders, so the Follow-up table is not drawn again on every live tick
  const importCaseList = useCallback((list) => {
    conductApi.importCases(orgId, list).then((r) => setCases(r.cases)).catch(failed('The follow-up could not be imported'));
  }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps
  const openCase = useCallback((c) => setActing(c.id), []);
  // The case being shared on WhatsApp: { id, lastAt } (ConductShare)
  const [sharing, setSharing] = useState(null);
  /** Marked shared on the server; only the share is written, no report figure moves. Rejects on failure, for the form to say so. */
  const markShared = (kase) => conductApi.setCaseShared(orgId, kase.id, true)
    .then((c) => setCases((l) => l.map((x) => (x.id === c.id ? c : x))));
  const saveAction = (id, a) => {
    conductApi.recordAction(orgId, id, a)
      .then((c) => setCases((l) => l.map((x) => (x.id === c.id ? c : x))))
      .catch(failed('The action could not be saved'));
  };

  // A different organisation starts over: its groups and units differ.
  useEffect(() => {
    runId.current += 1;
    stopRun();
    setRun({ status: 'idle' });
    setGroup(null);
    setUnit(null);
  }, [orgId]);

  const reset = () => { runId.current += 1; stopRun(); setRun({ status: 'idle' }); };
  useEffect(() => () => taskClear(taskId), [taskId]);
  // Stopped by hand: not idle, which would make the report's default period again
  const cancel = () => { runId.current += 1; stopRun(); setRun({ status: 'cancelled' }); };
  // Picked in the sidebar's Reports tree: the new report starts on its own period.
  // So does a newly loaded organisation, whose period may be its own.
  const showing = useRef(`${key}|${orgCode}`);
  useEffect(() => {
    const now = `${key}|${orgCode}`;
    if (showing.current === now) return;
    showing.current = now;
    setSpan(spanFor(key, night, orgCode)); reset();
  }, [key, orgCode]); // eslint-disable-line react-hooks/exhaustive-deps
  const conduct = key === 'behaviour';
  // Driver conduct's tabs (operator, 15 Dec 2026): the report, then the cases and the
  // logged incidents that used to sit stacked below it with no regard for the period.
  const [conductTab, setConductTab] = useState('report');
  // Pending work older than the period must not go unseen: this shows every case and
  // every logged incident whatever the period says, and the tabs offer it.
  const [showAllCases, setShowAllCases] = useState(false);
  const byUnit = UNIT_REPORTS.has(key);
  // The units of the group picked, by plate, for the Unit picker
  const unitChoices = useMemo(() => (byUnit
    ? scopeUnits(siteVehicles, groups, group).units
      .map((u) => ({ value: u.key, label: u.plate, note: u.group ?? undefined }))
      .sort((x, y) => x.label.localeCompare(y.label, 'en', { numeric: true }))
    : []), [byUnit, siteVehicles, groups, group]);
  const today = fleetDay(Date.now());
  // Every report here takes its period on one calendar with the hours under it,
  // as Movements does (operator, 2 Nov): the first day at the start hour to the
  // last day at the end hour, up to now. Night driving's hours are the night
  // itself: each day picked is the night that starts on it.
  const isNight = key === 'night';
  const [days, setDays] = useState(() => daysOf(key, span, night));
  const [picking, setPicking] = useState(null);
  const shownDays = picking ?? days;
  useEffect(() => { setDays(daysOf(key, spanFor(key, night, orgCode), night)); setPicking(null); }, [key, orgCode]); // eslint-disable-line react-hooks/exhaustive-deps
  const periodOf = (d) => shiftPeriod(d);
  const applyDays = (d) => {
    const sp = { id: null, ...periodOf(d) };
    const nt = isNight ? { ...night, start: d.start, end: d.end % 24 } : night;
    setDays(d); setPicking(null); setSpan(sp); setNight(nt);
    execute({ span: sp, night: nt, days: d });
  };

  const problemFor = (sp) => (!orgId ? 'Waiting for the organisation to load'
    : sp.from >= Date.now() ? 'These hours have not begun yet'
    : !(sp.to > sp.from) ? 'The period ends before it starts'
    : (sp.to - sp.from) / DAY > def.maxDays + (isNight ? 1 : 0) ? `${def.maxDays} days at most for this report`
    : def.reachDays && sp.from < Date.now() - def.reachDays * DAY ? `Start the period within the last ${def.reachDays} days`
    : null);
  const problem = problemFor(span);
  const pickingProblem = problemFor(periodOf(shownDays));

  // `over` carries a period (and night) just picked, before the state has it
  const execute = async (over = {}) => {
    const sp = over.span ?? span;
    const hrs = over.days ?? days;
    const nt = over.night ?? night;
    if (problemFor(sp)) return;
    const id = ++runId.current;
    stopRun();
    const ctl = new AbortController();
    runCtl.current = ctl;
    const { signal } = ctl;
    const live = () => id === runId.current && !signal.aborted;
    const scoped0 = scopeUnits(siteVehicles, groups, group);
    // Machinery: the excavators and dozers alone
    const scoped = key === 'machinery' ? { ...scoped0, units: scoped0.units.filter(machineKind) } : scoped0;
    const one = byUnit && unit ? scoped.units.find((u) => u.key === unit) : null;
    const units = one ? [one] : scoped.units;
    const missing = one ? [] : scoped.missing;
    const ctx = { from: sp.from, to: sp.to, group, unit: one?.plate ?? null, night: { ...nt }, rate, rated: rated && key === 'utilisation', byDay: key === 'machinery' && per === 'day',
      // A custom range is one stretch, start to end; otherwise the hours picked, on each day
      hours: hrs.custom ? { start: 0, end: 24 } : { start: hrs.start, end: hrs.end } };
    if (!units.length) {
      setRun({ status: 'done', rows: [], secs: [], ctx, missing, failed: 0, units: 0 });
      return;
    }
    const step = (words) => ({ done, total }) => { if (live()) setRun({ status: 'loading', words, done, total }); };
    // Driver conduct reads two things a day at a time: a line each, so neither count jumps back
    let lines = {};
    const line = (name, words) => ({ done, total, note }) => {
      if (!live()) return;
      lines = { ...lines, [name]: { words, done, total, note } };
      setRun({ status: 'loading', lines });
    };
    setRun({ status: 'loading', words: 'Starting', done: 0, total: 0 });
    // Every day of the period as held on the server, or null to read it live; when today's was built goes in ctx
    const heldFor = async (c, sig) => {
      if (!HELD_REPORTS.has(key)) return null;
      step('Reading the days already built')({ done: 0, total: 0 });
      const all = allHeld(await loadHeldDays({ orgId, report: HELD_AS[key], from: c.from, to: c.to, signal: sig }), c.from, c.to);
      if (all) c.heldAt = heldAsOf(all);
      return all;
    };
    try {
      let rows;
      let failed = 0;
      if (key === 'behaviour') {
        const cornerSkipped = ctx.to - ctx.from > CORNER_MAX_MS;
        // Opening: the days built ahead on the server, when every day of the period is held
        // (lib/reportDays); harsh cornering is only read for a day or less, so not held
        const held = over.held && cornerSkipped ? await heldFor(ctx, signal) : null;
        if (!live()) return;
        const [{ harsh: h, cam }, turns, runs] = held ? await Promise.all([
          fetchVssCameraCount(orgId).then((cameras) => conductFromDays(held, { from: ctx.from, to: ctx.to, cameras })),
          null,
          loadDispatchRuns({ orgId, from: ctx.from, to: ctx.to, signal }),
        ]) : await Promise.all([
          // The days built on the server in one request, the rest live (api/fleetReports loadConductPeriod)
          loadConductPeriod({ orgId, from: ctx.from, to: ctx.to, signal,
            onBuilt: line('built', 'Reading the days already built'),
            onHarsh: line('harsh', 'Reading harsh driving, day'),
            onDashcam: line('dashcam', 'Reading the dashcam alarms, day') }),
          // Harsh cornering is not on the feed: the movement events, for a period of a day at most.
          // Over a day it is not asked for: a day at a time was a heavy query per day that used up the
          // server's database connections (#155, reverted 24 Nov 2026), until the server reads it cheaply.
          cornerSkipped ? Promise.resolve(null) : loadMovementEvents({ orgId, from: ctx.from, to: ctx.to, kinds: ['cornering'] }).catch(() => null),
          // The dispatch runs over the period, to name the driver at the time of each incident
          loadDispatchRuns({ orgId, from: ctx.from, to: ctx.to, signal }),
        ]);
        if (!live()) return;
        ctx.cornerSkipped = cornerSkipped;
        ctx.cornerFailed = !cornerSkipped && turns == null;
        // The dashcam reaches back DASHCAM_DAYS from when the reading began: the days before count only what operators logged
        ctx.dashcamFrom = cam.cameras > 0 && ctx.from < cam.reach ? cam.reach : null;
        // The stretch its alarms were asked for (null: none of the period), and the parts that came back whole
        ctx.dashcamWindow = cam.window;
        ctx.dashcamRead = cam.read;
        ctx.runsFailed = runs == null;
        ctx.dashcams = cam.cameras > 0;
        ctx.dashcamFailed = cam.failed;
        ctx.dashcamDaysFailed = cam.failedDays ?? 0;
        ctx.dashcamUntyped = cam.untyped ?? 0;
        // Alarms someone already marked "False alarm" on the Dashcam Alarms
        // page count nowhere from here on (operator, 18 Dec 2026) — not in
        // this table, and not in the cases posted to the server below. The
        // Dashcam Alarms page itself still reads every alarm, unfiltered, so
        // a marked one stays there to review.
        const excludedIds = cam.cameras > 0 ? await fetchExcludedAlarmIds(orgId) : null;
        if (!live()) return;
        const alarms = excludeFakeAlarms(cam.alarms, excludedIds);
        // Kept apart: a pending case opened on these alone is closed (lib/followUp falseAlarmCases)
        const falseAlarms = (cam.alarms ?? []).filter((a) => excludedIds?.has(a.id));
        // The rows are worked out below, with the operators' entries, so a
        // new entry shows in the report without running it again.
        setRun({ status: 'done', raw: { events: [...h.events, ...cornerAsHarsh(turns?.events)], alarms, falseAlarms, dashcams: ctx.dashcams && !cam.failed, runs },
                 unitList: units, ctx, missing, failed: h.failed, units: units.length });
        return;
      } else if (key === 'overspeed') {
        const ids = units.flatMap((u) => u.vehicles.map((v) => v.vehicleId));
        // Opening: the days built ahead on the server, with when and where each peaked (lib/reportDays)
        const held = over.held ? await heldFor(ctx, signal) : null;
        if (!live()) return;
        const kept = held ? overspeedFromDays(held, { from: ctx.from, to: ctx.to }) : null;
        const r = kept ? { byVehicle: new Map(ids.filter((id) => kept.byVehicle.has(id)).map((id) => [id, kept.byVehicle.get(id)])), failed: 0 }
          : await loadOverspeeds({ orgId, from: ctx.from, to: ctx.to, vehicleIds: ids, onProgress: step('Reading overspeeds, vehicle') });
        rows = overspeedRows(units, r.byVehicle); failed = r.failed;
        // One unit: each overspeed too
        if (one) ctx.events = overspeedEvents(one.vehicles.map((v) => (r.byVehicle.get(v.vehicleId) ?? []).map((e) => ({ ...e, vehicleId: v.vehicleId }))));
        // When each top speed was reached, to the second, from the reading it was
        // read on (Mufindi, 10 Nov 2026: the report may back a disciplinary case)
        if (!live()) return;
        const tops = rows.map((row) => row.peak).filter(Boolean);
        const found = kept
          ? { peaks: new Map([...tops, ...(ctx.events ?? [])].map((it) => [it, kept.peaks.get(peakKey(it.vehicleId, it.startedAt)) ?? null])), failed: 0 }
          : await loadPeakTimes({ orgId, items: [...tops, ...(ctx.events ?? [])], onProgress: step('Finding when each top speed was reached, vehicle') });
        rows = rows.map((row) => (row.peak ? { ...row, peakAt: found.peaks.get(row.peak)?.at ?? null } : row));
        if (ctx.events) ctx.events = ctx.events.map((e) => ({ ...e, peakAt: found.peaks.get(e)?.at ?? null }));
        ctx.peaksFailed = found.failed;
        // Where each top speed was reached, by name (the server's reverse
        // geocode, cached per grid cell; at most 3 asked at a time). Read
        // before the report shows, so the screen, PDF, JPEG and CSV all carry
        // the same names; one that cannot be found keeps its coordinates.
        if (!live()) return;
        const fixed = rows.filter((row) => row.peak?.lat != null && row.peak?.lng != null);
        const onPlace = step('Finding where each top speed was reached, vehicle');
        let placed = 0;
        onPlace({ done: 0, total: fixed.length });
        const names = await Promise.all(fixed.map((row) => (kept?.places.get(peakKey(row.peak.vehicleId, row.peak.startedAt))
          ? Promise.resolve(kept.places.get(peakKey(row.peak.vehicleId, row.peak.startedAt)))
          : placeNameAt(row.peak.lat, row.peak.lng))
          .catch(() => null)
          .finally(() => onPlace({ done: ++placed, total: fixed.length }))));
        const placeOf = new Map(fixed.map((row, i) => [row, names[i]]));
        rows = rows.map((row) => (placeOf.get(row) ? { ...row, peakPlace: placeOf.get(row) } : row));
      } else if (key === 'shiftHours') {
        // The day's approved shifts (lib/shiftHours), then each planned machine's readings over them
        const day = fleetDay(ctx.from);
        step('Reading the day’s work plans')({ done: 0, total: 0 });
        const plan = await getFactoryFuel({ companyId: activeCompany?.id, from: day, to: day });
        if (!live()) return;
        const shifts = dayShifts(plan, Date.now());
        const planned = shiftHoursRows(units, new Map(), shifts).filter((r) => r.unit.vehicles.length);
        const vs = [...new Map(planned.flatMap((r) => r.unit.vehicles).map((v) => [v.vehicleId, v])).values()];
        const started = shifts.filter((s) => s.upTo > s.start);
        let pings = new Map();
        let unread = new Set();
        if (vs.length && started.length) {
          const from = Math.min(...started.map((s) => s.start)) - 15 * 60_000;
          const to = Math.max(...started.map((s) => s.upTo));
          const p = await loadPings({ orgId, vehicles: vs, from, to, onProgress: step('Reading each machine’s shift') });
          pings = p.pings;
          unread = p.failed;
        }
        rows = shiftHoursRows(units, pings, shifts, unread);
        failed = unread.size;
      } else if (key === 'machinery') {
        // The hours picked, on each day of the period, to the minute
        const windows = machineWindows(ctx.from, ctx.to, { ...ctx.hours, byDay: ctx.byDay });
        const vs = units.flatMap((u) => u.vehicles);
        // From 15 minutes early, so the first hour's hour meter has a reading to count from
        const p = await loadPings({ orgId, vehicles: vs, from: ctx.from - 15 * 60_000, to: ctx.to, onProgress: step('Reading each machine’s day') });
        if (!live()) return;
        const made = await machineryRowsSliced(units, p.pings, windows);
        // What the period at the top already says need not be said on every row
        ctx.oneWindow = windows.length <= 1;
        ctx.oneDay = new Set(windows.map((w) => w.day)).size <= 1;
        rows = made.rows;
        failed = p.failed.size;
        // A machine whose day could not be read is counted in `failed`, not said to have stood idle
        ctx.idle = made.idle.filter((u) => !u.vehicles.some((v) => p.failed.has(v.vehicleId))).map((u) => u.plate).sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
      } else {
        // Utilization a fleet day at a time, as the night report a night at a time, so the
        // days held on the server give the same as reading them (lib/reportDays dayWindows)
        const windows = key === 'night' ? nightWindows(ctx.from, ctx.to, ctx.night) : dayWindows(ctx.from, ctx.to);
        ctx.windows = windows;
        const vs = units.flatMap((u) => u.vehicles);
        // Opening: the days built ahead on the server, when the period is made of their parts
        const held = over.held ? await heldFor(ctx, signal) : null;
        if (!live()) return;
        const kept = held ? distancesFromDays(held, { key, vehicles: vs, windows, from: ctx.from, to: ctx.to, night: ctx.night }) : null;
        if (!kept) delete ctx.heldAt;
        const r = kept ?? await loadDistances({ orgId, vehicles: vs, windows, onProgress: step('Reading each vehicle’s day') });
        rows = key === 'night' ? nightRows(units, r.perVehicle) : utilisationRows(units, r.perVehicle, { rated: ctx.rated });
        failed = r.failed;
      }
      if (!live()) return;
      const secs = sections(rows, key === 'shiftHours' ? null : key === 'machinery' ? MACHINE_SECTIONS : ctx.rated ? RATED_SECTIONS : groups?.map((g) => g.name), def.sum);
      setRun({ status: 'done', rows, secs, ctx, missing, failed, units: units.length });
    } catch (err) {
      if (live()) setRun({ status: 'error', message: err?.message ?? String(err) });
    } finally {
      if (runCtl.current === ctl) runCtl.current = null;
    }
  };

  // Every report here opens made for its own default period, once the units
  // are in, as Movements does (operator, 2 Nov: "able to generate a report by
  // default just like movements"). A report is only emptied by opening it, a
  // new organisation, or a new group or consumption unit, and each of those
  // makes it again at once. Opening one passes its own period: on a switch
  // from another report the state still holds that one's.
  const opened = useRef(null);
  useEffect(() => {
    if (isServer || !active || !orgId || !vehicles.length || run.status !== 'idle') return;
    const fresh = opened.current !== key;
    opened.current = key;
    execute(fresh ? { span: spanFor(key, night, orgCode), night, held: true } : { held: true });
  }, [isServer, active, key, orgId, vehicles.length, run.status, group, unit, rate]); // eslint-disable-line react-hooks/exhaustive-deps

  // A behaviour run (and any new operator entry) opens the cases it finds;
  // what operators recorded on cases already there stays.
  // Sent only when what was found changes: the entries are read again every
  // minute, and the same cases need not go to the server each time.
  // Not until the stored cases are in: a day whose dashcam alarms were not all
  // read keeps the camera counts the server holds (lib/followUp casesFromRun).
  const sentFound = useRef('');
  const found = useMemo(() => {
    if (run.status !== 'done' || !run.raw || !casesRead) return null;
    return casesFromRun(run.unitList, run.raw.events, run.raw.alarms, {
      ...run.ctx, dashcams: run.ctx.dashcams, dashcamRead: run.ctx.dashcams ? run.ctx.dashcamRead ?? [] : null,
      logged: entries, runs: run.raw.runs, stored: cases, storedAll: cases.length < SERVER_CASES_MAX,
    });
  }, [run, entries, cases, casesRead]);
  // Pending cases left with nothing but alarms marked "False alarm": the server closes them
  const onlyFalse = useMemo(() => {
    if (run.status !== 'done' || !run.raw || !casesRead) return [];
    return falseAlarmCases(run.unitList, run.raw.events, run.raw.alarms, run.raw.falseAlarms, {
      ...run.ctx, dashcams: run.ctx.dashcams, dashcamRead: run.ctx.dashcams ? run.ctx.dashcamRead ?? [] : null,
      logged: entries, runs: run.raw.runs, stored: cases,
    });
  }, [run, entries, cases, casesRead]);
  useEffect(() => {
    if (!(found?.length || onlyFalse.length) || !orgId) return;
    const sig = `${orgId}:${JSON.stringify([found, onlyFalse])}`;
    if (sig === sentFound.current) return;
    sentFound.current = sig;
    // The server folds them in, keeping what operators recorded, and answers with every case
    conductApi.sendFound(orgId, found ?? [], onlyFalse).then(setCases).catch((err) => { sentFound.current = ''; failed('The follow-up cases could not be saved')(err); });
  }, [found, onlyFalse, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A plate an operator logged On phone, No seatbelt or Camera covered for on a
  // day: its case that day counts as shared (lib/conductShare). Shown only; the
  // cases sent, kept and exported are as they were. Keyed on the matches
  // themselves, so a live tick of the vehicles does not redraw the report.
  const shareKeys = useMemo(() => loggedShareKeys(entries, vehicles), [entries, vehicles]);
  const shareSig = [...shareKeys].sort().join(',');
  const shownCases = useMemo(() => withLoggedShare(cases, shareKeys), [cases, shareSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = useMemo(() => {
    if (run.status !== 'done') return null;
    if (!run.raw) return run;
    // A row per vehicle per day (operator, 21 Dec 2026): a case is one vehicle on one day
    const all = behaviourDayRows(run.unitList, run.raw.events, run.raw.alarms, { ...run.ctx, dashcams: run.raw.dashcams, logged: entries, runs: run.raw.runs });
    // The search narrows what the page, the stats and the exports read; the
    // cases sent to the server (`found`) are worked out from the whole run
    const rows = conductMatch(all, find);
    const inScope = new Set(run.unitList.map((u) => u.key));
    const period = periodCases(shownCases, run.ctx).filter((c) => inScope.has(c.unitKey));
    // Each case under its id, for a day's row; and a vehicle's cases under its key
    const followUp = new Map();
    for (const c of period) {
      followUp.set(c.unitKey, [...(followUp.get(c.unitKey) ?? []), c]);
      followUp.set(c.id, [c]);
    }
    const ctx = { ...run.ctx, perDay: true, followUp, cases: period, allCases: cases, now, find: find.trim() || null };
    return { ...run, ctx, rows, allRows: vehicleCount(all), logged: all.logged, secs: sections(rows, groups?.map((g) => g.name), REPORTS.behaviour.sum) };
  }, [run, entries, groups, cases, shownCases, now, find]);
  // A long table is drawn a batch of rows a turn (hooks/useDrawnRows), so the page answers while it is drawn
  const drawnUpTo = useDrawnRows(done?.rows?.length ?? 0, run);

  // The case the report's Follow-up cell opens: the oldest pending, else the latest.
  const openCaseFor = (unitKey) => {
    const list = done?.ctx.followUp?.get(unitKey) ?? [];
    const c = list.find((x) => x.status === 'pending') ?? list[list.length - 1];
    if (c) setActing(c.id);
  };
  const actingCase = acting ? cases.find((c) => c.id === acting) : null;
  // Share a case: when its last breach happened, from the report row of its day where the run read it
  const shareCase = (kase, row = null) => {
    const r = row ?? done?.rows?.find((x) => x.key === kase.id) ?? null;
    setSharing({ id: kase.id, lastAt: r?.lastBreachAt ?? null });
  };
  const shareFor = useRef(shareCase);
  shareFor.current = shareCase;
  const onShare = useCallback((kase, row) => shareFor.current(kase, row), []);
  const sharingCase = sharing ? cases.find((c) => c.id === sharing.id) : null;
  // The unit as the live fleet has it now, for the message's Location and Status
  const sharingVehicle = useMemo(() => {
    if (!sharingCase) return null;
    return vehicles.find((v) => vehicleKeys(v).has(sharingCase.unitKey)) ?? null;
  }, [sharingCase, vehicles]);
  const ctx = done?.ctx ?? { from: span.from, to: span.to };
  const allKpis = def.kpis(done?.rows ?? []);
  // Driver conduct leads with the total, and leaves the vehicles to the line over the table.
  const kpis = conduct
    ? [...allKpis.filter((k) => k.label === 'Total incidents'), ...allKpis.filter((k) => k.label !== 'Total incidents' && k.label !== 'Vehicles')]
    : allKpis;
  // Kept from one live update to the next while the report stays the same, so its rows are not drawn again (ReportRows)
  const columns = useMemo(() => def.columns(ctx), [def, done, span.from, span.to]); // eslint-disable-line react-hooks/exhaustive-deps
  // Type or Driver blank for every vehicle (e.g. all "UNSPECIFIED"): left out.
  const shown = useMemo(() => (done ? shownColumns(def, done.rows, done.ctx) : columns.map((_, i) => i)), [def, done, columns]);
  const caseFor = useRef(openCaseFor);
  caseFor.current = openCaseFor;
  const onCase = useCallback((unitKey) => caseFor.current(unitKey), []);
  // Machinery covers the excavators and dozers alone, so it says so (operator, 16 Nov 2026: "All vehicles" read as every unit)
  const groupWords = (done?.ctx.group ?? (key === 'shiftHours' ? 'Machines on approved work plans' : key === 'machinery' ? 'Excavators and dozers' : groups ? 'All groups' : 'All vehicles'))
    + (done?.ctx.find ? `, vehicle or driver matching “${done.ctx.find}”` : '');
  const periodWords = periodText(ctx.from, ctx.to);
  // The period every conduct tab answers to: the report's own, so the tabs and the
  // cards above them never disagree. `showAllCases` sets it aside on request.
  const conductPeriod = useMemo(() => (showAllCases ? null : { from: ctx.from, to: ctx.to }), [showAllCases, ctx.from, ctx.to]);
  // Only cases about this organisation's own vehicles (lib/conductTabs ownCases)
  // and, with a group picked, only that group's cases and logged incidents (inGroup)
  const mine = useMemo(() => inGroup(ownCases(shownCases, vehicles), entries, vehicles, groups, group), [shownCases, entries, vehicles, groups, group]);
  const tabCases = useMemo(() => casesInPeriod(mine.cases, conductPeriod), [mine, conductPeriod]);
  const tabEntries = useMemo(() => entriesInPeriod(mine.entries, conductPeriod), [mine, conductPeriod]);
  const conductCounts = useMemo(() => tabCounts(mine.cases, mine.entries, conductPeriod), [mine, conductPeriod]);
  /** The report table and its notes belong to the Report tab; every other report has no tabs. */
  const onReport = !conduct || conductTab === 'report';
  const nightWords = key === 'night' ? `Night hours ${hh((done?.ctx.night ?? night).start)}hrs – ${hh((done?.ctx.night ?? night).end || 24)}hrs` : null;
  const slugOf = (w) => `-${w.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const slug = `${def.key}-${String(orgCode ?? 'fleet').toLowerCase()}${done?.ctx.group ? slugOf(done.ctx.group) : ''}${done?.ctx.unit ? slugOf(done.ctx.unit) : ''}`;

  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState(null);
  // Keyed on the run, not on `done`: Driver conduct rebuilds `done` every minute
  // and whenever the window comes back (cases and incidents read again), which
  // closed the sheet mid-edit and dropped the edits. Only a new run starts it over.
  const editor = useReportEditor({
    orgId, source: run,
    build: () => flowDoc(reportHtml(def, done, {
      companyName: sitePick.fleetWords(activeCompany?.name ?? orgCode ?? 'Fleet'),
      orgCode, groupWords, periodWords, nightWords, logos: letterheadLogos(),
    })),
  });
  const downloadPdf = async (turned = false) => {
    if (!done || pdfBusy) return;
    setPdfBusy(true);
    setPdfError(null);
    try {
      if (editor.edited) {
        const made = await editor.make(turned);
        saveFile(made.blob, made.filename);
        return;
      }
      const { html, landscape, filename } = reportHtml(def, done, {
        companyName: sitePick.fleetWords(activeCompany?.name ?? orgCode ?? 'Fleet'),
        orgCode, groupWords, periodWords, nightWords, logos: letterheadLogos(), landscape: turned,
      });
      await saveLetterheadPdf(html, { filename, landscape });
    } catch (err) {
      setPdfError(`The PDF could not be made: ${err?.message ?? err}`);
    } finally {
      setPdfBusy(false);
    }
  };

  // The same PDF as an image (operator, 2 Nov), on the reports named for it.
  const [jpegBusy, setJpegBusy] = useState(false);
  const downloadJpeg = async (turned) => {
    if (!done || pdfBusy || jpegBusy) return;
    setJpegBusy(true);
    setPdfError(null);
    try {
      if (editor.edited) {
        const made = await editor.make(turned);
        await savePdfAsJpeg(made.blob, made.filename);
        return;
      }
      const { html, landscape, filename } = reportHtml(def, done, {
        companyName: sitePick.fleetWords(activeCompany?.name ?? orgCode ?? 'Fleet'),
        orgCode, groupWords, periodWords, nightWords, logos: letterheadLogos(), landscape: turned,
      });
      await saveLetterheadJpeg(html, { filename, landscape });
    } catch (err) {
      setPdfError(`The JPEG could not be made: ${err?.message ?? err}`);
    } finally {
      setJpegBusy(false);
    }
  };

  // The PDF on screen before it is saved (operator, 2 Nov), as Movements has it.
  const preview = usePdfPreview(async (turned) => {
    if (editor.edited) return editor.make(turned);
    const { html, landscape, filename } = reportHtml(def, done, {
      companyName: sitePick.fleetWords(activeCompany?.name ?? orgCode ?? 'Fleet'),
      orgCode, groupWords, periodWords, nightWords, logos: letterheadLogos(), landscape: Boolean(turned),
    });
    return saveLetterheadPdf(html, { filename, landscape, keep: true });
  });

  const downloadCsv = () => {
    if (!done) return;
    // One unit's overspeeds: each event, a row each
    const t = done.ctx.events?.length ? overspeedEventTable(done.ctx.events) : csvTable(def, done.secs, done.ctx);
    // Driver conduct's Follow-up is the onsite team's to fill in, in the Excel file (operator, 24 Nov 2026)
    const inputs = key === 'behaviour' ? { 'Follow-up': FOLLOW_UP_INPUT } : undefined;
    // The period, and for Driver conduct the stretch its dashcam alarms cover, among the details at the top (operator, 24 Nov 2026)
    const meta = [['Period', periodWords], ...(key === 'behaviour' ? [['Dashcam alarms', dashcamWindowWords(done.ctx)]] : [])];
    downloadTableCsv({ head: t.head, body: t.body ?? t.rows, filenameSlug: slug, inputs, meta });
  };

  return (
    <div className="sp4-root rpt-root" aria-label={(SERVER_TABS[key] ?? REPORTS[key]).label}>
      {/* No tab strip (operator, 2026-11-02): the sidebar's Reports tree picks the report. */}
      {/* Phones have no sidebar, so the tree was out of reach and the page was
          stuck on its first report: there the report is picked here, from the
          same list (the phone's own picker). Hidden from 768px. */}
      {(picker || !only) && tabs.length > 1 && (
        <ReportPicker
          value={key}
          options={REPORT_NODES.filter((n) => tabs.includes(n.key))}
          onChange={chooseReport}
          tab={picker && can(DAILY_OUTPUT) ? { ...OUTPUT_TAB, on: false } : null}
        />
      )}
      {key === MONTHLY ? <MonthlyReport key={orgId ?? 'none'} orgId={orgId} orgCode={orgCode} companyName={activeCompany?.name} vehicles={vehicles} can={can} variant="v2" />
        : key === OPSPERF ? <OpsPerformanceReport key={orgId ?? 'none'} orgId={orgId} orgCode={orgCode} companyName={activeCompany?.name} vehicles={vehicles} />
        : key === SHIFT ? <ShiftReport key={orgId ?? 'none'} orgId={orgId} vehicles={vehicles} groups={groups} /> : key === MOVEMENTS ? <MovementsPage key={orgId ?? 'none'} orgId={orgId} vehicles={vehicles} orgCode={orgCode} companyName={activeCompany?.name} tankers={hasTankersTab(can, orgCode)} deliveries={hasDeliveriesTab(can, orgCode)} geofences={hasGeofencesTab(can, orgCode)} tatFuel={hasTatFuelTab(can, orgCode)} recovery={hasRecoveryTab(can, orgCode)} tripBreakdown={hasTripBreakdownTab(can)} speed={hasSpeedTab(can, orgCode)} probes={hasProbeTab(can, orgCode)} dormant={hasDormantTab(can, orgCode)} alarmDist={hasAlarmDistTab(can)} unauthorizedPassengers={hasUnauthorizedPassengersTab(can)} fuelConsumption={hasFuelConsumptionTab(can, orgCode)} fuelFilled={hasFuelFilledTab(can)} fuellingPlan={hasFuellingPlanTab(can, orgCode)} machinery={hasMachineryTab(can, orgCode)} shiftHours={hasShiftHoursTab(can, orgCode)} dashcamHealth={hasDashcamHealthTab(can)} fleetRegister={hasFleetRegisterTab(can)} whoAmI={by} />
        : (<>

      {conduct ? (
        // The Alerts page's stats cards, read for Driver conduct (operator, 25 Nov 2026)
        <div className="rpt-conduct-stats dr-tones">
          <ConductStrip rows={done?.rows} ctx={done?.ctx} status={run.status}
                        scope={done?.ctx.find ? `matching “${done.ctx.find}”` : 'all vehicles'} />
        </div>
      ) : (
        // Driver conduct's cards for the table reports (operator, 10 Dec 2026): the report's own strip, or its figures as one
        <ReportStrip label={`${def.label}: the figures`} status={run.status}
                     cells={done ? (def.strip ? def.strip(done.rows, done.ctx) : kpiCells(kpis)) : null}
                     empty={def.strip ? def.strip([], ctx).map((c) => c.title) : kpis.slice(0, 1).map((k) => k.label)} />
      )}

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        {/* One field for the period: days on the calendar, hours under it, as Movements has it */}
        <DateRangePicker
          from={shownDays.fromDay} to={shownDays.toDay} today={today}
          maxDays={def.reachDays ?? def.maxDays} spans={def.spans ?? [def.reachDays ?? def.maxDays]}
          minDay={def.reachDays ? addDays(today, -(def.reachDays - 1)) : null}
          label="Period" on
          // Shift hours: the day alone; the shifts on its plans set the hours
          text={key === 'shiftHours' ? pickedText(days.fromDay, days.toDay, today) : isNight
            ? `${pickedText(days.fromDay, days.toDay, today)} · nights ${hoursText(night.start, night.end || 24)}`
            : days.custom ? customText(span)
            : `${pickedText(days.fromDay, days.toDay, today)} · ${span.to >= Date.now() - 60_000 && days.toDay === today ? `${hh(days.start)}/now` : hoursText(days.start, days.end)}`}
          onChange={(f, t) => setPicking({ ...shownDays, fromDay: f, toDay: t, custom: undefined })}
        >
          {({ close }) => (
            <>
              {key === 'shiftHours' ? null : key === 'machinery' ? (
                // Machinery takes the Shift's pickers (operator, 16 Nov 2026: "custom hours"): Day,
                // Night or Whole day, start and end to the minute on each day, or one custom range
                <>
                  <ShiftTime title="Hours each day" start={shownDays.start} end={shownDays.end} custom={Boolean(shownDays.custom)}
                             onChange={(a, b) => setPicking({ ...shownDays, start: a, end: b, custom: undefined })} />
                  <CustomRange period={shiftPeriod(shownDays)} on={Boolean(shownDays.custom)}
                               onChange={(a, b) => setPicking({ ...shownDays, fromDay: fleetDay(a), toDay: fleetDay(Math.max(a, (b ?? Date.now()) - 1)), custom: { from: a, to: b } })} />
                </>
              ) : isNight ? (
                // Night driving takes the Shift's picker: presets, and the night to the minute (operator, 2 Nov 2026)
                <ShiftTime title="Night hours" presets={NIGHT_PRESETS} start={shownDays.start} end={shownDays.end}
                           onChange={(a, b) => setPicking({ ...shownDays, start: a, end: b })} />
              ) : (
                <HourWindow start={shownDays.start} end={shownDays.end} label="Hours each day"
                            onChange={(a, b) => setPicking({ ...shownDays, start: a, end: b })} />
              )}
              <div className="mvr-hours__foot">
                {pickingProblem && <span className="rpt-problem" role="status">{pickingProblem}</span>}
                {/* A run in progress is stopped for the new period (review of #157, 25 Nov 2026) */}
                <button type="button" className="sp4-submit-btn frp-run"
                        disabled={Boolean(pickingProblem)}
                        onClick={() => { close(); applyDays(shownDays); }}>
                  Run report
                </button>
              </div>
            </>
          )}
        </DateRangePicker>

        {groups && (
          <ChoicePicker icon="ti-users-group" label="Group" value={group}
                        options={[{ value: null, label: 'All groups', note: groups.reduce((n, g) => n + g.units.length, 0) },
                          ...groups.map((g) => ({ value: g.name, label: g.name, note: g.units.length }))]}
                        onChange={(v) => { setGroup(v); setUnit(null); reset(); }} />
        )}

        {sitePick.picker && (
          <CheckPicker {...sitePick.picker} onChange={(v) => { sitePick.setSite(v); setUnit(null); reset(); }} />
        )}
        {sitePick.typePicker && (
          <CheckPicker {...sitePick.typePicker} onChange={(v) => { sitePick.setTypes(v); setUnit(null); reset(); }} />
        )}

        {byUnit && (
          <ChoicePicker icon="ti-truck" label="Unit" value={unit} search
                        options={[{ value: null, label: 'All units', note: unitChoices.length }, ...unitChoices]}
                        onChange={(v) => { setUnit(v); reset(); }} />
        )}

        {key === 'utilisation' && !rated && (
          <ChoicePicker icon="ti-gas-station" label="Consumption" value={rate}
                        options={Object.entries(RATES).map(([k, r]) => ({ value: k, label: r.label, note: r.unit }))}
                        onChange={(v) => { setRate(v); reset(); }} />
        )}

        {key === 'machinery' && (
          <ChoicePicker icon="ti-clock-hour-4" label="Rows" value={per}
                        options={[{ value: 'hour', label: 'By hour' }, { value: 'day', label: 'By day' }]}
                        onChange={(v) => { setPer(v); reset(); }} />
        )}

        {key === 'behaviour' && (
          // The Drivers roster's search field: narrows the table, the stats and the exports
          <div className="rpt-find" role="search">
            <svg className="rpt-find__icon" width="13" height="13" viewBox="0 0 24 24"
                 fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input className="rpt-find__input" type="search" value={find} onChange={(e) => setFind(e.target.value)}
                   placeholder="Search vehicle or driver" aria-label="Search vehicle or driver" />
          </div>
        )}
        {key === 'behaviour' && (
          <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setDialog({})}>Log incident</button>
        )}
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={() => editor.guard('Make the report again', () => execute())}
                disabled={Boolean(problem) || run.status === 'loading'} title={problem ?? 'Make the report'}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      <div className={`sp4-body rpt-body${conduct ? ' rpt-body--conduct' : ''}`}>
        {conduct && (
          // One period and one search above these, so every tab answers to the same window
          <div className="sp4-filter-group rpt-tabs" role="tablist" aria-label="Driver conduct">
            {CONDUCT_TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={conductTab === t.key}
                      className={`sp4-filter-chip${conductTab === t.key ? ' sp4-filter-chip--on' : ''}`}
                      onClick={() => setConductTab(t.key)}>
                {t.label}
                {conductCounts[t.key] != null && <span className="rpt-tabs__n">{conductCounts[t.key].toLocaleString('en-GB')}</span>}
              </button>
            ))}
            {showAllCases && (
              <button type="button" className="sp4-ghost-btn rpt-tabs__back" onClick={() => setShowAllCases(false)}>
                Back to this period
              </button>
            )}
          </div>
        )}
        {onReport && run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name={def.key} />} title={def.title}>
            Choose the period{groups ? ' and group' : ''}, then press Run report.
          </EmptyNote>
        )}
        {onReport && run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report"
                     progress={progressOf(run)} action={{ label: 'Cancel', onClick: cancel }}>
            {run.lines
              ? Object.entries(run.lines).map(([name, l], i) => <Fragment key={name}>{i > 0 && <br />}{stepWords(l)}</Fragment>)
              : stepWords(run)}
          </EmptyNote>
        )}
        {onReport && run.status === 'cancelled' && (
          <EmptyNote icon="ti-player-stop" title="Report Cancelled"
                     action={{ label: 'Run report', onClick: () => execute() }}>
            Nothing more is being read. Run the report again when you are ready.
          </EmptyNote>
        )}
        {onReport && run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made"
                     action={{ label: 'Try again', onClick: () => execute() }}>
            {run.message}
          </EmptyNote>
        )}

        {onReport && done && (
          <>
            <TableToolbar
              summary={<>
                {def.countWords ? <strong>{def.countWords(done.rows)}</strong> : (
                  <><strong>{done.rows.length.toLocaleString('en-GB')}</strong> vehicle{done.rows.length === 1 ? '' : 's'}</>
                )}
                {key === 'behaviour' && done.ctx.find ? ` of ${done.allRows.toLocaleString('en-GB')}`
                  : key === 'utilisation' || key === 'night' ? ` of ${done.units.toLocaleString('en-GB')}` : key === 'machinery' ? ` ran, of ${done.units.toLocaleString('en-GB')}` : ''}
                <span className="rpt-sub"> · {periodWords} · {groupWords}{done.ctx.unit ? ` · ${done.ctx.unit}` : ''}{nightWords ? ` · ${nightWords}` : ''}</span>
                {done.failed > 0 && <span className="rpt-warn"> · {done.failed} could not be read</span>}
                {Number.isFinite(done.ctx.heldAt) && <span className="rpt-sub"> · as of {new Date(done.ctx.heldAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}; Run report for the latest</span>}
                {key === 'behaviour' && done.ctx.cornerFailed && <span className="rpt-warn"> · harsh cornering could not be read</span>}
                {key === 'behaviour' && done.ctx.cornerSkipped && <span className="rpt-warn"> · {CORNER_SKIPPED_WORDS}</span>}
                {key === 'behaviour' && dashcamReachWords(done.ctx) && <span className="rpt-warn"> · {dashcamReachWords(done.ctx)}</span>}
                {key === 'behaviour' && done.ctx.dashcamDaysFailed > 0 && <span className="rpt-warn"> · the dashcam alarms of {done.ctx.dashcamDaysFailed} day{done.ctx.dashcamDaysFailed === 1 ? '' : 's'} could not all be read</span>}
                {key === 'behaviour' && done.ctx.dashcamUntyped > 0 && <span className="rpt-warn"> · {done.ctx.dashcamUntyped.toLocaleString('en-GB')} dashcam alarms had no type from the dashcam system and are not counted</span>}
                {key === 'behaviour' && done.ctx.runsFailed && <span className="rpt-warn"> · the dispatch runs could not be read; drivers are named only for the run out now</span>}
                {key === 'behaviour' && done.ctx.dashcamFailed && <span className="rpt-warn"> · the dashcam alarms could not be read; seatbelt and phone are not counted</span>}
                {key === 'behaviour' && !done.ctx.dashcams && !done.ctx.dashcamFailed && <span className="rpt-sub"> · no dashcams in this fleet</span>}
              </>}
              onCsv={done.rows.length ? downloadCsv : undefined}
              onPdf={pdfBusy || jpegBusy ? undefined : downloadPdf} pdfWays
              actions={<>
                {editor.button}
                {pdfBusy ? <span className="rpt-sub">Making the PDF…</span>
                  : jpegBusy ? <span className="rpt-sub">Making the JPEG…</span>
                  : pdfError ? <span className="rpt-warn">{pdfError}</span> : null}
                <JpegButton onSave={downloadJpeg} disabled={pdfBusy || jpegBusy} />
                <PreviewButton onPreview={preview.open} disabled={pdfBusy} />
              </>}
            />
            {editor.overlay}
            {preview.state && (
              <PdfPreview state={preview.state} title={`${def.label} report`} edited={editor.edited ? 1 : 0}
                          caption={`${periodWords} · ${groupWords}${done.ctx.unit ? ` · ${done.ctx.unit}` : ''}`} onRetry={preview.retry} onClose={preview.close} />
            )}
            {!done.rows.length && done.ctx.find && done.allRows ? (
              <EmptyNote icon="ti-search" title="No Match"
                         action={{ label: 'Clear search', onClick: () => setFind('') }}>
                No vehicle or driver in this report matches “{done.ctx.find}”.
              </EmptyNote>
            ) : !done.rows.length ? (
              <EmptyNote icon="ti-circle-check" title="Nothing to Report">{def.empty}</EmptyNote>
            ) : (
              <div className={`sp4-table-scroll sp4-keep-table rpt-scroll${key === 'overspeed' ? ' rpt-scroll--overspeed' : ''}`}>
                {/* Driver conduct's table sits in the Drivers roster's box (DriverConduct.css) */}
                <div className={conduct ? 'conduct-grid' : undefined}>
                <table className={`sp4-table rpt-table${def.wide ? ' rpt-table--grid' : ''}`}>
                  <thead>
                    <tr>
                      {shown.map((i) => (
                        <th key={columns[i]} className={isFigure(def, columns, i) ? 'rpt-num' : undefined} scope="col">{columns[i]}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <ReportRows secs={done.secs} def={def} ctx={done.ctx} columns={columns} shown={shown} reportKey={key}
                                conduct={conduct} upTo={drawnUpTo} onCase={onCase} onShare={onShare} />
                  </tbody>
                </table>
                </div>
                {def.legend && <ReportLegend legend={def.legend} />}
                {key === 'machinery' && (
                  <div className="rpt-missing">
                    <p>
                      Burn rate is the machine’s rated L/h from the register. A row is <span className="rpt-tone rpt-tone--good">green</span> when
                      its actual is at or below it and <span className="rpt-tone rpt-tone--bad">red</span> when above it.
                      Engine hours are from the hour meter; * marks a day read from the ignition signal instead.
                    </p>
                    {done.ctx.idle?.length > 0 && <p>Did not run in the period: {done.ctx.idle.join(', ')}.</p>}
                  </div>
                )}
                {conduct && done.rows.some(noDispatchDriver) && (
                  <p className="rpt-key"><span className="rpt-key__swatch" aria-hidden="true" />{noDispatchKey(done.ctx)}</p>
                )}
                {done.ctx.events?.length > 0 && <OverspeedEvents events={done.ctx.events} unit={done.ctx.unit} />}
                {done.missing.length > 0 && (
                  <details className="rpt-missing">
                    <summary>{done.missing.length} unit{done.missing.length === 1 ? '' : 's'} on the list {done.missing.length === 1 ? 'is' : 'are'} not tracked on the platform</summary>
                    <p>{done.missing.map((m) => `${m.plate} (${m.group})`).join(', ')}</p>
                  </details>
                )}
              </div>
            )}
          </>
        )}

        {/* Each list on its own tab, holding what the period holds. Export and Import are
            given every case and every entry, so the whole record still goes in and out. */}
        {conduct && SHOW_FOLLOW_UP && (conductTab === 'pending' || conductTab === 'done') && (
          <FollowUpPanel cases={tabCases.inside} allCases={cases} orgCode={orgCode} now={now} saveFailed={storeError}
                         view={conductTab} title={conductTab === 'pending' ? 'Pending' : 'Action taken'}
                         outside={tabCases.outside} onWiden={() => setShowAllCases(true)}
                         onOpen={openCase} onShare={onShare} onReplace={importCaseList} find={find} typeOf={caseType} />
        )}
        {conduct && conductTab === 'logged' && (
          <LoggedIncidents entries={tabEntries.inside} allEntries={entries} orgCode={orgCode} saveFailed={storeError}
                           outside={tabEntries.outside} onWiden={() => setShowAllCases(true)}
                           onLog={() => setDialog({})} onEdit={(entry) => setDialog({ entry })}
                           onDelete={dropEntry} onReplace={importEntries} find={find} />
        )}
      </div>

      </>)}

      {actingCase && (
        <ActionDialog key={actingCase.id} kase={actingCase} people={people} onClose={() => setActing(null)}
                      onSave={(a) => { saveAction(actingCase.id, a); setActing(null); }} />
      )}
      {sharingCase && (
        <ShareDialog key={sharingCase.id} kase={sharingCase} vehicle={sharingVehicle} lastAt={sharing.lastAt}
                     onShared={markShared} onClose={() => setSharing(null)} />
      )}
      {dialog && (
        <IncidentDialog vehicles={vehicles} entry={dialog.entry} by={by}
                        onClose={() => setDialog(null)}
                        onSave={(list) => { list.forEach(saveEntry); setDialog(null); }} />
      )}
    </div>
  );
}
