/*
 * The reconciled sheet as a report (Fuel Filled › Reconcile a sheet; operator,
 * 2026-11-27: "a report like the standard reports"): its figures, each row with
 * the records' and the probe's litres and the variance, a unit filter, and the
 * PDF, JPEG, CSV and preview off one document (lib/reportDocs probeReconDoc).
 * Excel saves the filled sheet itself, in the sheet's own format.
 */

import { Fragment, useMemo, useState } from 'react';
import { makeReportDoc } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import { CHECK, OTHER_FLEET_TINT, RECON_FIGURES, RECON_HEADS, reconCells, reconSummary, dmyOf } from '../../lib/probeRecon';
import { probeReconDoc } from '../../lib/reportDocs';
import { dayWords, groupsOf, plateHas } from '../../lib/fuelFilledReport';
import { TINT } from '../../lib/movementReport';
import { docCsv, docSlug } from '../../lib/docCsv';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import PdfPreview from '../shared/PdfPreview';
import { downloadTableCsv } from '../../utils/tableExport';
import TableToolbar from '../body/TableToolbar';
import EmptyNote from '../shared/EmptyNote';
import ChoicePicker from './ChoicePicker';
import ProbeReconUpload from './ProbeReconUpload';
import PlateFind from './PlateFind';
import ReportStrip, { topRows } from './ReportStrip';

const fmt = (n) => n.toLocaleString('en-GB');
const fmtL = (n) => n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plural = (n, one) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;
const CHECKS = [null, CHECK.FILLED, CHECK.NO_FILL, CHECK.TAKEN, CHECK.BEFORE, CHECK.NOT_ON_PLATFORM];
// The table drops the Date column: the rows sit under their day's heading, as Trips groups its units
const TABLE_COLS = RECON_HEADS.map((h, i) => i).filter((i) => i !== 0);
const CHECK_COL = RECON_HEADS.indexOf('Check');
// A sheet row the probes saw no refuel for is the one to look at: Trips' orange, as "From" rows are
const NO_FILL_TINT = TINT.from;


export default function ProbeReconView({ recon, orgId, orgCode, fleet, onClose, onReplace }) {
  const [find, setFind] = useState('');
  const [check, setCheck] = useState(null);
  const [file, setFile] = useState({ busy: false, error: null });

  const all = recon.rows;
  const checked = useMemo(() => (check ? all.filter((r) => r.check === check) : all), [all, check]);
  const rows = useMemo(() => (find.trim() ? checked.filter((r) => plateHas(r.plate, find)) : checked), [checked, find]);
  // Several sheets run on one after another, each day under its own sheet
  const sheetNames = useMemo(() => [...new Set(all.map((r) => r.sheet).filter(Boolean))], [all]);
  const manySheets = sheetNames.length > 1;
  const byDay = useMemo(
    () => groupsOf(rows, (r) => (manySheets ? `${r.sheet}\u0000${r.day ?? ''}` : r.day ?? '')),
    [rows, manySheets],
  );
  const s = useMemo(() => reconSummary(rows), [rows]);
  // One unit left by the search names the report; several keep the fleet's name
  const shownUnits = useMemo(() => [...new Set(rows.map((r) => r.plate))], [rows]);
  const unitWords = find.trim() && shownUnits.length === 1 ? shownUnits[0] : '';
  const words = s.from ? (s.from === s.to ? dmyOf(s.from) : `${dmyOf(s.from)} to ${dmyOf(s.to)}`) : '';

  const markOther = recon.markOther !== false;
  const doc = (landscape = false) => probeReconDoc(rows, { fleet, unit: unitWords, orgCode, sheet: recon.name, landscape, markOther });
  const makePdf = (landscape) => makeReportDoc({ orgId, landscape, doc: doc(landscape) });
  const preview = usePdfPreview(makePdf);
  const save = async (as, landscape = false) => {
    if (file.busy) return;
    setFile({ busy: as, error: null });
    try {
      if (as === 'sheet') await recon.saveSheet();
      else {
        const { blob, filename } = await makePdf(landscape);
        if (as === 'jpeg') await savePdfAsJpeg(blob, filename);
        else saveFile(blob, filename);
      }
      setFile({ busy: false, error: null });
    } catch (err) {
      const what = as === 'sheet' ? 'filled sheet' : as === 'jpeg' ? 'JPEG' : 'PDF';
      setFile({ busy: false, error: `The ${what} could not be made: ${err?.message ?? err}` });
    }
  };
  /**
   * The CSV stays one flat document, sheets and all — a CSV has no tabs. The Excel file
   * gives each reconciled sheet its own tab (operator, 2026-12-01: "i wanted msa to be on
   * its own tab"), each laid out as its own report.
   */
  const saveCsv = () => {
    const d = doc();
    const parts = manySheets
      ? sheetNames.map((name) => ({
          name,
          doc: probeReconDoc(rows.filter((r) => r.sheet === name), { fleet, unit: unitWords, orgCode, sheet: name, markOther }),
        }))
      : [];
    downloadTableCsv({
      ...docCsv(d),
      ...(parts.length ? { doc: parts[0].doc, sheetName: parts[0].name, sheets: parts.slice(1) } : {}),
      filenameSlug: docSlug(d),
    });
  };

  // Driver conduct's cards (operator, 10 Dec 2026): the rows a probe fill matched, the litres either side, the widest gaps
  const signedL = (v) => `${v > 0 ? '+' : ''}${fmtL(v)} L`;
  const cells = [
    { kind: 'lead', title: 'Rows checked', figure: `${fmt(s.filled)} of ${fmt(s.rows)}`, caption: <>matched a probe fill,<br />{fmt(s.units)} {s.units === 1 ? 'unit' : 'units'}</>,
      facts: [
        { label: 'Records, L', value: fmtL(s.recordsL) },
        { label: 'Probes, L', value: fmtL(s.probeL) },
        { label: 'Variance, L', value: fmtL(s.varianceL), tone: Math.abs(s.varianceL) >= 1 ? 'warn' : undefined },
      ],
      mix: { label: 'Check', unit: ['row', 'rows'], parts: [
        { label: CHECK.FILLED, n: s.filled, tone: 'good' },
        { label: CHECK.NO_FILL, n: s.noFill, tone: 'low' },
        { label: CHECK.TAKEN, n: s.taken, tone: 'fair' },
        { label: CHECK.BEFORE, n: s.before, tone: 'new' },
        { label: CHECK.NOT_ON_PLATFORM, n: s.notOnPlatform, tone: 'done' },
      ] } },
    { kind: 'list', title: 'Widest gaps', figure: signedL(s.varianceL), caption: <>records against<br />the probes</>,
      rows: topRows(rows.filter((r) => r.check === CHECK.FILLED && r.variance != null), { name: (r) => r.plate, n: (r) => Math.abs(r.variance), keep: (v) => v >= 1,
        show: (v, r) => signedL(r.variance), note: (r) => r.day, tone: 'warn' }) },
  ];
  const sheetWord = recon.ext === 'csv' ? 'CSV' : 'Excel';

  return (
    <>
      <ReportStrip label="The sheet against the probes" status="done" cells={cells} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <button type="button" className="sp4-ghost-btn" onClick={onClose} title="Back to the refuels for the days picked">
          <i className="ti ti-arrow-left" aria-hidden="true" /> Back to refuels
        </button>
        <ChoicePicker icon="ti-filter" label="Check" value={check}
                      options={CHECKS.map((c) => ({ value: c, label: c ?? 'All rows', note: c ? all.filter((r) => r.check === c).length : all.length }))}
                      onChange={setCheck} />
        <ProbeReconUpload orgId={orgId} onDone={onReplace} primary label="Reconcile another sheet" />
      </div>

      <div className="sp4-body rpt-body">
        {!checked.length ? (
          <EmptyNote icon="ti-file-search" title="No Rows">Nothing on the sheet matches these filters.</EmptyNote>
        ) : (
          <>
            <TableToolbar
              summary={<>
                Fuel Reconciliation · <strong>{plural(s.filled, 'row')} checked</strong> of {fmt(s.rows)}, variance {fmtL(s.varianceL)} L
                <span className="rpt-sub"> · {unitWords || fleet} · {words} · {recon.name}</span>
                {s.noFill > 0 && <span className="rpt-sub" title="That unit had no probe refuel on that day: left blank"> · {fmt(s.noFill)} no fill that day</span>}
                {s.taken > 0 && <span className="rpt-sub" title="Another record has the same unit and day, and that day's refuels are already against those rows: left blank"> · {fmt(s.taken)} with that day&apos;s fills already matched</span>}
                {s.before > 0 && <span className="rpt-sub" title={`Dated before the fuel records begin (${dmyOf(recon.coveredFrom)}); left blank`}> · {fmt(s.before)} before the records</span>}
                {s.notOnPlatform > 0 && <span className="rpt-sub" title="The Reg No is not a unit on the platform; left blank"> · {fmt(s.notOnPlatform)} not on the platform</span>}
              </>}
              onCsv={saveCsv}
              actions={<>
                {file.busy ? <span className="rpt-sub">{file.busy === 'sheet' ? 'Writing the sheet…' : file.busy === 'jpeg' ? 'Making the JPEG…' : 'Making the PDF…'}</span>
                  : file.error ? <span className="rpt-warn">{file.error}</span> : null}
                <button type="button" className="sp4-ghost-btn" onClick={() => save('sheet')} disabled={Boolean(file.busy)}
                        title={`The uploaded sheet with Filling as per Fuel Probes and Variance filled in, as ${sheetWord}`}>
                  <i className="ti ti-file-spreadsheet" aria-hidden="true" /> Filled sheet
                </button>
                <JpegButton onSave={(landscape) => save('jpeg', landscape)} disabled={Boolean(file.busy)} title="The report as an image" />
                <JpegButton word="PDF" icon="ti-file-type-pdf" onSave={(landscape) => save('pdf', landscape)} disabled={Boolean(file.busy)} title="The report as a PDF" />
                <PreviewButton onPreview={preview.open} disabled={Boolean(file.busy)} />
              </>}
            />
            {preview.state && <PdfPreview state={preview.state} title="Fuel reconciliation report" edited={0} onRetry={preview.retry} onClose={preview.close} />}
            <PlateFind value={find} onChange={setFind} shown={rows.length} total={checked.length} />
            {rows.length > 0 && (
            <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
              <table className="sp4-table rpt-table">
                <thead><tr>{TABLE_COLS.map((i) => <th key={RECON_HEADS[i]} scope="col" className={RECON_FIGURES.has(i) ? 'rpt-num' : undefined}>{RECON_HEADS[i]}</th>)}</tr></thead>
                <tbody>
                  {byDay.map((g) => {
                    const d = reconSummary(g.rows);
                    return (
                      <Fragment key={g.key}>
                        <tr className="rpt-group">
                          <th colSpan={TABLE_COLS.length} scope="rowgroup">
                            <span className="rpt-group__name">
                              {manySheets ? `${g.key.split('\u0000')[0]} · ${dayWords(g.key.split('\u0000')[1])}` : dayWords(g.key)}
                            </span>
                            <span className="rpt-group__meta">
                              {d.filled
                                ? `${plural(d.rows, 'row')}, ${fmt(d.filled)} checked, records ${fmtL(d.recordsL)} L, probes ${fmtL(d.probeL)} L, variance ${fmtL(d.varianceL)} L`
                                : `${plural(d.rows, 'row')}, none checked`}
                            </span>
                          </th>
                        </tr>
                        {g.rows.map((r) => {
                          const cells = reconCells(r);
                          return (
                            <tr key={`${r.sheet ?? ''}-${r.row}`} className={`sp4-tr${r.check === CHECK.FILLED || r.check === CHECK.NO_FILL ? '' : ' rpt-sub'}`}
                                style={r.check === CHECK.NO_FILL || r.check === CHECK.TAKEN ? { background: NO_FILL_TINT }
                                  : markOther && r.fleet ? { background: OTHER_FLEET_TINT } : undefined}>
                              {TABLE_COLS.map((i) => {
                                const v = cells[i];
                                return (
                                  <td key={RECON_HEADS[i]} className={i === 1 ? 'rpt-unit' : RECON_FIGURES.has(i) ? 'rpt-num' : i === CHECK_COL && !r.fleet ? 'rpt-nowrap' : undefined}
                                      title={i === CHECK_COL && r.check === CHECK.TAKEN
                                        ? `The probes saw ${r.dayFills} refuel${r.dayFills === 1 ? '' : 's'} that day, ${fmtL(r.dayLitres)} L in all, and another record of this unit on this day already has ${r.dayFills === 1 ? 'it' : 'them'}`
                                        : i === CHECK_COL && r.kept ? 'Not checked: no probe record, so left blank' : undefined}>
                                    {v === '' || v == null ? '-' : v}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
