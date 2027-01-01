/*
 * Operations performance (Reports › Operations performance, Mufindi): the month's fuel against the
 * requests and the register's standard, the fuel points and their checks, the machines against the
 * approved work plans, supervision, and driver and operator conduct. Built outside the app first,
 * from the November 2026 pull, and approved (operator, 2 Dec 2026: "we can proceed to build").
 * lib/opsReport holds its rules and lib/opsReportDoc its pages, shown here in a frame and drawn to
 * the PDF from the same HTML, so the two cannot differ.
 *
 * Six reads, each with its progress: every unit's days, alongside FactorySuite's month (fleet-server
 * planner/factory-ops) and the work plans with the hours each planned shift ran; then Fuel ›
 * Performance review over the month's pump days, overspeeds and driver conduct. A read that fails
 * stops the report, since a figure with part of its source missing would be printed as if whole;
 * a read that comes back short (a tracker or a day that could not be read) is said above the pages.
 *
 * Never run on opening: only on Run report.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import ChoicePicker from './ChoicePicker';
import EmptyNote from '../shared/EmptyNote';
import TableToolbar from '../body/TableToolbar';
import ReportIcon from '../shared/ReportIcon';
import SaveToReportsConfirm from './SaveToReportsConfirm';
import { loadUsage, loadActiveTrackers, loadOverspeeds, loadConductPeriod } from '../../api/fleetReports';
import { getFactoryFuel, getKeptShifts } from '../../api/factoryFuel';
import { getFactoryOps } from '../../api/factoryOps';
import { getOutputLog } from '../../api/outputLog';
import { getPerformanceReview } from '../../api/fuelReview';
import { loadTankState } from '../../hooks/useFuelDay';
import { loadTickets } from '../../api/weighbridgeTonnage';
import { letterheadLogos, saveLetterheadPdf } from '../../api/letterheadPdf';
import { listReportFiles, fileReport, reportFileLink } from '../../api/reportFiles';
import { dropWork, readWork, saveWork } from '../../api/workState';
import { behaviourRows, fleetDay, daysCovering } from '../../lib/fleetReports';
import { monthPeriod, monthUnits, lastCompleteMonth, previousMonth } from '../../lib/monthlyReport';
import { buildOpsReport, monthDays, pumpDays } from '../../lib/opsReport';
import { opsReportHtml } from '../../lib/opsReportDoc';
import { taskClear, taskEnd, taskUpdate } from '../../lib/backgroundTasks';
import './MonthlyReport.css';
import './OpsPerformanceReport.css';
import ReportStrip from './ReportStrip';
import OutputLogUpload from './OutputLogUpload';

/** The report's kind for saved reports (fleet-server report-files: kept under reports/operations/). */
const KIND = 'opsperf';
/** The kept report's version: 14 from 1 Jan 2027 (planned and actual output, from the output log). 13 from 31 Dec 2026 (Fuel by machine carries each tank's opening and closing balance and the fuel issued). 10 from 18 Dec 2026 (Section 1's fuel table is one row per hour-rated planned machine:
 *  shifts, hours worked of planned, issued split into work and idle, L/h against its rate). 9 from 5 Dec 2026 (fuel and location totals include all monthly fills; Control Room work
 *  plans remain excluded). 8 from 4 Dec 2026 (Section 1's department chart gives the probes' actual burn in place of
 *  the expected burn, eyes-closing alarms are no longer breaches, and the machines judged on their refills are counted),
 *  so one kept before is made again. 7: the summary counts the fuelled machines that can and cannot be judged, and
 *  gives the top machine's every fill. 6: a plan never decided before its day
 *  counts as sent; the late days whose first plan was on time; what supervisors' sightings show; the units with no
 *  department. 5: a shift also ran when its machine moved 1 km, planned output judged line by line, what the register
 *  and pumps record of each never-started machine. 4: a full tank of unknown size counts as requested at what it drew;
 *  3 put full tanks of known size back in requested. */
const KEPT_V = 14;
/** The months offered: this one (to date) and the eleven before it. */
const MONTHS_BACK = 12;

/** The run's steps, in order; each says what it reads. */
const STEPS = [
  { key: 'usage', words: 'Reading each unit’s days' },
  { key: 'ops', words: 'Reading FactorySuite’s pump vouchers, plans and field records' },
  { key: 'plans', words: 'Reading work plans and the hours each shift ran' },
  { key: 'review', words: 'Reading fuel performance review' },
  { key: 'overspeed', words: 'Reading overspeeds, unit' },
  { key: 'conduct', words: 'Reading driver conduct, day' },
  { key: 'weighbridge', words: 'Reading weighbridge tickets, day' },
];

/** "Reading overspeeds, unit" → "Overspeeds": a step as the run sheet names it. */
const stepName = (words) => {
  const w = words.replace(/^Reading /, '').replace(/, (unit|day)$/, '');
  return w.charAt(0).toUpperCase() + w.slice(1);
};
const n0 = (n) => n.toLocaleString('en-GB');
const STATE_WORDS = { waiting: 'Waiting', reading: 'Reading', read: 'Read', skipped: 'Not available' };
const s_ = (n) => (n === 1 ? '' : 's');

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
 * Kasulu's estate drawing (public/estate-plan.geojson, as the Live Map reads it), for the cover map's
 * areas: read once, and read again next time if it could not be. Null when it cannot be read: the
 * map then places what the geofences and the drawing's labels can.
 */
let drawingRead = null;
function estateDrawing() {
  drawingRead ??= fetch('/estate-plan.geojson')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .catch(() => { drawingRead = null; return null; });
  return drawingRead;
}

export default function OpsPerformanceReport({ orgId, orgCode, companyName, vehicles }) {
  const [now] = useState(() => Date.now());
  const options = useMemo(() => monthOptions(now), [now]);
  const [month, setMonth] = useState(() => lastCompleteMonth(now));
  const [run, setRunState] = useState({ status: 'idle' });
  const kasulu = String(orgCode ?? '').toUpperCase() === 'KASULU';
  /** The run as last set, read where a render may not have caught up (the restore below). */
  const runNow = useRef(run);
  // The run told to the header as it changes (lib/backgroundTasks), from here rather than from an
  // effect: while another report shows, this one is frozen (lib/Freeze) and commits nothing
  const taskId = `report:${orgId}:${KIND}`;
  const tellRef = useRef(null);
  tellRef.current = (r) => {
    if (r.status === 'loading') {
      const parts = Object.values(r.prog ?? {});
      const share = parts.length ? parts.reduce((t, x) => t + (x.state === 'read' ? 1 : x.total > 0 ? Math.min(1, x.done / x.total) : 0), 0) / parts.length : 0;
      taskUpdate(taskId, { label: `Operations performance, ${monthPeriod(month, now).label}`, tab: 'reports', report: KIND, done: Math.round(share * 100), total: 100 });
    } else if (r.status === 'done') taskEnd(taskId, 'ready');
    else if (r.status === 'error') taskEnd(taskId, 'failed');
    else taskClear(taskId);
  };
  /** The run's state, told to the header too (a value, never an updater: those wait for a render). */
  const setRun = (next) => {
    setRunState(next);
    runNow.current = next;
    tellRef.current(next);
  };
  const ctl = useRef(null);
  const stop = () => { ctl.current?.abort(); ctl.current = null; };
  useEffect(() => stop, []);
  useEffect(() => () => taskClear(taskId), [taskId]);
  /** Stop: the reads are dropped and the steps go back to waiting. */
  const halt = () => { stop(); setRun({ status: 'idle' }); };

  // Saved reports: the PDF as shown, kept in S3 under ndoo/reports/operations/ (api/reportFiles),
  // listed for the month with who saved it, and downloaded again from the list. A saved report is
  // not changed. Hidden while the server does not list this report (an older server).
  const [filed, setFiled] = useState({ status: 'idle', items: [] });     // status: idle | ready | unavailable
  const loadFiled = () => {
    if (!orgId) return;
    listReportFiles({ orgId, kind: KIND, period: month })
      .then((items) => setFiled({ status: 'ready', items }))
      .catch(() => setFiled({ status: 'unavailable', items: [] }));
  };
  useEffect(loadFiled, [orgId, month]); // eslint-disable-line react-hooks/exhaustive-deps
  const [msg, setMsg] = useState(null);

  const execute = async () => {
    if (!orgId || !vehicles.length) return;
    stop();
    setMsg(null);
    setRestored(null);
    const ac = new AbortController();
    ctl.current = ac;
    const { signal } = ac;
    const live = () => ctl.current === ac;
    // One moment for the whole run: the month to date, its pump days and the report agree
    const at = Date.now();
    const { period, firstDay, lastDay } = monthDays(month, at);
    const { from, to } = period;
    const { units } = monthUnits(vehicles);
    const trackers = units.flatMap((u) => u.vehicles);
    const missed = [];

    let prog = Object.fromEntries(STEPS.map((st) => [st.key, { state: 'waiting', done: 0, total: 0 }]));
    setRun({ status: 'loading', prog });
    // Over once the report is made or has failed: a late tick must not put the steps back
    let over = false;
    const mark = (key, patch) => {
      if (!live() || over) return;
      prog = { ...prog, [key]: { ...prog[key], ...patch } };
      setRun({ status: 'loading', prog });
    };
    const progress = (key) => ({ done, total }) => mark(key, { state: 'reading', done, total });
    /** A step: read, or the report stops with the step's name and why. */
    const step = async (key, fn) => {
      mark(key, { state: 'reading' });
      try {
        const out = await fn();
        mark(key, { state: 'read' });
        return out;
      } catch (err) {
        if (signal.aborted) throw err;
        throw new Error(`${stepName(STEPS.find((s) => s.key === key).words)}: ${err?.message ?? err}`);
      }
    };

    try {
      // Each unit's days, FactorySuite's month and the plans' kept shifts, read alongside the rest
      const usageRead = step('usage', async () => {
        const active = await loadActiveTrackers({ orgId, from, to, signal });
        // Trackers that sent nothing all month are summed as empty without asking for their days
        const quiet = active ? new Set(trackers.map((v) => v.vehicleId).filter((id) => !active.has(id))) : null;
        const r = await loadUsage({ orgId, vehicles: trackers, from, to, signal, onProgress: progress('usage'), quiet, limit: 12 });
        if (r.failed) missed.push(`${r.failed} tracker${s_(r.failed)} could not be read for every day, so engine hours are short`);
        return r.usage;
      });
      // FactorySuite's three reads are OPTIONAL (operator, 2026-12-03: run this
      // report for every organisation, "for where we could not get the data we
      // can leave the page with the titles and leave them blank").
      //
      // Only Mufindi (KASULU) has a FactorySuite factory, which is where the
      // pump vouchers, the work plans and the kept shifts come from. Until now
      // their absence THREW and the whole run died — so the sections that need
      // nothing but trackers, which is most of the report, were unreachable for
      // everyone else. An organisation without a factory now simply has those
      // steps marked "Not available" and the sections they feed come out empty.
      //
      // Whether a factory exists is asked of the data, not hard-coded to an
      // organisation code: a second factory would start working on its own.
      const opsRead = step('ops', async () => {
        const ops = await getFactoryOps({ orgId, from: firstDay, to: lastDay, signal });
        if (!ops?.factory) {
          missed.push('This organisation has no FactorySuite factory, so the fuel-voucher, work-plan and supervisor sections are blank');
          return null;
        }
        for (const c of ops.capped ?? []) missed.push(`FactorySuite’s ${c}: more rows than one read takes, so those days may be short`);
        return ops;
      });
      // Plans and review both depend on there being a factory at all, so they
      // wait on that one answer rather than each asking again and failing.
      const plansRead = opsRead.then((ops) => {
        if (!ops) { mark('plans', { state: 'skipped' }); return { fuel: null, kept: null }; }
        return step('plans', async () => {
          const [fuel, kept] = await Promise.all([
            getFactoryFuel({ companyId: orgCode, from: firstDay, to: lastDay }),
            getKeptShifts({ companyId: orgCode, from: firstDay, to: lastDay }),
          ]);
          return { fuel, kept };
        });
      });
      // The review over the month's pump days, once FactorySuite says which they are
      const reviewRead = opsRead.then((ops) => {
        if (!ops) { mark('review', { state: 'skipped' }); return null; }
        return step('review', async () => {
          const days = pumpDays(ops, month, at);
          return days ? getPerformanceReview({ orgId, from: days.from, to: days.to }) : null;
        });
      });
      // The tanks at the month's two ends, for Fuel by machine: the day before it began, and its last day (now, while it
      // runs). Never stops the report: without them the two columns stay blank and the page says so
      const tanksRead = opsRead.then(async (ops) => {
        if (!ops) return null;
        const opening = await loadTankState(orgId, fleetDay(from - 1));
        const closing = await loadTankState(orgId, lastDay);
        return { opening: opening.byVehicle, closing: closing.byVehicle, running: !period.complete };
      }).catch(() => {
        if (!signal.aborted) missed.push('The tank levels could not be read, so the opening and closing balances are blank');
        return null;
      });
      // The actual output, from the daily output log. Never stops the report: without it the output pages are left out
      const outputRead = opsRead.then(async (ops) => (ops ? await getOutputLog({ orgId, from: firstDay, to: lastDay, signal }) : null)).catch(() => {
        if (!signal.aborted) missed.push('The output log could not be read, so planned and actual output is left out');
        return null;
      });
      const drawingWait = kasulu ? estateDrawing() : Promise.resolve(null);
      // A failure in these must not go unheard before it is awaited, nor wait for the steps below:
      // the first to fail stops the run there
      const alongside = [usageRead, opsRead, plansRead, reviewRead];
      for (const p of alongside) p.catch(() => {});
      const firstFailure = Promise.race(alongside.map((p) => p.then(() => new Promise(() => {}))));
      firstFailure.catch(() => {});
      const unlessFailed = (p) => Promise.race([p, firstFailure]);

      const overspeeds = await unlessFailed(step('overspeed', async () => {
        const r = await loadOverspeeds({ orgId, from, to, vehicleIds: trackers.map((v) => v.vehicleId), onProgress: progress('overspeed') });
        if (r.failed) missed.push(`${r.failed} unit${s_(r.failed)}’ overspeeds could not be read`);
        return r.byVehicle;
      }));
      const conduct = await unlessFailed(step('conduct', async () => {
        const { harsh, cam } = await loadConductPeriod({ orgId, from, to, signal, onHarsh: progress('conduct'), onDashcam: progress('conduct') });
        // No dashcam alarm read at all would print the high-severity breaches as none
        if (cam.cameras > 0 && cam.failed) throw new Error('none of the dashcams’ alarms could be read');
        if (harsh.failed) missed.push(`${harsh.failed} day${s_(harsh.failed)} of harsh driving could not be read`);
        if (cam.failedDays) missed.push(`${cam.failedDays} day${s_(cam.failedDays)} of dashcam alarms could not be read in full`);
        // Harsh cornering is not counted over more than a day (Driver conduct's own rule, #155)
        const rows = behaviourRows(units, harsh.events, cam.alarms, { from, to, dashcams: cam.cameras > 0, logged: [], runs: null });
        return { harsh, cam, rows };
      }));
      // The scales, where there are any. Unlike every other read this one NEVER stops the report:
      // most organisations have no weighbridge, and a user may lack weighbridge:read, and in both
      // cases the right answer is a report without a tonnage figure rather than no report at all
      // (operator, 3 Dec 2026). loadTickets throws on the first refusal, so a refusal lands here.
      const weighbridge = await step('weighbridge', async () => {
        try {
          return await loadTickets(orgId, daysCovering(from, to), progress('weighbridge'));
        } catch {
          return null;
        }
      }).catch(() => null);
      const [usage, ops, plans, review, drawing, tanks, outputLog] = await Promise.all([...alongside, drawingWait, tanksRead, outputRead]);
      if (!live()) return;
      // Shown as "Not available" rather than a tick: the step did run, it just
      // found no factory to read.
      if (!ops) mark('ops', { state: 'skipped' });
      // Same for the scales: no weighbridge, or no right to read one, is not a failure
      if (!weighbridge?.length) mark('weighbridge', { state: 'skipped' });

      const report = buildOpsReport({
        month, now: at, vehicles, units, usage, overspeeds, harsh: conduct.harsh, cam: conduct.cam, conduct: conduct.rows,
        fuel: plans.fuel, kept: plans.kept, review, ops, weighbridge, tanks, outputLog: outputLog?.entries ?? null, outputCleared: outputLog?.cleared ?? [],
      });
      over = true;
      setRun({ status: 'done', report, missed, made: Date.now(), drawing });
    } catch (err) {
      over = true;
      if (live()) {
        setRun({ status: 'error', message: err?.message ?? String(err) });
        // The reads still going are no use now
        ac.abort();
      }
    } finally {
      if (ctl.current === ac) ctl.current = null;
    }
  };

  // The pages: the frame shows them and the PDF is drawn from the same HTML. Portrait or landscape
  // (operator, 28 Dec 2026): the frame turns with the switch, so the PDF is what is shown.
  const done = run.status === 'done';
  const [landscape, setLandscape] = useState(false);
  const doc = useMemo(() => {
    if (!done) return null;
    try {
      return opsReportHtml(run.report, { companyName: companyName ?? orgCode ?? 'Fleet', orgCode, logos: letterheadLogos(), now: run.made, drawing: run.drawing ?? null, landscape });
    } catch (err) {
      return { error: err?.message ?? String(err) };
    }
  }, [done, run, companyName, orgCode, landscape]);

  // The PDF: the pages as shown, A4 portrait or landscape, on the letterhead path the other reports use (api/letterheadPdf)
  const [pdf, setPdf] = useState({ busy: false, words: '', error: null });
  useEffect(() => { setPdf({ busy: false, words: '', error: null }); }, [run]);
  const makePdf = (keep) => saveLetterheadPdf(doc.html, {
    filename: doc.filename, landscape, keep,
    onProgress: (words) => setPdf((p) => (p.busy ? { ...p, words } : p)),
  });
  const downloadPdf = async () => {
    if (!doc?.html || pdf.busy) return;
    setPdf({ busy: true, words: 'Making the PDF', error: null });
    try {
      await makePdf(false);
      setPdf({ busy: false, words: '', error: null });
    } catch (err) {
      setPdf({ busy: false, words: '', error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };
  // Save to reports: the same PDF, sent to the server and kept in S3. Asked once first, since a saved
  // report stays for everyone and is not changed afterwards.
  const [fileAsk, setFileAsk] = useState(false);
  const fileIt = async () => {
    setFileAsk(false);
    if (!doc?.html || pdf.busy) return;
    setMsg(null);
    setPdf({ busy: true, words: 'Making the PDF', error: null });
    try {
      const { blob, filename } = await makePdf(true);
      setPdf((p) => ({ ...p, words: 'Saving to reports' }));
      const saved = await fileReport({ orgId, kind: KIND, period: run.report.period.key, title: run.report.period.label, fileName: filename, blob });
      setPdf({ busy: false, words: '', error: null });
      setMsg(`Saved to reports at ${new Date(saved.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}: anyone here can download it from Saved reports`);
      loadFiled();
    } catch (err) {
      setPdf({ busy: false, words: '', error: `The report could not be saved to reports: ${err?.message ?? err}` });
    }
  };
  const getFiled = async (id) => {
    setMsg(null);
    try {
      const { url } = await reportFileLink({ orgId, id });
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setMsg(`The saved report could not be downloaded: ${err?.message ?? err}`);
    }
  };
  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  const filedWords = (f) => `${f.title || f.period} · ${f.savedBy}, ${new Date(f.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${mb(f.fileSize)}`;

  // The report as made is kept for this user (api/workState, in Redis), so a reload, a browser tab
  // put to sleep or another machine picks it up again; each month on its own
  const [restored, setRestored] = useState(null);   // { savedAt } once picked up again
  const workKey = (m) => `${KIND}:${m}:report`;
  useEffect(() => {
    if (run.status !== 'done' || run.restored || !orgId) return;
    saveWork(orgId, workKey(run.report.period.key), { v: KEPT_V, report: run.report, missed: run.missed, made: run.made });
  }, [run, orgId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nothing on the page for the month: what was kept comes back
  useEffect(() => {
    if (!orgId || run.status !== 'idle') return undefined;
    let live = true;
    (async () => {
      const kept = await readWork(orgId, workKey(month));
      const d = kept.data;
      if (!live || d?.v !== KEPT_V || !d.report || ctl.current) return;
      const drawing = kasulu ? await estateDrawing() : null;
      // Asked of the run as last set: a run started meanwhile wins
      if (!live || ctl.current || runNow.current.status !== 'idle') return;
      setRun({ status: 'done', report: d.report, missed: d.missed ?? [], made: d.made, drawing, restored: true });
      setRestored({ savedAt: kept.savedAt ?? null });
    })().catch(() => {});
    return () => { live = false; };
  }, [orgId, month]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Let go of what was kept for the month, and of the report on the page. */
  const clearKept = () => {
    dropWork(orgId, workKey(done ? run.report.period.key : month));
    setRestored(null);
    setRun({ status: 'idle', cleared: Date.now() });
  };

  const busy = run.status === 'loading';
  const progOf = (key) => (busy ? run.prog?.[key] ?? null : null);

  // What the month will read, before, during and after a run
  const scope = useMemo(() => {
    const p = monthPeriod(month, now);
    const trackers = monthUnits(vehicles).units.reduce((n, u) => n + u.vehicles.length, 0);
    const days = daysCovering(p.from, p.to).length;
    return { label: p.complete ? p.label : `${p.label} to date`, trackers, days, unitDays: trackers * days };
  }, [month, now, vehicles]);
  const stateOf = (i) => {
    if (done) return 'read';
    if (!busy) return 'waiting';
    return progOf(STEPS[i].key)?.state ?? 'waiting';
  };
  const readCount = done ? STEPS.length : busy ? STEPS.filter((_, i) => stateOf(i) === 'read').length : 0;
  const missedCount = done ? run.missed.length : null;

  // The figures strip, as the Monthly report has it: what the month covers, and how far the run has got
  // Driver conduct's cards (operator, 10 Dec 2026): what the month covers, and how far the run has read it
  const waiting = Math.max(0, STEPS.length - readCount - (missedCount ?? 0));
  const cells = [
    { kind: 'lead', title: 'Trackers', figure: n0(scope.trackers), caption: <>in the month,<br />{n0(scope.days)} days</>,
      facts: [
        { label: 'Days', value: n0(scope.days) },
        { label: 'Unit-days', value: n0(scope.unitDays) },
      ] },
    { kind: 'figure', title: 'Steps read', figure: `${readCount} of ${STEPS.length}`, caption: done ? 'the report is made' : busy ? 'reading now' : 'run the report to read them',
      tone: done ? 'ok' : undefined,
      facts: [
        { label: 'Read short', value: missedCount == null ? '-' : n0(missedCount), tone: missedCount ? 'crit' : undefined },
        { label: 'Waiting', value: n0(waiting) },
      ] },
  ];

  // The two months most runs want, one click each; the picker holds the year
  const lastKey = lastCompleteMonth(now);
  const quick = [options.find((o) => o.value === lastKey), options[0].value !== lastKey ? options[0] : null].filter(Boolean);
  const logDays = monthDays(month, now);
  const pick = (v) => { if (!busy) setMonth(v); };

  // While running: the steps being read, and how far the longest of them has got
  const readingNow = busy ? STEPS.filter((_, i) => stateOf(i) === 'reading') : [];
  const lead = readingNow.map((st) => progOf(st.key)).find((pr) => pr?.total > 0) ?? null;
  const summary = done ? (
    <><strong>Operations performance</strong><span className="rpt-sub"> for {run.report.period.complete ? run.report.period.label : `${run.report.period.label} to date`}, made at {new Date(run.made).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span></>
  ) : busy ? (
    <><strong>{readCount} of {STEPS.length} steps read</strong><span className="rpt-sub">{readingNow.length ? `: reading ${readingNow.map((st) => stepName(st.words).toLowerCase()).join(' and ')}` : ''}{lead ? `, ${n0(lead.done)} of ${n0(lead.total)}` : ''}</span></>
  ) : (
    <><strong>{STEPS.length} steps</strong><span className="rpt-sub"> for {scope.label}: FactorySuite’s month and each unit’s days are read alongside the others. Nothing is read until you run it; a month takes a minute or more.</span></>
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
        {filed.status === 'ready' && filed.items.length > 0 && (
          <ChoicePicker icon="ti-archive" label="Saved reports" value={null}
                        options={[{ value: null, label: `${filed.items.length} saved` }, ...filed.items.map((f) => ({ value: f.id, label: filedWords(f) }))]}
                        onChange={(id) => { if (id) getFiled(id); }} />
        )}
        <ChoicePicker icon="ti-calendar-month" label="Month" value={month}
                      options={options} onChange={(v) => pick(v ?? lastKey)} />
        {kasulu && orgId && (
          <OutputLogUpload key={month} orgId={orgId} from={logDays.firstDay} to={logDays.lastDay} monthLabel={monthPeriod(month, now).label}
                           held={done && run.report.period.key === month ? run.report.output?.held : null} />
        )}
        <button type="button" className="sp4-submit-btn frp-run rpt-run"
                onClick={busy ? halt : execute}
                disabled={!orgId || !vehicles.length}>
          {busy ? 'Stop' : done ? 'Run again' : 'Run report'}
        </button>
      </div>

      <div className="sp4-body rpt-body mr-body">
        {run.status === 'error' ? (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        ) : done && doc?.error ? (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Laid Out" action={{ label: 'Run again', onClick: execute }}>
            {doc.error}
          </EmptyNote>
        ) : (
          <>
            <TableToolbar
              summary={summary}
              actions={done ? (
                <>
                  {pdf.busy ? <span className="rpt-sub" role="status">{pdf.words}…</span>
                    : pdf.error ? <span className="rpt-warn" role="status">{pdf.error}</span> : null}
                  <div className="opr-orient" role="group" aria-label="Page orientation">
                    {[[false, 'Portrait'], [true, 'Landscape']].map(([on, label]) => (
                      <button key={label} type="button" className="opr-orient__btn" aria-pressed={landscape === on}
                              onClick={() => setLandscape(on)} disabled={pdf.busy}>{label}</button>
                    ))}
                  </div>
                  <button type="button" className="sp4-ghost-btn" onClick={downloadPdf} disabled={pdf.busy} title={`The report as a PDF, A4 ${landscape ? 'landscape' : 'portrait'}`}>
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
                alreadySaved={filed.status === 'ready' && run.report?.period?.key === month ? filed.items.length : 0}
                onCancel={() => setFileAsk(false)}
                onSave={fileIt}
              />
            )}
            <div className="mr-scroll">
              {msg && <p className="rpt-sub mr2-draftmsg" role="status">{msg}</p>}
              {restored && done && (
                <p className="rpt-sub mr2-draftmsg mr2-restored" role="status">
                  Picked up where you left off: the {run.report.period.label} report made {new Date(run.made).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.
                  {' '}<button type="button" className="sp4-ghost-btn mr2-restored__clear" onClick={clearKept}>Clear it</button>
                </p>
              )}
              {done && run.missed.length > 0 && (
                <div className="mr-missed" role="status">
                  <p className="mr-missed__title">Not all of the month could be read</p>
                  <ul>{run.missed.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}
              {done ? (
                <div className="mr-frame-wrap opr-frame-wrap" tabIndex={0} role="region" aria-label="Report pages">
                  <iframe className={`mr-frame opr-frame${landscape ? ' opr-frame--landscape' : ''}`} title={`Operations performance report, ${run.report.period.label}`} srcDoc={doc.html} />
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
                        <span className="rpt-group__name"><ReportIcon name={KIND} className="mr-mark" /> {scope.label}</span>
                        <span className="rpt-group__meta">{n0(scope.trackers)} trackers over {scope.days} days</span>
                      </th>
                    </tr>
                    {STEPS.map((st, i) => {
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
