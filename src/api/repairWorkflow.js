// The Vehicle Support and Repair Workflow (fleet-server repairs.workflow).
//
// A faulty unit, from the Control Room's flag to the Control Room's
// verification. The job is the same repair job Maintenance > Repairs and
// Fuel > Audit show; these are the routes that walk it through the workflow.
// Every write announces itself on REPAIRS_CHANGED, like api/repairs.

import { apiFetch } from "../services/api";
import { repairsChanged } from "./repairs";

const base = (orgId) => `/api/v1/organisations/${orgId}/repairs`;

async function get(url) {
  const res = await apiFetch(url);
  return res?.data ?? null;
}
async function post(url, body = {}) {
  const res = await apiFetch(url, { method: "POST", body: JSON.stringify(body) });
  repairsChanged();
  return res?.data ?? null;
}
/** Drop empty strings, so an untouched optional field is not sent as "". */
function clean(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v != null && !(typeof v === "string" && !v.trim()))
    .map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
}

// ── Vocabulary (server: repairs.workflow.schema; Postgres CHECKs) ─────────

export const CATEGORY_GROUPS = [
  // GPS and Ignition added 2026-10-22 (operator): the channels the probe
  // report names when they stop reporting.
  ["Telematics", [["fuel_probe", "Fuel probe"], ["tracker", "Tracker"], ["gps", "GPS"], ["ignition", "Ignition"], ["sensor", "Sensor"]]],
  ["Mechanical", [
    ["engine", "Engine"], ["transmission", "Transmission"], ["brakes", "Brakes"],
    ["suspension_steering", "Suspension and steering"], ["tyres", "Tyres"],
    ["electrical", "Electrical"], ["hydraulics", "Hydraulics"], ["body", "Body"],
  ]],
  ["Other", [["other", "Other"]]],
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORY_GROUPS.flatMap(([, list]) => list));
export const TELEMATICS = new Set(["fuel_probe", "tracker", "gps", "ignition", "sensor"]);

/**
 * A job's faults by name. A flag's telematics faults on one unit are one
 * ControlTech job (operator, 2026-11-21), listed in `faultCategories`, so it
 * reads "Fuel probe, GPS". Older jobs cover their `faultCategory` alone.
 */
export function faultsLabel(job) {
  const cats = job?.faultCategories?.length > 1 ? job.faultCategories : null;
  if (cats) return cats.map((c) => CATEGORY_LABEL[c] ?? c).join(", ");
  return CATEGORY_LABEL[job?.faultCategory] ?? (job?.targetKind === "probe" ? "Fuel probe" : null);
}

/** Where a flag goes, said before it is sent. */
export function routeOf(category, chosenQueue) {
  if (TELEMATICS.has(category)) return "controltech";
  if (category === "other") return chosenQueue ?? "workshop";
  return "workshop";
}

/**
 * The faults a probe row already shows, as flag categories, so "Flag for
 * repair" opens with them ticked. A silent tracker is the tracker alone: every
 * channel under it is unjudgeable, not separately broken.
 */
export function categoriesForProbeRow(row) {
  if (!row) return [];
  if (row.trackerSilent) return ["tracker"];
  const out = [];
  if (["DIED", "SILENT"].includes(row.fuelProbe?.state)) out.push("fuel_probe");
  if (row.channels?.gps?.state === "NOT_REPORTING") out.push("gps");
  if (row.channels?.ignition?.state === "NOT_REPORTING") out.push("ignition");
  if (row.fuelSensor?.uncalibrated) out.push("sensor");
  return out;
}

/**
 * The faults to tick for a unit flagged from Maintenance › Wialon, from the
 * fault kinds on its row (operator, 22 Dec 2026). The Sensor column names the
 * same parts: Fuel probe, GPS, Ignition. "Vehicle battery disconnected" is
 * the tracker losing its power feed, so it is a Tracker fault, ControlTech's
 * to check, as is a tracker gone silent. The dialog lets them be changed.
 */
const FAULT_KIND_CATEGORY = {
  fuel_probe_dead: "fuel_probe", fuel_probe_fault: "fuel_probe", fuel_probe_status: "fuel_probe", fuel_probe_battery: "fuel_probe",
  gnss_fault: "gps", frozen_gps: "gps", low_accuracy: "gps", gps_not_reporting: "gps",
  transit_no_engine: "ignition", speed_no_engine: "ignition", ignition_not_reporting: "ignition",
  power_cut: "tracker", signal_lost: "tracker",
};
export function categoriesForFaultKinds(kinds) {
  const list = String(kinds ?? "").split(",").map((k) => FAULT_KIND_CATEGORY[k.trim()]).filter(Boolean);
  return [...new Set(list)];
}

/** "controltech", "workshop", or "both" when the picked faults split. */
export function routeOfAll(categories, chosenQueue) {
  const routes = new Set(categories.map((c) => routeOf(c, chosenQueue)));
  return routes.size === 0 ? null : routes.size === 1 ? [...routes][0] : "both";
}

export const COMPONENT_LABEL = {
  probe: "Fuel probe", probe_cable: "Probe cable and connector", tank_bracket: "Tank and bracket",
  tracker: "Tracker", calibration: "Calibration", antenna: "Antenna", power_feed: "Power feed", sim: "SIM",
  wiring: "Wiring", sensor: "Sensor", connector: "Connector", engine: "Engine", cooling: "Cooling",
  fuel_system: "Fuel system", air_intake: "Air intake", exhaust: "Exhaust", gearbox: "Gearbox",
  clutch: "Clutch", driveshaft: "Driveshaft", differential: "Differential", pads_shoes: "Pads and shoes",
  discs_drums: "Discs and drums", air_hydraulic_lines: "Air and hydraulic lines", handbrake: "Handbrake",
  springs: "Springs", shocks: "Shocks", steering_box: "Steering box", linkages: "Linkages", tyres: "Tyres",
  wheels: "Wheels", hubs_bearings: "Hubs and bearings", battery: "Battery", alternator: "Alternator",
  starter: "Starter", lighting: "Lighting", pump: "Pump", rams: "Rams", hoses: "Hoses", valves: "Valves",
  cab: "Cab", body_panels: "Body panels", glass: "Glass", trailer_coupling: "Trailer coupling",
};
export const componentLabel = (c) => COMPONENT_LABEL[c] ?? String(c ?? "").replace(/_/g, " ");

/**
 * The six phases the workflow reads as, in order. Each stage belongs to one.
 * The ladder in the job panel draws these, not the fourteen stages.
 */
export const PHASES = [
  ["flag",     "Flagged"],
  ["triage",   "Triage"],
  ["assess",   "Assessment"],
  ["workshop", "Workshop"],
  ["repair",   "Repair"],
  ["verify",   "Verification"],
];
export const PHASE_OF_STAGE = {
  pending: "flag", forwarded: "triage", remote_fix: "repair", awaiting_assessment: "assess",
  booked: "workshop", towing: "workshop", field_inspection: "repair", in_workshop: "workshop",
  spare_outsourced: "repair", fixing: "repair", completed: "verify", fixed: "verify", failed: "verify", void: "verify",
};

/** Who acts next, and what, for each stage: the head of the job panel. */
export const NEXT_STEP = {
  pending:             { who: "Control Room", what: "Forward the job" },
  forwarded:           { who: "ControlTech",  what: "Accept the job, then fix it remotely or send it to assessment" },
  remote_fix:          { who: "ControlTech",  what: "Fix it remotely, then test and complete" },
  awaiting_assessment: { who: "Control Room", what: "Assess whether it can reach the workshop" },
  booked:              { who: "Workshop",     what: "Check the unit in when it arrives" },
  towing:              { who: "Workshop",     what: "Check the unit in when the tow arrives" },
  field_inspection:    { who: "Technician",   what: "Inspect on site and classify the damage" },
  in_workshop:         { who: "Technician",   what: "Inspect and classify the damage" },
  spare_outsourced:    { who: "ControlTech",  what: "Source the missing parts" },
  fixing:              { who: "Technician",   what: "Repair, test and complete" },
  completed:           { who: "Control Room", what: "Verify the repair matches the work done" },
  fixed:               { who: null,           what: "Fixed and available" },
  failed:              { who: null,           what: "Signed off unsuccessful" },
  void:                { who: null,           what: "Void" },
};

export const PATH_LABEL = { remote: "Remote", physical: "Physical" };
export const INTERVENTION_LABEL = { workshop: "Drive to the workshop", tow: "Tow", field_inspection: "Inspect on site" };
export const DAMAGE_LABEL = { genuine: "Genuine", suspected_malicious: "Suspected malicious" };
export const INVESTIGATION_LABEL = {
  open: "Open", investigating: "Investigating", closed_confirmed: "Closed: confirmed", closed_unfounded: "Closed: unfounded",
};
export const INVESTIGATION_PILL = { open: "inc", investigating: "warn", closed_confirmed: "inc", closed_unfounded: "none" };
export const WORK_KIND_LABEL = { diagnosis: "Diagnosis", repair: "Repair", test: "Test", note: "Note", verification: "Verification" };
/**
 * The work log entries each stage opens, as the server's WORK_KINDS_AT holds
 * them: diagnosis at triage and in the workshop, repair and test together
 * while fixing (the technician's), verification once completed (the Control
 * Room's). A stage not named opens none.
 */
const TECH_DIAGNOSIS = ["diagnosis", "note"], TECH_REPAIR = ["repair", "test", "note"];
export const WORK_KINDS_AT = {
  forwarded: TECH_DIAGNOSIS, in_workshop: TECH_DIAGNOSIS, field_inspection: TECH_DIAGNOSIS,
  remote_fix: TECH_REPAIR, fixing: TECH_REPAIR, spare_outsourced: ["repair", "note"],
  completed: ["verification"],
};
/**
 * The Workshop is view-only in every org (operator, 2026-11-21): a `can` that
 * keeps the person's read verbs and refuses every other one, so no step,
 * form, claim, log entry or save is drawn. Takes a verb or a list (any of).
 * `live` names the verbs that stay live all the same, for whoever holds them.
 */
export const viewOnly = (can, live = []) => (perm) =>
  [].concat(perm).some((p) => typeof p === "string" && (p.endsWith(":read") || live.includes(p)) && can(p));

/**
 * Live in the Workshop panel on every tab: recording the assessment, and with
 * it picking the technician who does the job (2026-12-21: "a technician can
 * also pick a technician and assign the job"). The server checks it again.
 */
export const WORKSHOP_LIVE_VERBS = ["repair:assess"];

/**
 * Completed by FactorySuite: its move INTO completed, and nobody here
 * completed it. The same rule as fleet-server repairs/factorysuite-done.
 * Entries logged while the job already stood completed are notes, not moves
 * ("Offgrid acknowledged the accepted job" refused MUFINDI - FT 13's
 * technician, 2026-12-24), so the trailing run of completed (and stageless)
 * entries is judged on its first.
 */
export function doneInFactorySuite(job) {
  if (!job || job.stage !== "completed" || job.completedById) return false;
  const trail = Array.isArray(job.stageHistory) ? job.stageHistory : [];
  let moveIn = null;
  for (let i = trail.length - 1; i >= 0; i--) {
    const stage = trail[i]?.stage;
    if (stage === "completed") moveIn = trail[i];
    else if (stage) break;
  }
  return moveIn?.byName === "FactorySuite";
}

/**
 * The technician who accepted a job FactorySuite marked done verifies it
 * (operator, 2026-12-23), though the technician role has no repair:verify.
 */
export function assigneeMayVerify(job, userId) {
  return !!userId && job?.assignedToId === userId && job?.assignmentStatus === "accepted" && doneInFactorySuite(job);
}

/** The kinds this person may log on this job now: the job's own technician, or the Control Room at verification. */
export function workKindsFor(job, can, userId) {
  if (!job || job.resolvedAt) return [];
  const kinds = WORK_KINDS_AT[job.stage] ?? [];
  if (job.stage === "completed") return can("repair:verify") || assigneeMayVerify(job, userId) ? kinds : [];
  const technician = (job.workshopTechnicianId && job.workshopTechnicianId === userId)
    || (job.assignedToId === userId && job.assignmentStatus === "accepted");
  return technician && can("repair:resolve") ? kinds : [];
}

/** Logged while the job stands at its stage, so counted against that stage's one-of-each. */
export const loggedThisStage = (job, e) => !job.stageChangedAt || new Date(e.at) >= new Date(job.stageChangedAt);
export const SERVICE_STATE_LABEL = {
  awaiting_repair: "Repair flagged", in_workshop: "In workshop", awaiting_verification: "Awaiting verification",
};

// ── Reads ──────────────────────────────────────────────────────────────────

export const listWorkflowJobs = (orgId, { status = "open", queue } = {}) => {
  const qs = new URLSearchParams({ status, limit: "200" });
  if (queue) qs.set("queue", queue);
  return get(`${base(orgId)}/items?${qs}`).then((d) => d ?? []);
};
/**
 * Every job raised since `sinceMs`, newest first, read 200 at a time down the
 * id cursor (ids rise with time) until a page reaches past it. For the stats
 * strip's daily counts, which a single 200-row page undercounts.
 */
export async function listWorkflowJobsSince(orgId, sinceMs, maxPages = 6) {
  const out = [];
  let cursor = null;
  for (let i = 0; i < maxPages; i++) {
    const qs = new URLSearchParams({ status: "all", limit: "200" });
    if (cursor) qs.set("cursor", cursor);
    const page = (await get(`${base(orgId)}/items?${qs}`)) ?? [];
    out.push(...page);
    if (page.length < 200 || new Date(page[page.length - 1].createdAt).getTime() < sinceMs) break;
    cursor = page[page.length - 1].id;
  }
  return out;
}
export const fetchQueue          = (orgId) => get(`${base(orgId)}/queue`).then((d) => d ?? []);
/** The caller's own jobs, open and closed: assigned to them, or theirs in the workshop. */
export const fetchMyJobs         = (orgId) => get(`${base(orgId)}/mine`).then((d) => d ?? []);
export const fetchTicket         = (orgId, itemId) => get(`${base(orgId)}/items/${itemId}/ticket`);
export const fetchFlaggableUnits = (orgId) => get(`${base(orgId)}/flaggable-units`).then((d) => d ?? []);
export const fetchServiceStates  = (orgId) => get(`${base(orgId)}/service-states`).then((d) => d ?? []);
export const fetchWorkshops      = (orgId) => get(`${base(orgId)}/workshops`).then((d) => d ?? []);
export const fetchAvailability   = (orgId, workshopId, days = 14) => get(`${base(orgId)}/workshops/${workshopId}/availability?days=${days}`);
export const fetchWorkshopDay    = (orgId, workshopId, date) => get(`${base(orgId)}/workshops/${workshopId}/day?date=${date}`);
export const fetchInvestigations = (orgId, status = "open") => get(`${base(orgId)}/security-investigations?status=${status}`).then((d) => d ?? []);
export const fetchSecurityHolders = (orgId) => get(`${base(orgId)}/security-investigations/holders`).then((d) => d ?? []);
export const fetchAssignees      = (orgId) => get(`${base(orgId)}/assignees`).then((d) => d ?? []);
/** Who a job can be given to: FactorySuite's sensor technicians (lib/technicianPick; the accounts list is not shown). */
export const fetchTechnicians    = (orgId) => get(`${base(orgId)}/technicians`)
  .then((d) => ({ factorySuite: d?.factorySuite ?? [], factorySuiteOk: d?.factorySuiteOk !== false, accounts: d?.accounts ?? [] }));

// ── FactorySuite Auto Workshop (KASULU) ───────────────────────────────────
// The workshop's job cards feed the jobs above (server
// factorysuite-workshop.sync); these read the cards and the stores themselves.

/** Open job cards and a summary of the last `days`. */
export const fetchFactoryBoard   = (orgId, days = 7) => get(`${base(orgId)}/factorysuite/board?days=${days}`);
/** The stores part picker: search by part number or description; `low` = below minimum only. */
export const fetchStoresParts    = (orgId, { q = "", low = false, limit = 50 } = {}) => {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (q.trim()) qs.set("q", q.trim());
  if (low) qs.set("low", "1");
  return get(`${base(orgId)}/factorysuite/parts?${qs}`).then((d) => d ?? []);
};
/**
 * The job cards in the workshop at any time over `from`..`to` (fleet days, inclusive): the monthly
 * report's Repairs block. `{ from, to, cards }`.
 */
export const fetchJobCardsBetween = (orgId, from, to) => get(`${base(orgId)}/factorysuite/job-cards?${new URLSearchParams({ from, to })}`);
export const fetchVehicleJobCards = (orgId, vehicleId) => get(`${base(orgId)}/factorysuite/vehicles/${vehicleId}/job-cards`).then((d) => d ?? []);

export const CARD_STATUS = {
  IN_PROGRESS: ["In progress", "warn"], AWAITING_PARTS: ["Awaiting parts", "inc"],
  RELEASED: ["Released", "con"], CANCELLED: ["Cancelled", "none"],
  OPEN: ["Open", "warn"], COMPLETED: ["Work done", "con"],
};
export const CARD_SOURCE = {
  WORKSHOP_RAISED: "Raised in the workshop", DEPARTMENT_REPORT: "Department report",
  SUPERVISOR_REPORT: "Supervisor report", SCHEDULED_SERVICE: "Scheduled service",
};
/** "MUFINDI PAPER MILLS-JC-2026-0247" → "JC-2026-0247". */
export const shortCard = (n) => String(n ?? "").replace(/^.*-JC-/, "JC-");

// ── Writes ─────────────────────────────────────────────────────────────────

const item = (orgId, id, what) => `${base(orgId)}/items/${id}/${what}`;

/** One job per unit per category; `faultCategories` may span both groups. */
export const flagUnits = (orgId, { vehicleIds, faultCategories, suspectedFault, queue, forward = true }) =>
  post(`${base(orgId)}/flags`, clean({ vehicleIds, faultCategories, suspectedFault, queue, forward }));
export const forwardJob     = (orgId, id, queue) => post(item(orgId, id, "forward"), clean({ queue }));
export const claimJob       = (orgId, id) => post(item(orgId, id, "claim"));
/** A technician turns a ControlTech job down: back to the Control Room, with the reason (operator, 2026-11-21). */
export const rejectJob      = (orgId, id, reason) => post(item(orgId, id, "reject"), { reason: reason.trim() });
export const decidePath     = (orgId, id, path, note) => post(item(orgId, id, "path"), clean({ path, note }));
export const assessJob      = (orgId, id, a) => post(item(orgId, id, "assessment"), clean({
  roadworthy: a.roadworthy, intervention: a.intervention, reason: a.reason,
  detail: Object.keys(clean(a.detail ?? {})).length ? clean(a.detail) : undefined,
  technician: a.technician ?? undefined,
}));
export const bookJob        = (orgId, id, workshopId, date) => post(item(orgId, id, "booking"), { workshopId, date });
export const cancelBooking  = (orgId, id, reason) => post(item(orgId, id, "booking/cancel"), { reason: reason.trim() });
export const arriveJob      = (orgId, id) => post(item(orgId, id, "arrive"));
export const assignWorkshop = (orgId, id, { factorySuiteId, technicianId, name }) => post(item(orgId, id, "workshop-assign"), clean({ factorySuiteId, technicianId, name }));
export const classifyDamage = (orgId, id, d) => post(item(orgId, id, "damage"), clean(d));
export const voidWarranty   = (orgId, id, note, components) => post(item(orgId, id, "warranty-void"), { note: note.trim(), components });
export const clearWarranty  = (orgId, id, note) => post(item(orgId, id, "warranty-void/clear"), { note: note.trim() });
export const addWork        = (orgId, id, w) => post(item(orgId, id, "work"), clean(w));
/** Edit or delete a logged entry: only its author, the job staying where it stands. */
export const editWork       = (orgId, id, entryId, w) => post(item(orgId, id, `work/${entryId}`), clean(w));
export const deleteWork     = (orgId, id, entryId) => post(item(orgId, id, `work/${entryId}/delete`));
export const completeJob    = (orgId, id, c) => post(item(orgId, id, "complete"), clean(c));
export const verifyJob      = (orgId, id, decision, note) => post(item(orgId, id, "verify"), clean({ decision, note }));
export const voidJob        = (orgId, id, reason) => post(item(orgId, id, "void"), { reason: reason.trim() });
/** Back or forward to a phase by hand (flag, triage, assess, workshop, repair, verify). */
export const movePhase      = (orgId, id, phase, note) => post(item(orgId, id, "phase"), clean({ phase, note }));
export const requestPart    = (orgId, id, p) => post(item(orgId, id, "parts"), clean({
  name: p.name, quantity: Number(p.quantity) || 1, source: p.source, itemCode: p.itemCode, store: p.store, note: p.note,
}));
export const sourcePart     = (orgId, id, partId, s) => post(`${item(orgId, id, "parts")}/${partId}/source`, clean(s));
export const issuePart      = (orgId, id, partId, s) => post(`${item(orgId, id, "parts")}/${partId}/issue`, clean(s));
export const fitPart        = (orgId, id, partId) => post(`${item(orgId, id, "parts")}/${partId}`, { status: "fitted" });
/** An ordered part has arrived; the fix is planned for today, the workshop's (Nairobi) day. */
export const receivePart    = (orgId, id, partId) => post(`${item(orgId, id, "parts")}/${partId}`, { status: "received", fixDate: nairobiDay() });
const nairobiDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const updateInvestigation = (orgId, invId, u) => post(`${base(orgId)}/security-investigations/${invId}`, clean(u));
export const updateWorkshop = (orgId, workshopId, w) => post(`${base(orgId)}/workshops/${workshopId}`, clean(w));

/** YYYY-MM-DD, the way the booking strip and the server name a day. */
export const isoDay = (d) => new Date(d).toISOString().slice(0, 10);

// ── Opening a job in Workshop from another screen ─────────────────────────
// The screen may not be mounted yet: the id waits here for it to take on
// mount, and a mounted screen hears the event.

export const WORKSHOP_OPEN = "workshop:open";
let handoff = null;
export function openInWorkshop(itemId) {
  handoff = itemId;
  window.dispatchEvent(new CustomEvent(WORKSHOP_OPEN, { detail: itemId }));
}
export function takeWorkshopHandoff() {
  const id = handoff;
  handoff = null;
  return id;
}
