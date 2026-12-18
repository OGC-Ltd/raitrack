// One end of a period, with its date AND time: the field Fuel metrics opened
// with, shared so every page that takes a from-to picks it the same way
// (operator, 18 Dec 2026: the weighbridge pickers "similar to the ones in fuel
// metrics"). The value is a datetime-local string, "YYYY-MM-DDTHH:mm", read as
// Nairobi time.
import "./WhenField.css";

const TZ = "Africa/Nairobi";
const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ,
});

/** A datetime-local value read as Nairobi time, or null. */
export function parseWhen(v) {
  const t = Date.parse(`${v}:00.000+03:00`);
  return Number.isFinite(t) ? t : null;
}

/** "YYYY-MM-DDTHH:mm" in Nairobi for an instant: the datetime-local value. */
export function whenValue(ms) {
  return new Date(ms + 3 * 3_600_000).toISOString().slice(0, 16);
}

/**
 * A field in the panel's own style that SHOWS the time as the rest of the app
 * writes it ("02 Oct, 00:00", Nairobi) and opens the browser's own
 * date-and-time picker when tapped. The native input sits over it, invisible,
 * so the picker, typing and the keyboard all still work.
 */
export default function WhenField({ label, value, onChange, max, min }) {
  const t = parseWhen(value);
  const open = (e) => { try { e.currentTarget.showPicker?.(); } catch { /* typing still works */ } };
  return (
    <label className="frp-when">
      <span className="frp-when__l">{label}</span>
      <span className="frp-when__v">{t != null ? stamp.format(t) : "-"}</span>
      <svg className="frp-when__i" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
           strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
      <input type="datetime-local" className="frp-when__input" value={value} min={min} max={max}
             aria-label={label} onClick={open} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  );
}
