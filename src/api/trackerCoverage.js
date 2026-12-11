// Fleet size and how much of it has a tracker fitted — the units card at the
// top of the sidebar (operator, 11 Dec 2026: "having this tab showing fleet
// size (total) and a breakdown those with trackers and not").
//
// THE CONTRACT (fleet-server modules/vehicles/tracker-coverage.service):
//
//   GET /api/v1/organisations/:orgId/vehicles/tracker-coverage
//     → { data: { total, fitted, notFitted,
//                 bySource: [{ source, label, count }] } }
//
// `fitted` means a TELEMETRY PROVIDER's device is on the unit (device id
// prefixed `wialon:` or `gpsiot:`), not that it reported today. A tracker
// silent for a month is still fitted; whether it is reporting is the ONLINE /
// OFFLINE pair underneath, which is a different question.
//
// The rest are machines on the RaiFactorySuite register, which send no
// position at all: of Sukari's 311 such units on 11 Dec 2026, 310 had never
// written a single telemetry frame. That is why the split is worth showing
// and why "no tracker" is not a fault to chase.
//
// Cheap on purpose (one indexed read, no telemetry join), so it can sit on a
// card every map user loads. It is NOT the analytics fleet-state endpoint,
// whose coverage block counts NTSA units as untracked.

import { apiFetch } from "../services/api";
import { resolveOrgId } from "./org";

/** @returns {Promise<{total:number, fitted:number, notFitted:number, bySource:Array}|null>} */
export async function getTrackerCoverage({ companyId } = {}) {
  const orgId = await resolveOrgId(companyId);
  if (!orgId) return null;
  // apiFetch resolves to the PARSED BODY and throws on failure — it is not a
  // fetch Response, so there is no `res.ok` to test here.
  const res = await apiFetch(`/api/v1/organisations/${orgId}/vehicles/tracker-coverage`);
  const d = res?.data;
  if (!d) return null;
  return {
    total:     Number(d.total ?? 0),
    fitted:    Number(d.fitted ?? 0),
    notFitted: Number(d.notFitted ?? 0),
    bySource:  Array.isArray(d.bySource) ? d.bySource : [],
  };
}
