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

const daily = (orgId) => `/api/v1/organisations/${orgId}/planner/daily-output`;

/** The Daily Output page's units of from..to; with `spans`, what the Planned vs actual report prints; with `ready`, only what
 * is there without waiting for FactorySuite, `complete: false` when figures are still to be read (fleet-server planner/daily-output). */
export async function getDailyOutput({ orgId, from, to, spans = false, ready = false, signal }) {
  const res = await apiFetch(`${daily(orgId)}?${new URLSearchParams({ from, to, ...(spans ? { spans: '1' } : {}), ...(ready ? { ready: '1' } : {}) })}`, { signal });
  return res.data;
}

/** Saves one unit's output (`{ actual }`), its working time (`{ start, end }`), or both; answers with the unit's line. */
export async function saveDailyOutput(orgId, lineId, body) {
  const res = await apiFetch(`${daily(orgId)}/${encodeURIComponent(lineId)}`, { method: 'PUT', body: JSON.stringify(body) });
  return res.data;
}
