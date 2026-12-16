/*
 * Speed Report, a tab under Movements (operator, 4 Nov 2026; West Kenya's daily
 * sheet, Sukari, Kabras and Nzoia too): each unit that went over its limit on a day. A template
 * (lib/reportTemplates): each organisation makes its own, and West Kenya's may
 * be made together. The server does the working; lib/speedReport lays out the
 * rows; this is the page, and the PDF, JPEG and CSV.
 */

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useReportOrgs } from '../../hooks/useReportOrgs';
import { loadSpeedReport, makeReportPdf } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import { COLUMNS, FIGURES, PEAK_COLUMN, csvTable, dayWords, periodWords, mergeDays, mergeRows, peakUrl, rowCells, rowsOfGroup, sections, speedPdfBody, summary, yesterday } from '../../lib/speedReport';
import { daysBetween } from '../../lib/dayRange';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import PdfPreview from '../shared/PdfPreview';
import { downloadTableCsv } from '../../utils/tableExport';
import TableToolbar from '../body/TableToolbar';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import CheckPicker from './CheckPicker';
import { useReportEditor } from './ReportEditor';
import { speedDoc } from '../../lib/reportDocs';
import DateRangePicker from '../layout/DateRangePicker';
import ReportStrip, { topRows } from './ReportStrip';


const fmt = (n) => n.toLocaleString('en-GB');

/* A month, the longest range allowed (operator, 16 Dec 2026). It is a cap on
   patience as much as on days: every day is a full read of every unit that
   might have sped, so thirty-one of them is minutes, not seconds. */
const MAX_DAYS = 31;

export default function SpeedReport({ orgId, orgCode, companyName, active = true }) {
  const { picked, several, orgIdOf, nameOf, keepUnit, kindOf, pickedWords, picker, typePicker } = useReportOrgs('speedReport', { orgId, orgCode, companyName });
  // Today until another day is picked (operator, 13 Nov 2026), and since
  // 16 Dec 2026 a range of days as well: `to` is the last day, `day` the first.
  const [day, setDay] = useState(() => yesterday(Date.now() + 86_400_000));
  const [to, setTo] = useState(() => yesterday(Date.now() + 86_400_000));
  const [group, setGroup] = useState('all');
  const [run, setRun] = useState({ status: 'idle' });
  const [file, setFile] = useState({ busy: false, error: null });
  const runId = useRef(0);
  const today = yesterday(Date.now() + 86_400_000);
  /* Each day of the range is a report of its own: the server's Speed report is
     a day's work, cached per day, and reading a unit's whole day out of Wialon
     is the expensive part. A month is allowed and is slow, which is why the
     days are read one at a time with the count shown rather than fired off
     together — a fleet of 246 units asking Wialon for 31 days at once would be
     rude to the platform and impossible to follow. */
  const span = useMemo(() => daysBetween(day, to > day ? to : day, MAX_DAYS), [day, to]);
  const manyDays = span.length > 1;
  const problem = !orgId ? 'Waiting for the organisation to load' : !day ? 'Pick a day' : day > today ? 'That day has not happened yet' : null;

  const execute = async () => {
    if (problem) return;
    const id = ++runId.current;
    setRun({ status: 'loading', done: 0, of: span.length });
    try {
      const reports = [];
      const unread = [];
      for (const d of span) {
        for (const c of picked) {
          const oid = await orgIdOf(c);
          if (!oid) { if (!unread.includes(nameOf(c))) unread.push(nameOf(c)); continue; }
          const rep = await loadSpeedReport({ orgId: oid, day: d });
          // Naitiri: the Group is the unit's kind on the client's lists (Tractors, Light vehicles, …), not the platform's Other
          reports.push({ ...rep, rows: rep.rows.filter((r) => keepUnit(c, r.name)).map((r) => ({ ...r, group: kindOf(r.name) ?? r.group })) });
        }
        if (id !== runId.current) return;
        // The count moves as each day lands, so a month-long run can be watched.
        setRun((r) => (r.status === 'loading' ? { ...r, done: r.done + 1 } : r));
      }
      if (id !== runId.current) return;
      setGroup('all');
      /* One row per unit over the range, totalled (operator, 16 Dec 2026).
         mergeRows alone would list a unit once per day it sped on. */
      const lists = reports.map((r) => r.rows);
      setRun({
        status: 'done', day, to: span.at(-1), fleet: pickedWords, unread,
        rep: {
          day,
          to: span.at(-1),
          days: span.length,
          failed: reports.reduce((n, r) => n + r.failed, 0),
          fromTelemetry: reports.reduce((n, r) => n + r.fromTelemetry, 0),
          rows: span.length > 1 ? mergeRows([mergeDays(lists)]) : mergeRows(lists),
        },
      });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };
  // A tab under Movements: it runs when first opened, not with the page.
  useEffect(() => { if (active && orgId && run.status === 'idle') execute(); }, [active, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = run.status === 'done' ? run : null;
  const groups = useMemo(() => (done ? sections(done.rep.rows).map((s) => s.group) : []), [done]);
  const rows = useMemo(() => (done ? rowsOfGroup(done.rep.rows, group) : []), [done, group]);
  const s = useMemo(() => (done ? summary(rows) : null), [done, rows]);
  const fleet = done ? done.fleet : (companyName ?? orgCode ?? '');


  // Driver conduct's cards (operator, 10 Dec 2026): the day's overspeeding, the fastest units, the most occurrences
  const GROUP_TONES = ['done', 'fair', 'good', 'low', 'new'];
  const cells = s ? [
    { kind: 'lead', title: 'Overspeeding', figure: s.occurrences, caption: <>occurrences,<br />{fmt(s.units)} {s.units === 1 ? 'unit' : 'units'} over</>,
      facts: [
        { label: 'Highest, km/h', value: s.fastest ? Math.round(s.fastest) : '-', tone: s.fastest ? 'crit' : undefined },
        { label: 'Distance over, km', value: Math.round(s.overKm) },
        { label: 'Mileage, km', value: Math.round(s.km) },
      ],
      ...(groups.length > 1 ? { mix: { label: 'Units by group', parts: sections(rows).map((g, i) => ({ label: g.group, n: g.rows.length, tone: GROUP_TONES[i % GROUP_TONES.length] })) } } : {}) },
    { kind: 'list', title: 'Fastest', figure: s.fastest ? Math.round(s.fastest) : '-', caption: <>km/h,<br />the day’s highest</>,
      rows: topRows(rows, { name: (r) => r.name, n: (r) => r.maxKmh, show: (v) => `${Math.round(v)} km/h`, note: (r) => `limit ${Math.round(r.limitKmh)}`, tone: 'crit' }) },
    { kind: 'list', title: 'Most occurrences', figure: s.units, caption: <>units<br />over the limit</>,
      rows: topRows(rows, { name: (r) => r.name, n: (r) => r.occurrences, note: (r) => `${r.overKm.toFixed(1)} km over`, tone: 'warn' }) },
  ] : null;

  const editor = useReportEditor({ orgId, source: rows, build: () => speedDoc(rows, { day: done.rep.day, to: done.rep.to, fleet, group, orgCode }) });

  // The file the PDF, the JPEG and the Preview share, the way up asked
  const makePdf = (landscape) => (editor.edited ? editor.make(landscape)
    : makeReportPdf({ orgId, kind: 'speed', body: speedPdfBody(rows, { day: done.rep.day, to: done.rep.to, fleet, group }), landscape }));
  const preview = usePdfPreview(makePdf);
  const save = async (as, landscape = false) => {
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
  const saveCsv = () => done && downloadTableCsv({
    ...csvTable(rows),
    filenameSlug: `speed-report-${done.rep.day}${done.rep.to && done.rep.to !== done.rep.day ? `-to-${done.rep.to}` : ''}`,
  });

  return (
    <>
      <ReportStrip label={manyDays ? 'Overspeeding over the period' : 'Overspeeding on the day'} status={run.status} cells={cells} empty={['Overspeeding', 'Fastest', 'Most occurrences']} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        {/* One day or a range, up to a month (operator, 16 Dec 2026). The quick
            picks are the picker's own: Last 7 days, Last 30 days. */}
        <DateRangePicker
          from={day} to={to} today={today} maxDays={MAX_DAYS}
          label={manyDays ? 'Days' : 'Day'} on
          onChange={(f, t) => { setDay(f); setTo(t ?? f); }}
        />
        {groups.length > 1 && (
          <label className="rpt-sub tat-field">
            Units
            <select className="tat-input" value={group} onChange={(e) => { const v = e.target.value; editor.guard('Show other units', () => setGroup(v)); }}>
              <option value="all">All</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </label>
        )}
        {picker && <CheckPicker {...picker} />}
        {typePicker && <CheckPicker {...typePicker} />}
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={() => editor.guard('Make the report again', execute)}
                disabled={Boolean(problem) || run.status === 'loading'} title={problem ?? (manyDays ? `Make the report for these ${span.length} days` : 'Make the report for this day')}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      {editor.overlay}

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="speedReport" />} title="Speed Report">
            Each unit that went over its limit on a day.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">
            {several ? `${picked.length} organisations. ` : ''}
            {run.of > 1
              /* A month is minutes, so the reader is told where it has got to
                 rather than left watching a spinner. */
              ? `Day ${Math.min(run.done + 1, run.of)} of ${run.of}: reading each unit’s messages. A long range takes a few minutes…`
              : 'Reading each unit’s messages for the day; this can take up to a minute…'}
          </EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}
        {done && !rows.length && (
          <EmptyNote icon={<ReportIcon name="speedReport" />} title="No Overspeeding">
            No unit went over its limit {done.rep.to && done.rep.to !== done.rep.day
              ? `between ${periodWords(done.rep.day, done.rep.to)}` : `on ${dayWords(done.rep.day)}`}.
          </EmptyNote>
        )}
        {done && rows.length > 0 && (
          <>
            <TableToolbar
              summary={<>
                Speed Report · <strong>{fmt(s.units)}</strong> unit{s.units === 1 ? '' : 's'} over the limit, {fmt(s.occurrences)} occurrence{s.occurrences === 1 ? '' : 's'}
                <span className="rpt-sub"> · {fleet} · {periodWords(done.rep.day, done.rep.to ?? done.rep.day)}
                  {done.rep.days > 1 ? `, each unit totalled over ${done.rep.days} days` : ''}</span>
                {done.rep.failed > 0 && <span className="rpt-warn"> · {done.rep.failed} unit{done.rep.failed === 1 ? '' : 's'} could not be read</span>}
                {done.rep.fromTelemetry > 0 && <span className="rpt-warn"> · {done.rep.fromTelemetry} unit{done.rep.fromTelemetry === 1 ? '' : 's'} read from stored positions, not Wialon</span>}
                {done.unread.length > 0 && <span className="rpt-warn"> · {done.unread.join(', ')} could not be opened</span>}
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
            {preview.state && <PdfPreview state={preview.state} title="Speed report" edited={editor.edited ? 1 : 0} onRetry={preview.retry} onClose={preview.close} />}
            <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
              <table className="sp4-table rpt-table tat-table">
                <thead>
                  <tr>{COLUMNS.map((h, i) => <th key={h} scope="col" className={FIGURES.has(i) ? 'rpt-num' : undefined}>{h}</th>)}</tr>
                </thead>
                <tbody>
                  {sections(rows).map((sec) => (
                    <Fragment key={sec.group}>
                      <tr className="rpt-group">
                        <th colSpan={COLUMNS.length} scope="rowgroup">
                          <span className="rpt-group__name">{sec.group}</span>
                          <span className="rpt-group__meta">{sec.rows.length} unit{sec.rows.length === 1 ? '' : 's'}</span>
                        </th>
                      </tr>
                      {sec.rows.map((r) => (
                        <tr key={r.vehicleId} className="sp4-tr">
                          {rowCells(r).map((v, i) => (
                            <td key={i} className={i === 0 ? 'rpt-unit' : FIGURES.has(i) ? 'rpt-num' : undefined}>
                              {i === PEAK_COLUMN && peakUrl(r)
                                ? <a href={peakUrl(r)} target="_blank" rel="noreferrer" title="Where it happened, on Google Maps">{v}</a>
                                : v}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
