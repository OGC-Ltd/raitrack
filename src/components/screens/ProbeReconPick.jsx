/*
 * Asked after a sheet is picked for reconciling (Fuel Filled › Reconcile a sheet).
 *
 * A workbook often holds the same columns on several sheets — Aquamist's has
 * Sigona, Sigona (2) and two Combine Transactions, four of them (2026-12-01:
 * the upload silently took the first, a 925-row copy ending 19 Jan 2026, and
 * the operator's 4,588-row sheet was never touched, so its cells came back
 * blank). So the sheet is named here rather than guessed, and the days can be
 * narrowed: rows outside them are left as they are.
 */

import { useState } from 'react';
import { dmyOf } from '../../lib/probeRecon';
import './ProbeReconPick.css';

const fmt = (n) => n.toLocaleString('en-GB');
const span = (s) => (s.from ? (s.from === s.to ? dmyOf(s.from) : `${dmyOf(s.from)} – ${dmyOf(s.to)}`) : 'no dated rows');

export default function ProbeReconPick({ sheets, onCancel, onRun }) {
  // The fullest sheet is the one meant, far more often than the first
  const [pick, setPick] = useState(() => sheets.reduce((best, s, i) => (s.items.length > sheets[best].items.length ? i : best), 0));
  const [days, setDays] = useState(() => sheets[pick].span);
  const [markOther, setMarkOther] = useState(true);

  const sheet = sheets[pick];
  const choose = (i) => { setPick(i); setDays(sheets[i].span); };
  const rows = sheet.items.filter((it) => (!days.from || it.day >= days.from) && (!days.to || it.day <= days.to)).length;
  const whole = days.from === sheet.span.from && days.to === sheet.span.to;

  return (
    <div className="prp" role="dialog" aria-labelledby="prp-title"
         onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); onCancel(); } }}>
      <div className="prp__body">
        <p className="prp__title" id="prp-title">
          {sheets.length > 1 ? 'Which sheet, and which days?' : 'Which days?'}
        </p>

        {sheets.length > 1 && (
          <table className="prp__sheets">
            <thead><tr><th scope="col" /><th scope="col">Sheet</th><th scope="col" className="prp__num">Rows</th><th scope="col">Days</th></tr></thead>
            <tbody>
              {sheets.map((s, i) => (
                <tr key={s.name} className={i === pick ? 'prp__row prp__row--on' : 'prp__row'} onClick={() => choose(i)}>
                  <td><input type="radio" name="prp-sheet" checked={i === pick} onChange={() => choose(i)} aria-label={s.name} /></td>
                  <td>{s.name}</td>
                  <td className="prp__num">{fmt(s.items.length)}</td>
                  <td>{span(s.span)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="prp__days">
          <label>From <input type="date" value={days.from ?? ''} min={sheet.span.from ?? undefined} max={days.to ?? undefined}
                             onChange={(e) => setDays((d) => ({ ...d, from: e.target.value || null }))} /></label>
          <label>To <input type="date" value={days.to ?? ''} min={days.from ?? undefined} max={sheet.span.to ?? undefined}
                           onChange={(e) => setDays((d) => ({ ...d, to: e.target.value || null }))} /></label>
          {!whole && <button type="button" className="prp__all" onClick={() => setDays(sheet.span)}>All days</button>}
        </div>
        <p className="prp__note">Rows outside these days are left as they are.</p>

        <label className="prp__mark">
          <input type="checkbox" checked={markOther} onChange={(e) => setMarkOther(e.target.checked)} />
          Mark units of other fleets
        </label>
        <p className="prp__note">
          A unit this fleet does not hold is looked for in the other fleets you may open. Marked, its row
          is tinted here and in the PDF; either way the Check column names the fleet.
        </p>
      </div>

      <div className="prp__actions">
        <button type="button" className="sp4-ghost-btn" onClick={onCancel}>Cancel</button>
        <button type="button" className="sp4-submit-btn" disabled={!rows} onClick={() => onRun(sheet, days, { markOther })}>
          Reconcile {fmt(rows)} {rows === 1 ? 'row' : 'rows'}
        </button>
      </div>
    </div>
  );
}
