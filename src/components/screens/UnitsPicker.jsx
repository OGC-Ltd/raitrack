// The Units filter, as TAT and Fuel has carried it since 4 Nov 2026 and as
// every report carries it now (operator, 14 Dec 2026: "is what i want in all
// the reports"). Same markup and classes as that report's own, so the reports
// look like one page rather than fourteen.
//
// Shows nothing until there are at least two groups to pick between: a fleet
// of trucks alone gains an "All · Trucks" dropdown that can only say what the
// report already says.

import { ALL } from '../../lib/reportUnits';

/**
 * @param {string[]} groups   groupsOf(rows)
 * @param {string}   value    the group picked, or ALL
 * @param {function} onChange (group) => void
 * @param {object}   counts   groupCounts(rows), for "Trucks (12)"; optional
 * @param {function} guard    an editor guard to run the change through; optional
 * @param {number}   total    rows in all, for "All (300)"; optional
 */
export default function UnitsPicker({ groups, value, onChange, counts, guard, total }) {
  if (!groups || groups.length < 2) return null;
  const pick = (g) => (guard ? guard('Show other units', () => onChange(g)) : onChange(g));
  const label = (g) => (counts?.[g] == null ? g : `${g} (${counts[g]})`);
  return (
    <label className="rpt-sub tat-field">
      Units
      <select className="tat-input" value={value ?? ALL} onChange={(e) => pick(e.target.value)}>
        <option value={ALL}>{total == null ? 'All' : `All (${total})`}</option>
        {groups.map((g) => <option key={g} value={g}>{label(g)}</option>)}
      </select>
    </label>
  );
}
