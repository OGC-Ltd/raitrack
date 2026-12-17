/*
 * A cell marked red once, in the three files a table can become (operator,
 * 17 Dec 2026: "highlighted in red even when printing pdf or excel").
 *
 * The real artefacts, not the intention: the workbook is built with ExcelJS and
 * its cell read back, and the PDF cell is the object jsPDF-autoTable is handed.
 */
import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { csvField, buildCsv, pdfCell } from './tableExport';
import { buildWorkbook } from './xlsxExport';

const RED = { text: 'No reading over a week', fill: '#fdecea', color: '#b3261e', bold: true };

describe('a styled cell', () => {
  it('is plain text in the CSV, which carries no colour', () => {
    expect(csvField(RED)).toBe('No reading over a week');
    expect(buildCsv(['Fuel probe'], [[RED]])).toBe('Fuel probe\r\nNo reading over a week');
  });

  it('is filled red in the workbook', () => {
    const ws = buildWorkbook(ExcelJS, {
      head: ['Unit', 'Fuel probe'],
      body: [['KCC 386Z', RED]],
      title: 'Unit Status',
      fleet: 'Menengai Oil Refineries Ltd',
      now: Date.parse('2026-12-17T13:00:00+03:00'),
    }).worksheets[0];
    let found = null;
    ws.eachRow((row) => row.eachCell((c) => { if (c.value === 'No reading over a week') found = c; }));
    expect(found).not.toBeNull();
    expect(found.fill.fgColor.argb).toBe('FFFDECEA');
  });

  it('carries its colours into the PDF', () => {
    expect(pdfCell(RED)).toEqual({
      content: 'No reading over a week',
      styles: { fillColor: '#fdecea', textColor: '#b3261e', fontStyle: 'bold' },
    });
  });

  it('leaves an ordinary cell as plain text', () => {
    expect(pdfCell('KCC 386Z')).toBe('KCC 386Z');
    expect(pdfCell(null)).toBe('');
    expect(pdfCell({ text: 'Reporting' })).toBe('Reporting');
  });
});
