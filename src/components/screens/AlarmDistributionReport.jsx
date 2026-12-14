/*
 * AI Alarm Distribution Report — per-vehicle breakdown of dashcam alarm types
 * over a range of up to 7 fleet days (the dashcams keep a week).
 *
 * Worked out on the server (fleet-server reports/range-reports,
 * GET …/reports/alarm-distribution) from the same VSS search as the Alarms
 * inbox. It says when the dashcam server gave only part of the alarms, so a
 * short count is never read as the whole.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadAlarmDistribution, makeReportDoc } from '../../api/reports';
import { weekOr } from '../../api/reportDays';
import { saveFile } from '../../api/tripReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import { alarmDistDoc, withoutOther } from '../../lib/reportDocs';
import { useReportEditor } from './ReportEditor';
import DateRangePicker from '../layout/DateRangePicker';
import EmptyNote from '../shared/EmptyNote';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import PdfPreview from '../shared/PdfPreview';
import TableToolbar from '../body/TableToolbar';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import { useSitePick } from '../../hooks/useSitePick';
import CheckPicker from './CheckPicker';
import { downloadTableCsv } from '../../utils/tableExport';
import { periodSpan } from '../../lib/tatFuelReport';
import UnitsPicker from './UnitsPicker';
import { ALL, groupsOf as unitGroupsOf, rowsOfGroup, withGroups } from '../../lib/reportUnits';
import ReportStrip, { topRows } from './ReportStrip';
import { lastSevenDays } from '../../lib/fleetReports';

/** The kinds the server counts, in its order. Its Other is left out (operator, 11 Nov 2026), lib/reportDocs withoutOther. */
const ALARM_COLS = [
  { key: 'fatigue', label: 'Fatigue Driving' },
  { key: 'phone', label: 'Phone Call' },
  { key: 'smoking', label: 'Smoking' },
  { key: 'covered', label: 'Camera Covered' },
  { key: 'distracted', label: 'Distracted Driving' },
  { key: 'seatbelt', label: 'No Seat Belt' },
];

const MAX_DAYS = 7; // VSS only keeps 7 days
/** One empty list, so the editor (which resets when its rows change) sees the same one each render. */
const NONE = [];

/** A fleet day, YYYY-MM-DD in Nairobi, whatever the browser's own zone. */
const fleetDay = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);

function periodLabel(from, to) {
  if (from === to) return from;
  return `${from} – ${to}`;
}

const periodWords = (from, to) => (from === to ? `on ${from}` : `from ${from} to ${to}`);
const fmt = (n) => n.toLocaleString('en-GB');

/** The figures over the table, as on the other Movements reports. */
const KPI_KINDS = ['fatigue', 'phone', 'distracted'];

/** Said under the table and on the PDF when the counts are short. */
export const PARTIAL_WORDS = 'The dashcam server returned only part of the alarms for this period, so the counts are lower than the true figures. Run the report again later.';

// ── CSV export ───────────────────────────────────────────────────────────────

function toCsv(rows, period) {
  const head = ['Device Name', 'Total', ...ALARM_COLS.map((c) => c.label)];
  const data = rows.map((r) => [r.plate, r.total, ...ALARM_COLS.map((c) => r[c.key])]);
  return { head, rows: data, filenameSlug: `alarm-distribution-${period.replace(/\s/g, '')}` };
}

// ── Component ────────────────────────────────────────────────────────────────

export default function AlarmDistributionReport({ orgId, vehicles, orgCode, companyName, active = true }) {
  const today = fleetDay(Date.now());
  // Today until another day is picked (operator, 13 Nov 2026)
  // The last 7 days, today included (operator, 10 Dec 2026: every report opens on them)
  const [days, setDays] = useState(() => lastSevenDays());
  const [run, setRun] = useState({ status: 'idle' });
  // Which units the report shows (operator, 14 Dec 2026).
  const [group, setGroup] = useState(ALL);
  const [file, setFile] = useState({ busy: false, error: null });
  const runId = useRef(0);

  // Naitiri's units alone, from the client's Excel lists, titled Naitiri (operator, 12 Nov 2026)
  const sitePick = useSitePick(orgCode);
  const fleet = sitePick.fleetWords(companyName ?? orgCode ?? '');

  const execute = async (over) => {
    if (!orgId) return;
    const id = ++runId.current;
    setRun({ status: 'loading' });
    try {
      // Opening: the last 7 days as held on the server (fleet-server report-days), else read now
      const [data] = await weekOr({ orgId, report: 'alarmDist', from: days.from, to: days.to, open: over?.open === true },
        () => loadAlarmDistribution({ orgId, from: days.from, to: days.to }));
      if (id !== runId.current) return;
      setRun({ status: 'done', rows: withGroups(withoutOther(data.rows), vehicles, orgCode), partial: Boolean(data.partial || data.stale), period: periodLabel(days.from, days.to), from: days.from, to: days.to });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  // A tab under Movements: it runs when first opened, not with the page.
  useEffect(() => { if (active && orgId && run.status === 'idle') execute({ open: true }); }, [active, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = run.status === 'done' ? run : null;
  const allRows = done?.rows ?? NONE;
  const unitGroups = useMemo(() => unitGroupsOf(done?.rows), [done]);
  const rows = useMemo(() => {
    const byUnit = rowsOfGroup(allRows, group);
    return sitePick.site ? byUnit.filter((r) => sitePick.keepRow(r.plate, r.name)) : byUnit;
  }, [allRows, sitePick, group]);

  const sheet = () => alarmDistDoc(rows, { from: done.from, to: done.to, fleet, orgCode, partial: done.partial });
  const editor = useReportEditor({ orgId, source: rows, build: sheet });

  const makePdf = (landscape = true) => (editor.edited ? editor.make(landscape) : makeReportDoc({ orgId, landscape, doc: sheet() }));
  const preview = usePdfPreview(makePdf);

  const save = async (as, landscape = true) => {
    if (!done || file.busy) return;
    setFile({ busy: as, error: null });
    try {
      const { blob, filename } = await makePdf(landscape);
      if (as === 'jpeg') await savePdfAsJpeg(blob, filename);
      else saveFile(blob, filename);
      setFile({ busy: false, error: null });
    } catch (err) {
      setFile({ busy: false, error: `The ${as === 'jpeg' ? 'JPEG' : 'PDF'} could not be made: ${err?.message ?? err}` });
    }
  };

  const saveCsv = () => {
    if (!done) return;
    const { head, rows: data, filenameSlug } = toCsv(rows, done.period);
    // The days the report covers, clock included; the file says when it was made on the right
    downloadTableCsv({ head, body: data, filenameSlug, meta: [['Period', periodSpan(done.from, done.to)]] });
  };

  const problem = !orgId ? 'Waiting for the organisation to load' : !days.from ? 'Pick a day' : null;
  const total = rows.reduce((n, r) => n + r.total, 0);
  const kindN = (k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
  const plural = (n, one) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;
  // Driver conduct's cards (operator, 10 Dec 2026): the alarms, each kind with the units behind it, the units with most
  const cells = done ? [
    { kind: 'lead', title: 'Alarms', figure: total, caption: <>in the period,<br />{plural(rows.length, 'unit')}</>,
      facts: KPI_KINDS.map((k) => ({ label: ALARM_COLS.find((c) => c.key === k).label.replace(/ \w/g, (w) => w.toLowerCase()), value: kindN(k) })),
      mix: { label: 'By kind', unit: ['alarm', 'alarms'], parts: [
        { label: 'Fatigue', n: kindN('fatigue'), tone: 'low' },
        { label: 'Phone', n: kindN('phone'), tone: 'fair' },
        { label: 'Distracted', n: kindN('distracted'), tone: 'done' },
        { label: 'Other kinds', n: total - kindN('fatigue') - kindN('phone') - kindN('distracted'), tone: 'new' },
      ] } },
    { kind: 'list', title: 'Kinds', figure: ALARM_COLS.filter((c) => kindN(c.key) > 0).length, caption: <>of {ALARM_COLS.length} kinds<br />raised</>,
      rows: ALARM_COLS.map((c) => {
        const who = rows.filter((r) => r[c.key] > 0).length;
        return { name: c.label.replace(/ \w/g, (w) => w.toLowerCase()), n: kindN(c.key), note: who ? plural(who, 'unit') : undefined, tone: 'crit' };
      }) },
    { kind: 'list', title: 'Most alarms', figure: rows.filter((r) => r.total > 0).length, caption: <>units with<br />alarms</>,
      rows: topRows(rows, { name: (r) => r.plate, n: (r) => r.total, tone: 'warn' }) },
  ] : null;

  return (
    <>
      <ReportStrip label="Dashcam alarms in the period" status={run.status} cells={cells} empty={['Alarms', 'Kinds', 'Most alarms']} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <DateRangePicker
          from={days.from} to={days.to} today={today}
          maxDays={MAX_DAYS} spans={[]} label="Days"
          onChange={(from, to) => setDays({ from, to: to ?? from })}
        />
        {sitePick.picker && <CheckPicker {...sitePick.picker} />}
        <UnitsPicker groups={unitGroups} value={group} onChange={setGroup} total={done?.rows?.length} guard={editor.guard} />
        {sitePick.typePicker && <CheckPicker {...sitePick.typePicker} />}
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={() => editor.guard('Make the report again', execute)}
                disabled={Boolean(problem) || run.status === 'loading'} title={problem ?? 'Make the report for these days'}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      {editor.overlay}

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon="ti-chart-bar" title="AI Alarm Distribution">
            Each unit&apos;s dashcam alarms over the days picked, by kind. The dashcams keep {MAX_DAYS} days.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">Reading the dashcam alarms…</EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}
        {done && rows.length === 0 && (
          <EmptyNote icon="ti-chart-bar" title="No Alarms">
            {done.partial ? PARTIAL_WORDS : `No dashcam alarms were recorded ${periodWords(done.from, done.to)}.`}
          </EmptyNote>
        )}
        {done && rows.length > 0 && (
          <>
            <TableToolbar
              summary={<>
                AI Alarm Distribution · <strong>{fmt(total)}</strong> alarm{total === 1 ? '' : 's'} by {fmt(rows.length)} unit{rows.length === 1 ? '' : 's'}
                <span className="rpt-sub"> · {fleet} · {done.period}</span>
                {done.partial && <span className="rpt-warn"> · counts are short</span>}
              </>}
              onCsv={saveCsv}
              onPdf={file.busy ? undefined : (landscape) => save('pdf', landscape)} pdfWays
              actions={<>
                {editor.button}
                {file.busy ? <span className="rpt-sub">{file.busy === 'jpeg' ? 'Making the JPEG…' : 'Making the PDF…'}</span>
                  : file.error ? <span className="rpt-warn">{file.error}</span> : null}
                <JpegButton onSave={(landscape) => save('jpeg', landscape)} disabled={Boolean(file.busy)} title="The PDF report as an image" />
                <PreviewButton onPreview={preview.open} disabled={Boolean(file.busy)} />
              </>}
            />
            {done.partial && <p className="rpt-missing rpt-warn" role="status">{PARTIAL_WORDS}</p>}
            {preview.state && <PdfPreview state={preview.state} title="AI Alarm Distribution report" edited={editor.edited ? 1 : 0} onRetry={preview.retry} onClose={preview.close} />}
            <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
              <table className="sp4-table rpt-table">
                <thead>
                  <tr>
                    <th scope="col">Device Name</th>
                    <th scope="col" className="rpt-num">Total</th>
                    {ALARM_COLS.map((c) => <th key={c.key} scope="col" className="rpt-num">{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.plate} className="sp4-tr">
                      <td className="rpt-unit">{r.plate}</td>
                      <td className="rpt-num rpt-strong">{fmt(r.total)}</td>
                      {ALARM_COLS.map((c) => <td key={c.key} className={`rpt-num${r[c.key] ? '' : ' rpt-nil'}`}>{r[c.key] || 0}</td>)}
                    </tr>
                  ))}
                  <tr className="sp4-tr rpt-total">
                    <td className="rpt-unit">Total</td>
                    <td className="rpt-num">{fmt(total)}</td>
                    {ALARM_COLS.map((c) => <td key={c.key} className="rpt-num">{fmt(rows.reduce((n, r) => n + r[c.key], 0))}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
