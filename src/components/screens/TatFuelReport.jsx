/*
 * TAT and Fuel Report (operator, 4 Nov 2026; West Kenya's daily sheet, Sukari
 * too): each trip finished on a day, with its fuel and distance, and why any
 * other unit has no trip. A template (lib/reportTemplates): each organisation
 * makes its own, and West Kenya's may be made together. The server does the
 * working; lib/tatFuelReport lays out the rows; this is the page, and the PDF,
 * JPEG and CSV.
 */

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useReportOrgs } from '../../hooks/useReportOrgs';
import { loadTatFuelReport, makeReportPdf } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import { COLUMNS, FIGURES, MAX_DAYS, csvTable, dayWords, daysFrom, mergeRows, periodSpan, periodWords, rowCells, rowsOfGroup, rowsOverDays, sections, summary, tatPdfBody, yesterday } from '../../lib/tatFuelReport';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import PdfPreview from '../shared/PdfPreview';
import { downloadTableCsv } from '../../utils/tableExport';
import TableToolbar from '../body/TableToolbar';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import CheckPicker from './CheckPicker';
import { useReportEditor } from './ReportEditor';
import { tatDoc } from '../../lib/reportDocs';
import DateRangePicker from '../layout/DateRangePicker';
import ReportStrip, { topRows, daySeries, trendWords } from './ReportStrip';
import { lastSevenDays } from '../../lib/fleetReports';


const fmt = (n) => n.toLocaleString('en-GB');

export default function TatFuelReport({ orgId, orgCode, companyName, active = true }) {
  const { picked, several, orgIdOf, nameOf, keepUnit, kindOf, pickedWords, picker, typePicker } = useReportOrgs('tatFuel', { orgId, orgCode, companyName });
  // Today until another day is picked (operator, 13 Nov 2026)
  // The last 7 days, today included (operator, 10 Dec 2026: every report opens on them)
  const [days, setDays] = useState(() => lastSevenDays());
  const [group, setGroup] = useState('all');
  const [run, setRun] = useState({ status: 'idle' });
  const [file, setFile] = useState({ busy: false, error: null });
  const runId = useRef(0);
  const today = yesterday(Date.now() + 86_400_000);
  const problem = !orgId ? 'Waiting for the organisation to load' : !days.from ? 'Pick a day' : days.to > today ? 'That day has not happened yet' : null;

  const execute = async () => {
    if (problem) return;
    const id = ++runId.current;
    const { from, to } = days;
    setRun({ status: 'loading', days: daysFrom(from, to).length });
    try {
      const reports = [];
      const unread = [];
      for (const c of picked) {
        const oid = await orgIdOf(c);
        if (!oid) { unread.push(nameOf(c)); continue; }
        // One at a time: a closed day is kept on the server, so only new days cost
        const sheets = [];
        for (const day of daysFrom(from, to)) sheets.push(await loadTatFuelReport({ orgId: oid, day }));
        reports.push({
          failed: sheets.reduce((n, r) => n + r.failed, 0),
          // Naitiri: each section is the unit's kind on the client's Excel files
          // A row's base is its site ("Naitiri"), with no plate: Naitiri's files are read off its plate (operator, 12 Nov 2026)
          rows: rowsOverDays(sheets.map((r) => r.rows)).filter((r) => keepUnit(c, r.base) || keepUnit(c, r.plate))
            .map((r) => ({ ...r, group: kindOf(r.plate) ?? r.group })),
        });
      }
      if (id !== runId.current) return;
      setGroup('all');
      setRun({
        status: 'done', fleet: pickedWords, unread,
        rep: { day: from, to, failed: reports.reduce((n, r) => n + r.failed, 0), rows: mergeRows(reports.map((r) => r.rows)) },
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


  const editor = useReportEditor({ orgId, source: rows, build: () => tatDoc(rows, { day: done.rep.day, to: done.rep.to, fleet, group, orgCode }) });

  // Made landscape (14 columns); Portrait on request (operator, 6 Nov 2026)
  // The file the PDF, the JPEG and the Preview share, the way up asked
  const makePdf = (landscape = true) => (editor.edited ? editor.make(landscape)
    : makeReportPdf({ orgId, kind: 'tat-fuel', landscape, body: tatPdfBody(rows, { day: done.rep.day, to: done.rep.to, fleet, group }) }));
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
  const saveCsv = () => done && downloadTableCsv({
    ...csvTable(rows),
    // The days the report covers, where the file used to say when it was made
    meta: [['Period', periodSpan(done.rep.day, done.rep.to)]],
    filenameSlug: `tat-fuel-${done.rep.day}${done.rep.to !== done.rep.day ? `-to-${done.rep.to}` : ''}`,
  });

  // Driver conduct's cards (operator, 10 Dec 2026): the trips and what the probes could say of them, trips a day, theft
  const tripDays = done ? daySeries(done.rep.day, done.rep.to ?? done.rep.day, ['trips']) : [];
  const tripDay = new Map(tripDays.map((d) => [d.day, d]));
  for (const r of rows) if (r.returnedAt != null && r.leftAt != null) { const d = tripDay.get(new Date(r.leftAt + 3 * 3_600_000).toISOString().slice(0, 10)); if (d) d.trips += 1; }
  const theftTrips = rows.filter((r) => (r.fuel?.theft ?? 0) > 0);
  const cells = s ? [
    { kind: 'lead', title: 'Trips', figure: s.trips, caption: <>in the period,<br />{fmt(s.units)} {s.units === 1 ? 'unit' : 'units'}</>,
      facts: [
        { label: 'Fuel used, L', value: Math.round(s.litres) },
        { label: 'Distance, km', value: Math.round(s.km) },
        { label: 'Rate, km/L', value: s.rate == null ? '-' : s.rate.toFixed(2) },
      ],
      mix: { label: 'The probe', unit: ['row', 'rows'], parts: [
        { label: 'Measured', n: s.measured, tone: 'good' },
        { label: 'Incomplete', n: s.incomplete, tone: 'fair' },
        { label: 'Not updating', n: s.notUpdating, tone: 'low' },
        { label: 'No trip', n: s.noTrip, tone: 'new' },
      ] } },
    { kind: 'trend', title: 'Trips a day', series: tripDays, valueKey: 'trips', value: fmt(s.trips), unit: s.trips === 1 ? 'trip' : 'trips',
      tone: 'tonnes', type: 'bar', sub: trendWords(tripDays, 'all units'), pointWords: (d) => `${d.day}: ${fmt(d.trips)} ${d.trips === 1 ? 'trip' : 'trips'}` },
    { kind: 'list', title: 'Theft suspected', figure: theftTrips.length, caption: <>trips,<br />{Math.round(s.theft).toLocaleString('en-GB')} L</>,
      clear: theftTrips.length ? undefined : 'Clear',
      rows: topRows(theftTrips, { name: (r) => r.plate, n: (r) => r.fuel.theft, show: (v) => `${Math.round(v)} L`, tone: 'crit' }) },
  ] : null;

  return (
    <>
      <ReportStrip label="Trips and fuel in the period" status={run.status} cells={cells} empty={['Trips', 'Trips a day', 'Theft suspected']} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <DateRangePicker from={days.from} to={days.to} today={today} maxDays={MAX_DAYS} spans={[]} label="Days" on onChange={(from, to) => setDays({ from, to: to ?? from })} />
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
                disabled={Boolean(problem) || run.status === 'loading'} title={problem ?? 'Make the report for these days'}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      {editor.overlay}

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="tatFuel" />} title="TAT and Fuel">
            Each trip finished on the days picked, with its fuel and distance.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">{several ? `${picked.length} organisations. ` : ''}{run.days > 1 ? `${run.days} days. ` : ''}Reading each trip’s fuel and distance…</EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}
        {done && !rows.length && (
          <EmptyNote icon={<ReportIcon name="tatFuel" />} title="No Units">
            No unit was dispatched or ticketed in the 30 days up to {dayWords(done.rep.to)}.
          </EmptyNote>
        )}
        {done && rows.length > 0 && (
          <>
            <TableToolbar
              summary={<>
                TAT and Fuel · <strong>{fmt(s.trips)}</strong> trip{s.trips === 1 ? '' : 's'} by {fmt(s.units)} of {fmt(new Set(rows.map((r) => r.vehicleId)).size)} units
                <span className="rpt-sub"> · {fleet} · {periodWords(done.rep.day, done.rep.to)}</span>
                {done.rep.failed > 0 && <span className="rpt-warn"> · {done.rep.failed} unit{done.rep.to !== done.rep.day ? ' day' : ''}{done.rep.failed === 1 ? '' : 's'} could not be read</span>}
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
            {preview.state && <PdfPreview state={preview.state} title="TAT and Fuel report" edited={editor.edited ? 1 : 0} onRetry={preview.retry} onClose={preview.close} />}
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
                          <span className="rpt-group__meta">{sec.rows.length} row{sec.rows.length === 1 ? '' : 's'}</span>
                        </th>
                      </tr>
                      {sec.rows.map((r, n) => (
                        <tr key={`${r.vehicleId}-${r.leftAt ?? n}`} className="sp4-tr">
                          {rowCells(r).map((v, i) => (
                            <td key={i} className={i === 0 ? 'rpt-unit' : FIGURES.has(i) ? 'rpt-num' : undefined}>{v}</td>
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
