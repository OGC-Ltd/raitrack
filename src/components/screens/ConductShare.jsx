/*
 * Sharing a driver conduct case on WhatsApp (operator, 21 Dec 2026), and the
 * Follow-up control that leads to it (lib/conductShare):
 *
 *   WhatsApp icon      a pending case with no-seatbelt or on-phone incidents,
 *                      not shared yet: opens the message to send
 *   Feedback pending   shared, or harsh driving only: opens Record action
 *   Action taken       as before
 *
 * Marking a case shared writes only its share (server sharedAt): no report
 * figure moves, and the case stays pending until an action is recorded.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { shareState, shareMessage, whatsAppUrl } from '../../lib/conductShare';
import { incidentWords } from '../../lib/followUp';
import { usePlaceName } from '../../hooks/usePlaceName';
import { isOnline } from '../../lib/vehicleMap';

export function WhatsAppIcon({ size = 16 }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="#25D366" />
      <path
        fill="#fff"
        d="M21.6 10.3a7.6 7.6 0 0 0-11.9 9.1L8.4 24l4.7-1.3a7.6 7.6 0 0 0 10.9-6.8 7.5 7.5 0 0 0-2.4-5.6zm-5.5 11.6a6.3 6.3 0 0 1-3.2-.9l-.2-.1-2.4.6.6-2.3-.2-.2a6.3 6.3 0 1 1 5.4 2.9zm3.4-4.7c-.2-.1-1.1-.5-1.2-.6-.2-.1-.3-.1-.4.1l-.6.7c-.1.1-.2.1-.4.1a5 5 0 0 1-2.5-2.2c-.2-.3.2-.3.5-.9.1-.1 0-.2 0-.3l-.6-1.3c-.1-.3-.3-.3-.4-.3h-.4c-.1 0-.4 0-.6.3s-.9.8-.9 2 .9 2.3 1 2.5c.1.1 1.8 2.7 4.3 3.8.6.3 1.1.4 1.4.5.6.2 1.2.2 1.6.1.5-.1 1.1-.5 1.3-.9.2-.4.2-.8.1-.9-.1-.1-.2-.2-.4-.3z"
      />
    </svg>
  );
}

/**
 * The Follow-up control for one case: the WhatsApp icon, Feedback pending, or
 * Action taken. `onShare(kase)` opens the share form; `onOpen(kase)` the
 * Record action form. With no case: "No case", as before.
 */
export function FollowUpControl({ kase, onShare, onOpen }) {
  const state = shareState(kase);
  if (state === 'none') return <span className="rpt-fu-none">No case</span>;
  // Harsh driving only: nothing here, it goes out in the emailed report (operator, 21 Dec 2026)
  if (state === 'email') return null;
  if (state === 'share') {
    return (
      <button type="button" className="cs-wa" onClick={() => onShare(kase)}
              aria-label={`Share ${kase.plate} on WhatsApp`} title="Share on WhatsApp">
        <WhatsAppIcon />
      </button>
    );
  }
  if (state === 'feedback') {
    return (
      <button type="button" className="cs-feedback" onClick={() => onOpen(kase)}
              title="Shared on WhatsApp: record the feedback and the action taken">
        Feedback pending
      </button>
    );
  }
  return (
    <button type="button" className="rpt-fu rpt-fu--done" onClick={() => onOpen(kase)} title="See or change the action taken">
      Action taken
    </button>
  );
}

/**
 * The share form: the message, ready to edit and send, and Mark as shared.
 * `vehicle`: the unit as the live fleet has it now (lat, lng, online), for the
 * Location and Status lines. `lastAt`: when the case's last no-seatbelt or
 * on-phone incident happened, for the Date line.
 */
export function ShareDialog({ kase, vehicle, lastAt, onShared, onClose }) {
  const titleId = useId();
  const place = usePlaceName(vehicle?.lat ?? null, vehicle?.lng ?? null);
  const online = vehicle ? (vehicle.online ?? isOnline(vehicle)) : null;
  const location = place ? String(place).replace(/,\s*Kenya$/i, '') : '';
  const [text, setText] = useState(() => shareMessage(kase, { lastAt, location, online }));
  const [edited, setEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState(null);
  const box = useRef(null);

  // The place name arrives after the form opens: fill it in until the operator types
  useEffect(() => {
    if (!edited) setText(shareMessage(kase, { lastAt, location, online }));
  }, [location]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { box.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const open = () => window.open(whatsAppUrl(text), '_blank', 'noopener');
  // The message as it stands, for a group or a desktop chat the link does not reach
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access (an old browser, or not allowed): select it to copy by hand
      box.current?.select();
      setProblem('Press Ctrl+C to copy the selected message.');
    }
  };
  const mark = async () => {
    setSaving(true);
    setProblem(null);
    try {
      await onShared(kase);
      onClose();
    } catch {
      setProblem('It could not be marked as shared. Try again.');
      setSaving(false);
    }
  };

  return (
    <div className="sp4-modal-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sp4-modal sp4-modal--narrow oi-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="sp4-modal-head">
          <h2 id={titleId} className="sp4-repair-title">Share on WhatsApp: {kase.plate}</h2>
          <button type="button" className="sp4-modal-x" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="sp4-modal-body oi-body">
          <dl className="fu-facts">
            <div><dt>Incidents</dt><dd>{incidentWords(kase)}</dd></div>
          </dl>
          <label className="oi-field">
            <span className="oi-label">Message</span>
            <textarea ref={box} className="sp4-textarea cs-message" rows={9} value={text}
                      onChange={(e) => { setText(e.target.value); setEdited(true); }} />
          </label>
        </div>

        <div className="sp4-modal-foot">
          {problem && <span className="oi-problem" role="alert">{problem}</span>}
          <button type="button" className="sp4-ghost-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="sp4-ghost-btn" onClick={copy} aria-live="polite">{copied ? 'Copied' : 'Copy'}</button>
          <button type="button" className="sp4-ghost-btn cs-open" onClick={open}><WhatsAppIcon size={14} /> Open WhatsApp</button>
          <button type="button" className="sp4-submit-btn" onClick={mark} disabled={saving}>Mark as shared</button>
        </div>
      </div>
    </div>
  );
}
