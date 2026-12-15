// The Excel file really does come out with one tab per sheet given (operator, 15 Dec
// 2026, twice: first a month of Movements as one long list, then tabs by date where
// he wanted them by site). The rest of the suite checks the document; this checks the
// workbook itself, through ExcelJS, because that is where both faults were seen.
import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { buildWorkbook, workbookRows } from './xlsxExport';

const table = (plate) => ({
  kind: 'table', head: ['Grouping', 'Distance'],
  cols: [{ w: 0, wrap: true }, { w: 15, align: 'right' }],
  rows: [[{ text: plate }, { text: '12.0 km' }]],
});
const doc = (site) => ({
  title: 'MOVEMENT REPORT', docName: `Movement Report ${site}`,
  meta: [{ label: 'Fleet', value: site }],
  blocks: [{ kind: 'h2', title: '1. Overview' }, { kind: 'bar', title: 'Saloons · 14 Nov 2026' }, table(`${site} KAV 138S`)],
});
const SITES = ['Kabras', 'Olepito', 'Naitiri', 'Amuka', 'Khalaba', 'Lake Agro', 'Magut', 'Misikhu', 'Nairobi', 'Selia'];
const bySite = () => ({
  doc: doc(SITES[0]), sheetName: SITES[0], head: ['MOVEMENT REPORT'], body: [],
  sheets: SITES.slice(1).map((s) => ({ name: s, doc: doc(s) })),
});

describe('the Excel workbook’s tabs', () => {
  it('gives one tab per sheet, named for the site, in the order given', () => {
    const wb = buildWorkbook(ExcelJS, bySite(), {});
    expect(wb.worksheets.map((w) => w.name)).toEqual(SITES);
  });

  it('puts each site’s own rows on its own tab', () => {
    const wb = buildWorkbook(ExcelJS, bySite(), {});
    const text = (name) => JSON.stringify(wb.worksheets.find((w) => w.name === name).getSheetValues());
    expect(text('Kabras')).toContain('Kabras KAV 138S');
    expect(text('Kabras')).not.toContain('Olepito KAV 138S');
    expect(text('Naitiri')).toContain('Naitiri KAV 138S');
  });

  it('counts the rows of every tab, not only the first, for the progress bar', () => {
    const one = { doc: doc('Kabras'), sheetName: 'Kabras', head: ['MOVEMENT REPORT'], body: [] };
    expect(workbookRows(bySite())).toBeGreaterThan(workbookRows(one));
  });

  it('makes a legal, distinct tab name out of one Excel would refuse', () => {
    const wb = buildWorkbook(ExcelJS, {
      doc: doc('a'), sheetName: 'Lake Agro/Magut', head: ['X'], body: [],
      sheets: [{ name: 'Lake Agro/Magut', doc: doc('b') }, { name: 'A name far longer than Excel will ever allow on a tab', doc: doc('c') }],
    }, {});
    const names = wb.worksheets.map((w) => w.name);
    expect(names[0]).not.toContain('/');
    expect(names[1]).not.toBe(names[0]);
    expect(names.every((n) => n.length <= 31)).toBe(true);
  });

  it('writes a file that opens: the workbook survives a round trip', async () => {
    const wb = buildWorkbook(ExcelJS, bySite(), {});
    const buf = await wb.xlsx.writeBuffer();
    const back = new ExcelJS.Workbook();
    await back.xlsx.load(buf);
    expect(back.worksheets.map((w) => w.name)).toEqual(SITES);
  });
});
