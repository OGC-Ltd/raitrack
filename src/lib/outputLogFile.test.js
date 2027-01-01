import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { readOutputWorkbook } from './outputLogFile';

const HEAD = ['DATE', 'REG NO', 'DEPARTMENT', 'EXPECTED OUTPUT', 'ACTUAL OUTPUT', 'OUTPUT UNITS'];
/** A real workbook's bytes, as the browser hands them over. */
async function book(tabs) {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of tabs) wb.addWorksheet(name).addRows(rows);
  return wb.xlsx.writeBuffer();
}
const d = (day) => new Date(`${day}T00:00:00Z`);

describe('the output log workbook', () => {
  it('reads every tab that is the log, formulas by their result, and keeps where each entry was', async () => {
    const r = await readOutputWorkbook(await book([
      ['Notes', [['Fuel rates'], ['MTR 10', 4]]],
      ['DEC', [['WORK PLAN'], HEAD, [d('2026-12-30'), 'MTR 10', 'TRANSPORT', 4, { formula: '1+2', result: 3 }, 'TRIPS'], [null, 'FT 01', 'TRANSPORT', 2, null, 'TRIPS'], [null, 'EX 18', 'CIVIL', 20, 0, 'M']]],
      ['JAN', [HEAD, [d('2027-01-02'), 'MTR 10', 'TRANSPORT', 4, 4, 'TRIPS']]],
    ]));
    expect(r.sheets).toEqual(['DEC', 'JAN']);
    expect(r.blank).toBe(1);
    expect(r.entries.map((e) => [e.sheet, e.row, e.day, e.machine, e.actual])).toEqual([
      ['DEC', 3, '2026-12-30', 'MTR 10', 3], ['DEC', 5, '2026-12-30', 'EX 18', 0], ['JAN', 2, '2027-01-02', 'MTR 10', 4],
    ]);
  });

  it('an error in a cell is no output, not a figure', async () => {
    const r = await readOutputWorkbook(await book([['LOG', [HEAD, [d('2026-12-30'), 'MTR 10', '', 4, { formula: 'A1/0', result: { error: '#DIV/0!' } }, 'TRIPS']]]]));
    expect(r).toMatchObject({ entries: [], blank: 1 });
  });

  it('is null when no tab is the log', async () => {
    expect(await readOutputWorkbook(await book([['Sheet1', [['DATE', 'PLATE', 'LITRES']]]]))).toBeNull();
  });
});
