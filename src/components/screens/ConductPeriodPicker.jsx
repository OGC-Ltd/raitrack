// The Driver Conduct dashboard's own dates (operator, 15 Dec 2026: "custom
// pick the dates across and multiple dates"). Beside the 7 / 14 / 30 day
// buttons, one field opens a calendar with two ways to pick:
//
//   · A range — click the first day, then the last; every day between counts.
//   · Separate days — click each day wanted; click again to drop it.
//
// Nothing is asked for until Show is pressed, so picking five separate days
// is one request, not five. The server takes at most 31 days in either form
// and separate days at most 92 days apart (conduct-dashboard.schema); the
// calendar greys out what it would refuse rather than letting it fail.

import { useEffect, useRef, useState } from 'react';
import { addDays, addMonths, daysBetween, monthGrid, rangeFromClicks } from '../../lib/dayRange';
import { periodWords } from '../../lib/conductDashboard';

export const MAX_DAYS = 31;
const MAX_SPREAD = 92;

const at = (key) => new Date(`${key}T00:00:00.000Z`);
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const FULL = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/** What the field reads for a picked period: "8–15 December 2026". */
export function customText(period) {
  if (period?.kind === 'range') {
    return periodWords({ from: `${period.from}T00:00:00+03:00`, to: `${addDays(period.to, 1)}T00:00:00+03:00` }).replace(/^(from|on) /, '');
  }
  if (period?.kind === 'dates') return periodWords({ dates: period.dates }).replace(/^on /, '');
  return 'Custom dates';
}

/**
 * `period` is the page's period ({ kind: 'days' | 'range' | 'dates', … });
 * `onPick` receives { kind: 'range', from, to } or { kind: 'dates', dates }.
 */
export default function ConductPeriodPicker({ period, today, onPick, disabled = false }) {
  const on = period.kind !== 'days';
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(period.kind === 'dates' ? 'dates' : 'range');
  const [range, setRange] = useState(null);       // [from, to] being drawn
  const [anchor, setAnchor] = useState(null);     // a first click waiting for its second
  const [hover, setHover] = useState(null);
  const [picked, setPicked] = useState([]);       // separate days
  const [month, setMonth] = useState(today.slice(0, 7));
  const rootRef = useRef(null);

  // Opens on what is held now, or on this month with nothing picked.
  useEffect(() => {
    if (!open) return undefined;
    setMode(period.kind === 'dates' ? 'dates' : 'range');
    setRange(period.kind === 'range' ? [period.from, period.to] : null);
    setPicked(period.kind === 'dates' ? [...period.dates] : []);
    setAnchor(null);
    setHover(null);
    const last = period.kind === 'range' ? period.to : period.kind === 'dates' ? period.dates[period.dates.length - 1] : today;
    setMonth(last.slice(0, 7));
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const span = (a, b) => daysBetween(...rangeFromClicks(a, b), MAX_DAYS + 1).length;
  const sorted = [...picked].sort();
  const off = (d) => {
    if (d > today) return true;
    if (mode === 'range') return anchor != null && span(anchor, d) > MAX_DAYS;
    if (picked.includes(d)) return false;
    if (picked.length >= MAX_DAYS) return true;
    return sorted.length > 0 && (span(sorted[0], d) > MAX_SPREAD || span(d, sorted[sorted.length - 1]) > MAX_SPREAD);
  };

  const clickDay = (d) => {
    if (mode === 'dates') {
      setPicked((ps) => (ps.includes(d) ? ps.filter((x) => x !== d) : [...ps, d]));
      return;
    }
    if (anchor == null) { setAnchor(d); setRange([d, d]); return; }
    setRange(rangeFromClicks(anchor, d));
    setAnchor(null);
  };

  const [lo, hi] = mode === 'range'
    ? (anchor != null ? rangeFromClicks(anchor, hover ?? anchor) : (range ?? [null, null]))
    : [null, null];
  const count = mode === 'range' ? (lo ? daysBetween(lo, hi, MAX_DAYS + 1).length : 0) : picked.length;
  const ready = mode === 'range' ? range != null && anchor == null : picked.length > 0;

  const show = () => {
    if (!ready) return;
    if (mode === 'range') onPick({ kind: 'range', from: range[0], to: range[1] });
    else onPick({ kind: 'dates', dates: sorted });
    setOpen(false);
  };
  const clear = () => { setRange(null); setAnchor(null); setPicked([]); };

  const hint = mode === 'range'
    ? (anchor != null ? 'Now click the last day.' : `Click the first day, then the last. Up to ${MAX_DAYS} days.`)
    : `Click each day you want; click again to drop it. Up to ${MAX_DAYS} days.`;

  return (
    <div className="dcd-pick" ref={rootRef}>
      <button
        type="button"
        className={`sp4-ghost-btn rpt-log dcd-pick-field${on ? ' is-on' : ''}`}
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={on}
      >
        <i className="ti ti-calendar" aria-hidden="true" />
        <span>{customText(period)}</span>
      </button>

      {open && (
        <div className="dcd-pick-pop" role="dialog" aria-label="Pick the dates to report on">
          <div className="dcd-pick-modes" role="group" aria-label="How to pick">
            {[['range', 'A range'], ['dates', 'Separate days']].map(([k, label]) => (
              <button key={k} type="button" className={mode === k ? 'is-on' : ''} aria-pressed={mode === k}
                onClick={() => { setMode(k); setAnchor(null); }}>{label}</button>
            ))}
          </div>

          <div className="dcd-pick-head">
            <button type="button" className="dcd-pick-nav" onClick={() => setMonth((m) => addMonths(m, -1))} aria-label="Previous month">
              <i className="ti ti-chevron-left" aria-hidden="true" />
            </button>
            <span className="dcd-pick-month">{MONTH.format(at(`${month}-01`))}</span>
            <button type="button" className="dcd-pick-nav" onClick={() => setMonth((m) => addMonths(m, 1))}
              disabled={month >= today.slice(0, 7)} aria-label="Next month">
              <i className="ti ti-chevron-right" aria-hidden="true" />
            </button>
          </div>

          <div className="dcd-pick-grid" onPointerLeave={() => setHover(null)}>
            {WEEKDAYS.map((w) => <span key={w} className="dcd-pick-wd" aria-hidden="true">{w}</span>)}
            {monthGrid(month).flat().map((d, i) => {
              if (!d) return <span key={`x${i}`} />;
              const inRange = mode === 'range' && lo != null && d >= lo && d <= hi;
              const isOn = mode === 'dates' ? picked.includes(d) : inRange;
              const cls = ['dcd-pick-day',
                isOn && 'is-in',
                mode === 'range' && d === lo && 'is-lo',
                mode === 'range' && d === hi && 'is-hi',
                mode === 'dates' && isOn && 'is-one',
                d === today && 'is-today'].filter(Boolean).join(' ');
              return (
                <button key={d} type="button" className={cls} disabled={off(d)}
                  onClick={() => clickDay(d)} onPointerEnter={() => setHover(d)} onFocus={() => setHover(d)}
                  aria-pressed={isOn} aria-label={FULL.format(at(d))}>
                  {Number(d.slice(8))}
                </button>
              );
            })}
          </div>

          <p className="dcd-pick-hint" aria-live="polite">{hint}</p>
          <div className="dcd-pick-foot">
            <span className="dcd-pick-count">{count ? `${count} ${count === 1 ? 'day' : 'days'} picked` : 'Nothing picked'}</span>
            <button type="button" className="dcd-pick-clear" onClick={clear} disabled={!count}>Clear</button>
            <button type="button" className="sp4-submit-btn frp-run" onClick={show} disabled={!ready}>Make report</button>
          </div>
        </div>
      )}
    </div>
  );
}
