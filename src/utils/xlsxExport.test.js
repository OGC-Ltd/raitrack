import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { buildWorkbook, titleFromSlug, fleetFromTitle, cellValue, argb, widthsFor, PAGE_WIDTH, numericColumn, inputsAt } from './xlsxExport';
import { exportExcelVia, exportLater, downloadTableCsv } from './tableExport';
import { downloadProbeCsv } from './probeReport';

describe('the Excel export (operator, 11 Nov 2026)', () => {
  it('names the report from its file name, and the fleet from the tab title', () => {
    expect(titleFromSlug('deliveries-finished-goods-2026-11-11')).toBe('Deliveries Finished Goods');
    expect(titleFromSlug('unit-trips-2026-11-11')).toBe('Unit Trips');
    expect(titleFromSlug('fuel-fsl')).toBe('Fuel FSL');
    expect(fleetFromTitle('Rai Operations | Menengai Oil Refineries Ltd')).toBe('Menengai Oil Refineries Ltd');
    expect(fleetFromTitle('Rai Operations')).toBe('');
  });
  it('keeps numbers as numbers, plates and times as written', () => {
    expect(cellValue('12.5')).toBe(12.5);
    expect(cellValue(7)).toBe(7);
    expect(cellValue('KDE 268P')).toBe('KDE 268P');
    expect(cellValue('0712345678')).toBe('0712345678');
    expect(cellValue('11.11.2026 06:10:00')).toBe('11.11.2026 06:10:00');
  });
  it('lays out the letterhead, a held header with filters, and the rows\' colours', async () => {
    const rai = { buffer: readFileSync('src/assets/rai-group-logo.jpeg'), extension: 'jpeg' };
    const ogc = { buffer: readFileSync('src/assets/ogc-monitoring-logo.png'), extension: 'png' };
    const head = ['Date', 'Reg No', 'Customer name', 'Destination', 'Current location', 'Departure', 'Arrived at customer', 'Left customer', 'Arrived at yard', 'TAT', 'Delivered'];
    const body = [
      ['11.11.2026', 'KCW 475E', 'KISUMU BYPASS', 'Kisumu', 'D249, Sidindi, Ugunja', '11.11.2026 06:55:46', '11.11.2026 12:20:58', '11.11.2026 12:31:02', '', '', 'Yes'],
      ['11.11.2026', 'KCW 475E', 'AHERO DRIVE', 'Ahero', 'D249, Sidindi, Ugunja', '11.11.2026 06:55:46', '', '', '', '', 'No'],
      ['11.11.2026', 'KDM 138L', 'MOONLIGHT EXPRESS LIMITED, NAKURU', 'Nakuru', 'MORL', '11.11.2026 08:38:36', '11.11.2026 08:49:24', '11.11.2026 08:55:10', '11.11.2026 14:27:15', '5 h 49 min', 'Yes'],
    ];
    const wb = buildWorkbook(ExcelJS, { head, body, title: 'Deliveries Finished Goods', fleet: 'Menengai Oil Refineries Ltd',
      fills: ['#ffff00', '#ff0000', '#ffff00'], now: Date.parse('2026-11-11T18:50:00+03:00') }, { rai, ogc });
    const ws = wb.worksheets[0];
    expect(ws.getCell(6, 1).value).toBe('DELIVERIES FINISHED GOODS');
    const headRow = ws.views[0].ySplit;
    expect(ws.getCell(headRow, 3).value).toBe('Customer name');
    expect(ws.getCell(headRow, 1).fill.fgColor.argb).toBe('FF1F3A5F');
    expect(ws.getCell(headRow + 2, 3).fill.fgColor.argb).toBe('FFFF0000');
    expect(ws.autoFilter.from.row).toBe(headRow);
    expect(ws.getImages()).toHaveLength(2);
    const buf = await wb.xlsx.writeBuffer();
    const out = globalThis.process?.env?.OUT;
    if (out) writeFileSync(out, new Uint8Array(buf));
    expect(buf.byteLength).toBeGreaterThan(5000);
  });
  it('the Excel button takes the rows the report\'s CSV handler gives, and no CSV is saved', async () => {
    const saved = [];
    globalThis.document = { createElement: () => ({ click() { saved.push(this.download); }, set download(v) { saved.push(v); } }), body: { appendChild() {}, removeChild() {} }, title: 'Rai Operations | Menengai' };
    await exportExcelVia(() => downloadTableCsv({ head: ['Plate', 'Km'], body: [['KDE 268P', '12.5']], filenameSlug: 'unit-trips' }));
    delete globalThis.document;
    expect(saved.filter(Boolean)).toHaveLength(1);
    expect(saved.filter(Boolean)[0]).toMatch(/^unit-trips-\d{4}-\d{2}-\d{2}\.xlsx$/);
  });
  it('puts each heading over its data: centred over a column of numbers, left over words (16 Nov 2026)', () => {
    // AI Alarm Distribution, as its CSV handler hands it over: numbers come as numbers
    const head = ['Device Name', 'Total', 'Fatigue Driving', 'Phone Call', 'No Seat Belt'];
    const body = [['KDK 821G', 21, 1, 0, 20], ['KDK 823Z', 11, 8, 3, 0], ['KDW 813Z', 6, 1, 0, 5]];
    const ws = buildWorkbook(ExcelJS, { head, body, title: 'Alarm Distribution', now: Date.parse('2026-11-16T10:15:00+03:00') }).worksheets[0];
    const headRow = ws.views[0].ySplit;
    const align = (r, c) => ws.getCell(r, c).alignment.horizontal;
    for (let c = 1; c <= head.length; c++) expect(align(headRow, c)).toBe(align(headRow + 1, c));
    expect(align(headRow, 1)).toBe('left');
    for (let c = 2; c <= head.length; c++) expect(align(headRow, c)).toBe('center');
  });

  it('counts a column as numbers despite blanks and dashes, but not with words in it', () => {
    expect(numericColumn([['a', 3], ['b', '–'], ['c', ''], ['d', '12.5']], 1)).toBe(true);
    expect(numericColumn([['a', 3], ['b', 'No data']], 1)).toBe(false);
    expect(numericColumn([['a', '-'], ['b', '']], 1)).toBe(false);
    expect(numericColumn([['KDE 268P'], ['KDM 138L']], 0)).toBe(false);
  });

  it('reads short and long colours, and drops what Excel would call broken', () => {
    expect(argb('#fff')).toBe('FFFFFFFF');
    expect(argb('#ff0000')).toBe('FFFF0000');
    expect(argb('red')).toBeNull();
    expect(argb('rgba(0,0,0,.1)')).toBeNull();
  });
  it('keeps columns to their cap after stretching to the page', () => {
    const w = widthsFor([['a', 'b']], 2);
    expect(Math.max(...w)).toBeLessThanOrEqual(60);
    expect(widthsFor([Array.from({ length: 40 }, () => 'x')], 40).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(PAGE_WIDTH);
  });
  it('says so when a CSV handler gave no rows, and never saves a CSV in its place', async () => {
    await expect(exportExcelVia(() => undefined)).rejects.toThrow(/no rows/);
    await expect(exportExcelVia(() => Promise.resolve().then(() => {}))).rejects.toThrow(/later/);
  });
  it('a handler that waits saves into the Excel file through exportLater, and a CSV click stays a CSV', async () => {
    const saved = [];
    globalThis.document = { createElement: () => ({ click() {}, set download(v) { saved.push(v); } }), body: { appendChild() {}, removeChild() {} }, title: '' };
    globalThis.URL.createObjectURL ??= () => 'blob:x';
    let ready;
    const read = new Promise((r) => { ready = r; });
    const handler = (slug) => () => {
      const run = exportLater();
      return read.then(() => run(() => downloadTableCsv({ head: ['Plate'], body: [['KTCC 787D']], filenameSlug: slug })));
    };
    const excel = exportExcelVia(handler('waited'));
    const csv = handler('plain')();
    ready();
    await excel;
    await csv;
    delete globalThis.document;
    expect(saved.find((n) => n.startsWith('waited'))).toMatch(/\.xlsx$/);
    expect(saved.find((n) => n.startsWith('plain'))).toMatch(/\.csv$/);
  });
  it('a CSV saved after the Excel click is a CSV, not taken into the Excel file', async () => {
    const saved = [];
    globalThis.document = { createElement: () => ({ click() {}, set download(v) { saved.push(v); } }), body: { appendChild() {}, removeChild() {} }, title: '' };
    globalThis.URL.createObjectURL ??= () => 'blob:x';
    const pending = exportExcelVia(() => downloadTableCsv({ head: ['Plate'], body: [['KDE 268P']], filenameSlug: 'one' }));
    downloadTableCsv({ head: ['Plate'], body: [['KCS 078M']], filenameSlug: 'two' });
    await pending;
    delete globalThis.document;
    expect(saved.find((n) => n.startsWith('two'))).toMatch(/\.csv$/);
    expect(saved.find((n) => n.startsWith('one'))).toMatch(/\.xlsx$/);
  });
  it('the probe export, which writes its own CSV, gives Excel its columns', async () => {
    const saved = [];
    globalThis.document = { createElement: () => ({ click() {}, set download(v) { saved.push(v); } }), body: { appendChild() {}, removeChild() {} }, title: '' };
    await exportExcelVia(() => downloadProbeCsv([{ plate: 'KDE 268P' }], { filenameSlug: 'probes' }));
    delete globalThis.document;
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatch(/^probes-.*\.xlsx$/);
  });
  it('a document table with colours like #fff and no rows still makes a file', async () => {
    const doc = { title: 'Probe Report', meta: [{ label: 'Fleet', value: 'Sukari & Co' }], blocks: [
      { kind: 'table', head: ['Grouping', 'Direction'], rows: [[{ text: 'VS - KDE 125E', fill: '#fff' }, { text: 'On delivery' }]] },
      { kind: 'table', head: ['Empty'] },
    ] };
    const wb = buildWorkbook(ExcelJS, { doc, fleet: 'Sukari & Co' });
    const ws = wb.worksheets[0];
    expect(ws.headerFooter.oddFooter).toContain('Sukari && Co');
    const buf = await wb.xlsx.writeBuffer();
    expect(buf.byteLength).toBeGreaterThan(3000);
  });

  it('gives each sheet its own tab when it carries its own document', async () => {
    const { workbookRows } = await import('./xlsxExport');
    const docOf = (title, plate) => ({ title, meta: [{ label: 'Sheet', value: title }], blocks: [
      { kind: 'table', head: ['Reg No', 'Variance'], rows: [[{ text: plate }, { text: '1.44' }]] },
    ] });
    const o = { doc: docOf('Sigona', 'KAT 486Q'), sheetName: 'Sigona', fleet: 'Aquamist Ltd',
                sheets: [{ name: 'Msa', doc: docOf('Msa', 'KBN 043A') }] };
    const wb = buildWorkbook(ExcelJS, o);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Sigona', 'Msa']);
    // Each tab holds its own sheet's rows, not the other's
    const text = (ws) => ws.getSheetValues().flat().map((v) => cellValue(v)).join(' ');
    expect(text(wb.worksheets[0])).toContain('KAT 486Q');
    expect(text(wb.worksheets[0])).not.toContain('KBN 043A');
    expect(text(wb.worksheets[1])).toContain('KBN 043A');
    // The work counted covers every tab, so the progress bar does not stop short
    expect(workbookRows(o)).toBe(workbookRows({ doc: o.doc }) + workbookRows({ doc: o.sheets[0].doc }));
  });
});

describe('a column the reader fills in (Driver conduct, operator 24 Nov 2026)', () => {
  const head = ['Vehicle', 'Harsh braking', 'Total', 'Follow-up'];
  const body = [['KAU 374Y', 0, 26, 'Pending'], ['KBT 313D', 2, 2, 'No case']];
  const list = ['Pending', 'Driver called', 'Verbal warning'];

  it('finds the column by its heading', () => {
    expect(inputsAt(head, { 'Follow-up': { list } })).toEqual({ 3: { list } });
    expect(inputsAt(head, { Missing: { list } })).toBeNull();
    expect(inputsAt(head, null)).toBeNull();
  });

  it('shades each Follow-up cell, unlocks it and gives it a pick list that still takes any words', async () => {
    const wb = buildWorkbook(ExcelJS, { head, body, title: 'Behaviour Aquamist', inputs: { 'Follow-up': { list, prompt: 'Pick the action taken, or type the response' } } });
    const ws = wb.worksheets[0];
    const cells = [];
    ws.eachRow((row) => row.eachCell((c) => { if (c.value === 'Pending' || c.value === 'No case') cells.push(c); }));
    expect(cells).toHaveLength(2);
    for (const c of cells) {
      expect(c.dataValidation).toMatchObject({ type: 'list', allowBlank: true, formulae: ['"Pending,Driver called,Verbal warning"'], showErrorMessage: false });
      expect(c.protection).toEqual({ locked: false });
      expect(c.fill.fgColor.argb).toBe('FFFFF8DC');
    }
    // The other columns are as before: no list
    ws.eachRow((row) => row.eachCell((c) => { if (c.value === 'KAU 374Y') expect(c.dataValidation).toBeUndefined(); }));
    // And it survives the round trip through a real .xlsx
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(await wb.xlsx.writeBuffer());
    let found = 0;
    back.worksheets[0].eachRow((row) => row.eachCell((c) => { if (c.value === 'Pending' && c.dataValidation?.type === 'list') found += 1; }));
    expect(found).toBe(1);
  });

});

describe('the details at the top of the Excel file (operator, 24 Nov 2026)', () => {
  it('carries the period and the dashcam alarms’ stretch', () => {
    const ws = buildWorkbook(ExcelJS, { head: ['Vehicle', 'Total'], body: [['KAU 374Y', 1]], title: 'Behaviour Aquamist', fleet: 'Aquamist Ltd',
      meta: [['Period', '1 Nov 2026 – 24 Nov 2026'], ['Dashcam alarms', '10 Nov 2026 14:05 to 24 Nov 2026 14:12']] }).worksheets[0];
    const pairs = [];
    ws.eachRow((row) => { const a = row.getCell(1).value; const b = row.getCell(2).value; if (a && b) pairs.push([a, b]); });
    expect(pairs).toEqual(expect.arrayContaining([['Period', '1 Nov 2026 – 24 Nov 2026'], ['Dashcam alarms', '10 Nov 2026 14:05 to 24 Nov 2026 14:12']]));
  });

  it('says when it was made on the right, beside the title, not among the details (operator, 8 Dec 2026)', () => {
    const head = ['Vehicle', 'Total'];
    const ws = buildWorkbook(ExcelJS, { head, body: [['KAU 374Y', 1]], title: 'TAT Fuel', fleet: 'West Kenya Sugar Ltd',
      meta: [['Period', '7 to 8 December 2026']], now: Date.parse('2026-12-08T08:41:00+03:00') }).worksheets[0];
    expect(ws.getCell(6, 1).value).toBe('TAT FUEL');
    expect(ws.getCell(6, head.length).value).toBe('Generated 08/12/2026 08:41');
    const labels = [];
    for (let r = 7; r < ws.views[0].ySplit; r++) if (ws.getCell(r, 1).value) labels.push(ws.getCell(r, 1).value);
    expect(labels).toEqual(['Fleet', 'Period', 'Rows']);
  });
});

describe('the Follow-up column, room for the onsite team’s feedback (operator, 24 Nov 2026)', () => {
  it('is wide and carries its own heading in the file; the other columns keep theirs', () => {
    const head = ['Vehicle', 'Type', 'Driver', 'Harsh acceleration', 'Harsh braking', 'Harsh cornering', 'No seatbelt', 'On phone', 'Camera covered', 'Total', 'Follow-up'];
    const ws = buildWorkbook(ExcelJS, { head, body: [['KAT 486Q', 'TRUCK', '', 0, 0, 0, 8, 2, 0, 10, 'Pending']], title: 'Behaviour Aquamist',
      inputs: { 'Follow-up': { heading: 'Follow-up (Record your response)', width: 60, list: ['Pending'] } } }).worksheets[0];
    const heads = [];
    ws.eachRow((row) => { if (row.getCell(1).value === 'Vehicle') row.eachCell((c) => heads.push(c.value)); });
    expect(heads).toEqual([...head.slice(0, -1), 'Follow-up (Record your response)']);
    const widths = head.map((_, i) => ws.getColumn(i + 1).width);
    expect(widths.at(-1)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...widths.slice(0, -1))).toBeLessThan(widths.at(-1));
  });
});

describe('buildWorkbook progress', () => {
  it('counts the rows of every sheet, and says how far it has got', async () => {
    const { default: ExcelJS } = await import('exceljs');
    const { workbookRows } = await import('./xlsxExport');
    const body = Array.from({ length: 1200 }, (_, i) => [`KDA ${i}X`, i]);
    const o = { head: ['Plate', 'N'], body, title: 'Bench', sheets: [{ name: 'Two', body: body.slice(0, 300) }] };
    expect(workbookRows(o)).toBe(1500);
    const seen = [];
    const wb = buildWorkbook(ExcelJS, o, {}, (p) => seen.push(p));
    expect(wb.worksheets).toHaveLength(2);
    expect(seen.at(-1)).toEqual({ done: 1500, total: 1500 });
    expect(seen.map((p) => p.done)).toEqual([...seen.map((p) => p.done)].sort((a, b) => a - b));
  });

  it('takes a table too long to spread into Math.max', async () => {
    const { default: ExcelJS } = await import('exceljs');
    const body = Array.from({ length: 150_000 }, () => ['a']);
    expect(() => buildWorkbook(ExcelJS, { head: ['A'], body, title: 'Long' })).not.toThrow();
  });
});
