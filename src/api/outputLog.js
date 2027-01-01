// The daily output log (fleet-server planner/output-log): each planned machine's actual output, for
// Reports › Operations performance. Read by whoever runs the report; saved by the Offgrid group only,
// which the server decides and says as `maySave`. Saving replaces the days the upload holds.

import { apiFetch } from '../services/api';

const path = (orgId) => `/api/v1/organisations/${orgId}/planner/output-log`;

/** `{ entries: [{ day, machine, department, planned, actual, unit, sheet, row }], lastSaved: { fileName, by, at } | null, maySave }` */
export async function getOutputLog({ orgId, from, to, signal }) {
  const res = await apiFetch(`${path(orgId)}?${new URLSearchParams({ from, to })}`, { signal });
  return res.data ?? { entries: [], lastSaved: null, maySave: false };
}

export async function saveOutputLog(orgId, { fileName, entries }) {
  const res = await apiFetch(path(orgId), { method: 'POST', body: JSON.stringify({ fileName, entries }) });
  return res.data;
}
