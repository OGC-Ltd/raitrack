/*
 * Trip breakdown, under Movements › Trips (operator, 24 Dec 2026): a unit's
 * day cut into 20 km sections with the fuel used over each, as a PDF made on
 * the server (fleet-server reports/trip-breakdown.pdf), the same as the
 * hand-made Menengai reports. Today by default; up to 7 days, one report a day.
 * "Include section pages" (operator, 25 Dec 2026), ticked by default: unticked,
 * each day ends after its "sections at a glance" table.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { downloadTripBreakdown } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import { fleetDay } from '../../lib/fleetReports';
import EmptyNote from '../shared/EmptyNote';
import DateRangePicker from '../layout/DateRangePicker';
import './TripBreakdownReport.css';

export const TRIP_BREAKDOWN_MAX_DAYS = 7;

const plateOf = (v) => String(v?.regPlate ?? v?.name ?? v?.vehicleId ?? '').trim();
/** "kcn913" finds "KCN 913F": case, spaces and dashes ignored. */
const squash = (s) => String(s ?? '').toLowerCase().replace(/[\s-]+/g, '');
const SHOWN = 50;

/** The units whose plate or name holds what was typed, plates that start with it first. */
export function findUnits(units, query) {
  const q = squash(query);
  if (!q) return units;
  const hits = units.filter((u) => squash(u.plate).includes(q) || squash(u.name).includes(q));
  return [...hits.filter((u) => squash(u.plate).startsWith(q)), ...hits.filter((u) => !squash(u.plate).startsWith(q))];
}

/** A search box for one unit: type part of a plate, pick from the matches (arrows and Enter, or a click). */
function UnitSearch({ units, value, onChange }) {
  const picked = units.find((u) => u.id === value) ?? null;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const rootRef = useRef(null);
  const id = useId();
  const matches = findUnits(units, query).slice(0, SHOWN);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!rootRef.current?.contains(e.target)) { setOpen(false); setQuery(''); } };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const choose = (u) => { onChange(u.id); setQuery(''); setOpen(false); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setCursor((c) => Math.min(c + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === 'Enter' && open && matches[cursor]) { e.preventDefault(); choose(matches[cursor]); }
    else if (e.key === 'Escape') { setOpen(false); setQuery(''); }
  };
  const shown = open ? query : (picked?.plate ?? '');

  return (
    <div className="tbk-unit" ref={rootRef}>
      <span className="rpt-field__l">Unit</span>
      <div className="sp4-search-wrap tbk-unit__box">
        <i className="ti ti-search sp4-search-icon" aria-hidden="true" />
        <input className="sp4-search" type="search" role="combobox" aria-label="Find a unit by its plate"
               aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
               aria-activedescendant={open && matches[cursor] ? `${id}-${cursor}` : undefined}
               placeholder="Find a unit, e.g. KCN 913F" value={shown}
               onFocus={() => { setOpen(true); setCursor(0); }}
               onChange={(e) => { setQuery(e.target.value); setOpen(true); setCursor(0); }}
               onKeyDown={onKey} />
        {(shown || picked) && <button type="button" className="sp4-search-clear" aria-label="Clear the unit" onClick={() => { onChange(''); setQuery(''); }}>✕</button>}
      </div>
      {open && (
        <ul className="tbk-unit__list" id={`${id}-list`} role="listbox" aria-label="Units">
          {matches.length === 0 && <li className="tbk-unit__none">No unit matches “{query}”</li>}
          {matches.map((u, i) => (
            <li key={u.id} id={`${id}-${i}`} role="option" aria-selected={u.id === value}
                className={`tbk-unit__opt${i === cursor ? ' tbk-unit__opt--cursor' : ''}${u.id === value ? ' tbk-unit__opt--on' : ''}`}
                onMouseEnter={() => setCursor(i)} onMouseDown={(e) => { e.preventDefault(); choose(u); }}>
              {u.plate}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function TripBreakdownReport({ orgId, vehicles = [] }) {
  const today = fleetDay(Date.now());
  const [days, setDays] = useState({ from: today, to: today });
  const [vehicleId, setVehicleId] = useState('');
  const [sections, setSections] = useState(true);
  const [file, setFile] = useState({ busy: false, error: null });

  const units = useMemo(() => {
    const seen = new Map();
    for (const v of vehicles) if (v?.vehicleId && !seen.has(v.vehicleId)) seen.set(v.vehicleId, { id: v.vehicleId, plate: plateOf(v), name: v.name ?? '' });
    return [...seen.values()].sort((a, b) => a.plate.localeCompare(b.plate));
  }, [vehicles]);

  const problem = !orgId ? 'Waiting for the organisation to load'
    : !vehicleId ? 'Pick a unit'
      : days.from > today ? 'That day has not started yet' : null;

  const download = async () => {
    if (problem || file.busy) return;
    setFile({ busy: true, error: null });
    try {
      const { blob, filename } = await downloadTripBreakdown({ orgId, vehicleId, from: days.from, to: days.to, sections });
      saveFile(blob, filename);
      setFile({ busy: false, error: null });
    } catch (err) {
      setFile({ busy: false, error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };

  return (
    <>
      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <DateRangePicker from={days.from} to={days.to} today={today} maxDays={TRIP_BREAKDOWN_MAX_DAYS} spans={[]} label="Days"
                        onChange={(from, to) => setDays({ from, to: to ?? from })} />
        <UnitSearch units={units} value={vehicleId} onChange={setVehicleId} />
        <label className="tbk-sections" title="Unticked, each day ends after the sections at a glance table">
          <input type="checkbox" checked={sections} onChange={(e) => setSections(e.target.checked)} /> Include section pages
        </label>
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={download}
                disabled={Boolean(problem) || file.busy} title={problem ?? 'Download the report as a PDF'}>
          {file.busy ? 'Making the PDF…' : 'Download PDF'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      <div className="sp4-body rpt-body">
        {file.busy
          ? <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">Reading the unit’s tracker and fuel probe. A long day can take up to a minute.</EmptyNote>
          : file.error
            ? <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: download }}>{file.error}</EmptyNote>
            : <EmptyNote icon="ti-route" title="Trip breakdown">The unit’s day in 20 km sections, with the fuel used over each. Up to {TRIP_BREAKDOWN_MAX_DAYS} days, one report a day.</EmptyNote>}
      </div>
    </>
  );
}
