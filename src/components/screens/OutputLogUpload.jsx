/*
 * The daily output log on Reports › Operations performance (user, 1 Jan 2027), as one button on the filter bar whose
 * panel holds everything about it (user, same day: "presentable"): the Excel workbook is uploaded here, what
 * it holds is shown before anything is saved, and after a run the entries the report could not use are listed with the
 * reason, to be corrected in the workbook and uploaded again. Shown to the Offgrid group only (the server's `maySave`).
 */

import { useEffect, useRef, useState } from 'react';
import { getOutputLog, saveOutputLog } from '../../api/outputLog';
import { MAX_OUTPUT_ENTRIES, readOutputWorkbook } from '../../lib/outputLogFile';
import { dayWords, qty } from '../../lib/opsOutputDoc';
import './OutputLogUpload.css';

const MAX_MB = 15;
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
const daysOf = (entries) => [...new Set(entries.map((e) => e.day))].sort();
const dayName = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const WHY = {
  'no-plan': () => 'No approved work plan for this unit on this day',
  twice: () => 'Entered more than once for the same plan',
  unit: (h) => `Unit differs from the plan (${h.plan.unit})`,
  high: (h) => `Far above the plan (${qty(h.plan.quantity)} ${h.plan.unit})`,
};

export default function OutputLogUpload({ orgId, from, to, monthLabel, held = null }) {
  const [log, setLog] = useState(null);
  const [reads, setReads] = useState(0);
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const [file, setFile] = useState(null);       // { name, entries, blank, undated, days } read, not yet saved
  const [note, setNote] = useState(null);       // { busy } | { error } | { words }

  useEffect(() => {
    const ac = new AbortController();
    setLog(null);
    getOutputLog({ orgId, from, to, signal: ac.signal }).then(setLog, () => {});
    return () => ac.abort();
  }, [orgId, from, to, reads]);

  // A press outside or Escape closes it, as the lists beside it
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const take = async (picked) => {
    if (!picked) return;
    setFile(null);
    if (picked.size > MAX_MB * 1024 * 1024) { setNote({ error: `The file is over ${MAX_MB} MB.` }); return; }
    setNote({ busy: 'Reading…' });
    try {
      const r = await readOutputWorkbook(picked);
      if (!r) throw new Error('no tab has the columns DATE, REG NO, ACTUAL OUTPUT and OUTPUT UNITS');
      if (!r.entries.length) throw new Error('no row has an actual output with a date');
      if (r.entries.length > MAX_OUTPUT_ENTRIES) throw new Error(`it has more than ${MAX_OUTPUT_ENTRIES.toLocaleString('en-GB')} entries; upload fewer months at a time`);
      setFile({ ...r, name: picked.name, days: daysOf(r.entries) });
      setNote(null);
    } catch (err) {
      setNote({ error: `The file could not be used: ${err?.message ?? err}.` });
    }
  };
  const save = async () => {
    setNote({ busy: 'Saving…' });
    try {
      const r = await saveOutputLog(orgId, { fileName: file.name, entries: file.entries });
      setFile(null);
      setNote({ words: `Saved ${count(r.entries, 'entry', 'entries')} for ${count(r.days, 'day')}. Run the report to include them.` });
      setReads((n) => n + 1);
    } catch (err) {
      setNote({ error: `The output log could not be saved: ${err?.message ?? err}` });
    }
  };

  return <OutputLogView open={open} onOpen={setOpen} rootRef={rootRef} log={log} file={file} note={note} held={held} monthLabel={monthLabel} onPick={take} onCancel={() => setFile(null)} onSave={save} />;
}

/** What is shown for each state; nothing at all to a person who may not save the log. */
export function OutputLogView({ open = false, onOpen, rootRef, log, file = null, note = null, held = null, monthLabel, onPick, onCancel, onSave }) {
  const input = useRef(null);
  if (!log?.maySave && !file && !note) return null;
  const savedDays = log ? daysOf(log.entries) : [];
  const busy = Boolean(note?.busy);
  const choose = (label, quiet) => (
    <button type="button" className={`olp-btn${quiet ? '' : ' olp-btn--go'}`} onClick={() => input.current?.click()} disabled={busy}>
      <i className={`ti ${busy ? 'ti-loader-2' : 'ti-upload'}`} aria-hidden="true" /> {note?.busy ?? label}
    </button>
  );
  return (
    <div className="drp drp--left olp" ref={rootRef}>
      <input ref={input} type="file" hidden tabIndex={-1} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
             onChange={(ev) => { const picked = ev.target.files?.[0]; ev.target.value = ''; onPick(picked); }} />
      <button type="button" className={`drp-field${open ? ' drp-field--open' : ''}`} onClick={() => onOpen(!open)} aria-haspopup="dialog" aria-expanded={open}>
        <i className="ti ti-file-spreadsheet" aria-hidden="true" />
        <span className="drp-text">Output log</span>
        <span className="olp-state">{savedDays.length ? count(savedDays.length, 'day') : 'None'}</span>
        <i className="ti ti-chevron-down drp-caret" aria-hidden="true" />
      </button>
      {open && (
        <div className="drp-pop olp-pop" role="dialog" aria-label={`Output log, ${monthLabel}`}>
          <header className="olp-head">
            <p className="olp-title">Output log</p>
            <p className="olp-sub">{file ? 'Check before saving' : monthLabel}</p>
          </header>

          {note?.error && <p className="olp-note olp-note--bad" role="alert"><i className="ti ti-alert-triangle" aria-hidden="true" /> {note.error}</p>}
          {note?.words && <p className="olp-note olp-note--ok" role="status"><i className="ti ti-check" aria-hidden="true" /> {note.words}</p>}

          {file ? (
            <>
              <p className="olp-file"><i className="ti ti-file-spreadsheet" aria-hidden="true" /> {file.name}</p>
              <Figures cells={[['Entries', file.entries.length], ['Days', file.days.length], ['Output blank', file.blank], ...(file.undated ? [['Date missing', file.undated]] : [])]} />
              <p className="olp-text">{dayName(file.days[0])} to {dayName(file.days[file.days.length - 1])}. Entries already saved for these days will be replaced.</p>
              <div className="olp-foot">
                <button type="button" className="olp-btn" onClick={onCancel} disabled={busy}>Cancel</button>
                <button type="button" className="olp-btn olp-btn--go" onClick={onSave} disabled={busy}>{note?.busy ?? 'Save'}</button>
              </div>
            </>
          ) : savedDays.length ? (
            <>
              <Figures cells={[['Entries', log.entries.length], ['Days', savedDays.length], ...(held ? [['Left out of report', held.length]] : [])]} />
              <dl className="olp-facts">
                <div><dt>Days</dt><dd>{dayWords(savedDays)}</dd></div>
                <div><dt>File</dt><dd>{log.lastSaved.fileName}</dd></div>
                <div><dt>Uploaded</dt><dd>{[log.lastSaved.by, new Date(log.lastSaved.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(', ')}</dd></div>
              </dl>
              {held?.length > 0 && (
                <section className="olp-held" aria-label="Left out of the report">
                  <p className="olp-held__h">Left out of the report</p>
                  <ul>
                    {held.map((h, i) => (
                      <li key={`${h.sheet ?? ''}|${h.row}|${i}`}>
                        <span className="olp-held__unit">{h.machine}</span>
                        <span className="olp-held__out">{qty(h.actual)} {h.unit ?? ''}</span>
                        <span className="olp-held__why">{WHY[h.why](h)}</span>
                        <span className="olp-held__at">{dayName(h.day).replace(/ \d{4}$/, '')}{h.row ? `, row ${h.row}` : ''}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="olp-foot">{choose('Upload updated file', true)}</div>
            </>
          ) : (
            <>
              <p className="olp-text">{log ? 'No output log has been uploaded for this month. Upload the Excel file to add planned and actual output to the report.' : 'Reading the output log…'}</p>
              <div className="olp-foot">{choose('Upload Excel file')}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const Figures = ({ cells }) => (
  <dl className="olp-figs">
    {cells.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n.toLocaleString('en-GB')}</dd></div>)}
  </dl>
);
