/*
 * Reconcile a sheet (Movements › Fuel › Fuel Filled; operator, 2026-11-27): the
 * user picks an Excel or CSV sheet with "Qty per Aqmst Records", the app fills
 * "Filling as per Fuel Probes" from the probe refuels (fleet-server
 * fuel/probe-fills) and works out the Variance (records − probe). The tab then
 * shows it as a report (FuelFilledReport, `onDone`), whose Excel button saves
 * the filled copy in the sheet's own format. A row whose unit had no refuel on
 * its date is left blank in both columns. lib/probeRecon does the reading,
 * matching and writing; this is the button.
 *
 * Picking the file opens ProbeReconPick: which sheet of the workbook, and which
 * days of it. Both are asked because a workbook commonly repeats the columns on
 * several sheets, and reading only the first silently reconciled the wrong one.
 *
 * An .xlsx is filled in place, so its other sheets, formatting and formulas
 * stay (a Variance written as a formula is left to recalculate on opening).
 */

import { useRef, useState } from 'react';
import { loadProbeFills } from '../../api/reports';
import { loadBootstrap } from '../../api/org';
import { saveFile } from '../../api/tripReport';
import {
  HEAD_PROBE, HEAD_VARIANCE, applyToRows, daySpan, findColumns, fillPlan, inDays, matchRows, outName, parseCsv, reconRows, requestsFor, sheetItems, sheetProblem, toCsv, unitsByKey,
} from '../../lib/probeRecon';
import ProbeReconPick from './ProbeReconPick';

const fmt = (n) => n.toLocaleString('en-GB');

/** A cell as the sheet means it: a date stays a Date, a formula is its result. */
function cellValue(v) {
  if (v == null) return '';
  if (v instanceof Date || typeof v !== 'object') return v;
  if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
  if ('result' in v) return cellValue(v.result);
  if ('text' in v) return String(v.text);
  return '';
}

/**
 * Every sheet of the workbook that has the columns, not just the first: a
 * workbook often holds the same headings several times (2026-12-01, Aquamist's
 * had four) and taking the first silently reconciled the wrong one.
 */
async function readSheets(file) {
  if (/\.csv$/i.test(file.name)) {
    const rows = parseCsv(await file.text());
    const cols = findColumns(rows);
    return cols ? [{ kind: 'csv', name: file.name, rows, cols }] : [{ name: file.name, why: sheetProblem(rows) }];
  }
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out = [];
  for (const ws of wb.worksheets) {
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => { cells[c - 1] = cellValue(cell.value); });
      rows[n - 1] = Array.from(cells, (v) => v ?? '');
    });
    const all = Array.from(rows, (r) => r ?? []);
    const cols = findColumns(all);
    // A sheet that cannot be read is carried too, with the reason, so it is never dropped in silence
    out.push(cols ? { kind: 'xlsx', name: ws.name, wb, ws, rows: all, cols } : { name: ws.name, why: sheetProblem(all) });
  }
  return out;
}

/**
 * The reconciled sheets written back, as one file. Every chosen sheet of a workbook
 * is filled in its own tab and the book saved once, so the other tabs come back
 * untouched; a CSV has only ever one.
 */
async function writeSheets(done) {
  if (done[0].sheet.kind === 'csv') {
    const { sheet, writes } = done[0];
    return new Blob([toCsv(applyToRows(sheet.rows, sheet.cols, writes))], { type: 'text/csv;charset=utf-8' });
  }
  for (const { sheet, writes } of done) {
    const { ws, cols } = sheet;
    const head = ws.getRow(cols.head + 1);
    if (cols.added.includes(HEAD_PROBE)) head.getCell(cols.probe + 1).value = HEAD_PROBE;
    if (cols.added.includes(HEAD_VARIANCE)) head.getCell(cols.variance + 1).value = HEAD_VARIANCE;
    for (const w of writes) {
      const row = ws.getRow(w.row + 1);
      row.getCell(cols.probe + 1).value = w.probe === '' ? null : w.probe;
      const v = row.getCell(cols.variance + 1);
      // A Variance formula stays to recalculate, unless the row has no fill: then blank
      if (w.probe === '' || !(v.value && typeof v.value === 'object' && 'formula' in v.value)) v.value = w.variance === '' ? null : w.variance;
    }
  }
  const { wb } = done[0].sheet;
  wb.calcProperties = { ...(wb.calcProperties ?? {}), fullCalcOnLoad: true };
  return new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/**
 * The units this fleet does not hold, looked up in the other fleets this account may
 * open (operator, 2026-12-01: KDM 128L and KDM 148L are Menengai's, fuelled at
 * Aquamist's Sigona station, and came back "Not on the platform").
 *
 * A registration belongs to one unit across the whole platform, so the first fleet
 * holding it is the right one and the search stops there. Each fleet is asked only
 * for the plates still missing, and only through this account's own access — a
 * fleet it may not open answers 403 and is passed over. The fills are tagged with
 * the fleet's name, which the Check column then shows.
 */
async function addOtherFleets(byKey, { orgId, items, requests, say }) {
  const left = new Set([...byKey].filter(([, u]) => u.note).map(([k]) => k));
  if (!left.size) return;
  const plateOf = new Map(items.map((it) => [it.key, it.plate]));
  let orgs = [];
  try { orgs = (await loadBootstrap())?.orgs ?? []; } catch { return; }
  for (const org of orgs.filter((o) => o.id && o.id !== orgId)) {
    if (!left.size) break;
    const plates = [...left].map((k) => plateOf.get(k)).filter(Boolean);
    say?.(`Looking for ${fmt(plates.length)} units in ${org.name ?? org.code}…`);
    const got = [];
    for (const r of requests) {
      try { got.push(await loadProbeFills({ orgId: org.id, plates, from: r.from, to: r.to })); } catch { /* no access, or none there */ }
    }
    if (!got.length) continue;
    for (const [key, unit] of unitsByKey(got)) {
      if (unit.note || !left.has(key)) continue;
      byKey.set(key, { ...unit, fleet: org.name ?? org.code });
      left.delete(key);
    }
  }
}

// `primary`: the page's main action, on the right of the filters (the reconciled sheet's view)
export default function ProbeReconUpload({ orgId, onDone, primary = false, label = 'Reconcile a sheet' }) {
  const input = useRef(null);
  const [state, setState] = useState({ status: 'idle' });

  /** The workbook's reconcilable sheets, each with its rows and the days they cover. */
  const open = async (file) => {
    if (!file || !orgId) return;
    setState({ status: 'reading', text: `Reading ${file.name}…` });
    try {
      const found = await readSheets(file);
      const read = found.filter((s) => s.cols)
        .map((s) => { const items = sheetItems(s.rows, s.cols); return { ...s, items, span: daySpan(items) }; });
      const sheets = read.filter((s) => s.items.length);
      const skipped = [
        ...found.filter((s) => !s.cols).map((s) => ({ name: s.name, why: s.why })),
        ...read.filter((s) => !s.items.length).map((s) => ({ name: s.name, why: 'no rows with a date, a unit and a quantity' })),
      ];
      if (!sheets.length) {
        throw new Error(skipped.length
          ? `no sheet could be read.\n${skipped.map((s) => `• ${s.name}: ${s.why}`).join('\n')}`
          : 'the file has no sheets');
      }
      setState({ status: 'picking', file, sheets, skipped });
    } catch (err) {
      setState({ status: 'error', text: err?.message ?? String(err) });
    }
  };

  /**
   * `picked` are the sheets to reconcile, in the workbook's order. The probe fills are
   * read ONCE for all of them (requestsFor folds their units and days together), then
   * each sheet is matched on its own: a fill is offered to every sheet, because two
   * sheets are two stations' records and the same refuel may answer a row on each.
   * An .xlsx keeps its tabs, so writing each sheet and saving the workbook once gives
   * the file back with every reconciled tab filled and the rest untouched.
   */
  const run = async (file, sheets, picked, days, { markOther = true } = {}) => {
    try {
      const perSheet = picked
        .map((sheet) => ({ sheet, items: inDays(sheet.items, days.from, days.to) }))
        .filter((s) => s.items.length);
      if (!perSheet.length) throw new Error('No rows on those days');
      const all = perSheet.flatMap((s) => s.items);
      const requests = requestsFor(all);
      const units = new Set(all.map((it) => it.key)).size;
      setState({ status: 'reading', text: `Reading the probe fills for ${fmt(units)} units…` });
      const answers = [];
      for (const r of requests) answers.push(await loadProbeFills({ orgId, ...r }));
      const coveredFrom = answers.map((x) => x?.coveredFrom).filter(Boolean).sort()[0] ?? null;
      const byKey = unitsByKey(answers);
      await addOtherFleets(byKey, { orgId, items: all, requests, say: (text) => setState({ status: 'reading', text }) });

      const done = perSheet.map(({ sheet, items }) => {
        const matches = matchRows(items, byKey, coveredFrom);
        return { sheet, ...fillPlan(items, matches), rows: reconRows(items, matches, sheet.rows, sheet.cols).map((r) => ({ ...r, sheet: sheet.name })) };
      });
      const ext = done[0].sheet.kind === 'csv' ? 'csv' : 'xlsx';
      const saveSheet = async () => saveFile(await writeSheets(done.map((d) => ({ sheet: d.sheet, writes: d.writes }))), outName(file.name, ext));
      // Name the sheets read, where the workbook offered a choice
      const name = sheets.length > 1 ? `${file.name} · ${done.map((d) => d.sheet.name).join(', ')}` : file.name;
      setState({ status: 'idle' });
      onDone?.({
        name, ext, coveredFrom, markOther, saveSheet,
        rows: done.flatMap((d) => d.rows),
        tally: done.reduce((a, d) => Object.fromEntries(Object.keys(d.tally).map((k) => [k, (a[k] ?? 0) + d.tally[k]])), {}),
      });
    } catch (err) {
      setState({ status: 'error', text: err?.message ?? String(err) });
    }
  };

  const busy = state.status === 'reading';
  return (
    <>
      <button type="button" className={primary ? 'sp4-submit-btn frp-run rpt-run' : 'sp4-ghost-btn'} disabled={!orgId || busy} onClick={() => input.current?.click()}
              title={`Pick an Excel or CSV sheet with "Qty per Aqmst Records": ${HEAD_PROBE} is filled from the probes and the Variance worked out`}>
        <i className="ti ti-file-upload" aria-hidden="true" /> {label}
      </button>
      <input ref={input} type="file" accept=".xlsx,.csv" hidden tabIndex={-1}
             onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; open(f); }} />
      {busy && <span className="rpt-sub" role="status">{state.text}</span>}
      {state.status === 'error' && (
        <span className="rpt-warn" role="alert" style={{ whiteSpace: 'pre-line' }}>The sheet could not be reconciled: {state.text}</span>
      )}
      {state.status === 'picking' && (
        <ProbeReconPick sheets={state.sheets} skipped={state.skipped} onCancel={() => setState({ status: 'idle' })}
                        onRun={(picked, days, opts) => run(state.file, state.sheets, picked, days, opts)} />
      )}
    </>
  );
}
