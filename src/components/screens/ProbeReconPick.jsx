/*
 * Asked after a sheet is picked for reconciling (Fuel Filled › Reconcile a sheet).
 *
 * A workbook often holds the same columns on several sheets — Aquamist's has
 * Sigona, Sigona (2) and two Combine Transactions, four of them (2026-12-01:
 * the upload silently took the first, a 925-row copy ending 19 Jan 2026, and
 * the operator's 4,588-row sheet was never touched, so its cells came back
 * blank). So the sheets are named here rather than guessed.
 *
 * More than one can be reconciled at once (operator, 2026-12-01: Sigona and
 * Msa, two stations' records in one book). They are read together, the filled
 * workbook comes back with each tab written, and the report runs them on in
 * order with a total per sheet. The days can be narrowed: rows outside them
 * are left as they are.
 */

import { useState } from 'react';
import { dmyOf } from '../../lib/probeRecon';
import './ProbeReconPick.css';

const fmt = (n) => n.toLocaleString('en-GB');
const span = (s) => (s.from ? (s.from === s.to ? dmyOf(s.from) : `${dmyOf(s.from)} – ${dmyOf(s.to)}`) : 'no dated rows');
/** The days all the chosen sheets cover between them. */
const union = (chosen) => ({
  from: chosen.map((s) => s.span.from).filter(Boolean).sort()[0] ?? null,
  to: chosen.map((s) => s.span.to).filter(Boolean).sort().at(-1) ?? null,
});

export default function ProbeReconPick({ sheets, skipped = [], onCancel, onRun }) {
  // The fullest sheet is the one meant, far more often than the first
  const [on, setOn] = useState(() => {
    const best = sheets.reduce((b, s, i) => (s.items.length > sheets[b].items.length ? i : b), 0);
    return new Set([sheets[best].name]);
  });
  const chosen = sheets.filter((s) => on.has(s.name));
  const [days, setDays] = useState(() => union(chosen));
  const [markOther, setMarkOther] = useState(true);

  const toggle = (name) => {
    // Never none: unticking the last one is not a state the reader can do anything with
    const next = new Set(on);
    if (next.has(name) && next.size > 1) next.delete(name); else next.add(name);
    setOn(next);
    setDays(union(sheets.filter((s) => next.has(s.name))));
  };
  const whole = union(chosen);
  const inDays = (s) => s.items.filter((it) => (!days.from || it.day >= days.from) && (!days.to || it.day <= days.to)).length;
  const rows = chosen.reduce((n, s) => n + inDays(s), 0);
  const full = days.from === whole.from && days.to === whole.to;

  return (
    <div className="prp" role="dialog" aria-labelledby="prp-title"
         onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); onCancel(); } }}>
      <div className="prp__body">
        <p className="prp__title" id="prp-title">
          {sheets.length > 1 ? 'Which sheets, and which days?' : 'Which days?'}
        </p>

        {sheets.length > 1 && (
          <table className="prp__sheets">
            <thead><tr><th scope="col" /><th scope="col">Sheet</th><th scope="col" className="prp__num">Rows</th><th scope="col">Days</th></tr></thead>
            <tbody>
              {sheets.map((s) => (
                <tr key={s.name} className={on.has(s.name) ? 'prp__row prp__row--on' : 'prp__row'} onClick={() => toggle(s.name)}>
                  <td><input type="checkbox" checked={on.has(s.name)} onChange={() => toggle(s.name)} aria-label={s.name} /></td>
                  <td>{s.name}</td>
                  <td className="prp__num">{fmt(s.items.length)}</td>
                  <td>{span(s.span)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="prp__days">
          <label>From <input type="date" value={days.from ?? ''} min={whole.from ?? undefined} max={days.to ?? undefined}
                             onChange={(e) => setDays((d) => ({ ...d, from: e.target.value || null }))} /></label>
          <label>To <input type="date" value={days.to ?? ''} min={days.from ?? undefined} max={whole.to ?? undefined}
                           onChange={(e) => setDays((d) => ({ ...d, to: e.target.value || null }))} /></label>
          {!full && <button type="button" className="prp__all" onClick={() => setDays(whole)}>All days</button>}
        </div>
        <p className="prp__note">
          Rows outside these days are left as they are.
          {chosen.length > 1 && ` The filled workbook keeps every tab; ${fmt(chosen.length)} are written.`}
        </p>

        {skipped.length > 0 && (
          <details className="prp__skipped">
            <summary>{fmt(skipped.length)} {skipped.length === 1 ? 'sheet was' : 'sheets were'} not read</summary>
            <ul>
              {skipped.map((s) => <li key={s.name}><b>{s.name}</b> — {s.why}</li>)}
            </ul>
          </details>
        )}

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
        <button type="button" className="sp4-submit-btn" disabled={!rows} onClick={() => onRun(chosen, days, { markOther })}>
          Reconcile {fmt(rows)} {rows === 1 ? 'row' : 'rows'}
        </button>
      </div>
    </div>
  );
}
