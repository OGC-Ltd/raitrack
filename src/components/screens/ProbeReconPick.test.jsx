import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ProbeReconPick from './ProbeReconPick';
import { daySpan } from '../../lib/probeRecon';

const sheet = (name, days) => {
  const items = days.map((day, i) => ({ row: i, day, plate: 'KAT 486Q', key: 'KAT486Q', qty: 1 }));
  return { name, items, span: daySpan(items) };
};
const html = (sheets) => renderToStaticMarkup(h(ProbeReconPick, { sheets, onCancel: () => {}, onRun: () => {} }));

// Aquamist's workbook, 2026-12-01: four sheets with the same columns, the fullest one last but one
const SIGONA2 = sheet('Sigona (2)', ['2025-11-03', '2026-01-19']);
const SIGONA = sheet('Sigona', ['2025-11-03', '2026-10-27', '2026-12-10']);

describe('the sheet and days panel', () => {
  it('lists every sheet that matched, with its rows and days', () => {
    const out = html([SIGONA2, SIGONA]);
    expect(out).toContain('Which sheets, and which days?');
    expect(out).toContain('Sigona (2)');
    expect(out).toContain('03/11/2025 – 19/01/2026');
    expect(out).toContain('03/11/2025 – 10/12/2026');
  });

  it('starts on the fullest sheet, not the first, and offers its whole span', () => {
    const out = html([SIGONA2, SIGONA]);
    // the 3-row Sigona is chosen over the 2-row Sigona (2) that comes first
    expect(out).toContain('Reconcile 3 rows');
    expect(out).toContain('value="2025-11-03"');
    expect(out).toContain('value="2026-12-10"');
  });

  it('asks only for the days when one sheet matched, and says untouched rows are left alone', () => {
    const out = html([SIGONA]);
    expect(out).toContain('Which days?');
    expect(out).not.toContain('<table');
    expect(out).toContain('Rows outside these days are left as they are.');
  });

  it('counts one row in the singular', () => {
    expect(html([sheet('One', ['2026-10-27'])])).toContain('Reconcile 1 row');
  });

  it('ticks sheets rather than choosing one, so several can go together', () => {
    const out = html([SIGONA2, SIGONA]);
    expect(out).toContain('type="checkbox" aria-label="Sigona (2)"');
    expect(out).toContain('type="checkbox" aria-label="Sigona" checked=""');
    expect(out).not.toContain('type="radio"');
  });

  it('offers to mark other fleets\' units, on by default', () => {
    const out = html([SIGONA]);
    expect(out).toContain('Mark units of other fleets');
    expect(out).toContain('type="checkbox" checked=""');
  });
});
