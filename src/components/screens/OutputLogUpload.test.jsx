/** What the output log's button and panel show in each state. Tests run in node (no jsdom), so its clicks are not driven here. */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OutputLogView } from './OutputLogUpload';

const entry = { day: '2026-12-30', machine: 'MTR 10', actual: 3, unit: 'trips', sheet: 'LOG', row: 12 };
const none = { entries: [], lastSaved: null, maySave: true };
const show = (props) => renderToStaticMarkup(<OutputLogView monthLabel="December 2026" log={none} open onOpen={() => {}} {...props} />);
const text = (props) => show(props).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

describe('the output log button and panel', () => {
  const saved = { entries: [entry, { ...entry, day: '2026-12-29' }], lastSaved: { fileName: 'a.xlsx', by: 'Ann', at: '2026-12-31T10:00:00Z' } };

  it('is not shown to a person who may not save it, nor while that is not known', () => {
    const held = [{ ...entry, why: 'no-plan', plan: null }];
    expect(show({ log: { ...saved, maySave: false }, held })).toBe('');
    expect(show({ log: null, held })).toBe('');
  });

  it('closed, is one button saying what the month has', () => {
    expect(text({ open: false })).toBe('|Output log|None|');
    expect(text({ open: false, log: { ...saved, maySave: true } })).toBe('|Output log|2 days|');
  });

  it('says what is saved for the month', () => {
    expect(text({})).toContain('No output log has been uploaded for this month.');
    const t = text({ log: { ...saved, maySave: true } });
    for (const words of ['Entries|2', 'Days|29–30 Dec', 'File|a.xlsx', 'Uploaded|Ann, 31 Dec', 'Upload updated file']) expect(t).toContain(words);
    expect(t).not.toContain('Left out');
  });

  it('shows what the file holds before it is saved', () => {
    const t = text({ file: { name: 'log.xlsx', entries: saved.entries, days: ['2026-12-29', '2026-12-30'], blank: 5, undated: 1 } });
    for (const words of ['Check before saving', 'log.xlsx', 'Entries|2', 'Days|2', 'Output blank|5', 'Date missing|1', '29 Dec 2026 to 30 Dec 2026. Entries already saved for these days will be replaced.', '|Cancel|Save|']) expect(t).toContain(words);
  });

  it('shows an error, and holds its buttons while it works', () => {
    expect(show({ note: { error: 'The file is over 15 MB.' } })).toMatch(/role="alert">.*The file is over 15 MB\./);
    expect(show({ note: { busy: 'Reading…' } })).toMatch(/disabled=""[^>]*>.*Reading…/);
    const html = show({ note: { busy: 'Saving…' }, file: { name: 'log.xlsx', entries: saved.entries, days: ['2026-12-29'], blank: 0, undated: 0 } });
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it('lists each entry left out of the report with its reason and its row in the workbook', () => {
    const t = text({ log: { ...saved, maySave: true }, held: [
      { ...entry, why: 'no-plan', plan: null },
      { ...entry, row: 20, actual: 5053, unit: 'm²', why: 'high', plan: { quantity: 200, unit: 'm²' } },
      { ...entry, row: 21, why: 'twice', plan: null },
      { ...entry, row: 22, why: 'unit', plan: { quantity: 4, unit: 'ha' } },
    ] });
    for (const words of ['Left out of report|4', 'No approved work plan for this unit on this day', 'Far above the plan (200 m²)', 'Entered more than once for the same plan', 'Unit differs from the plan (ha)', '5,053 m²', '30 Dec, row 20']) expect(t).toContain(words);
  });
});
