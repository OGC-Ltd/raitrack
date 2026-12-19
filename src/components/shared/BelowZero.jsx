// A weighbridge figure below zero is SHOWN as 0 with a red asterisk
// (operator, 19 Dec 2026). Display only: the data, the sums, the sort and the
// exports keep the real negative, and the tooltip says what it is.
import "./BelowZero.css";

/** The red asterisk alone. `read` is the real figure. */
export function BelowZeroMark({ read, fmt }) {
  if (read == null || !(read < 0)) return null;
  const said = `Read as ${fmt(read)}; shown as 0`;
  return <sup className="below-zero" title={said} aria-label={said}>*</sup>;
}

/** A figure that may be below zero: prints fmt(0) and the asterisk when it is. */
export function Floored({ kg, fmt }) {
  if (kg == null || !(kg < 0)) return fmt(kg);
  return <>{fmt(0)}<BelowZeroMark read={kg} fmt={fmt} /></>;
}
