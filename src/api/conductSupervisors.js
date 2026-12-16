// IAM › Supervisors: the people who may be named under "Feedback provided by"
// on a driver conduct case (fleet-server modules/iam/conduct-supervisors).
//
// THE CONTRACT
//
//   GET  /api/v1/iam/conduct-supervisors?org=<orgId>
//     → { data: { people: [{ id, name, title, active, cases, onList }] } }
//        id is null and onList false for a name used on cases that nobody has
//        added to the list — those are what the page offers to add in a click.
//   POST /api/v1/iam/conduct-supervisors      { org, name, title }  → { person }
//   PUT  /api/v1/iam/conduct-supervisors/:id  { org, name?, title?, active? } → { person }
//
// The whole /iam router is the System Administrator's (platform:admin), so a
// Director or an organisation's own Admin is refused. Every operator READS the
// same list through the reports route (api/driverConduct listSupervisors),
// which is a different grant: reading it is not changing it.

import { apiFetch } from '../services/api';

const base = '/api/v1/iam/conduct-supervisors';
const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function listSupervisors(orgId, { signal } = {}) {
  const q = new URLSearchParams({ org: orgId });
  return (await apiFetch(`${base}?${q}`, signal ? { signal } : undefined)).data.people;
}

export async function addSupervisor(orgId, { name, title = '' }) {
  return (await apiFetch(base, json('POST', { org: orgId, name, title }))).data.person;
}

/** Send only what changed: name, title, active. */
export async function saveSupervisor(orgId, id, changes) {
  return (await apiFetch(`${base}/${encodeURIComponent(id)}`, json('PUT', { org: orgId, ...changes }))).data.person;
}
