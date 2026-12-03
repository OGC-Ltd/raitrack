// The pump's fills on the Work plans layer's day, for the litres issued at
// each location (lib/workPlanFuel).
//
// The Fuel page's own read (api/factoryFuel getFactoryFuel: the plans and
// every pump fill), under the page's own cache key, so the map and the page
// give one answer. Only for those who can open the Fuel page. Fills keep
// coming in through the day, so today is read again every five minutes while
// the layer is open, and when the tab comes back into focus.

import { getFactoryFuel } from "../api/factoryFuel";
import { fleetDay } from "../lib/fleetReports";
import { useApiData } from "./useApiData";

const TODAY_POLL_MS = 5 * 60_000;
const NO_FILLS = [];

/**
 * @param {string|null} companyId  the active company, as the Fuel page reads it
 * @param {string|null} day        the layer's day, YYYY-MM-DD
 * @param {boolean} enabled        the user can open the Fuel page
 * @param {number} now             ms, to tell today
 * @returns {{ issues: object[]|null, loading: boolean, error: boolean }}
 */
export function useWorkPlanFuel(companyId, day, enabled, now) {
  const on = Boolean(enabled && companyId && day);
  const pollMs = on && day === fleetDay(now) ? TODAY_POLL_MS : 0;
  const read = useApiData(
    () => (on ? getFactoryFuel({ companyId, from: day, to: day }) : null),
    [companyId, day, day],
    { cacheKey: on ? `ft-factory-fuel:${companyId}:${day}:${day}` : null, pollMs },
  );
  // An organisation whose FactorySuite factory does not fuel by work plan
  // reads `{ factory: null }`: no fills
  const issues = on && read.data ? (Array.isArray(read.data.issues) ? read.data.issues : NO_FILLS) : null;
  return {
    issues,
    loading: on && !issues && Boolean(read.loading),
    error: on && !issues && Boolean(read.error),
  };
}
