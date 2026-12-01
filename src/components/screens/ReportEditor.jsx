/*
 * Edit, on any report (operator, 4 Nov 2026: "make all pdf editable just like end
 * of shift"): the report opens as the sheet End of Shift edits (ShiftDocument),
 * every text on it changed by clicking into it, rows and sections left out, notes
 * added. A report nobody edited keeps its own PDF; an edited one is drawn from
 * the sheet (POST reports/document.pdf).
 *
 * `source` is what the report was made from: a new one starts the sheet over, so
 * anything that replaces it goes through `guard` first.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isEdited, pdfDoc } from '../../lib/shiftDoc';
import { makeReportDoc } from '../../api/reports';
import ShiftDocument from './ShiftDocument';
import { dropWork, fingerprint, readWork, saveWork } from '../../api/workState';

export function useReportEditor({ orgId, source, build }) {
  const [sheet, setSheet] = useState({ original: null, doc: null, version: 0 });
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);           // { words, go }
  const [problem, setProblem] = useState(null);
  // The edits kept per user as they are made (api/workState, operator 1 Dec 2026: "editing a file
  // and switch a tab ... my data or progress not lost"), under the fingerprint of the report the
  // sheet was drawn from: the same report, opened to edit again after a reload or elsewhere,
  // brings them back. `note` says so.
  const workKey = useRef(null);
  const [note, setNote] = useState(null);
  const edited = isEdited(sheet.original, sheet.doc);

  useEffect(() => {
    setSheet((s) => ({ original: null, doc: null, version: s.version + 1 }));
    setOpen(false);
    setProblem(null);
    setNote(null);
    workKey.current = null;
  }, [source]);

  // Each change kept a second after the last; undone back to the report, let go
  useEffect(() => {
    const key = workKey.current;
    if (!key || !sheet.doc) return undefined;
    const t = setTimeout(() => {
      if (workKey.current !== key) return;
      if (edited) saveWork(orgId, key, { doc: sheet.doc });
      else dropWork(orgId, key);
    }, 1000);
    return () => clearTimeout(t);
  }, [sheet.doc, edited, orgId]);

  // Closing or reloading the browser tab would lose the edits: the browser asks first.
  useEffect(() => {
    if (!edited) return undefined;
    const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [edited]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open]);

  const startEditing = (initialDoc) => {
    // An edited sheet reopens as it was; an unedited one is drawn again from what the report shows now
    if (initialDoc === undefined && sheet.doc && edited) { setOpen(true); return; }
    try {
      const doc = initialDoc ?? build();
      setSheet((s) => ({ ...s, original: doc, doc }));
      setProblem(null);
      setOpen(true);
      // This report edited before and not saved: the edits come back
      const key = `sheet:${fingerprint(doc)}`;
      workKey.current = key;
      readWork(orgId, key).then(({ data, savedAt }) => {
        if (workKey.current !== key || !data?.doc || !isEdited(doc, data.doc)) return;
        setSheet((s) => (s.original === doc ? { ...s, doc: data.doc, version: s.version + 1 } : s));
        const at = savedAt ? new Date(savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
        setNote(`Your edits${at ? ` from ${at}` : ''} are back. Undo edits starts again from the report.`);
      }).catch(() => {});
    } catch (err) {
      setProblem(`The report could not be opened to edit: ${err?.message ?? err}`);
    }
  };
  const undo = () => { setNote(null); setSheet((s) => ({ ...s, doc: s.original, version: s.version + 1 })); };
  const guard = (words, go) => (edited ? setConfirm({ words, go }) : go());
  /** The edited PDF: `{ blob, filename }`, the way up picked; with none picked, the way the report was made. */
  const make = (landscape) => makeReportDoc({ orgId, doc: pdfDoc(sheet.doc), landscape: landscape ?? Boolean(sheet.doc.landscape) });

  const button = (
    <>
      {problem && <span className="rpt-warn">{problem}</span>}
      {note && !problem && <span className="rpt-note">{note}</span>}
      {edited && <button type="button" className="sp4-ghost-btn" onClick={undo}>Undo edits</button>}
      <button type="button" className="sp4-ghost-btn" onClick={() => startEditing()}
              title="Change any text on the report, leave rows or sections out, add notes">
        <i className="ti ti-pencil" aria-hidden="true" /> {edited ? 'Edited' : 'Edit'}
      </button>
    </>
  );

  const land = Boolean(sheet.doc?.landscape);
  const overlay = (
    <>
      {confirm && (
        <div className="mvr-confirm" role="alertdialog" aria-labelledby="rde-confirm-words">
          <span id="rde-confirm-words">{confirm.words} and lose your edits?</span>
          <button type="button" className="sp4-ghost-btn rpt-log" onClick={() => setConfirm(null)} autoFocus>Keep editing</button>
          <button type="button" className="sp4-submit-btn frp-run mvr-confirm__go"
                  onClick={() => { const { go } = confirm; setConfirm(null); go(); }}>Discard edits</button>
        </div>
      )}
      {open && sheet.doc && createPortal(
        <div className="sp4-modal-overlay sdoc-open" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className={`sdoc-open__frame${land ? ' sdoc-open__frame--land' : ''}`} role="dialog" aria-modal="true" aria-labelledby="rde-title">
            <header className="mvr-pv__head sdoc-open__head">
              <i className="ti ti-file-text mvr-pv__icon" aria-hidden="true" />
              <div className="mvr-pv__what">
                <h2 id="rde-title" className="mvr-pv__title">{sheet.doc.docName ?? sheet.doc.title}</h2>
                <p className="mvr-pv__facts"><span>Click any text to change it. The PDF and JPEG are drawn from this sheet.</span></p>
              </div>
              <button type="button" className="sp4-submit-btn frp-run mvr-pv__save" onClick={() => setOpen(false)} autoFocus>
                <i className="ti ti-check" aria-hidden="true" /> Done
              </button>
            </header>
            <div className="sdoc-open__scroll" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
              <div className={`sdoc-open__sheet${land ? ' sdoc-open__sheet--land' : ''}`}>
                <ShiftDocument key={sheet.version} doc={sheet.doc} onChange={(doc) => setSheet((s) => ({ ...s, doc }))} />
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );

  return { edited, make, guard, button, overlay, doc: sheet.doc, startEditing, undo, problem };
}
