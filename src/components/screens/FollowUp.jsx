/*
 * Follow-up on the Driver conduct tab (lib/followUp): the form that records
 * what was done about a case, and the list operators work down.
 * Plain and professional, the same parts as the incident form (no icons).
 */

import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { actionOptions, incidentWords, isOverdue, escalations, exportCases, importCases, feedbackOptions } from '../../lib/followUp';
import TablePager, { usePager } from '../body/TablePager';
import { vehicleOrDriver } from '../../lib/reportTables';
import { outsideWords } from '../../lib/conductTabs';
import { FollowUpControl } from './ConductShare';

const fmtAt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const fmtDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' });

/** "34 h", "2 d 4 h". */
export function openFor(ms) {
  const h = Math.max(0, Math.floor(ms / 3600_000));
  if (h < 1) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Record what was done about one case, change it, or put it back to pending. */
export function ActionDialog({ kase, onSave, onClose, people = [] }) {
  const titleId = useId();
  const [action, setAction] = useState(kase.action ?? null);
  const [note, setNote] = useState(kase.note ?? '');
  // Who gave the feedback (a site manager, the driver), as the operator types it.
  // The server keeps it apart from who recorded the action (kase.by).
  const [feedbackBy, setFeedbackBy] = useState(kase.feedbackBy ?? '');
  const [tried, setTried] = useState(false);
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The name the case already holds is always among them, so a case recorded
  // before the list existed can be saved without its name being changed.
  const options = useMemo(() => feedbackOptions(people, kase.feedbackBy ?? ''), [people, kase.feedbackBy]);
  // A case recorded under an action no longer offered keeps it, so saving it
  // again cannot rewrite what was actually done.
  const actions = useMemo(() => actionOptions(kase.action ?? null), [kase.action]);
  // Nothing is recorded until all three are there: an action, what the
  // feedback was, and who gave it (operator, 16 Dec 2026).
  const ready = Boolean(action) && note.trim().length > 0 && feedbackBy.trim().length > 0;

  const save = (e) => {
    e.preventDefault();
    setTried(true);
    if (!ready) return;
    onSave({ action, note: note.trim(), feedbackBy: feedbackBy.trim() });
  };

  return (
    <div className="sp4-modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="sp4-modal sp4-modal--narrow oi-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={save} noValidate>
        <div className="sp4-modal-head">
          <h2 id={titleId} className="sp4-repair-title">
            {kase.status === 'done' ? 'Action taken' : 'Record action'}: {kase.plate}
          </h2>
          <button type="button" className="sp4-modal-x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="sp4-modal-body oi-body">
          <dl className="fu-facts">
            <div><dt>Day</dt><dd>{fmtDay.format(Date.parse(`${kase.day}T12:00:00+03:00`))}</dd></div>
            <div><dt>Driver</dt><dd>{kase.driver || 'Not recorded'}</dd></div>
            <div><dt>Incidents</dt><dd>{incidentWords(kase)}</dd></div>
            {kase.status === 'done' && <div><dt>Recorded</dt><dd>{kase.by ? `${kase.by}, ` : ''}{fmtAt.format(kase.actedAt)}</dd></div>}
          </dl>

          <div className="oi-field">
            <span className="oi-label" id={`${titleId}-a`}>Action taken</span>
            <div className="oi-seg oi-seg--wrap" role="radiogroup" aria-labelledby={`${titleId}-a`}>
              {actions.map((a, i) => (
                <button key={a} type="button" role="radio" aria-checked={action === a} ref={i === 0 ? first : undefined}
                        className={`oi-seg__opt${action === a ? ' oi-seg__opt--on' : ''}`} onClick={() => setAction(a)}>{a}</button>
              ))}
            </div>
          </div>

          <label className="oi-field">
            <span className="oi-label">Feedback received</span>
            <textarea className="sp4-textarea" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)}
                      placeholder="Driver called and warned" />
          </label>

          <label className="oi-field">
            <span className="oi-label">Feedback provided by</span>
            {options.length === 0 ? (
              /* No list and no name ever used here — a new organisation, or
                 the list could not be read. The plain box rather than a
                 dropdown of nothing: feedback is needed before an action can
                 be saved, so an empty list must never stop the work. */
              <input className="sp4-input" type="text" maxLength={200} value={feedbackBy} onChange={(e) => setFeedbackBy(e.target.value)}
                     placeholder="Name of person who provided the feedback, e.g. Site Manager" />
            ) : (
              /* The list only (operator, 16 Dec 2026): there is no "Someone
                 else…" now that an administrator can add a person under
                 IAM › Supervisors. That is what stops 23 people becoming 101
                 spellings again. The name alone — what they do and how many
                 cases they are on belong on the IAM list, not here, though the
                 count still decides the order. */
              <select className="sp4-input" value={feedbackBy} onChange={(e) => setFeedbackBy(e.target.value)}>
                <option value="">Choose a name</option>
                {options.map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}
              </select>
            )}
          </label>
        </div>

        <div className="sp4-modal-foot">
          {tried && !ready && (
            <span className="oi-problem" role="alert">
              {!action ? 'Choose the action taken'
                : !note.trim() ? 'Write the feedback received'
                : 'Say who provided the feedback'}
            </span>
          )}
          {kase.status === 'done' && (
            <button type="button" className="sp4-ghost-btn fu-reopen" onClick={() => onSave({ action: null })}>Reopen</button>
          )}
          <button type="button" className="sp4-ghost-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp4-submit-btn" disabled={!ready}>Save action</button>
        </div>
      </form>
    </div>
  );
}

function saveFile(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * The cases, pending first and oldest first: the shift's follow-up list.
 * Drawn again only when its cases, the minute or its callbacks change: a
 * thousand pending rows took a tenth of a second on every tick of the live
 * fleet the Reports page follows (25 Nov 2026).
 */
/**
 * The follow-up cases. `view` drives which are listed from outside, for the page's
 * tabs (operator, 15 Dec 2026); left out, the panel keeps its own Pending / Action
 * taken / All switch as before. `outside` and `onWiden`, when given, say how many
 * cases the period leaves out and offer to show them all — pending work older than
 * the period must not go unseen.
 */
export const FollowUpPanel = memo(function FollowUpPanel({ cases, allCases, orgCode, onOpen, onShare = null, onReplace, saveFailed, now = Date.now(), find = '', view = null, title = 'Follow-up', outside = 0, onWiden = null }) {
  const [own, setOwn] = useState('pending');
  const show = view ?? own;
  const setShow = setOwn;
  const [note, setNote] = useState(null);
  const fileRef = useRef(null);
  // The page's vehicle or driver search narrows what is listed; Export and Import keep every case
  const shownCases = useMemo(() => {
    const test = vehicleOrDriver(find);
    return test ? cases.filter((c) => test(c.plate, c.driver)) : cases;
  }, [cases, find]);
  const pending = shownCases.filter((c) => c.status === 'pending');
  const list = (show === 'pending' ? pending : show === 'done' ? shownCases.filter((c) => c.status === 'done').reverse() : [...shownCases].reverse());
  // Worked out once per list, not every case against every case on each row
  const escalate = useMemo(() => escalations(cases), [cases]);
  // A page at a time, the Drivers roster's pager: a month left ~1,000 rows on one screen (25 Nov 2026)
  const pager = usePager(list, `${show}|${find}`);

  const doExport = () => {
    const stamp = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16).replace(/[-:T]/g, '');
    saveFile(exportCases(allCases ?? cases, orgCode), `follow-up-${String(orgCode ?? 'fleet').toLowerCase()}-${stamp}.json`);
  };
  const doImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const r = importCases(allCases ?? cases, await file.text());
      onReplace(r.list);
      setNote(r.added ? `${r.added} case${r.added === 1 ? '' : 's'} added from the file.` : 'The file’s cases were already here; any newer actions were taken in.');
    } catch {
      setNote('That file could not be read. Choose a file made with Export.');
    }
  };

  return (
    <section className="oi-panel" aria-label="Follow-up">
      <header className="oi-panel__head">
        <div>
          <div className="oi-panel__titlerow">
            <h3 className="oi-panel__title">{title}</h3>
            <span className="oi-panel__n">{pending.length} pending</span>
          </div>
        </div>
        <div className="oi-panel__tools">
          {/* The page's tabs do this when they drive the panel, so the switch would say it twice */}
          {!view && (
            <div className="oi-seg" role="radiogroup" aria-label="Show">
              {[['pending', 'Pending'], ['done', 'Action taken'], ['all', 'All']].map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={show === k}
                        className={`oi-seg__opt${show === k ? ' oi-seg__opt--on' : ''}`} onClick={() => setShow(k)}>{label}</button>
              ))}
            </div>
          )}
          <button type="button" className="sp4-ghost-btn" onClick={() => fileRef.current?.click()}>Import</button>
          <button type="button" className="sp4-ghost-btn" onClick={doExport} disabled={!cases.length}>Export</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={doImport} />
        </div>
      </header>
      {saveFailed && <p className="oi-warn" role="alert">{saveFailed}</p>}
      {note && <p className="oi-note" role="status">{note}</p>}
      {/* Nothing goes unseen because of the period: say what it leaves out, and offer it */}
      {outside > 0 && onWiden && (
        <p className="oi-note" role="status">
          {outsideWords(outside, 'case')}{' '}
          <button type="button" className="oi-link" onClick={onWiden}>Show all cases</button>
        </p>
      )}

      {list.length === 0 ? (
        <p className="oi-empty">
          {find.trim() && cases.length && !shownCases.length ? `No case for a vehicle or driver matching “${find.trim()}”.`
            : show === 'pending' ? (cases.length ? 'Nothing pending. Every case has an action recorded.' : 'No cases yet. Run the report: vehicles that need follow-up appear here.')
            : 'Nothing to show.'}
        </p>
      ) : (
        <div className="oi-scroll">
          <table className="sp4-table oi-table">
            <thead>
              <tr>
                <th>Opened</th><th>Vehicle</th><th>Driver</th><th>Incidents</th>
                <th>{show === 'pending' ? 'Open for' : 'Status'}</th><th>Flags</th><th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {pager.pageRows.map((c) => {
                const late = isOverdue(c, now);
                const esc = escalate.has(c.id);
                return (
                  <tr key={c.id} className="sp4-tr">
                    <td className="oi-nowrap">{fmtAt.format(c.openedAt)}</td>
                    <td className="oi-plate">{c.plate}</td>
                    <td>{c.driver || '-'}</td>
                    <td className="oi-details">{incidentWords(c)}</td>
                    <td className="oi-nowrap">
                      {c.status === 'pending' ? openFor(now - c.openedAt)
                        : <span title={c.note || undefined}>{c.action}<span className="fu-by"> · {c.by || 'Operator'}, {fmtAt.format(c.actedAt)}</span></span>}
                    </td>
                    <td className="oi-nowrap">
                      {late && <span className="fu-flag fu-flag--overdue">Overdue</span>}
                      {esc && <span className="fu-flag fu-flag--escalate">Escalate</span>}
                    </td>
                    <td className="oi-actions">
                      {/* Pending: shared on WhatsApp first where there are breaches to share (ConductShare) */}
                      {c.status === 'pending' && onShare
                        ? <FollowUpControl kase={c} onShare={onShare} onOpen={onOpen} />
                        : (
                          <button type="button" className={c.status === 'pending' ? 'sp4-ghost-btn fu-act' : 'sp4-ghost-btn'} onClick={() => onOpen(c)}>
                            {c.status === 'pending' ? 'Record action' : 'View'}
                          </button>
                        )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <TablePager label="Follow-up pages" pager={pager} />
        </div>
      )}
    </section>
  );
});
