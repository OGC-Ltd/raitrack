// Reports › Operations performance (Mufindi): FactorySuite's month through fleet-server
// planner/factory-ops — every pump fill's voucher with the request it answered (dispenser, guard,
// round confirmer, the voucher's flags and photos), the plan headers and the plans sent by 16:00,
// planned output, the field records, the work locations' geofences and the machine register.
// `from`/`to` are fleet days, both inclusive. `{ factory: null }` for an organisation whose
// FactorySuite factory does not fuel by work plan.

import { apiFetch } from '../services/api';

export async function getFactoryOps({ orgId, from, to, signal }) {
  if (!orgId) return { factory: null, from, to };
  const q = new URLSearchParams({ from, to });
  const res = await apiFetch(`/api/v1/organisations/${orgId}/planner/factory-ops?${q}`, { signal });
  return res.data ?? { factory: null, from, to };
}
