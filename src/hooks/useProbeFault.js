// A unit's open fuel-probe case and the last real level before it (lib/partChecks),
// for the vehicle panel's Faults tab (operator, 22 Dec 2026). Read only while the
// tab is open; a failure leaves the tab as it was (null).

import { useQuery } from '@tanstack/react-query';
import { getFaultEpisodes } from '../api/incidents';
import { readDayOnce } from '../lib/vehicleDay';
import { lastLevelBefore, probeFaultSince } from '../lib/partChecks';

/** The probe cases that mean "no level": its status code, or a reading out of its range. */
const PROBE_KINDS = 'fuel_probe_status,fuel_probe_fault';
/** Days read back from the fault's start for the last level: its day and the one before. */
const DAYS_BACK = 2;
const dayKey = (ms) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

async function readProbeFault(orgId, vehicleId) {
  const now = Date.now();
  const { rows } = await getFaultEpisodes({
    orgId, vehicleId, kind: PROBE_KINDS, state: 'open', limit: 10,
    from: new Date(now - 3600_000).toISOString(), to: new Date(now).toISOString(),
  });
  const since = probeFaultSince(rows);
  if (since == null) return null;
  let last = null;
  for (let k = 0; k < DAYS_BACK && !last; k++) {
    const { pings } = await readDayOnce(orgId, vehicleId, dayKey(since - k * 86_400_000));
    last = lastLevelBefore(pings, since);
  }
  return { since, last };
}

export function useProbeFault(orgId, vehicleId, enabled) {
  const q = useQuery({
    queryKey: ['probe-fault', orgId, vehicleId],
    queryFn: () => readProbeFault(orgId, vehicleId),
    enabled: Boolean(enabled && orgId && vehicleId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  return q.isError ? null : q.data ?? null;
}
