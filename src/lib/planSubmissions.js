// Words and helpers for the Plan submissions board (components/body/PlanSubmissions).
// The states come from fleet-server planner/plan-submissions.

import { isHiddenDepartment } from "./workPlanMap";

export const STATES = {
  approved:      { label: "Approved",                  short: "Approved" },
  sent:          { label: "Sent",                      short: "Sent" },
  approved_late: { label: "Approved (sent late)",      short: "Approved, late" },
  sent_late:     { label: "Sent late",                 short: "Sent late" },
  draft:         { label: "Draft, not sent",           short: "Draft" },
  sent_back:     { label: "Sent back, not sent again", short: "Sent back" },
  none:          { label: "Not started",               short: "Not started" },
};
export const LEGEND = ["approved", "sent", "approved_late", "sent_late", "draft", "sent_back", "none"];
export const SENT_STATES = ["approved", "approved_late", "sent", "sent_late"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "2026-11-21" as a UTC date, so the weekday never shifts with the browser's zone. */
const utc = (day) => new Date(`${day}T00:00:00Z`);
export const weekday = (day) => WEEKDAYS[utc(day).getUTCDay()];
export const isWeekend = (day) => [0, 6].includes(utc(day).getUTCDay());
export const dayOfMonth = (day) => Number(day.slice(8, 10));
export const longDay = (day) => `${WEEKDAYS_LONG[utc(day).getUTCDay()]} ${dayOfMonth(day)} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
export const addDays = (day, n) => new Date(utc(day).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** "Sa 21 Nov": a row's day in the units table when it spans several. */
export const shortDay = (day) => `${weekday(day)} ${dayOfMonth(day)} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** The most days the units table reads at once: one request a day. */
export const MAX_RANGE_DAYS = 31;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Every day from `from` to `to`, both included, in order; the two swap if
 * given backwards, and the list stops at MAX_RANGE_DAYS. Empty when either is
 * not a YYYY-MM-DD day.
 */
export function daysBetween(from, to, max = MAX_RANGE_DAYS) {
  if (!DAY_RE.test(from ?? "") || !DAY_RE.test(to ?? "")) return [];
  const [a, b] = from <= to ? [from, to] : [to, from];
  const out = [];
  for (let d = a; d <= b && out.length < max; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * FactorySuite's own wall clock (EAT, no offset) as "19 Nov 15:44", or "15:44"
 * when it is on `sameDay`. Read as text: a Date would move it to the browser's zone.
 */
export function wallClock(at, sameDay) {
  if (!at || at.length < 16) return null;
  const time = at.slice(11, 16);
  const day = at.slice(0, 10);
  return day === sameDay ? time : `${dayOfMonth(day)} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${time}`;
}

/** One line under a department's name: what happened and when. */
export function cellDetail(cell) {
  if (!cell) return STATES.none.label;
  const when = wallClock(cell.submittedAt, addDays(cell.day, -1));
  switch (cell.state) {
    case "approved": case "sent": case "approved_late": case "sent_late":
      return when ? `${STATES[cell.state].short}, sent ${when}` : STATES[cell.state].short;
    case "sent_back":
      return when ? `Sent back (sent ${when})` : "Sent back";
    case "draft":
      return cell.plans.length > 1 ? `${cell.plans.length} drafts, not sent` : "Draft, not sent";
    default:
      return "Not started";
  }
}

// MISSED: FactorySuite's word for a plan nobody decided before its day; the board counts it as sent (3 Dec 2026)
const STATUS_WORDS = { APPROVED: "approved", SUBMITTED: "waiting for approval", MISSED: "not decided before its day", DRAFT: "draft", REJECTED: "rejected", WITHDRAWN: "withdrawn" };

/** The hover text for a square: the state, then each plan behind it. */
export function cellTitle(cell, department) {
  const head = `${department}, ${longDay(cell.day)}: ${STATES[cell.state].label}`;
  const lines = cell.plans.map((p) => {
    const parts = [p.planCode, STATUS_WORDS[p.status] ?? String(p.status).toLowerCase()];
    const sent = wallClock(p.submittedAt, addDays(cell.day, -1));
    if (sent) parts.push(`sent ${sent}${p.submittedBy ? ` by ${p.submittedBy}` : ""}`);
    const reviewed = wallClock(p.reviewedAt, addDays(cell.day, -1));
    if (reviewed && p.status === "APPROVED") parts.push(`approved ${reviewed}${p.reviewedBy ? ` by ${p.reviewedBy}` : ""}`);
    if (p.note) parts.push(`"${p.note}"`);
    return parts.join(", ");
  });
  return [head, ...lines].join("\n");
}

/**
 * The board less the departments the work plan screens hide (Control room):
 * their rows, their cells, and their part of each day's sent count. Same
 * object back when nothing is hidden.
 */
export function withoutHiddenBoard(board) {
  if (!board?.departments?.some(isHiddenDepartment)) return board;
  const sent = { ...board.sent };
  for (const c of board.cells ?? []) {
    if (isHiddenDepartment(c.department) && SENT_STATES.includes(c.state) && sent[c.day] > 0) sent[c.day] -= 1;
  }
  return {
    ...board,
    departments: board.departments.filter((d) => !isHiddenDepartment(d)),
    cells: (board.cells ?? []).filter((c) => !isHiddenDepartment(c.department)),
    onTime: Object.fromEntries(Object.entries(board.onTime ?? {}).filter(([d]) => !isHiddenDepartment(d))),
    sent,
  };
}

/** The board's cells as department → day → cell. */
export function cellIndex(board) {
  const out = new Map();
  for (const c of board?.cells ?? []) {
    if (!out.has(c.department)) out.set(c.department, new Map());
    out.get(c.department).set(c.day, c);
  }
  return out;
}

// ── The day's plans, unit by unit (operator 2026-11-20: the stat cards and a
// table of every unit, approved, drafted, cancelled or rejected). Read from
// the map's work plans feed (planner/work-plans), which keeps every status.

/** A plan's FactorySuite status in the board's words, and its tone. */
export const PLAN_STATUS = {
  APPROVED:  { label: "Approved",             tone: "approved" },
  SUBMITTED: { label: "Waiting for approval", tone: "sent_late" },
  DRAFT:     { label: "Draft",                tone: "draft" },
  REJECTED:  { label: "Rejected",             tone: "sent_back" },
  WITHDRAWN: { label: "Withdrawn",            tone: "sent_back" },
  CANCELLED: { label: "Cancelled",            tone: "none" },
};
export const planStatus = (status) => PLAN_STATUS[String(status ?? "").toUpperCase()] ?? { label: String(status ?? "Unknown").toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()), tone: "none" };

/** The four figures over the board, for one day's plans. */
export function planStats(plans = []) {
  const is = (...s) => plans.filter((p) => s.includes(String(p.status).toUpperCase()));
  const approved = is("APPROVED");
  const machines = new Set(approved.flatMap((p) => (p.lines ?? []).map((l) => l.machine).filter(Boolean)));
  const lines = approved.flatMap((p) => p.lines ?? []);
  return {
    approved: approved.length,
    waiting: is("SUBMITTED").length,
    changes: is("REJECTED", "WITHDRAWN").length,
    drafts: is("DRAFT").length,
    cancelled: is("CANCELLED").length,
    machines: machines.size,
    lines: lines.length,
    hours: lines.reduce((h, l) => h + (Number(l.plannedHours) || 0), 0),
    departments: new Set(plans.map((p) => p.department).filter(Boolean)).size,
    plans: plans.length,
  };
}

/** The board's 14 days as the strip's chart series: departments sent, and sent on time. */
export function dailySent(board) {
  const idx = cellIndex(board);
  return (board?.days ?? []).map((day) => {
    let onTime = 0;
    for (const dept of board?.departments ?? []) {
      const st = idx.get(dept)?.get(day)?.state;
      if (st === "approved" || st === "sent") onTime += 1;
    }
    return { day, sent: board?.sent?.[day] ?? 0, onTime };
  });
}

/**
 * One row a plan line: the unit, its department and plan, the plan's status,
 * the shift and what it is to do. `shift` and `name` are passed in so this
 * stays free of the map's helpers.
 */
export function unitRows(plans = [], { shift = () => "", name = (s) => s } = {}) {
  const rows = [];
  for (const p of plans) {
    for (const l of p.lines ?? []) {
      rows.push({
        key: `${p.id}:${l.id}`,
        machine: l.machine ?? "-",
        machineName: l.machineName ?? null,
        plate: l.plate ?? null,
        department: p.department ?? "-",
        planCode: p.planCode ?? null,
        status: String(p.status ?? "").toUpperCase(),
        shift: shift(l),
        shiftNo: l.shiftNo ?? null,
        activity: l.activity ?? null,
        workLocation: l.workLocation ?? null,
        operators: [l.operator, l.secondOperator, l.thirdOperator].filter(Boolean).map(name),
        // The whole line and its plan, for the side panel (PlanLinePanel).
        line: l,
        plan: p,
      });
    }
  }
  const ORDER = ["APPROVED", "SUBMITTED", "DRAFT", "REJECTED", "WITHDRAWN", "CANCELLED"];
  const rank = (s) => (ORDER.includes(s) ? ORDER.indexOf(s) : ORDER.length);
  return rows.sort((a, b) => a.department.localeCompare(b.department) || rank(a.status) - rank(b.status)
    || a.machine.localeCompare(b.machine, undefined, { numeric: true }) || (a.shiftNo ?? 0) - (b.shiftNo ?? 0));
}

/** Rows that match the picked departments and statuses (empty = all) and the search words. */
export function filterUnitRows(rows, { departments = [], statuses = [], q = "" } = {}) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => (!departments.length || departments.includes(r.department))
    && (!statuses.length || statuses.includes(r.status))
    && words.every((w) => [r.machine, r.machineName, r.plate, r.planCode, r.activity, r.workLocation, ...r.operators]
      .some((v) => v && String(v).toLowerCase().includes(w))));
}

/**
 * The map's own record of a plan line's unit, or null. A line names its unit by
 * the register id (a cuid, `line.vehicleId`); the live map keys units by plate
 * (`id`) and carries the cuid as `vehicleId` (lib/vehicleMap). Selecting the
 * cuid instead opened the unit card on an id the map does not know, which the
 * card then printed as its title (operator, 9 Dec 2026).
 */
export function mapUnitOf(line, vehicles = []) {
  const id = line?.vehicleId;
  return id ? vehicles.find((v) => v.vehicleId === id) ?? null : null;
}
