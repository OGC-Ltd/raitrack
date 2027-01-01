/*
 * The daily output log on Reports › Operations performance (user, 1 Jan 2027): the Excel workbook is uploaded here, what
 * it holds is shown before anything is saved, and after a run the entries the report could not use are listed with the
 * reason, to be corrected in the workbook and uploaded again. Shown to the Offgrid group only (the server's `maySave`).
 */

import { useEffect, useRef, useState } from 'react';
import { getOutputLog, saveOutputLog } from '../../api/outputLog';
import { MAX_OUTPUT_ENTRIES, readOutputWorkbook } from '../../lib/outputLogFile';
import { dayWords, qty } from '../../lib/opsOutputDoc';
import './SaveToReportsConfirm.css';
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
  const [file, setFile] = useState(null);       // { name, entries, blank, undated, days } read, not yet saved
  const [note, setNote] = useState(null);       // { busy } | { error } | { words }

  useEffect(() => {
    const ac = new AbortController();
    setLog(null);
    getOutputLog({ orgId, from, to, signal: ac.signal }).then(setLog, () => {});
    return () => ac.abort();
  }, [orgId, from, to, reads]);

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

  return <OutputLogView log={log} file={file} note={note} held={held} monthLabel={monthLabel} onPick={take} onCancel={() => setFile(null)} onSave={save} />;
}

/** What is shown for each state; nothing at all to a person who may not save the log. */
export function OutputLogView({ log, file = null, note = null, held = null, monthLabel, onPick, onCancel, onSave }) {
  const input = useRef(null);
  if (!log?.maySave && !file && !note) return null;
  const savedDays = log ? daysOf(log.entries) : [];
  return (
    <section className="olu" aria-label="Output log">
      <div className="olu__bar">
        <input ref={input} type="file" hidden tabIndex={-1} accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
               onChange={(ev) => { const picked = ev.target.files?.[0]; ev.target.value = ''; onPick(picked); }} />
        <button type="button" className="sp4-ghost-btn" onClick={() => input.current?.click()} disabled={Boolean(note?.busy)}>
          <i className="ti ti-upload" aria-hidden="true" /> {note?.busy ?? 'Upload output log'}
        </button>
        <span className="rpt-sub">
          {!log ? 'Reading the output log…' : savedDays.length
            ? `${monthLabel}: ${count(log.entries.length, 'entry', 'entries')} on ${dayWords(savedDays)}. Last upload ${log.lastSaved.fileName}${log.lastSaved.by ? ` by ${log.lastSaved.by}` : ''}, ${new Date(log.lastSaved.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.`
            : `No output log for ${monthLabel}.`}
        </span>
        {note?.error && <span className="rpt-warn" role="alert">{note.error}</span>}
        {note?.words && <span className="rpt-sub" role="status">{note.words}</span>}
      </div>

      {file && (
        <div className="stc" role="alertdialog" aria-labelledby="olu-title" aria-describedby="olu-what">
          <i className="ti ti-file-spreadsheet stc__icon" aria-hidden="true" />
          <div className="stc__body">
            <p className="stc__title" id="olu-title">Save the output log from {file.name}?</p>
            <ul className="stc__facts" id="olu-what">
              <li>{count(file.entries.length, 'entry', 'entries')} with an actual output on {count(file.days.length, 'day')}, {dayName(file.days[0])} to {dayName(file.days[file.days.length - 1])}.</li>
              {file.blank > 0 && <li>{count(file.blank, 'row has', 'rows have')} no actual output and will not be saved.</li>}
              {file.undated > 0 && <li>{count(file.undated, 'row has', 'rows have')} no readable date and will not be saved.</li>}
              <li>Entries already saved for these days will be replaced.</li>
            </ul>
          </div>
          <div className="stc__actions">
            <button type="button" className="sp4-ghost-btn stc__btn" onClick={onCancel} disabled={Boolean(note?.busy)}>Cancel</button>
            <button type="button" className="sp4-submit-btn stc__btn" onClick={onSave} disabled={Boolean(note?.busy)}>Save</button>
          </div>
        </div>
      )}

      {held?.length > 0 && (
        <details className="olu__held">
          <summary>{count(held.length, 'log entry was', 'log entries were')} left out of this report</summary>
          <div className="olu__scroll">
            <table className="sp4-table rpt-table">
              <thead><tr><th scope="col">Date</th><th scope="col">Unit</th><th scope="col" className="rpt-num">Actual output</th><th scope="col">Reason</th><th scope="col">Excel row</th></tr></thead>
              <tbody>
                {held.map((h, i) => (
                  <tr key={`${h.sheet ?? ''}|${h.row}|${i}`} className="sp4-tr">
                    <td>{dayName(h.day)}</td><td>{h.machine}</td><td className="rpt-num">{qty(h.actual)} {h.unit ?? ''}</td>
                    <td>{WHY[h.why](h)}</td><td>{h.sheet ? `${h.sheet}, ` : ''}{h.row ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
