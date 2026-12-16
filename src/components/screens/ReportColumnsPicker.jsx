/*
 * Which columns the printed report carries (operator, 16 Dec 2026: "before
 * generating, can I have an option that I can use to print only specific
 * columns I'm interested in").
 *
 * The PDF, the JPEG and the preview follow it. The table on screen, the CSV
 * and the Excel file do not: those are the whole record, and someone reading
 * the page should not find columns missing because a colleague narrowed a
 * print. It starts complete every time it is opened, so nobody sends a report
 * short of a column because of a choice made weeks ago.
 *
 * A column marked `keep` (the registration) cannot be turned off — figures
 * with nothing to say which unit they belong to are not a report.
 */

import { useEffect, useRef, useState } from 'react';

export default function ReportColumnsPicker({ columns, value, onChange, guard, disabled = false }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  // Click away or Escape closes it, as the other menus on the page do.
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);

  const chosen = new Set(value);
  const all = columns.map((c) => c.key);
  const out = columns.filter((c) => !c.keep && !chosen.has(c.key)).length;
  // An edited sheet is drawn from the edits, so a change of columns goes
  // through the editor's guard exactly as a change of units does.
  const set = (next) => (guard ? guard('Print other columns', () => onChange(next)) : onChange(next));
  const toggle = (key) => set(chosen.has(key) ? value.filter((k) => k !== key) : all.filter((k) => chosen.has(k) || k === key));

  return (
    <div className="rpt-cols" ref={box}>
      <button
        type="button"
        className={'sp4-action-btn rpt-cols__btn' + (out ? ' rpt-cols__btn--on' : '')}
        aria-expanded={open}
        aria-haspopup="true"
        disabled={disabled}
        title="Which columns the PDF, the JPEG and the preview carry. The table, the CSV and the Excel file keep them all"
        onClick={() => setOpen((v) => !v)}
      >
        <i className="ti ti-columns-3" aria-hidden="true" />
        {' '}Columns{out ? ` (${columns.length - out} of ${columns.length})` : ''}
      </button>
      {open && (
        <div className="rpt-cols__menu" role="group" aria-label="Columns in the printed report">
          <p className="rpt-cols__note">In the PDF, the JPEG and the preview. The table, CSV and Excel keep every column.</p>
          <ul className="rpt-cols__list">
            {columns.map((c) => (
              <li key={c.key}>
                <label className={'rpt-cols__row' + (c.keep ? ' rpt-cols__row--fixed' : '')}>
                  <input
                    type="checkbox"
                    checked={c.keep || chosen.has(c.key)}
                    disabled={c.keep}
                    onChange={() => toggle(c.key)}
                  />
                  <span>{c.label}</span>
                  {c.keep && <span className="rpt-cols__always">always</span>}
                </label>
              </li>
            ))}
          </ul>
          <div className="rpt-cols__foot">
            <button type="button" className="sp4-ghost-btn" onClick={() => set(all)} disabled={!out}>Every column</button>
          </div>
        </div>
      )}
    </div>
  );
}
