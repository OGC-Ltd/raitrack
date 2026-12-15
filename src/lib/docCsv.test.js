import { describe, it, expect } from 'vitest';
import { docCsv, docTabs, docSlug } from './docCsv';

describe('a report document as CSV', () => {
  it('lists the details, sections, figures, tables and notes in order', () => {
    const doc = {
      title: 'MOVEMENTS REPORT', reportNo: 'MV-1', date: '04.11.2026', docName: 'Movements Report Menengai 2026-11-04',
      meta: [{ label: 'Fleet', value: 'Menengai' }],
      blocks: [
        { kind: 'h2', title: '1. Overview' }, { kind: 'figures', items: [{ label: 'Vehicles', value: '7' }] },
        { kind: 'h2', title: 'Van Sales', aside: '2 vehicles' },
        { kind: 'table', cols: [{}, {}], head: ['Grouping', 'Direction'], rows: [[{ text: 'VS - KDE 125E', fill: '#fff' }, { text: 'On delivery' }]] },
        { kind: 'pair', halves: [{ title: 'Left', body: { kind: 'none', text: 'None' } }] },
        { kind: 'note', text: 'Places from the platform.' }, { kind: 'note', text: '  ' },
        { kind: 'handover', lines: ['All well', ''], signatures: [] },
      ],
    };
    const { head, body } = docCsv(doc);
    expect(head).toEqual(['MOVEMENTS REPORT']);
    expect(body).toEqual([
      ['Fleet', 'Menengai'], ['Date', '04.11.2026'], ['Report no.', 'MV-1'],
      [], ['1. Overview'], ['Vehicles', '7'],
      [], ['Van Sales (2 vehicles)'], ['Grouping', 'Direction'], ['VS - KDE 125E', 'On delivery'],
      ['Left'], ['None'], ['Places from the platform.'], [], ['Handover'], ['All well'],
    ]);
    expect(docSlug(doc)).toBe('movements-report-menengai-2026-11-04');
  });
});

describe('a report document broken into Excel tabs', () => {
  const table = (plate) => ({ kind: 'table', head: ['Grouping', 'Distance'], rows: [[plate, '12.0 km']] });
  const doc = {
    title: 'MOVEMENT REPORT', docName: 'Movement Report MV-1', meta: [{ label: 'Fleet', value: 'Sukari' }],
    blocks: [
      { kind: 'bar', title: 'Saloons \u00b7 14 Nov 2026', aside: '00:00hrs \u2013 00:00hrs' }, table('KAV 138S'),
      { kind: 'bar', title: 'Plant \u00b7 14 Nov 2026', aside: '00:00hrs \u2013 00:00hrs' }, table('KDL 098X'),
      { kind: 'bar', title: 'Saloons \u00b7 15 Nov 2026', aside: '00:00hrs \u2013 00:00hrs' }, table('KAV 138S'),
    ],
  };

  it('gives one tab per band, each holding its own band and table', () => {
    const t = docTabs(doc);
    expect(t.sheetName).toBe('Saloons 14 Nov 2026');
    expect(t.sheets.map((x) => x.name)).toEqual(['Plant 14 Nov 2026', 'Saloons 15 Nov 2026']);
    expect(t.doc.blocks).toHaveLength(2);
    expect(t.sheets[0].doc.blocks[1].rows[0][0]).toBe('KDL 098X');
  });

  it('keeps the whole run\u2019s details on every tab, so a tab stands on its own', () => {
    const t = docTabs(doc);
    for (const d of [t.doc, ...t.sheets.map((x) => x.doc)]) {
      expect(d.title).toBe('MOVEMENT REPORT');
      expect(d.meta).toEqual([{ label: 'Fleet', value: 'Sukari' }]);
    }
  });

  it('keeps the CSV one flat sheet, since a CSV has no tabs', () => {
    expect(docTabs(doc).body).toEqual(docCsv(doc).body);
  });

  it('leaves a document with one band or none exactly as it was', () => {
    const one = { ...doc, blocks: doc.blocks.slice(0, 2) };
    expect(docTabs(one).sheets).toBeUndefined();
    expect(docTabs({ ...doc, blocks: [doc.blocks[1]] }).sheets).toBeUndefined();
  });

  it('carries anything above the first band onto the first tab', () => {
    const withTop = { ...doc, blocks: [{ kind: 'h2', title: 'Overview' }, ...doc.blocks] };
    expect(docTabs(withTop).doc.blocks[0]).toMatchObject({ kind: 'h2', title: 'Overview' });
    expect(docTabs(withTop).sheetName).toBe('Saloons 14 Nov 2026');
  });
});
