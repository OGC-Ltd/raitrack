/*
 * Incidents an operator saw on a live camera (lib/operatorLog): the form that
 * logs one, and the list of what has been logged, on the Driver conduct tab.
 *
 * Only what an eye can see goes in here (operator, 1 Nov 2026): on phone, no
 * seatbelt, camera covered, or something else described. Harsh acceleration
 * and braking come from the trackers and are not logged by hand.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { COUNTED_KINDS, KIND_LABEL, entriesFromForm, exportJson, importJson } from '../../lib/operatorLog';
import { displayOf } from '../../lib/fleetGroups';
import { toLocalInput, fromLocalInput } from '../../lib/fleetReports';
import { usePlaceName } from '../../hooks/usePlaceName';
import TablePager, { usePager } from '../body/TablePager';
import { vehicleOrDriver } from '../../lib/reportTables';
import { outsideWords } from '../../lib/conductTabs';

const fmtAt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const key = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The form: a new entry, or `entry` to change one. */
export function IncidentDialog({ vehicles, entry, by, onSave, onClose }) {
  const titleId = useId();
  const listId = useId();
  const options = useMemo(() => {
    const seen = new Map();
    for (const v of vehicles ?? []) {
      const plate = displayOf(v);
      if (plate && !seen.has(key(plate))) seen.set(key(plate), { plate, v });
    }
    return [...seen.values()].sort((a, b) => a.plate.localeCompare(b.plate));
  }, [vehicles]);

  // The kinds ticked: several at once on a new entry, each saved as its own (operator, 21 Dec 2026)
  const [kinds, setKinds] = useState(() => new Set(entry ? [entry.kind] : []));
  const toggle = (k) => setKinds((s) => {
    // An entry being changed is one incident: picking another kind replaces it
    if (entry) return new Set([k]);
    const next = new Set(s);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });
  const [other, setOther] = useState(entry?.other ?? '');
  const [plate, setPlate] = useState(entry?.plate ?? '');
  const [at, setAt] = useState(() => toLocalInput(entry?.at ?? Date.now()));
  const [driver, setDriver] = useState(entry?.driver ?? '');
  const [location, setLocation] = useState(entry?.location ?? '');
  const [status, setStatus] = useState(entry?.status ?? 'Online');
  const [details, setDetails] = useState(entry?.details ?? '');
  const [touched, setTouched] = useState({ driver: Boolean(entry), location: Boolean(entry) });

  const picked = options.find((o) => key(o.plate) === key(plate)) ?? null;
  // The place the vehicle is now, offered while the entry is about the present.
  const recent = Math.abs(fromLocalInput(at) - Date.now()) < 30 * 60_000;
  const place = usePlaceName(recent ? picked?.v.lat : null, recent ? picked?.v.lng : null);

  // Driver and location fill in from the vehicle until the operator types over them.
  useEffect(() => {
    if (!picked || touched.driver) return;
    setDriver(picked.v.driver && picked.v.driver !== 'Unassigned' ? picked.v.driver : '');
  }, [picked, touched.driver]);
  useEffect(() => {
    if (!place || touched.location) return;
    setLocation(String(place).replace(/,\s*Kenya$/i, ''));
  }, [place, touched.location]);

  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const atMs = fromLocalInput(at);
  const problem = !kinds.size ? 'Choose what was seen'
    : !picked ? 'Choose the vehicle from the list'
    : !Number.isFinite(atMs) ? 'Enter the date and time'
    : atMs > Date.now() + 5 * 60_000 ? 'The time is in the future'
    : kinds.has('other') && !other.trim() ? 'Say what else was seen'
    : null;
  const [tried, setTried] = useState(false);

  const save = (e) => {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    const form = {
      other, at: atMs, vehicleId: picked.v.vehicleId ?? null, plate: picked.plate,
      driver, location, status, details, by: entry?.by ?? by, loggedAt: entry?.loggedAt ?? Date.now(),
    };
    onSave(entriesFromForm(form, kinds, entry));
  };
  const tick = (k, i) => (
    <button key={k.key} type="button" role="checkbox" aria-checked={kinds.has(k.key)} ref={i === 0 ? first : undefined}
            className={`oi-seg__opt${kinds.has(k.key) ? ' oi-seg__opt--on' : ''}`} onClick={() => toggle(k.key)}>
      {k.label}
    </button>
  );

  return (
    <div className="sp4-modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="sp4-modal sp4-modal--narrow oi-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={save} noValidate>
        <div className="sp4-modal-head">
          <h2 id={titleId} className="sp4-repair-title">{entry ? 'Edit logged incident' : 'Log an incident'}</h2>
          <button type="button" className="sp4-modal-x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="sp4-modal-body oi-body">
          <div className="oi-field">
            <span className="oi-label" id={`${titleId}-kind`}>
              Incident observed{entry ? '' : ' (tick all that apply)'}
            </span>
            {/* Chosen, not typed: the kinds the reports count, each saved as its own entry */}
            <div className="oi-seg oi-seg--wrap" role="group" aria-labelledby={`${titleId}-kind`}>
              {COUNTED_KINDS.map(tick)}
            </div>
            {/* Other stays for what has no kind yet (passenger, helmet, a camera fault); it counts nothing */}
            <div className="oi-seg oi-seg--wrap" role="group" aria-label="Other">
              <button type="button" role="checkbox" aria-checked={kinds.has('other')}
                      className={`oi-seg__opt${kinds.has('other') ? ' oi-seg__opt--on' : ''}`} onClick={() => toggle('other')}>
                Other (not counted)
              </button>
            </div>
            {kinds.has('other') && (
              <input className="sp4-input" value={other} onChange={(e) => setOther(e.target.value)} maxLength={120}
                     placeholder="What else was seen, e.g. unauthorised passenger" aria-label="Describe the other incident" />
            )}
          </div>

          <div className="oi-row">
            <label className="oi-field oi-grow">
              <span className="oi-label">Vehicle</span>
              <input className="sp4-input" list={listId} value={plate} placeholder="Type a plate, e.g. KCA 224M"
                     onChange={(e) => setPlate(e.target.value.toUpperCase())} autoComplete="off" />
              <datalist id={listId}>
                {options.map((o) => <option key={o.plate} value={o.plate} />)}
              </datalist>
            </label>
            <label className="oi-field">
              <span className="oi-label">Date and time</span>
              <input type="datetime-local" className="sp4-input oi-when" value={at} onChange={(e) => setAt(e.target.value)} />
            </label>
          </div>

          <div className="oi-row">
            <label className="oi-field oi-grow">
              <span className="oi-label">Driver</span>
              <input className="sp4-input" value={driver} placeholder="Driver’s name"
                     onChange={(e) => { setDriver(e.target.value); setTouched((t) => ({ ...t, driver: true })); }} />
            </label>
            <div className="oi-field">
              <span className="oi-label" id={`${titleId}-status`}>Unit status</span>
              <div className="oi-seg" role="radiogroup" aria-labelledby={`${titleId}-status`}>
                {['Online', 'Offline'].map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={status === s}
                          className={`oi-seg__opt${status === s ? ' oi-seg__opt--on' : ''}`} onClick={() => setStatus(s)}>{s}</button>
                ))}
              </div>
            </div>
          </div>

          <label className="oi-field">
            <span className="oi-label">Location</span>
            <input className="sp4-input" value={location} placeholder="Where the vehicle was, e.g. Mombasa Road, Ivingoni"
                   onChange={(e) => { setLocation(e.target.value); setTouched((t) => ({ ...t, location: true })); }} />
          </label>

          <label className="oi-field">
            <span className="oi-label">Details</span>
            <textarea className="sp4-textarea" rows={3} value={details} maxLength={1000}
                      placeholder="What the operator saw, and any action taken" onChange={(e) => setDetails(e.target.value)} />
          </label>

          <p className="oi-by">Logged by <b>{entry?.by || by || 'this operator'}</b></p>
        </div>

        <div className="sp4-modal-foot">
          {tried && problem && <span className="oi-problem" role="alert">{problem}</span>}
          <button type="button" className="sp4-ghost-btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="sp4-submit-btn">{entry ? 'Save changes' : 'Log incident'}</button>
        </div>
      </form>
    </div>
  );
}

/** Saves text as a file the browser downloads. */
function saveFile(text, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** The logged incidents, newest first, with edit, delete, export and import. */
/**
 * The incidents operators logged by hand. `entries` is what the page's period keeps;
 * `allEntries`, when given, is every one of them, so Export and Import still work on
 * the whole record. `outside` and `onWiden` say what the period leaves out and offer
 * it (operator, 15 Dec 2026).
 */
export function LoggedIncidents({ entries, allEntries, orgCode, onLog, onEdit, onDelete, onReplace, saveFailed, find = '', outside = 0, onWiden = null }) {
  const [confirm, setConfirm] = useState(null);
  const [note, setNote] = useState(null);
  const fileRef = useRef(null);
  // The page's vehicle or driver search narrows what is listed; Export and Import keep every entry
  const shownEntries = useMemo(() => {
    const test = vehicleOrDriver(find);
    return test ? entries.filter((e) => test(e.plate, e.driver)) : entries;
  }, [entries, find]);
  // A page at a time, the Drivers roster's pager, in place of the latest 20 and Show all (25 Nov 2026)
  const pager = usePager(shownEntries, find);
  const shown = pager.pageRows;

  const doExport = () => {
    const stamp = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16).replace(/[-:T]/g, '');
    saveFile(exportJson(allEntries ?? entries, orgCode), `operator-incidents-${String(orgCode ?? 'fleet').toLowerCase()}-${stamp}.json`);
  };
  const doImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { list, added } = importJson(allEntries ?? entries, await file.text());
      onReplace(list);
      setNote(added ? `${added} incident${added === 1 ? '' : 's'} added from the file.` : 'Every incident in the file was already here.');
    } catch {
      setNote('That file could not be read. Choose a file made with Export.');
    }
  };

  return (
    <section className="oi-panel" aria-label="Incidents logged by operators">
      <header className="oi-panel__head">
        <div>
          <div className="oi-panel__titlerow">
            <h3 className="oi-panel__title">Logged by operators</h3>
            <span className="oi-panel__n">{shownEntries.length === entries.length ? entries.length : `${shownEntries.length} of ${entries.length}`}</span>
          </div>
          <p className="oi-panel__sub">
            Incidents seen on the live cameras.
          </p>
          {outside > 0 && onWiden && (
            <p className="oi-note" role="status">
              {outsideWords(outside, 'incident')}{' '}
              <button type="button" className="oi-link" onClick={onWiden}>Show all incidents</button>
            </p>
          )}
        </div>
        <div className="oi-panel__tools">
          <button type="button" className="sp4-ghost-btn" onClick={() => fileRef.current?.click()}>Import</button>
          <button type="button" className="sp4-ghost-btn" onClick={doExport} disabled={!entries.length}>Export</button>
          <button type="button" className="sp4-submit-btn" onClick={onLog}>Log incident</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={doImport} />
        </div>
      </header>
      {saveFailed && <p className="oi-warn" role="alert">{saveFailed}</p>}
      {note && <p className="oi-note" role="status">{note}</p>}

      {entries.length > 0 && shownEntries.length === 0 ? (
        <p className="oi-empty">Nothing logged for a vehicle or driver matching “{find.trim()}”.</p>
      ) : entries.length === 0 ? (
        <p className="oi-empty">Nothing logged yet. Use Log incident when an operator sees a driver on the phone, without a seatbelt, or a covered camera.</p>
      ) : (
        <div className="oi-scroll">
          <table className="sp4-table oi-table">
            <thead>
              <tr><th>Time</th><th>Vehicle</th><th>Incident</th><th>Driver</th><th>Location</th><th>Details</th><th>Logged by</th><th aria-label="Actions" /></tr>
            </thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} className="sp4-tr">
                  <td className="oi-nowrap">{fmtAt.format(e.at)}</td>
                  <td className="oi-plate">{e.plate}</td>
                  <td className="oi-kind">{e.kind === 'other' ? (e.other || 'Other') : KIND_LABEL[e.kind]}</td>
                  <td>{e.driver || '-'}</td>
                  <td>{e.location || '-'}</td>
                  <td className="oi-details">{e.details || '-'}</td>
                  <td>{e.by || '-'}</td>
                  <td className="oi-actions">
                    {confirm === e.id ? (
                      <>
                        <button type="button" className="sp4-ghost-btn sp4-ghost-btn--crit" onClick={() => { onDelete(e.id); setConfirm(null); }}>Delete</button>
                        <button type="button" className="sp4-ghost-btn" onClick={() => setConfirm(null)}>Keep</button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="sp4-ghost-btn" onClick={() => onEdit(e)}>Edit</button>
                        <button type="button" className="sp4-ghost-btn" onClick={() => setConfirm(e.id)}>Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <TablePager label="Logged incident pages" pager={pager} />
        </div>
      )}
    </section>
  );
}
