/** What the output log's line shows in each state. Tests run in node (no jsdom), so its clicks are not driven here. */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OutputLogView } from './OutputLogUpload';

const entry = { day: '2026-12-30', machine: 'MTR 10', actual: 3, unit: 'trips', sheet: 'LOG', row: 12 };
const none = { entries: [], lastSaved: null, maySave: true };
const show = (props) => renderToStaticMarkup(<OutputLogView monthLabel="December 2026" log={none} {...props} />);

describe('the output log upload', () => {
  const saved = { entries: [entry, { ...entry, day: '2026-12-29' }], lastSaved: { fileName: 'a.xlsx', by: 'Ann', at: '2026-12-31T10:00:00Z' } };

  it('is not shown to a person who may not save it, nor while that is not known', () => {
    const held = [{ ...entry, why: 'no-plan', plan: null }];
    expect(show({ log: { ...saved, maySave: false }, held })).toBe('');
    expect(show({ log: null, held })).toBe('');
  });

  it('says what is saved for the month', () => {
    expect(show({})).toContain('No output log for December 2026.');
    expect(show({ log: { ...saved, maySave: true } })).toMatch(/December 2026: 2 entries on 29–30 Dec\. Last upload a\.xlsx by Ann, /);
  });

  it('shows what the file holds before it is saved', () => {
    const html = show({ file: { name: 'log.xlsx', entries: saved.entries, days: ['2026-12-29', '2026-12-30'], blank: 5, undated: 1 } });
    expect(html).toContain('Save the output log from log.xlsx?');
    expect(html).toContain('2 entries with an actual output on 2 days, 29 Dec 2026 to 30 Dec 2026.');
    expect(html).toContain('5 rows have no actual output');
    expect(html).toContain('1 row has no readable date');
    expect(html).toContain('Entries already saved for these days will be replaced.');
  });

  it('shows an error, and holds the button while it works', () => {
    expect(show({ note: { error: 'The file is over 15 MB.' } })).toMatch(/role="alert">The file is over 15 MB\./);
    expect(show({ note: { busy: 'Reading…' } })).toMatch(/disabled=""[^>]*>.*Reading…/);
  });

  it('lists each entry left out of the report with its reason and its place in the workbook', () => {
    const html = show({ held: [
      { ...entry, why: 'no-plan', plan: null },
      { ...entry, row: 20, actual: 5053, unit: 'm²', why: 'high', plan: { quantity: 200, unit: 'm²' } },
      { ...entry, row: 21, why: 'twice', plan: null },
      { ...entry, row: 22, why: 'unit', plan: { quantity: 4, unit: 'ha' } },
    ] });
    for (const words of ['4 log entries were left out of this report', 'No approved work plan for this unit on this day', 'Far above the plan (200 m²)', 'Entered more than once for the same plan', 'Unit differs from the plan (ha)', 'LOG, 20']) expect(html).toContain(words);
  });
});
