// The Fuel page's Consumed for the Work plans layer's day (lib/workPlanFuel).
//
// The page's own two reads (api/factoryFuel: the plans and pump issues, and
// the shifts by the probe) under the page's own cache keys, so the map and the
// page give one answer, and the page's own rule (lib/factoryFuel
// withWorkConsumption) over them. Only for those who can open the Fuel page.
// Today's figures grow while shifts run, so today is read again every five
// minutes while the layer is open, and when the tab comes back into focus.

import { useMemo } from "react";
import { getFactoryFuel, getFuelShifts } from "../api/factoryFuel";
import { fuelRoster, withWorkConsumption } from "../lib/factoryFuel";
import { fleetDay } from "../lib/fleetReports";
import { useApiData } from "./useApiData";

const TODAY_POLL_MS = 5 * 60_000;

/**
 * @param {string|null} companyId  the active company, as the Fuel page reads it
 * @param {string|null} day        the layer's day, YYYY-MM-DD
 * @param {boolean} enabled        the user can open the Fuel page
 * @param {number} now             ms, for a shift still running
 * @returns {{ rows: object[]|null, loading: boolean, error: boolean }}
 */
export function useWorkPlanFuel(companyId, day, enabled, now) {
  const on = Boolean(enabled && companyId && day);
  const today = fleetDay(now);
  const pollMs = on && day === today ? TODAY_POLL_MS : 0;
  const plans = useApiData(
    () => (on ? getFactoryFuel({ companyId, from: day, to: day }) : null),
    [companyId, day, day],
    { cacheKey: on ? `ft-factory-fuel:${companyId}:${day}:${day}` : null, pollMs },
  );
  const shifts = useApiData(
    () => (on ? getFuelShifts({ companyId, from: day, to: day }) : null),
    [companyId, day, day],
    { cacheKey: on ? `ft-factory-fuel-shifts:${companyId}:${day}:${day}` : null, pollMs },
  );
  const rows = useMemo(
    () => (on && plans.data && shifts.data && !shifts.error
      ? withWorkConsumption(fuelRoster(plans.data), shifts.data, today, now)
      : null),
    [on, plans.data, shifts.data, shifts.error, today, now],
  );
  return {
    rows,
    loading: on && !rows && Boolean(plans.loading || shifts.loading),
    error: on && !rows && Boolean(plans.error || shifts.error),
  };
}
