/**
 * Fleets — the sidebar's version of the map's funnel and units menus.
 *
 * ## Layout (redesigned 2026-10-02)
 *
 * Two plain parts, no tree. The operator found the three folding branches —
 * guide lines, chevrons, a type list scrolling inside the sidebar's own
 * scroll — cluttered, and asked for less grouping:
 *
 *   Filters   machine types as wrapping chips, and In transit only as one
 *             switch whose sub-line carries the moving count
 *   Open      one flat list of the places this block opens — Units, Stopped
 *             in transit, Fuel alerts / audit / report — each a row with its
 *             count (no chevron: nothing unfolds beneath them)
 *
 * What each control does, its permission gate and its count are unchanged.
 *
 * ## Stopped in transit, Units and Fuel alerts open WINDOWS, not lists
 *
 * Every row in those lists is an instruction to look at a place, and the
 * places are on the map. Rendered here, the row and the thing it names were on
 * opposite sides of the screen. The windows sit on the map and stay open while
 * the camera moves, which is what makes six stranded units six clicks instead
 * of six clicks and six re-openings.
 *
 * ## Where the data comes from
 *
 * Everything except the stranded list is derived here from the live fleet and
 * the per-org selections in the app slice, exactly as the map's menus derive
 * it — a second view of the same state, so a type ticked here is ticked in the
 * map's funnel below 1024px too.
 *
 * The stranded list arrives through MapLayersContext: deciding a unit is
 * stranded needs the estate's zone geometry, and only FleetMap has loaded it.
 */

import { useContext } from 'react';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { useMapLayers } from '../../context/MapLayersContext';
import { usePermissions } from '../../hooks/usePermissions';
import { TreeCountsMasked, MASKED_COUNT } from './SideTree';
import './FleetsTree.css';

/** A place this block opens: icon, label, count. No chevron — nothing
 *  unfolds beneath these rows, so an arrow promised children they lack. */
function OpenRow({ icon, label, count = null, tone = 'plain', current = false, onClick, title }) {
  const masked = useContext(TreeCountsMasked);
  if (masked && count != null) { count = MASKED_COUNT; tone = 'plain'; }
  return (
    <button
      type="button"
      className={`fleets__row${current ? ' fleets__row--current' : ''}`}
      onClick={onClick}
      title={title}
      aria-current={current ? 'page' : undefined}
    >
      <i className={`ti ti-${icon} fleets__row-icon`} aria-hidden="true" />
      <span className="fleets__row-label">{label}</span>
      {count != null && <span className={`fleets__count fleets__count--${tone}`}>{count}</span>}
    </button>
  );
}

/**
 * NOTE (11 Dec 2026): the sidebar no longer passes `audit`, `report` or
 * `review`. Those rows were a second way into three pages that the
 * Analytics group and the Maintenance fold now hold, and the operator asked
 * why they were still here. The props stay so the block can carry a page
 * link again without being rewritten; passing none leaves Units alone,
 * which opens the map's unit list rather than a page.
 *
 * `audit` is the Fuel Audit page, `report` the Fuel Report and `review` the
 * Logbook page (was Highlights), where this
 * account may open them: { active, open }. Null hides the row.
 */
export default function FleetsTree({ audit = null, report = null, review = null }) {
  const { setUnitsOpen, revealMap } = useMapLayers() ?? {};
  const { flaggedOnly } = usePermissions();
  const { vehicles = [] } = useFleetLiveShared();
  const masked = useContext(TreeCountsMasked);

  return (
    <div className="side-tree fleets">
      <div className="side-tree__section-title fleets__title">
        <i className="ti ti-truck" aria-hidden="true" /> Fleets
        {/* No Clear here any more: the controls it cleared are in the Units
            window, and so is their own Clear. */}
      </div>

      {/* The machine-type chips and the In-transit switch left here on 11 Dec
          2026 (operator: "i want us to remove it and put it under units,
          there we should be able to filter there"). They are in the Units
          window now, where they narrow the LIST, and a checkbox there decides
          whether they narrow the map as well — which is what they always did
          from here, invisibly, while the list beside them showed the whole
          fleet whatever they said. */}

      <nav className="fleets__list" aria-label="Fleet lists">
        {/* The map's units panel (search, sort, recency, route toggle) — the
            same panel the map's own Units button opens below 1024px. */}
        {/* Not for a technician (operator, 2026-11-21: "hide the units"). */}
        {!flaggedOnly && (
          <OpenRow
            icon="list-details"
            label="Units"
            count={masked ? MASKED_COUNT : vehicles.length}
            onClick={() => { revealMap?.(); setUnitsOpen?.(true); }}
            title="Every unit, pick which ones the map is about"
          />
        )}
        {/* One vehicle over a chosen period — not a fuel page, so it sits
            above the Fuel group rather than after it (operator, 2026-10-07). */}
        {review && (
          <OpenRow
            icon="car"
            label="Logbook"
            current={review.active}
            onClick={review.open}
            title="Vehicle logbook, a report on one unit was used over a period, drive hours, distance, fuel and where it spent its time, with Excel and PDF"
          />
        )}
        {/* Fuel (operator, 2026-10-07): audit and report under one heading
            (Alerts moved to the map's tool rail), so each row drops the word the heading already says. */}
        {(audit || report) && (
          <div className="fleets__group" role="group" aria-labelledby="fleets-fuel-group">
            <div className="fleets__group-title" id="fleets-fuel-group">Fuel</div>
            {audit && (
              <OpenRow
                icon="clipboard-check"
                label="Audit"
                current={audit.active}
                onClick={audit.open}
                title="Fuel Audit, theft alerts that were a faulty probe, and where each probe repair stands"
              />
            )}
            {report && (
              <OpenRow
                icon="report-analytics"
                label="Metrics"
                current={report.active}
                onClick={report.open}
                title="Advanced fuel analysis, one unit over a period: statistics, fuel graph, fillings, drains, trips and the track"
              />
            )}
          </div>
        )}
      </nav>
    </div>
  );
}
