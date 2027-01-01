/**
 * The Reports page's "Report type" control (operator, 13 Dec 2026: "lets make
 * the drop down list about beautiful its too basic").
 *
 * A native <select> was doing this job, and a native option list cannot be
 * styled at all — the browser draws it, so no amount of CSS reaches the rows.
 * Hence a listbox of our own: each report on its own row with the mark it
 * carries everywhere else in the app, the current one marked, and the panel
 * in the same surface, radius and shadow as the rest of the page.
 *
 * What a native select gave for free and is rebuilt here, because losing it
 * would be a worse control than the basic one: keyboard (arrows, Home/End,
 * Enter, Escape), focus returning to the button on close, closing on an
 * outside click, and aria-activedescendant so a screen reader follows the
 * highlight.
 */
import { useEffect, useId, useRef, useState } from 'react';
import ReportIcon from './ReportIcon';
import './ReportPicker.css';

/** `tab` is a page beside the list, `{ label, icon, on, onPick }`; while it is on, any report picked leaves it. */
export default function ReportPicker({ value, options, onChange, label = 'Report type', tab = null }) {
  const [open, setOpen] = useState(false);
  // Which row the keyboard is on. Only meaningful while open, and it starts
  // on the chosen report rather than the top, so Enter straight after opening
  // changes nothing.
  const [cursor, setCursor] = useState(0);
  const rootRef = useRef(null);
  const btnRef = useRef(null);
  const listRef = useRef(null);
  const id = useId();

  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const current = options[index] ?? options[0] ?? null;

  useEffect(() => {
    if (!open) return undefined;
    const onDocDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [open]);

  // Keep the highlighted row in view when the list is longer than the panel.
  useEffect(() => {
    if (!open) return;
    listRef.current?.children?.[cursor]?.scrollIntoView({ block: 'nearest' });
  }, [open, cursor]);

  const show = () => { setCursor(index); setOpen(true); };
  const hide = ({ focus = true } = {}) => { setOpen(false); if (focus) btnRef.current?.focus(); };
  const pick = (key) => { if (key !== value || tab?.on) onChange(key); hide(); };

  const onKeyDown = (e) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); }
      return;
    }
    const last = options.length - 1;
    if (e.key === 'Escape')         { e.preventDefault(); hide(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(last, c + 1)); }
    else if (e.key === 'ArrowUp')   { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
    else if (e.key === 'Home')      { e.preventDefault(); setCursor(0); }
    else if (e.key === 'End')       { e.preventDefault(); setCursor(last); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(options[cursor]?.key); }
    else if (e.key === 'Tab')       { hide({ focus: false }); }
  };

  if (!current) return null;

  return (
    <div className="rpk" ref={rootRef}>
      <span className="rpk__label" id={`${id}-l`}>{label}</span>
      {/* The panel hangs off the field itself, so it lines up under it
          whatever width the label takes. */}
      <div className="rpk__field">
      <button
        type="button"
        ref={btnRef}
        className={`rpk__btn${open ? ' rpk__btn--open' : ''}${tab?.on ? ' rpk__btn--off' : ''}`}
        onClick={() => (open ? hide() : show())}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-l ${id}-v`}
      >
        <span className="rpk__mark"><ReportIcon name={current.key} /></span>
        <span className="rpk__value" id={`${id}-v`}>{current.label}</span>
        <i className={`ti ti-chevron-down rpk__chev${open ? ' rpk__chev--open' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <ul
          className="rpk__list"
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-l`}
          aria-activedescendant={`${id}-o${cursor}`}
          onKeyDown={onKeyDown}
        >
          {options.map((o, i) => {
            const on = o.key === value;
            return (
              <li
                key={o.key}
                id={`${id}-o${i}`}
                role="option"
                aria-selected={on}
                className={[
                  'rpk__opt',
                  on ? 'rpk__opt--on' : '',
                  i === cursor ? 'rpk__opt--cursor' : '',
                ].join(' ')}
                onMouseEnter={() => setCursor(i)}
                onClick={() => pick(o.key)}
              >
                <span className="rpk__mark"><ReportIcon name={o.key} /></span>
                <span className="rpk__opt-label">{o.label}</span>
                {on && <i className="ti ti-check rpk__tick" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
      </div>
      {tab && (
        <button type="button" className={`rpk__tab${tab.on ? ' rpk__tab--on' : ''}`} onClick={tab.onPick} aria-pressed={tab.on}>
          <i className={`ti ${tab.icon}`} aria-hidden="true" /> {tab.label}
        </button>
      )}
    </div>
  );
}
