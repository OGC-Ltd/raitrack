import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { readFuelSheets, readFuelWorkbook } from './fuelLogFile';

const headers = ['Date', 'Reg No', '', '', '', '', 'Ltrs last fuelled'];

describe('the fuel log Excel', () => {
  it('reads only Sheet1, parses dd/mm/yyyy and Excel dates, and skips unusable rows', () => {
    const got = readFuelSheets([
      { name: 'Sheet1', rows: [
        headers,
        ['05/08/2026', 'KCM 123T', '', '', '', '', '12.5'],
        [new Date(Date.UTC(2026, 7, 6)), 'kcm-123-t', '', '', '', '', 3],
        ['19/09/2023', 'MAIN STORE', '', '', '', '', 80],
        ['05/08/4506', 'KAA 001A', '', '', '', '', 20],
        ['not a date', 'KAA 001A', '', '', '', '', 10],
        ['also not a date', 'KAA 001A', '', '', '', '', '#VALUE!'],
        ['07/08/2026', 'KAA 001A', '', '', '', '', 'N/A'],
      ] },
      { name: '2023', rows: [headers, ['10/08/2023', 'KAA 001A', '', '', '', '', 4]] },
      { name: 'Sheet8', rows: [
        ['DATE', '2026-12-17'],
        ['Date', 'Reg No', '', '', '', '', 'Ltrs last fuelled'],
        ['KCL 016Z', '19/09/2023', '', '', '', '', 15],
      ] },
      { name: 'Empty', rows: [['Notes']] },
    ]);

    expect(got.rows).toEqual([
      { day: '2026-08-05', plateKey: 'KCM123T', litres: 12.5 },
      { day: '2026-08-06', plateKey: 'KCM123T', litres: 3 },
    ]);
    expect(got.read).toBe(2);
    expect(got.skipped).toEqual({ noDate: 2, outOfRange: 1, noLitres: 2, noUnit: 1, sheets: 3 });
    expect(got.sheets).toEqual([
      { name: 'Sheet1', status: 'read', read: 2, skipped: 5 },
      { name: '2023', status: 'skipped', read: 0, skipped: 1, reason: 'Not selected; Sheet1 is the master sheet' },
      { name: 'Sheet8', status: 'skipped', read: 0, skipped: 1, reason: 'Rows do not align with the header columns' },
      { name: 'Empty', status: 'skipped', read: 0, skipped: 1, reason: 'No REG NO header' },
    ]);
  });

  it('keeps Sheet1 numbers as actual litres and reads a real xlsx in the browser path', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Sheet1');
    sheet.addRow(headers);
    sheet.addRow([new Date(Date.UTC(2026, 11, 10)), 'KCM 123T', '', '', '', '', 125.75]);
    workbook.addWorksheet('2023').addRow(['Not this sheet']);

    const got = await readFuelWorkbook(await workbook.xlsx.writeBuffer());

    expect(got.rows).toEqual([{ day: '2026-12-10', plateKey: 'KCM123T', litres: 125.75 }]);
    expect(got.sheets.map(({ name, status }) => [name, status])).toEqual([
      ['Sheet1', 'read'],
      ['2023', 'skipped'],
    ]);
  });

  it('counts out-of-window and nonnumeric litres separately, without treating either as zero', () => {
    const got = readFuelSheets([{ name: 'Sheet1', rows: [
      headers,
      ['03/01/1900', 'KAA 001A', '', '', '', '', 0],
      ['01/01/2026', 'KAA 001A', '', '', '', '', '#VALUE!'],
      ['02/01/2026', 'KAA 001A', '', '', '', '', '1,250.5'],
    ] }]);

    expect(got.rows).toEqual([{ day: '2026-01-02', plateKey: 'KAA001A', litres: 1250.5 }]);
    expect(got.skipped.outOfRange).toBe(1);
    expect(got.skipped.noLitres).toBe(1);
  });
});
