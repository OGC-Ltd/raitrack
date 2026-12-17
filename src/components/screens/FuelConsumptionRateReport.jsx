/*
 * Fuel Consumption Rate Report — per-vehicle fuel efficiency over a range of
 * fleet days, for Menengai.
 *
 * Worked out on the server (fleet-server reports/range-reports,
 * GET …/reports/fuel-consumption-rate): each unit's fuel balance over the
 * whole range (start and end tank, the ledger's refills and thefts) and the
 * distance it drove, against the target km/L from FUEL_RATES_FOR_FLEET_2.xlsx
 * (per registration, else per model). The page draws what comes back. It used
 * to stitch TAT trip rows together as if they were days, which lost the fuel
 * and the kilometres between trips.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import './FuelConsumptionRateReport.css';
import { withTypeTargets, fuelGroupsFor, rowsInGroup, groupCounts, totalsOf } from '../../lib/fuelTargets';
import ChoicePicker from './ChoicePicker';
import { fleetEntriesFor } from '../../lib/fleetListFile';
import { useQueryClient } from '@tanstack/react-query';
import { fleetListEntries } from '../../hooks/useFleetList';
import { useFuelLog } from '../../hooks/useFuelLog';
import { usePermissions } from '../../hooks/usePermissions';
import { loadFuelConsumptionRate, makeReportDoc } from '../../api/reports';
import { MAX_FUEL_LOG_FILE_BYTES } from '../../api/fuelLog';
import { readFuelWorkbook } from '../../lib/fuelLogFile';
import { weekOr } from '../../api/reportDays';
import { saveFile } from '../../api/tripReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import { fcrDoc, FCR_COLUMNS, FCR_COLUMN_KEYS } from '../../lib/reportDocs';
import ReportColumnsPicker from './ReportColumnsPicker';
import { useReportEditor } from './ReportEditor';
import DateRangePicker from '../layout/DateRangePicker';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import PdfPreview from '../shared/PdfPreview';
import TableToolbar from '../body/TableToolbar';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import { downloadTableCsv } from '../../utils/tableExport';
import { isMorlFcr, fcrMorlDoc, morlFcrSheet, morlFcrTable, MORL_FCR_COLUMNS, RATE_COL, EXPECT_COL, THEFT_COL, COMMENT_COL } from '../../lib/fuelRateMorl';
import ReportStrip, { topRows } from './ReportStrip';
import { lastSevenDays } from '../../lib/fleetReports';

const MAX_DAYS = 31;
/** Which of their head colours a column's band is (lib/fuelRateMorl): blue, orange (with thefts) or green (minus thefts). */
const bandOf = (fill) => ({ '#ffc000': 'with', '#00b050': 'minus' }[String(fill).toLowerCase()] ?? 'base');
/** One empty list, so the editor (which resets when its rows change) sees the same one each render. */
const NONE = [];
/** The figures over the report, in the reports' own wording (Speed, Probe): sentence case, the unit after a comma. */


/** A fleet day, YYYY-MM-DD in Nairobi, whatever the browser's own zone. */
const fleetDay = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);

export const litres = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toFixed(1));
export const kms = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toFixed(1));
export const rate = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toFixed(2));
const uploadedAt = (ms) => new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi',
}).format(new Date(ms));

/** The comment a row shows: why a figure is missing, or how it stands against the target. */
export function comment(r) {
  if (r.note) return r.note;
  if (r.belowTarget === true) return 'Below target';
  if (r.belowTarget === false) return 'On target';
  return '';
}

function toCsv(rows, period) {
  const head = ['Registration', 'Target (km/L)', 'Distance (km)', 'Initial Level (L)', 'Amount Filled (L)',
    'Suspected Theft (L)', 'Final Level (L)', 'Amount Consumed (L)', 'Consumption Rate (km/L)', 'Comment'];
  const data = rows.map((r) => [r.plate, r.target?.words ?? '—', kms(r.distanceKm), litres(r.startL), litres(r.filledL),
    litres(r.theftL), litres(r.endL), litres(r.consumedL), rate(r.kmPerL), comment(r)]);
  return { head, rows: data, filenameSlug: `fuel-consumption-rate-${period.replace(/\s/g, '')}` };
}

export default function FuelConsumptionRateReport({ orgId, orgCode, companyName, active = true }) {
  const { can } = usePermissions();
  const today = fleetDay(Date.now());
  // Today until another day is picked (operator, 13 Nov 2026)
  // The last 7 days, today included (operator, 10 Dec 2026: every report opens on them)
  const [days, setDays] = useState(() => lastSevenDays());
  const [run, setRun] = useState({ status: 'idle' });
  // One category or all (operator, 13 Nov 2026): the organisation's fleet groups, Tankers, Finished Goods …
  const [group, setGroup] = useState(null);
  const groups = fuelGroupsFor(orgCode);
  const [file, setFile] = useState({ busy: false, error: null });
  const [fuelLogNote, setFuelLogNote] = useState(null);
  const fuelLogInput = useRef(null);
  const runId = useRef(0);
  const qc = useQueryClient();

  const fleet = companyName ?? orgCode ?? '';
  const morl = isMorlFcr(orgCode);
  const fuelLog = useFuelLog(orgId, morl);
  const mayUploadFuelLog = morl && can('vehicle:update');

  const execute = async (over) => {
    if (!orgId) return;
    const id = ++runId.current;
    setRun({ status: 'loading' });
    try {
      const report = over?.fresh
        ? loadFuelConsumptionRate({ orgId, from: days.from, to: days.to })
        // Opening: the last 7 days as held on the server (fleet-server report-days), else read now
        : weekOr({ orgId, report: 'fuelConsumption', from: days.from, to: days.to, open: over?.open === true },
          () => loadFuelConsumptionRate({ orgId, from: days.from, to: days.to })).then(([d]) => d);
      const [data, uploadedList] = await Promise.all([
        report,
        fleetListEntries(qc, orgId),
      ]);
      if (id !== runId.current) return;
      const period = days.from === days.to ? days.from : `${days.from} – ${days.to}`;
      // A target from the fleet Excel's TYPE where none is set by registration (operator, 13 Nov 2026)
      const rows = withTypeTargets(data.rows ?? [], fleetEntriesFor(orgCode, uploadedList), orgCode);
      setRun({ status: 'done', rows, totals: data.totals, period, from: days.from, to: days.to });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  // Opens made from what the server holds for its default days, the last 7 (operator, 10 Dec 2026),
  // as the other tabs under Movements do: run when first shown, not with the page
  useEffect(() => { if (active && orgId && run.status === 'idle') execute({ open: true }); }, [active, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = run.status === 'done' ? run : null;
  const allRows = done?.rows ?? NONE;
  const rows = useMemo(() => (group ? rowsInGroup(allRows, orgCode, group) : allRows), [allRows, orgCode, group]);
  // The whole fleet's as the server gave them; one category's worked out the same way over its rows
  const totals = group ? totalsOf(rows) : (done?.totals ?? null);
  const counts = useMemo(() => groupCounts(allRows, orgCode), [allRows, orgCode]);

  const fleetWords = group ? `${fleet} · ${group}` : fleet;
  /* The columns the PDF, the JPEG and the preview carry (operator, 16 Dec 2026).
     Every one of them until someone says otherwise, and complete again on every
     visit: a report quietly short of a column is worse than a wide one. The
     table, the CSV and the Excel file are not narrowed — they are the record.
     Menengai's bespoke sheet keeps its complete column set. */
  const [printCols, setPrintCols] = useState(FCR_COLUMN_KEYS);
  const sheet = () => (morl ? fcrMorlDoc(rows, { from: done.from, to: done.to, fleet: fleetWords, orgCode })
    : fcrDoc(rows, { from: done.from, to: done.to, fleet: fleetWords, orgCode, totals, columns: printCols }));
  const editor = useReportEditor({ orgId, source: rows, build: sheet });

  // Menengai's nineteen columns are laid out across a landscape page (lib/fuelRateMorl): the server turns
  // the page only when asked, so their sheet is always asked for landscape, whichever way is picked
  const makePdf = (picked = true) => {
    const landscape = morl || picked;
    return editor.edited ? editor.make(landscape) : makeReportDoc({ orgId, landscape, doc: sheet() });
  };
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
    const { head, rows: data, filenameSlug: slug } = toCsv(rows, done.period);
    const filenameSlug = group ? `${slug}-${group.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : slug;
    if (morl) {
      const s = morlFcrSheet(rows);
      downloadTableCsv({ head: s.head, headFills: s.headFills, body: s.body, filenameSlug });
      return;
    }
    downloadTableCsv({ head, body: data, filenameSlug });
  };

  const takeFuelLog = async (selectedFile) => {
    if (!selectedFile) return;
    if (selectedFile.size > MAX_FUEL_LOG_FILE_BYTES) {
      setFuelLogNote({ error: `The file is over ${MAX_FUEL_LOG_FILE_BYTES / 1024 / 1024} MB, the most that can be kept.` });
      return;
    }
    setFuelLogNote({ busy: true });
    let parsed;
    try {
      parsed = await readFuelWorkbook(selectedFile);
      if (!parsed.rows.length) throw new Error('Sheet1 has no usable fuel-fill rows.');
    } catch (err) {
      setFuelLogNote({ error: `The file could not be read: ${err?.message ?? err}` });
      return;
    }
    try {
      const saved = await fuelLog.upload({ file: selectedFile, fileName: selectedFile.name, ...parsed });
      const current = saved?.current;
      const readSheets = current?.sheets?.filter((sheet) => sheet.status === 'read') ?? [];
      const skippedSheets = current?.sheets?.filter((sheet) => sheet.status === 'skipped') ?? [];
      const noDate = current?.skipped?.noDate ?? 0;
      const outOfRange = current?.skipped?.outOfRange ?? 0;
      const noLitres = current?.skipped?.noLitres ?? 0;
      setFuelLogNote({
        words: `${current?.count ?? parsed.read} rows read; read ${readSheets.map((sheet) => `${sheet.name} (${sheet.read})`).join(', ') || 'no sheets'}; skipped ${skippedSheets.map((sheet) => `${sheet.name} (${sheet.skipped})`).join(', ') || 'none'}; ${noDate} rows without a parseable date, ${outOfRange} outside 2015–2100, ${noLitres} without usable litres; ${current?.unmatchedPlateCount ?? 0} distinct plates not in the active fleet.`,
      });
      await execute({ fresh: true });
    } catch (err) {
      setFuelLogNote({ error: `The fuel log could not be saved: ${err?.message ?? err}` });
    }
  };

  const problem = !orgId ? 'Waiting for the organisation to load' : !days.from ? 'Pick a date range' : null;
  const totalFilled = rows.reduce((s, r) => s + (r.filledL || 0), 0);
  const whole = (n) => Math.round(n ?? 0).toLocaleString('en-GB');

  // Driver conduct's cards (operator, 10 Dec 2026): the fleet's rate with its litres, the units under target, and theft
  const measured = rows.filter((r) => r.kmPerL != null);
  const below = rows.filter((r) => r.belowTarget === true).length;
  const theft = rows.filter((r) => (r.theftL ?? 0) > 0);
  const cells = done && rows.length ? [
    { kind: 'lead', title: 'Fleet rate', figure: rate(totals?.kmPerL), caption: <>km/L over<br />{rows.length.toLocaleString('en-GB')} vehicles</>,
      facts: [
        { label: 'Distance, km', value: whole(totals?.distanceKm) },
        { label: 'Filled, L', value: whole(totalFilled) },
        { label: 'Consumed, L', value: whole(totals?.consumedL) },
      ],
      mix: { label: 'Against target', parts: [
        { label: 'On target', n: rows.filter((r) => r.belowTarget === false).length, tone: 'good' },
        { label: 'Below target', n: below, tone: 'low' },
        { label: 'No rate or target', n: rows.filter((r) => r.belowTarget == null).length, tone: 'new' },
      ] } },
    { kind: 'list', title: 'Lowest rate', figure: below, caption: <>below<br />target</>,
      rows: topRows(measured, { name: (r) => r.plate, n: (r) => r.kmPerL, asc: true, keep: () => true, show: (v) => rate(v),
        note: (r) => (r.target != null ? `target ${rate(r.target)}` : undefined), tone: (r) => (r.belowTarget ? 'crit' : undefined) }) },
    { kind: 'list', title: 'Theft suspected', figure: theft.length, caption: <>vehicles,<br />{whole(theft.reduce((t, r) => t + r.theftL, 0))} L</>,
      clear: theft.length ? undefined : 'Clear',
      rows: topRows(theft, { name: (r) => r.plate, n: (r) => r.theftL, show: (v) => `${whole(v)} L`, tone: 'crit' }) },
  ] : null;

  return (
    <>
      <ReportStrip label="Fuel consumption in the period" status={done && !rows.length ? 'idle' : run.status} cells={cells} empty={['Fleet rate', 'Lowest rate', 'Theft suspected']} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <DateRangePicker
          from={days.from} to={days.to} today={today}
          maxDays={MAX_DAYS} spans={[7, 14, 31]} label="Date range"
          onChange={(from, to) => setDays({ from, to: to ?? from })}
        />
        {groups && (
          <ChoicePicker icon="ti-users-group" label="Category" value={group}
                        options={[{ value: null, label: 'All', ...(done ? { note: allRows.length } : {}) },
                          ...groups.map((g) => ({ value: g.name, label: g.name, ...(done ? { note: counts[g.name] ?? 0 } : {}) }))]}
                        onChange={setGroup} />
        )}
        {morl && (
          <div className="fcr-fuel-log">
            {mayUploadFuelLog && (
              <>
                <input
                  ref={fuelLogInput}
                  type="file"
                  hidden
                  tabIndex={-1}
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={(event) => {
                    const selectedFile = event.target.files?.[0];
                    event.target.value = '';
                    takeFuelLog(selectedFile);
                  }}
                />
                <button
                  type="button"
                  className="sp4-ghost-btn"
                  disabled={Boolean(fuelLogNote?.busy) || fuelLog.saving}
                  aria-busy={Boolean(fuelLogNote?.busy) || fuelLog.saving}
                  onClick={() => fuelLogInput.current?.click()}
                  title="Upload the fuel log Excel used for actual fill amounts"
                >
                  <i className={`ti ${fuelLogNote?.busy || fuelLog.saving ? 'ti-loader-2' : 'ti-upload'}`} aria-hidden="true" />
                  {fuelLogNote?.busy ? 'Reading…' : fuelLog.saving ? 'Saving…' : 'Upload fuel log'}
                </button>
              </>
            )}
            <span className="fcr-fuel-log__status" role="status">
              {fuelLog.isLoading ? 'Reading fuel log…' : fuelLog.data?.current
                ? <><b>{fuelLog.data.current.fileName}</b>, uploaded {uploadedAt(fuelLog.data.current.at)}. Actual fills use this file.</>
                : 'No fuel log uploaded. Actual and variance show —.'}
            </span>
            {fuelLog.error && <span className="fcr-fuel-log__error">The fuel log status could not be read: {fuelLog.error.message}</span>}
            {(fuelLogNote?.words || fuelLogNote?.error) && (
              <span className={`fcr-fuel-log__summary${fuelLogNote.error ? ' fcr-fuel-log__summary--error' : ''}`} role="status">
                {fuelLogNote.error ?? fuelLogNote.words}
              </span>
            )}
          </div>
        )}
        <button
          type="button" className="sp4-submit-btn frp-run rpt-run"
          onClick={execute}
          disabled={Boolean(problem) || run.status === 'loading' || fuelLog.saving || Boolean(fuelLogNote?.busy)}
          title={problem ?? 'Make the report for this date range'}
        >
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      {editor.overlay}

      <div className="sp4-body rpt-body">
      {run.status === 'idle' && (
        <EmptyNote icon={<ReportIcon name="fuelRate" />} title="Fuel Consumption Rate">
          Pick a date range and run the report to see per-vehicle fuel consumption rates.
        </EmptyNote>
      )}
      {run.status === 'loading' && (
        <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">
          The server is balancing each unit&apos;s fuel over the range. A long range takes longer the first time.
        </EmptyNote>
      )}
      {run.status === 'error' && (
        <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
          {run.message}
        </EmptyNote>
      )}

      {done && rows.length === 0 && (
        <EmptyNote icon={<ReportIcon name="fuelRate" />} title="No Units to Report">
          {group ? `No ${group} units to report in this period.` : 'No units to report in this period.'}
        </EmptyNote>
      )}

      {done && rows.length > 0 && (
        <>
          <TableToolbar
            summary={<>
              Fuel Consumption Rate · <strong>{rows.length}</strong> vehicle{rows.length === 1 ? '' : 's'}
              <span className="rpt-sub"> · {fleetWords} · {done.period} · fleet rate over the {totals?.measured ?? 0} units with a measured figure</span>
            </>}
            onCsv={saveCsv}
            onPdf={file.busy ? undefined : (landscape) => save('pdf', landscape)} pdfWays
            actions={<>
              {!morl && (
                <ReportColumnsPicker
                  columns={FCR_COLUMNS}
                  value={printCols}
                  onChange={setPrintCols}
                  guard={editor.guard}
                  disabled={Boolean(file.busy)}
                />
              )}
              {editor.button}
              {file.busy
                ? <span className="rpt-sub">{file.busy === 'jpeg' ? 'Making the JPEG…' : 'Making the PDF…'}</span>
                : file.error ? <span className="rpt-warn">{file.error}</span> : null}
              <JpegButton onSave={(landscape) => save('jpeg', landscape)} disabled={Boolean(file.busy)} title="The PDF report as an image" />
              <PreviewButton onPreview={preview.open} disabled={Boolean(file.busy)} />
            </>}
          />
          {preview.state && <PdfPreview state={preview.state} title="Fuel Consumption Rate report" edited={editor.edited ? 1 : 0} onRetry={preview.retry} onClose={preview.close} />}

          {morl ? (
            <div className="sp4-table-scroll rpt-scroll">
              {/* Menengai's sheet: their columns and their head colours, as a band over each head, in the app's type */}
              <table className="sp4-table rpt-table fcr-morl" aria-describedby="fcr-morl-range">
                <caption id="fcr-morl-range" className="fcr-morl__range">{done.from === done.to ? done.from : `${done.from} to ${done.to}`}</caption>
                <thead>
                  <tr>{MORL_FCR_COLUMNS.map((c, i) => (
                    <th key={c.head} scope="col" className={`fcr-morl__th${c.fill ? ` fcr-morl__th--${bandOf(c.fill)}` : ''}${i > 0 && i < COMMENT_COL && i !== EXPECT_COL ? ' sp4-th--right' : ''}`}>{c.head}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {morlFcrTable(rows).body.map((cells, ri) => (
                    <tr key={ri} className="sp4-tr">
                      {cells.map((c, i) => (
                        <td key={i} className={i === 0 ? 'fcr-plate' : i === EXPECT_COL ? `fcr-morl__expect${c.fill ? ' fcr-morl__expect--above' : ''}` : i < COMMENT_COL ? `fcr-morl__num${i === RATE_COL ? ' fcr-morl__rate' : ''}${i === THEFT_COL && c.fill ? ' fcr-morl__expect--above' : ''}` : 'fcr-morl__words'}
                            style={i === RATE_COL && c.fill ? { '--fcr-scale': c.fill } : undefined}>{c.text}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
          <div className="sp4-table-scroll rpt-scroll">
            <table className="sp4-table rpt-table fcr-table">
              <thead>
                <tr>
                  <th className="fcr-reg">Registration</th>
                  <th className="fcr-num">Target (km/L)</th>
                  <th className="fcr-num">Distance (km)</th>
                  <th className="fcr-num">Initial Level (L)</th>
                  <th className="fcr-num">Amount Filled (L)</th>
                  <th className="fcr-num">Suspected Theft (L)</th>
                  <th className="fcr-num">Final Level (L)</th>
                  <th className="fcr-num fcr-consumed">Amount Consumed (L)</th>
                  <th className="fcr-num fcr-rate">Rate (km/L)</th>
                  <th className="fcr-comment">Comment</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.vehicleId} className="sp4-tr">
                    <td className="fcr-reg fcr-plate">{r.plate}</td>
                    <td className="fcr-num">{r.target?.words ?? '—'}</td>
                    <td className="fcr-num">{kms(r.distanceKm)}</td>
                    <td className="fcr-num">{litres(r.startL)}</td>
                    <td className="fcr-num">{litres(r.filledL)}</td>
                    <td className="fcr-num">{r.theftL ? litres(r.theftL) : '—'}</td>
                    <td className="fcr-num">{litres(r.endL)}</td>
                    <td className={`fcr-num fcr-consumed${r.consumedL == null ? ' fcr-zero' : ''}`}>{litres(r.consumedL)}</td>
                    <td className={`fcr-num fcr-rate${r.kmPerL == null ? ' fcr-zero' : r.belowTarget ? ' fcr-below' : ' fcr-ok'}`}>
                      {rate(r.kmPerL)}
                    </td>
                    <td className="fcr-comment">{comment(r) || '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="fcr-total-row">
                  <td className="fcr-reg">Total / Fleet</td>
                  <td className="fcr-num" />
                  <td className="fcr-num">{kms(totals?.distanceKm)}</td>
                  <td className="fcr-num" />
                  <td className="fcr-num">{litres(totalFilled)}</td>
                  <td className="fcr-num" />
                  <td className="fcr-num" />
                  <td className="fcr-num fcr-consumed">{litres(totals?.consumedL)}</td>
                  <td className="fcr-num fcr-rate">{rate(totals?.kmPerL)}</td>
                  <td className="fcr-comment" />
                </tr>
              </tfoot>
            </table>
          </div>
          )}
        </>
      )}
      </div>
    </>
  );
}
