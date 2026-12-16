/**
 * The panel of rows beside the PDF preview (Sensor Monitor → System and
 * Wialon, 16 Dec 2026).
 *
 * The project runs its tests in `node`, not jsdom, so this pins what static
 * markup can prove: the count of what is kept, that a cut row is still listed
 * and marked, and that the cross says which unit it acts on. The figures in
 * the PDF itself are counted from the same `kept` array the component is
 * given, which is why the count line is worth pinning here.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PreviewRows } from './IncidentReport';

const ROWS = [
  { vehicleId: 'v1', plate: 'KDE 023U', name: 'Tanker 1' },
  { vehicleId: 'v2', plate: 'KBV 493K', name: 'Tanker 2' },
  { vehicleId: 'v3', plate: 'KMGB 614S', name: 'Tanker 3' },
];
const SUB = { key: 'sensor', label: 'Sensor', text: (r) => `${r.name} probe` };
const draw = (dropped) => renderToStaticMarkup(
  <PreviewRows rows={ROWS} dropped={new Set(dropped)} onCut={() => {}} onRestore={() => {}}
               onRestoreAll={() => {}} subColumn={SUB} />,
);

describe('the rows beside the PDF preview', () => {
  it('counts every row as kept when nothing has been cut', () => {
    const html = draw([]);
    expect(html).toContain('3 of 3 kept');
    expect(html).not.toContain('taken out');
    // Nothing to put back, so the button is not offered.
    expect(html).not.toContain('Put them all back');
  });

  it('counts what is left, and says how many went', () => {
    const html = draw(['v2']);
    expect(html).toContain('2 of 3 kept, 1 taken out');
    expect(html).toContain('Put them all back');
  });

  it('reads as units, not rows, in the plural and the singular', () => {
    expect(draw(['v1', 'v3'])).toContain('1 of 3 kept, 2 taken out');
  });

  it('keeps a cut row on the list, marked, so it can be put back', () => {
    const html = draw(['v2']);
    expect(html).toContain('KBV 493K');
    expect(html).toContain('mvr-pv-rows__row--out');
    expect(html).toContain('Put KBV 493K back');
    expect(html).toContain('Take KDE 023U out of the report');
  });

  it('names each unit and what its row is about', () => {
    const html = draw([]);
    for (const r of ROWS) {
      expect(html).toContain(r.plate);
      expect(html).toContain(`${r.name} probe`);
    }
  });
});

describe('finding a unit on a long report', () => {
  it('lists every unit before anything is typed', () => {
    const html = draw([]);
    expect(html).toContain('Find a unit…');
    expect(html).not.toContain('matches');
  });

  /* Typing cannot be driven here: tests run in `node`, so the box's own state
     never changes. What the search narrows is the LIST, never the report — the
     count line and the PDF are both built from `rows`, which it does not touch. */
});
