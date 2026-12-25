/**
 * Open Fuel Audit.
 *
 * It was its own sidebar page until 11 Dec 2026, when it was folded into
 * Maintenance as a view (operator, decluttering the menu). So "go to the
 * audit" is now TWO settings — the tab and the view inside it — and every
 * caller has to set both or it lands on Maintenance's first view instead.
 *
 * One helper rather than that pair repeated: the Alerts screen sends a
 * reviewer here after deciding a case was a faulty probe, and the map's ☰
 * menu lists it among the fuel pages. Both were setting a tab called 'audit'
 * that no longer exists.
 */

/**
 * Fuel Audit hidden for now (operator, 25 Dec 2026: "temporarily remove this
 * page of fuel audit"). One switch for every way in: the Maintenance tab, the
 * map's ☰ menu, the alert's "Open Fuel Audit" link, and Maintenance in the
 * sidebar for an account that holds fuel_audit:read alone. Nothing is
 * removed; set it back to true to bring the page back.
 */
export const SHOW_FUEL_AUDIT = false;

/** The tab and view that hold the audit. */
export const FUEL_AUDIT_TAB = 'maintenance';
export const FUEL_AUDIT_VIEW = 'audit';

/**
 * @param setDesktopActiveTab  AppContext action.
 * @param setMaintenanceView   AppContext action.
 */
export function openFuelAudit(setDesktopActiveTab, setMaintenanceView) {
  // The view first: Maintenance reads the stored view as it mounts, so
  // setting the tab first can paint its default view for a frame.
  setMaintenanceView?.(FUEL_AUDIT_VIEW);
  setDesktopActiveTab?.(FUEL_AUDIT_TAB);
}
