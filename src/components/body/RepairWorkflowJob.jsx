/**
 * One repair job on the Vehicle Support and Repair Workflow, in the detail
 * sidebar of the Workshop screen.
 *
 * Read top to bottom it answers three questions, in the order people ask them:
 *
 *   1. Where is it?        the six-phase ladder (Flagged ... Verification)
 *   2. What happens next?  ONE block naming who acts and what, holding the
 *                          action itself when this person may take it. Every
 *                          other step's controls are absent, not disabled:
 *                          a panel of greyed buttons reads as a broken panel.
 *   3. What has happened?  the ticket: assessment, booking, damage and
 *                          warranty, parts, work log, trail. The record the
 *                          workflow's step 7 asks the ticket to keep.
 *
 * The server decides every rule (repairs.workflow); this only draws the step
 * a person can take and says the server's refusal in a toast when it comes.
 *
 * A step is chosen, then saved. Its button only stages the choice; Back puts
 * the form back as it was, and Save at the foot of the panel sends it. A wrong
 * click moved a job for good before (operator, 2026-10-27). The ticket's own
 * records (parts, work log, warranty, technician, void) still save at once.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { REPAIRS_CHANGED, STAGE_LABEL, PART_STATUS, workDone, stageLabelOf, stagePillOf } from "../../api/repairs";
import {
  fetchTicket, fetchAvailability, fetchWorkshops, fetchTechnicians, forwardJob, claimJob, rejectJob, decidePath, assessJob,
  bookJob, cancelBooking, arriveJob, assignWorkshop, voidWarranty, clearWarranty, addWork,
  voidJob, movePhase, requestPart, sourcePart, issuePart, fitPart, receivePart,
  PHASES, PHASE_OF_STAGE, NEXT_STEP, PATH_LABEL, INTERVENTION_LABEL, DAMAGE_LABEL,
  INVESTIGATION_LABEL, INVESTIGATION_PILL, WORK_KIND_LABEL, WORK_KINDS_AT, workKindsFor, loggedThisStage, editWork, deleteWork, componentLabel, routeOf,
  fetchStoresParts, CARD_STATUS, CARD_SOURCE, shortCard, faultsLabel } from "../../api/repairWorkflow";
import { NAMED, pickBody, registerNote, technicianGroups } from "../../lib/technicianPick";
import "./RepairWorkflow.css";

const WHEN = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Nairobi", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
});
const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
const NAIROBI_DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", hour: "2-digit", minute: "2-digit", hour12: false });
export const at = (iso) => (iso ? WHEN.format(new Date(iso)) : "-");
const dayLabel = (iso) => (iso ? DAY.format(new Date(`${String(iso).slice(0, 10)}T00:00:00Z`)) : "-");

export function jobLabel(job) {
  return faultsLabel(job) ?? "Fault";
}

/**
 * The six phases as a hairline ladder: done, current, to come. With `onPick`,
 * every other phase is a button that moves the job there, back or forward
 * (operator, 2026-10-27); `picked` marks the one chosen and not yet saved.
 * `canPick` leaves out phases the job cannot enter (Triage for a mechanical fault).
 */
export function PhaseLadder({ stage, compact = false, onPick = null, picked = null, canPick = () => true }) {
  const phase = PHASE_OF_STAGE[stage] ?? "flag";
  const reached = PHASES.findIndex(([k]) => k === phase);
  const closed = stage === "fixed" || stage === "void" || stage === "failed";
  return (
    <ol className={"wf-ladder" + (compact ? " wf-ladder--compact" : "") + (onPick ? " wf-ladder--pick" : "")}
        aria-label={`Phase: ${PHASES[reached]?.[1] ?? ""}`}>
      {PHASES.map(([k, label], i) => {
        const state = i < reached || (closed && i === reached) ? "done" : i === reached ? "now" : "todo";
        const pickable = onPick && !closed && i !== reached && canPick(k);
        const cls = `wf-ladder__step wf-ladder__step--${state}` + (picked === k ? " wf-ladder__step--picked" : "");
        const body = (
          <>
            <span className="wf-ladder__tick" aria-hidden="true" />
            {!compact && <span className="wf-ladder__label">{label}</span>}
          </>
        );
        return (
          <li key={k} className={cls} aria-current={state === "now" ? "step" : undefined}>
            {pickable ? (
              <button type="button" className="wf-ladder__btn" onClick={() => onPick(k, label)}
                      aria-pressed={picked === k} title={`${i < reached ? "Back" : "Forward"} to ${label}`}>
                {body}
              </button>
            ) : body}
          </li>
        );
      })}
    </ol>
  );
}

/** The open FactorySuite card behind a job, the latest one, or null. */
function liveCard(job) {
  const open = (job.fsJobCards ?? []).filter((c) => c.status !== "RELEASED" && c.status !== "CANCELLED");
  return open.at(-1) ?? null;
}
function Fact({ label, children }) {
  if (children == null || children === "" || children === "-") return null;
  return <div className="wf-fact"><dt>{label}</dt><dd>{children}</dd></div>;
}

/** "3,823.4 → 3,830.1", or one side alone. */
const num = (n) => (n == null ? null : Number(n).toLocaleString("en-GB", { maximumFractionDigits: 1 }));
const inOut = (a, b, unit = "") => (a == null && b == null ? null : `${num(a) ?? "?"} → ${b == null ? "not out yet" : `${num(b)}${unit}`}`);

/**
 * The FactorySuite job card(s) the job is worked under (KASULU). The workshop
 * keeps the card there; this job follows it: checked in, repair started,
 * waiting on parts, released. Meter and fuel are the workshop's readings in
 * and out; a fuel discrepancy is FactorySuite's own flag.
 */
export function FactoryCards({ cards }) {
  if (!cards?.length) return null;
  return (
    <Section title="FactorySuite job card" aside={cards.length > 1 ? `${cards.length}` : null}>
      {cards.map((c) => {
        const [label, pill] = CARD_STATUS[c.status] ?? [c.status, "none"];
        return (
          <div key={c.id} className="wf-fscard">
            <div className="wf-fscard__head">
              <span className="wf-mono" title={c.cardNumber}>{shortCard(c.cardNumber)}</span>
              <span className={`sp4-pill sp4-pill--${pill}`}>{label}</span>
              {/* The board's colours: Urgent red, Normal grey; the repair kind only when it is Major. */}
              {c.priority && <span className={`sp4-pill sp4-pill--${c.priority === "Urgent" ? "inc" : "none"}`}>{c.priority.charAt(0) + c.priority.slice(1).toLowerCase()}</span>}
              {c.category === "MAJOR" && <span className="sp4-pill sp4-pill--inc">Major</span>}
            </div>
            <dl className="wf-facts wf-facts--tight">
              <Fact label="Raised by">{CARD_SOURCE[c.source] ?? c.source}</Fact>
              <Fact label="Reported">{c.reportedFault}</Fact>
              <Fact label="Diagnosis">{c.diagnosis}</Fact>
              <Fact label="Service">{c.isService ? (c.serviceType ? `Service ${c.serviceType}` : "Yes") : null}</Fact>
              <Fact label="Checked in">{c.checkedInAt && at(c.checkedInAt)}</Fact>
              <Fact label="Repair started">{c.repairStartedAt && at(c.repairStartedAt)}</Fact>
              <Fact label="Parts asked">{c.partsRequestedAt && at(c.partsRequestedAt)}</Fact>
              <Fact label="Parts in">{c.partsReceivedAt && at(c.partsReceivedAt)}</Fact>
              <Fact label="Released">{c.releasedAt && at(c.releasedAt)}</Fact>
              <Fact label="Meter">{inOut(c.meterIn, c.meterOut)}</Fact>
              <Fact label="Fuel">{inOut(c.fuelIn, c.fuelOut, " L")}{c.fuelSourceIn ? <span className="wf-muted"> · {c.fuelSourceIn.toLowerCase()}</span> : null}</Fact>
              <Fact label="Costs">{c.labourCost != null || c.partsCost != null ? `Labour ${num(c.labourCost) ?? "-"} · parts ${num(c.partsCost) ?? "-"}` : null}</Fact>
            </dl>
            {c.fuelDiscrepancy && (
              <p className="wf-fscard__flag"><i className="ti ti-gas-station" aria-hidden="true" /> FactorySuite flags a fuel discrepancy between check-in and release.</p>
            )}
          </div>
        );
      })}
    </Section>
  );
}

/**
 * Pick a part from the stores (FactorySuite's catalogue, with stock), or type
 * one that is not listed. Picking fills the name and the item code; the stock
 * is FactorySuite's last count, read hourly.
 */
function StoresPartPicker({ orgId, value, onPick }) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      fetchStoresParts(orgId, { q, limit: 12 })
        .then((r) => { if (live) { setRows(r); setErr(null); } })
        .catch((e) => { if (live) setErr(e?.message || "Could not read the stores"); });
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [orgId, q]);
  return (
    <div className="wf-stores">
      <label className="sp4-field wf-field">
        <span className="sp4-label">Find in stores</span>
        <input className="sp4-input" value={q} maxLength={100} placeholder="Part number or description"
               onChange={(e) => setQ(e.target.value)} />
      </label>
      {err && <p className="wf-muted">{err}</p>}
      {rows && rows.length === 0 && !err && <p className="wf-muted">{q ? "Nothing in the stores matches. Type the part below." : "The stores catalogue is empty."}</p>}
      {rows && rows.length > 0 && (
        <ul className="wf-stores__list" role="listbox" aria-label="Stores parts">
          {rows.map((r) => {
            const on = value === r.partNumber;
            return (
              <li key={r.id}>
                <button type="button" role="option" aria-selected={on}
                        className={"wf-stores__opt" + (on ? " wf-stores__opt--on" : "")}
                        onClick={() => onPick(r)}>
                  <span className="wf-stores__name">{r.description ?? r.partNumber}</span>
                  <span className="wf-stores__code">{r.partNumber}</span>
                  <span className={"wf-stores__qty" + (r.inStock ? "" : " wf-stores__qty--out")}>
                    {r.inStock ? `${num(r.quantityOnHand)} ${String(r.unit ?? "").toLowerCase()} in stock` : "Out of stock"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Section({ title, aside, children }) {
  return (
    <section className="wf-sec">
      <h3 className="wf-sec__h">{title}{aside && <span className="wf-sec__aside">{aside}</span>}</h3>
      {children}
    </section>
  );
}

/** A labelled text area; `required` says so beside the label. */
function Note({ label, value, onChange, rows = 2, placeholder, required = false, max = 1000 }) {
  return (
    <label className="sp4-field wf-field">
      <span className="sp4-label">{label}{required && <span className="wf-req"> required</span>}</span>
      <textarea className="sp4-textarea" rows={rows} maxLength={max} value={value} placeholder={placeholder}
                onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** A segmented choice: one of a few, every option visible. */
function Choice({ label, value, onChange, options }) {
  return (
    <div className="wf-field">
      <span className="sp4-label">{label}</span>
      <div className="wf-seg" role="radiogroup" aria-label={label}>
        {options.map(([id, text]) => (
          <button key={String(id)} type="button" role="radio" aria-checked={value === id}
                  className={"wf-seg__opt" + (value === id ? " wf-seg__opt--on" : "")} onClick={() => onChange(id)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One submit, with its own busy state, reporting through the panel's toast. */
function useAct(onToast, onDone) {
  const [busy, setBusy] = useState(null);
  const run = useCallback(async (key, fn, ok) => {
    if (busy) return false;
    setBusy(key);
    try {
      const out = await fn();
      if (ok) onToast?.({ tone: "ok", text: typeof ok === "function" ? ok(out) : ok });
      onDone?.();
      return true;
    } catch (e) {
      onToast?.({ tone: "crit", text: e?.message || "That did not go through. Try again." });
      return false;
    } finally {
      setBusy(null);
    }
  }, [busy, onToast, onDone]);
  return [busy, run];
}

/** What a staged step does, in the words the Save bar uses. */
const PENDING_LABEL = {
  fwd: "Forward the job", claim: "Accept this job", remote: "Fix remotely",
  physical: "Send for a physical inspection", assess: "Record the assessment", book: "Book a workshop day",
  cancel: "Cancel the booking", arrive: "Check the unit in and issue the ticket",
  damage: "Record the damage and start the repair", complete: "Complete the repair",
  reject: "Reject the repair", accept: "Verify: fixed and available",
};

// ── The next-step actions, one per stage ────────────────────────────────────

function PathStep({ orgId, job, act, busy, from }) {
  const [note, setNote] = useState("");
  return (
    <div className="wf-form">
      <Note label={from === "remote_fix" ? "Why a remote fix did not work" : "What you found"} value={note} onChange={setNote}
            placeholder={from === "remote_fix" ? "Reconfigured twice, still no fuel readings" : "Probe offline since Tuesday, no power on the feed"} />
      <div className="wf-actions">
        {from !== "remote_fix" && (
          <button type="button" className="sp4-ghost-btn" disabled={!!busy}
                  onClick={() => act("remote", () => decidePath(orgId, job.id, "remote", note), "Fixing remotely. Ticket issued.",
                    job.ticketNo ? undefined : "Fix remotely and issue the ticket")}>
            {busy === "remote" ? "Saving…" : "Fix remotely"}
          </button>
        )}
        <button type="button" className="sp4-submit-btn" disabled={!!busy}
                onClick={() => act("physical", () => decidePath(orgId, job.id, "physical", note),
                  job.ticketNo ? "Sent to the Control Room for a physical inspection." : "Sent for a physical inspection. Ticket issued.",
                  job.ticketNo ? undefined : "Send for a physical inspection and issue the ticket")}>
          {busy === "physical" ? "Saving…" : "Needs physical inspection: to assessment"}
        </button>
      </div>
    </div>
  );
}

function AssessStep({ orgId, job, act, busy }) {
  const [roadworthy, setRoadworthy] = useState(true);
  const [intervention, setIntervention] = useState("tow");
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
  const [tech, setTech] = useState({ value: "", name: "" });
  const technician = pickBody(tech.value, tech.name);
  const ok = (roadworthy || reason.trim().length > 0) && (tech.value !== NAMED || !!technician);
  const assigned = technician ? " Technician assigned." : "";
  const send = () => act("assess", () => assessJob(orgId, job.id, {
    roadworthy, intervention: roadworthy ? "workshop" : intervention, reason,
    detail: roadworthy ? undefined : intervention === "tow" ? { towProvider: detail } : { team: detail },
    technician,
  }), (roadworthy ? "Assessed roadworthy. Book a workshop day." : "Assessment recorded.") + assigned);
  return (
    <div className="wf-form">
      <Choice label="Can it safely reach the Auto Workshop?" value={roadworthy} onChange={setRoadworthy}
              options={[[true, "Yes, it can be driven"], [false, "No, it is immobile"]]} />
      {!roadworthy && (
        <>
          <Note label="Why it cannot be driven" required value={reason} onChange={setReason}
                placeholder="Brake lines cut, unit stood at Field 14" />
          <Choice label="Intervention" value={intervention} onChange={setIntervention}
                  options={[["tow", "Tow to the workshop"], ["field_inspection", "Inspect on site"]]} />
          <label className="sp4-field wf-field">
            <span className="sp4-label">{intervention === "tow" ? "Tow provider" : "Who goes"}</span>
            <input className="sp4-input" value={detail} maxLength={200} onChange={(e) => setDetail(e.target.value)} />
          </label>
        </>
      )}
      <TechnicianPicker orgId={orgId} value={tech.value} name={tech.name} onChange={setTech}
                        label="Technician who does the job" emptyLabel={job.workshopTechnicianName ? `Keep ${job.workshopTechnicianName}` : "Assign later"} />
      <div className="wf-actions">
        {!roadworthy && !reason.trim() && <span className="wf-hint">Say why the unit cannot reach the workshop</span>}
        {tech.value === NAMED && !technician && <span className="wf-hint">{"Type the technician's name"}</span>}
        <button type="button" className="sp4-submit-btn" disabled={!ok || !!busy} onClick={send}>
          {busy === "assess" ? "Saving…" : "Record assessment"}
        </button>
      </div>
    </div>
  );
}

/**
 * The booking strip: the next 14 days, each with its intake as n of 3. A
 * full day cannot be picked, so the 3-a-day rule is visible before anybody
 * runs into it, and the server's lock still decides a race for the last slot.
 */
function BookStep({ orgId, job, act, busy }) {
  const [workshops, setWorkshops] = useState(null);
  const [wid, setWid] = useState(null);
  const [avail, setAvail] = useState(null);
  const [pick, setPick] = useState(null);

  useEffect(() => {
    fetchWorkshops(orgId).then((w) => { setWorkshops(w); setWid((cur) => cur ?? w[0]?.id ?? null); }).catch(() => setWorkshops([]));
  }, [orgId]);
  const readAvail = useCallback(() => {
    if (wid) fetchAvailability(orgId, wid, 14).then(setAvail).catch(() => setAvail(null));
  }, [orgId, wid]);
  useEffect(readAvail, [readAvail]);

  if (!workshops) return <p className="wf-muted">Reading the workshop calendar…</p>;
  return (
    <div className="wf-form">
      {workshops.length > 1 && (
        <Choice label="Workshop" value={wid} onChange={(v) => { setWid(v); setPick(null); }}
                options={workshops.map((w) => [w.id, w.name])} />
      )}
      <div className="wf-field">
        <span className="sp4-label">
          {avail?.workshop?.name ?? "Workshop"} · {avail?.workshop?.dailyCapacity ?? 3} vehicles a day
        </span>
        <div className="wf-days" role="radiogroup" aria-label="Workshop day">
          {(avail?.days ?? []).map((d) => {
            const full = d.free === 0;
            return (
              <button key={d.date} type="button" role="radio" aria-checked={pick === d.date} disabled={full}
                      className={"wf-day" + (pick === d.date ? " wf-day--on" : "") + (full ? " wf-day--full" : "")}
                      aria-label={`${dayLabel(d.date)}: ${d.booked} of ${d.capacity} booked${full ? ", full" : ""}`}
                      onClick={() => setPick(d.date)}>
                <span className="wf-day__dow">{dayLabel(d.date).split(" ")[0]}</span>
                <span className="wf-day__n">{dayLabel(d.date).split(" ")[1]}</span>
                <span className="wf-day__meter" aria-hidden="true">
                  {Array.from({ length: d.capacity }, (_, i) => <i key={i} className={i < d.booked ? "is-taken" : ""} />)}
                </span>
                <span className="wf-day__cap">{full ? "Full" : `${d.booked}/${d.capacity}`}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="wf-actions">
        <button type="button" className="sp4-submit-btn" disabled={!pick || !!busy}
                onClick={() => act("book", () => bookJob(orgId, job.id, wid, pick), `Booked for ${dayLabel(pick)}.`, `Book ${dayLabel(pick)}`)}>
          {busy === "book" ? "Booking…" : pick ? `Book ${dayLabel(pick)}` : "Pick a day"}
        </button>
      </div>
    </div>
  );
}

function ReasonButton({ label, busyLabel, placeholder, onSend, busy, tone = "ghost" }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) {
    return <button type="button" className={tone === "danger" ? "sp4-danger-btn" : "sp4-ghost-btn"} onClick={() => setOpen(true)}>{label}</button>;
  }
  return (
    <div className="wf-form wf-form--inline">
      <Note label="Reason" required value={reason} onChange={setReason} placeholder={placeholder} />
      <div className="wf-actions">
        <button type="button" className="sp4-ghost-btn" onClick={() => setOpen(false)}>Keep it</button>
        <button type="button" className={tone === "danger" ? "sp4-danger-btn" : "sp4-submit-btn"} disabled={!reason.trim() || !!busy}
                onClick={async () => { if (await onSend(reason)) setOpen(false); }}>
          {busy ? busyLabel : label}
        </button>
      </div>
    </div>
  );
}

// ── The ticket record ───────────────────────────────────────────────────────

function Parts({ orgId, job, act, busy, canWork, canIssue, canSource, stores = false }) {
  const [adding, setAdding] = useState(false);
  const [p, setP] = useState({ name: "", quantity: 1, source: "inventory", itemCode: "", note: "" });
  const parts = job.spareParts ?? [];
  const add = async () => {
    if (await act("part", () => requestPart(orgId, job.id, p),
      p.source === "inventory" ? (canIssue ? "Issued from stores." : "Requested from stores.") : "Requested from ControlTech.")) {
      setAdding(false);
      setP({ name: "", quantity: 1, source: "inventory", itemCode: "", note: "" });
    }
  };
  return (
    <Section title="Spare parts" aside={parts.length ? `${parts.length}` : null}>
      {parts.length === 0 && !adding && <p className="wf-muted">No parts recorded on this ticket.</p>}
      {parts.length > 0 && (
        <ul className="wf-parts">
          {parts.map((part) => {
            const st = PART_STATUS[part.status] ?? { label: part.status, pill: "none" };
            return (
              <li key={part.id} className="wf-part">
                <div className="wf-part__main">
                  <span className="wf-part__name">{part.quantity > 1 ? `${part.quantity} × ` : ""}{part.name}</span>
                  <span className="wf-part__meta">
                    {part.source === "inventory" ? "From stores" : "Via ControlTech"}
                    {part.supplier ? ` · ${part.supplier}` : ""}{part.fsIssueId ? ` · issue ${part.fsIssueId}` : ""}
                    {part.orderRef ? ` · order ${part.orderRef}` : ""}
                  </span>
                </div>
                <span className={`sp4-pill sp4-pill--${st.pill}`}>{st.label}</span>
                <span className="wf-part__acts">
                  {part.status === "requested" && part.source === "inventory" && canIssue && (
                    <button type="button" className="sp4-ghost-btn" disabled={!!busy}
                            onClick={() => act(`issue-${part.id}`, () => issuePart(orgId, job.id, part.id, {}), "Issued from stores.")}>Issue</button>
                  )}
                  {part.status === "requested" && part.source === "controltech" && canSource && (
                    <button type="button" className="sp4-ghost-btn" disabled={!!busy}
                            onClick={() => act(`src-${part.id}`, () => sourcePart(orgId, job.id, part.id, { status: "ordered" }), "Marked ordered.")}>Mark ordered</button>
                  )}
                  {part.status === "ordered" && canWork && (
                    <button type="button" className="sp4-ghost-btn" disabled={!!busy}
                            onClick={() => act(`recv-${part.id}`, () => receivePart(orgId, job.id, part.id), "Received.")}>Received</button>
                  )}
                  {(part.status === "issued" || part.status === "received") && canWork && (
                    <button type="button" className="sp4-ghost-btn" disabled={!!busy}
                            onClick={() => act(`fit-${part.id}`, () => fitPart(orgId, job.id, part.id), "Fitted.")}>Fitted</button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {canWork && !job.resolvedAt && (adding ? (
        <div className="wf-form wf-form--inline">
          <Choice label="In stock?" value={p.source} onChange={(source) => setP({ ...p, source })}
                  options={[["inventory", "Yes, from stores"], ["controltech", "No, ControlTech sources it"]]} />
          <div className="wf-row">
            <label className="sp4-field wf-field wf-grow">
              <span className="sp4-label">Part</span>
              <input className="sp4-input" value={p.name} maxLength={200} onChange={(e) => setP({ ...p, name: e.target.value })} />
            </label>
            <label className="sp4-field wf-field wf-qty">
              <span className="sp4-label">Qty</span>
              <input className="sp4-input" type="number" min={1} max={1000} value={p.quantity} onChange={(e) => setP({ ...p, quantity: e.target.value })} />
            </label>
          </div>
          {p.source === "inventory" && stores && (
            <StoresPartPicker orgId={orgId} value={p.itemCode}
                              onPick={(r) => setP({ ...p, name: (r.description ?? r.partNumber).slice(0, 200), itemCode: r.partNumber.slice(0, 100) })} />
          )}
          {p.source === "inventory" && (
            <label className="sp4-field wf-field">
              <span className="sp4-label">Stores item code</span>
              <input className="sp4-input" value={p.itemCode} maxLength={100} onChange={(e) => setP({ ...p, itemCode: e.target.value })} />
            </label>
          )}
          <div className="wf-actions">
            <button type="button" className="sp4-ghost-btn" onClick={() => setAdding(false)}>Cancel</button>
            <button type="button" className="sp4-submit-btn" disabled={!p.name.trim() || !!busy} onClick={add}>
              {busy === "part" ? "Saving…" : p.source === "inventory" ? (canIssue ? "Issue from stores" : "Request from stores") : "Request from ControlTech"}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="sp4-ghost-btn wf-add" onClick={() => setAdding(true)}>
          <i className="ti ti-plus" aria-hidden="true" /> Add a part
        </button>
      ))}
    </Section>
  );
}

/**
 * The work log, and the way the work moves the job on: the entry that
 * finishes a stage runs that stage's step on the server. A diagnosis in the
 * workshop, with the damage class, starts the repair; a passed test
 * completes the job and sends it to verify; a verification closes it or
 * sends it back. Other entries are logged where they stand.
 */
/** Where the next step is taken: the work log, whose entries move the job on. */
function WorkHint({ children }) {
  return <p className="wf-muted wf-work-hint"><i className="ti ti-arrow-down" aria-hidden="true" /> {children}</p>;
}

/**
 * One logged entry. Its author may edit it, from this stage or an earlier
 * one, and the job stays where it stands; an entry of the stage the job
 * stands at may also be deleted, which opens its kind to be logged again.
 */
function WorkEntryRow({ orgId, job, e, act, busy, userId, locked = false }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState(e.text);
  const [mins, setMins] = useState(e.labourMinutes ?? "");
  const mine = !locked && !job.resolvedAt && !!e.byId && e.byId === userId;
  const deletable = mine && (WORK_KINDS_AT[job.stage] ?? []).includes(e.kind) && loggedThisStage(job, e);
  const key = `entry-${e.id}`;

  const label = WORK_KIND_LABEL[e.kind] ?? e.kind;
  const head = (
    <div className="wf-log__head">
      <span className="wf-log__kind">{label}</span>
      <span className="wf-log__meta">{[e.byName, at(e.at)].filter(Boolean).join(" · ")}</span>
    </div>
  );

  if (editing) {
    return (
      <li className={`wf-log__e wf-log__e--${entryTone(e)} wf-log__e--edit`}>
        {head}
        <div className="wf-form wf-log__form">
          <Note label="Entry" required value={text} onChange={setText} max={4000} />
          {e.labourMinutes != null && (
            <label className="sp4-field wf-field wf-qty">
              <span className="sp4-label">Minutes</span>
              <input className="sp4-input" type="number" min={0} value={mins} onChange={(ev) => setMins(ev.target.value)} />
            </label>
          )}
          <div className="wf-actions">
            <button type="button" className="sp4-ghost-btn" onClick={() => { setEditing(false); setText(e.text); setMins(e.labourMinutes ?? ""); }}>Cancel</button>
            <button type="button" className="sp4-submit-btn" disabled={!text.trim() || !!busy}
                    onClick={async () => {
                      if (await act(key, () => editWork(orgId, job.id, e.id, { text, labourMinutes: mins === "" ? undefined : Number(mins) }), "Entry saved.")) setEditing(false);
                    }}>
              {busy === key ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </li>
    );
  }
  return (
    <li className={`wf-log__e wf-log__e--${entryTone(e)}`}>
      {head}
      <p className="wf-log__text">{e.text}</p>
      {e.labourMinutes ? <span className="wf-log__mins">{e.labourMinutes} min</span> : null}
      {mine && !confirming && (
        <span className="wf-log__acts">
          <button type="button" className="wf-log__act" aria-label={`Edit the ${label} entry`} title="Edit"
                  disabled={!!busy} onClick={() => setEditing(true)}>
            <i className="ti ti-pencil" aria-hidden="true" />
          </button>
          {deletable && (
            <button type="button" className="wf-log__act" aria-label={`Delete the ${label} entry`} title="Delete"
                    disabled={!!busy} onClick={() => setConfirming(true)}>
              <i className="ti ti-trash" aria-hidden="true" />
            </button>
          )}
        </span>
      )}
      {confirming && (
        <div className="wf-log__ask">
          <span>Delete this entry? The {label.toLowerCase()} opens to be logged again.</span>
          <button type="button" className="sp4-ghost-btn wf-log__btn" onClick={() => setConfirming(false)}>Keep</button>
          <button type="button" className="sp4-submit-btn wf-log__btn wf-log__btn--crit" disabled={!!busy}
                  onClick={() => act(key, () => deleteWork(orgId, job.id, e.id), "Entry deleted. You can log it again.")}>
            {busy === key ? "Deleting…" : "Delete"}
          </button>
        </div>
      )}
    </li>
  );
}

/** The colour an entry reads in: its kind, or the outcome a test or verification records. */
function entryTone(e) {
  if ((e.kind === "test" && /^Test failed/.test(e.text)) || (e.kind === "verification" && /^Rejected/.test(e.text))) return "crit";
  return { diagnosis: "warn", repair: "accent", test: "ok", verification: "ok" }[e.kind] ?? "plain";
}

/**
 * What the stage asks for, in order: a logged kind shows as done, an open
 * one is a choice for the form below (one of each per stage).
 */
function StageSlots({ stageKinds, loggedHere, kinds, kind, onPick }) {
  const done = stageKinds.filter((k) => loggedHere.has(k));
  return (
    <div className="wf-slots">
      {done.map((k) => (
        <span key={k} className="wf-slot wf-slot--done"><i className="ti ti-check" aria-hidden="true" />{WORK_KIND_LABEL[k]}</span>
      ))}
      {kinds.length > 0 && (
        <div className="wf-slots__open" role="radiogroup" aria-label="Entry">
          {kinds.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k}
                    className={"wf-slot" + (kind === k ? " wf-slot--on" : "")} onClick={() => onPick(k)}>{WORK_KIND_LABEL[k]}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function WorkLog({ orgId, job, act, busy, kinds: stageKinds, userId, locked = false }) {
  const [picked, setKind] = useState(null);
  const [text, setText] = useState("");
  const [mins, setMins] = useState("");
  const [cls, setCls] = useState("genuine");
  const [damageNote, setDamageNote] = useState("");
  const [result, setResult] = useState("pass");
  const [rec, setRec] = useState("");
  const [verdict, setVerdict] = useState("accept");
  const entries = job.workEntries ?? [];
  // One of each kind while the job stands at its stage: a kind already
  // logged here is closed until its entry is deleted.
  const here = entries.filter((e) => loggedThisStage(job, e));
  const earlier = entries.filter((e) => !loggedThisStage(job, e));
  const loggedHere = new Set(here.map((e) => e.kind));
  const kinds = stageKinds.filter((k) => !loggedHere.has(k));
  const allLogged = stageKinds.length > 0 && kinds.length === 0;
  // The stage decides what may be logged; a pick the stage no longer opens falls back to its first.
  const kind = kinds.includes(picked) ? picked : kinds[0];
  const diagnosing = kind === "diagnosis" && (job.stage === "in_workshop" || job.stage === "field_inspection");
  const testing = kind === "test";
  const verifying = kind === "verification";
  const malicious = diagnosing && cls === "suspected_malicious";
  const finishes = diagnosing || (testing && result === "pass") || verifying;
  // Minutes are labour; a note carries none (operator, 2026-10-27).
  const timed = !finishes && !testing && kind !== "note";
  const ok = text.trim().length > 0 && (!malicious || damageNote.trim().length > 0);
  const ownRepair = verifying && job.completedById === userId;

  const body = {
    kind, text,
    ...(!timed ? {} : { labourMinutes: mins === "" ? undefined : Number(mins) }),
    ...(diagnosing ? { damageClass: cls, damageNote: malicious ? damageNote : undefined } : {}),
    ...(testing ? { testResult: result, recommendation: result === "pass" && rec.trim() ? rec : undefined } : {}),
    ...(verifying ? { verdict } : {}),
  };
  const done = diagnosing ? (malicious ? "Logged. The repair is under way; the Head of Security has been notified." : "Logged. The repair is under way.")
    : testing ? (result === "pass" ? "Logged. Completed and sent to the Control Room to verify." : "Failed test logged. Keep working.")
      : verifying ? (verdict === "accept" ? "Verified. The unit is fixed and available." : "Sent back to the technician.")
        : null;
  const button = diagnosing ? "Log and start the repair"
    : testing ? (result === "pass" ? "Log: complete and send to verify" : "Log the failed test")
      : verifying ? (verdict === "accept" ? "Verify: fixed and available" : "Reject: back to the technician")
        : "Log it";

  return (
    <Section title="Work log" aside={entries.length ? `${entries.length}` : null}>
      {entries.length === 0 && <p className="wf-muted">Nothing logged yet.</p>}
      {[["This stage", here], ["Earlier stages", earlier]].map(([title, list]) => list.length > 0 && (
        <div key={title} className="wf-log__group">
          {earlier.length > 0 && <h4 className="wf-log__h">{title}</h4>}
          <ol className="wf-log">
            {list.map((e) => (
              <WorkEntryRow key={e.id} orgId={orgId} job={job} e={e} act={act} busy={busy} userId={userId} locked={locked} />
            ))}
          </ol>
        </div>
      ))}
      {ownRepair && <p className="wf-muted">You completed this repair. Someone else in the Control Room verifies it.</p>}
      {stageKinds.length > 0 && !ownRepair && (
        <div className="wf-log__next">
          <span className="sp4-label">{allLogged ? "Logged at this stage" : "Log next"}</span>
          <StageSlots stageKinds={stageKinds} loggedHere={loggedHere} kinds={kinds} kind={kind} onPick={setKind} />
        </div>
      )}
      {allLogged && !ownRepair && (
        <p className="wf-muted wf-log__full">Everything for this stage is logged. Edit an entry to change it, or delete one to log it again.</p>
      )}
      {kinds.length > 0 && !ownRepair && (
        <div className="wf-form wf-form--inline wf-log__compose">
          {verifying && (
            <dl className="wf-facts wf-facts--tight">
              <Fact label="Completed">{[job.completedByName, at(job.completedAt)].filter(Boolean).join(" · ")}</Fact>
              <Fact label="Test">{job.testResult === "pass" ? "Passed" : job.testResult}{job.testNote ? ` · ${job.testNote}` : ""}</Fact>
              <Fact label="What was done">{job.fixNote}</Fact>
            </dl>
          )}
          {diagnosing && (
            <Choice label="Damage" value={cls} onChange={setCls}
                    options={[["genuine", "Genuine wear or fault"], ["suspected_malicious", "Suspected malicious"]]} />
          )}
          {testing && <Choice label="Test result" value={result} onChange={setResult} options={[["pass", "Passed"], ["fail", "Failed"]]} />}
          {verifying && <Choice label="Verdict" value={verdict} onChange={setVerdict} options={[["accept", "Verified"], ["reject", "Rejected"]]} />}
          <Note label={diagnosing ? "Diagnosis" : testing ? "How it was tested" : verifying ? (verdict === "accept" ? "What was checked" : "What does not match") : "What was done"}
                required value={text} onChange={setText} max={4000} />
          {timed && (
            <label className="sp4-field wf-field wf-qty">
              <span className="sp4-label">Minutes</span>
              <input className="sp4-input" type="number" min={0} value={mins} onChange={(e) => setMins(e.target.value)} />
            </label>
          )}
          {malicious && (
            <>
              <Note label="Describe the damage" required value={damageNote} onChange={setDamageNote} rows={3} max={2000}
                    placeholder="Probe cable cut clean at the tank entry; seal broken" />
              <p className="wf-callout wf-callout--crit">
                The Head of Security is notified and an investigation opens. The repair goes ahead.
              </p>
            </>
          )}
          {testing && result === "pass" && <Note label="Recommendation" value={rec} onChange={setRec} max={2000} />}
          {testing && result === "pass" && <p className="wf-muted">The repair entries above are the account of what was done.</p>}
          <div className="wf-actions">
            <button type="button" className={finishes ? "sp4-submit-btn" : "sp4-ghost-btn"} disabled={!ok || !!busy}
                    onClick={async () => {
                      if (await act("work", () => addWork(orgId, job.id, body), done)) {
                        setText(""); setMins(""); setDamageNote(""); setRec("");
                      }
                    }}>
              {busy === "work" ? "Logging…" : button}
            </button>
          </div>
        </div>
      )}
    </Section>
  );
}

function DamageRecord({ orgId, job, act, busy, canWork, canSecurity }) {
  const [voiding, setVoiding] = useState(false);
  const [note, setNote] = useState("");
  const [parts, setParts] = useState([]);
  if (!job.damageClass && !job.diagnosis) return null;
  const malicious = job.damageClass === "suspected_malicious";
  return (
    <Section title="Damage and warranty">
      <dl className="wf-facts">
        <Fact label="Damage">{DAMAGE_LABEL[job.damageClass] ?? job.damageClass}</Fact>
        <Fact label="Note">{job.damageNote}</Fact>
        <Fact label="Diagnosis">{job.diagnosis}</Fact>
        <Fact label="Classified">{[job.damageClassifiedByName, job.damageClassifiedAt && at(job.damageClassifiedAt)].filter(Boolean).join(" · ")}</Fact>
        <Fact label="Warranty">
          {job.warrantyVoid
            ? `Void: ${job.warrantyVoidComponents?.length ? job.warrantyVoidComponents.map(componentLabel).join(", ") : "the whole unit"} · ${job.warrantyVoidNote}`
            : malicious ? "Stands" : null}
        </Fact>
        {job.securityInvestigation && (
          <Fact label="Investigation">
            <span className={`sp4-pill sp4-pill--${INVESTIGATION_PILL[job.securityInvestigation.status] ?? "none"}`}>
              {INVESTIGATION_LABEL[job.securityInvestigation.status] ?? job.securityInvestigation.status}
            </span>
          </Fact>
        )}
      </dl>
      {malicious && !job.warrantyVoid && canWork && !job.resolvedAt && (voiding ? (
        <div className="wf-form wf-form--inline">
          {(job.checklist?.length ?? 0) > 0 && (
            <div className="wf-field">
              <span className="sp4-label">Components (none = the whole unit)</span>
              <div className="wf-checks">
                {job.checklist.map((c) => (
                  <label key={c} className="wf-check">
                    <input type="checkbox" checked={parts.includes(c)}
                           onChange={(e) => setParts(e.target.checked ? [...parts, c] : parts.filter((x) => x !== c))} />
                    {componentLabel(c)}
                  </label>
                ))}
              </div>
            </div>
          )}
          <Note label="Why the warranty is void" required value={note} onChange={setNote} />
          <div className="wf-actions">
            <button type="button" className="sp4-ghost-btn" onClick={() => setVoiding(false)}>Cancel</button>
            <button type="button" className="sp4-danger-btn" disabled={!note.trim() || !!busy}
                    onClick={async () => { if (await act("wv", () => voidWarranty(orgId, job.id, note, parts), "Warranty marked void.")) setVoiding(false); }}>
              {busy === "wv" ? "Saving…" : "Mark warranty void"}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="sp4-ghost-btn wf-add" onClick={() => setVoiding(true)}>Mark warranty void</button>
      ))}
      {job.warrantyVoid && canSecurity && (
        <ReasonButton label="Clear the void" busyLabel="Clearing…" placeholder="Investigation closed: damage was not deliberate"
                      busy={busy === "wc"} onSend={(r) => act("wc", () => clearWarranty(orgId, job.id, r), "Warranty void cleared.")} />
      )}
    </Section>
  );
}

/** Steps the trail shows folded; the rest open on request, as a long job's trail runs to dozens. */
const TRAIL_FOLDED = 3;

/** The job's steps, newest first. `lead` sits above them under the same
 *  heading: Maintenance › Repairs puts the phase ladder there. */
export function Trail({ job, title = "Trail", lead = null }) {
  const [open, setOpen] = useState(false);
  const events = (Array.isArray(job.stageHistory) ? job.stageHistory : []).filter((e) => e?.stage || e?.kind);
  if (events.length === 0 && !lead) return null;
  const items = [...events].reverse().map((e) => ({
    at: e.at,
    label: e.stage ? STAGE_LABEL[e.stage] ?? e.stage
      : e.kind === "assignment" ? "Assigned" : e.kind === "assignment_response" ? (e.status === "accepted" ? "Accepted" : "Declined")
        : e.kind === "escalation" ? "Escalated" : e.kind === "work_log" ? "Work log" : e.kind,
    note: e.note ?? (e.assignedToName ? `to ${e.assignedToName}` : ""),
    by: e.byName ?? (e.auto ? "Automatic" : ""),
  }));
  return (
    <Section title={title} aside={items.length ? `${items.length} steps` : null}>
      {lead}
      {items.length > 0 && <TrailList items={open ? items : items.slice(0, TRAIL_FOLDED)} />}
      {items.length > TRAIL_FOLDED && (
        <button type="button" className="sp4-ghost-btn wf-trail-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <i className={`ti ti-chevron-${open ? "up" : "down"}`} aria-hidden="true" />
          {open ? "Show the latest only" : `Show all ${items.length} steps`}
        </button>
      )}
    </Section>
  );
}

/** The trail as a timeline, newest first: a heading per day (Nairobi), then
 *  time, step and who on one line with the note beneath. The newest step's
 *  dot is filled; a rail joins the rest. `items` are { at, label, note, by }. */
export function TrailList({ items }) {
  let day = null;
  return (
    <ol className="wf-trail">
      {items.map((e, i) => {
        const d = e.at ? NAIROBI_DAY.format(new Date(e.at)) : "-";
        const head = d !== day;
        day = d;
        return (
          <li key={i} className={`wf-trail__e${i === 0 ? " wf-trail__e--now" : ""}${head ? " wf-trail__e--day" : ""}`}>
            {head && <span className="wf-trail__day">{d}</span>}
            <span className="wf-trail__time">{e.at ? CLOCK.format(new Date(e.at)) : "-"}</span>
            <span className="wf-trail__dot" aria-hidden="true" />
            <span className="wf-trail__body">
              <span className="wf-trail__head">
                <span className="wf-trail__step">{e.label}</span>
                {e.by && <span className="wf-trail__by" title={e.by}>{e.by}</span>}
              </span>
              {e.note && <span className="wf-trail__note">{e.note}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A plain printable ticket in a new window: the paper the workshop can keep. */
function printTicket(job) {
  const w = window.open("", "_blank", "noopener=no,width=760,height=900");
  if (!w) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const row = (k, v) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : "");
  const parts = (job.spareParts ?? []).map((p) => `<tr><td>${esc(p.quantity)} × ${esc(p.name)}</td><td>${esc(p.source === "inventory" ? "Stores" : "ControlTech")}</td><td>${esc(PART_STATUS[p.status]?.label ?? p.status)}</td></tr>`).join("");
  const log = (job.workEntries ?? []).map((e) => `<tr><td>${esc(at(e.at))}</td><td>${esc(WORK_KIND_LABEL[e.kind] ?? e.kind)}</td><td>${esc(e.text)}</td><td>${esc(e.byName)}</td></tr>`).join("");
  w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(job.ticketNo ?? "Repair ticket")}</title>
<style>body{font:13px/1.5 Inter,system-ui,sans-serif;color:#0f172a;margin:32px}h1{font:600 22px 'JetBrains Mono',monospace;margin:0}
p{margin:4px 0 18px;color:#475569}h2{font-size:13px;margin:20px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:4px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:3px 10px 3px 0;vertical-align:top}th{color:#475569;font-weight:500;width:160px}</style>
<h1>${esc(job.ticketNo ?? "No ticket number yet")}</h1><p>${esc(job.vehicle?.registrationPlate)} · ${esc(jobLabel(job))} · ${esc(STAGE_LABEL[job.stage] ?? job.stage)}</p>
<h2>Fault</h2><table>${row("Suspected fault", job.suspectedFault ?? job.problemNote)}${row("Flagged", `${job.report?.reportedBy?.fullName ?? ""} · ${at(job.report?.reportedAt)}`)}${row("ControlTech", job.assignedTo?.fullName)}${row("Workshop technician", job.workshopTechnicianName)}${row("Path", PATH_LABEL[job.path])}</table>
<h2>Inspection</h2><table>${row("Damage", DAMAGE_LABEL[job.damageClass])}${row("Damage note", job.damageNote)}${row("Diagnosis", job.diagnosis)}${row("Warranty", job.warrantyVoid ? `Void · ${job.warrantyVoidNote}` : "")}</table>
<h2>Parts</h2><table>${parts || "<tr><td>None</td></tr>"}</table>
<h2>Work</h2><table>${log || "<tr><td>None</td></tr>"}</table>
<h2>Outcome</h2><table>${row("Completed", job.completedAt ? `${job.completedByName ?? ""} · ${at(job.completedAt)}` : "")}${row("What was done", job.fixNote)}${row("Verified", job.verifiedAt ? `${job.verifiedByName ?? ""} · ${at(job.verifiedAt)}` : "")}${row("Final status", STAGE_LABEL[job.stage] ?? job.stage)}</table>`);
  w.document.close();
  w.focus();
  w.print();
}

// ── The panel ───────────────────────────────────────────────────────────────

export default function RepairWorkflowJob({ orgId, itemId, can, userId, onToast, onAccepted = null }) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const read = useCallback(() => {
    fetchTicket(orgId, itemId).then((t) => { setJob(t); setError(null); }).catch((e) => setError(e?.message || "Could not load the job"));
  }, [orgId, itemId]);
  useEffect(() => {
    read();
    window.addEventListener(REPAIRS_CHANGED, read);
    return () => window.removeEventListener(REPAIRS_CHANGED, read);
  }, [read]);

  if (error) return <p className="wf-muted">{error}</p>;
  if (!job) return <p className="wf-muted">Reading the job…</p>;
  return <JobView orgId={orgId} job={job} can={can} userId={userId} onToast={onToast} onChanged={read}
                  onAccepted={onAccepted} />;
}

/** May this person work this job? The server's requireWorkableJob, restated to decide what to draw. */
export function mayWork(job, can, userId) {
  if (!job || !can("repair:resolve")) return false;
  if (can("repair:work_any")) return true;
  if (job.workshopTechnicianId && job.workshopTechnicianId === userId) return true;
  return job.assignedToId === userId && job.assignmentStatus === "accepted";
}

/** The panel for a job already read. Pure of fetching, so it renders in a test. */
export function JobView({ orgId, job, can, userId, onToast, onChanged, onAccepted = null }) {
  const [busy, act] = useAct(onToast, onChanged);
  const canWork = useMemo(() => mayWork(job, can, userId), [job, can, userId]);

  // The step chosen but not yet saved. Step buttons call `choose`, not `act`.
  const [pending, setPending] = useState(null);
  const choose = useCallback((key, fn, ok, label, phase = null) => {
    setPending({ key, fn, ok, label: label ?? PENDING_LABEL[key] ?? "This step", phase });
    return Promise.resolve(true);
  }, []);
  // The Control Room that verifies repairs may move an open job to any phase.
  const canMove = !job.resolvedAt && can("repair:verify");
  // A job that moved, or another job, has nothing staged.
  useEffect(() => { setPending(null); }, [job.id, job.stage]);
  const save = () => {
    if (pending) act(pending.key, pending.fn, pending.ok).then((ok) => { if (ok) setPending(null); });
  };

  const s = job.stage;
  const done = workDone(job);
  const next = done
    ? { who: "Workshop", what: "The work is finished. The machine waits to be released in FactorySuite, which completes this job." }
    : NEXT_STEP[s] ?? { who: null, what: STAGE_LABEL[s] ?? s };
  const lastAssessment = job.assessments?.at(-1) ?? null;
  const needsBooking = s === "awaiting_assessment" && lastAssessment?.roadworthy;
  const booking = (job.bookings ?? []).filter((b) => b.status === "booked" || b.status === "arrived").at(-1) ?? null;
  const malicious = job.damageClass === "suspected_malicious";

  /** The action for this stage, when this person may take it; else null. */
  let action = null;
  // A step taken in the work log saves itself there: no Save bar for it.
  let staged = true;
  if (s === "pending" && can("repair:flag")) {
    action = (
      <div className="wf-actions">
        <button type="button" className="sp4-submit-btn" disabled={!!busy}
                onClick={() => choose("fwd", () => forwardJob(orgId, job.id), "Forwarded.")}>
          {busy === "fwd" ? "Forwarding…" : routeOf(job.faultCategory ?? "fuel_probe") === "controltech" ? "Forward to ControlTech" : "Send to the workshop"}
        </button>
      </div>
    );
  } else if (s === "forwarded" && !job.assignedToId && can("repair:claim")) {
    // Accepted, the job is the technician's and opens on My jobs (operator,
    // 2026-11-21); rejected, it goes back to the Control Room with the reason.
    action = (
      <div className="wf-actions">
        <ReasonButton label="Reject" busyLabel="Rejecting…" placeholder="Not a telematics fault: the probe reads, the gauge is broken"
                      busy={busy === "reject"} onSend={(r) => act("reject", () => rejectJob(orgId, job.id, r), "Rejected: back to the Control Room.")} />
        <button type="button" className="sp4-submit-btn" disabled={!!busy}
                onClick={() => choose("claim", () => claimJob(orgId, job.id), () => { onAccepted?.(job.id); return "Accepted. It is in My jobs: decide remote or physical."; })}>
          {busy === "claim" ? "Accepting…" : "Accept this job"}
        </button>
      </div>
    );
  } else if ((s === "forwarded" || s === "pending") && canWork) {
    action = (
      <>
        <PathStep orgId={orgId} job={job} act={choose} busy={busy} from={s} />
        {s === "forwarded" && can("repair:claim") && (
          <details className="wf-alt"><summary>This is not ours to fix: reject it</summary>
            <div className="wf-actions">
              <ReasonButton label="Reject" busyLabel="Rejecting…" placeholder="Not a telematics fault: the probe reads, the gauge is broken"
                            busy={busy === "reject"} onSend={(r) => act("reject", () => rejectJob(orgId, job.id, r), "Rejected: back to the Control Room.")} />
            </div>
          </details>
        )}
      </>
    );
  } else if (s === "remote_fix" && canWork) {
    action = (
      <>
        <WorkHint>Log the repair, then a passed test, in the work log below: the test completes the job.</WorkHint>
        <details className="wf-alt"><summary>A remote fix is not possible</summary>
          <PathStep orgId={orgId} job={job} act={choose} busy={busy} from="remote_fix" />
        </details>
      </>
    );
  } else if (needsBooking && can("repair:book")) {
    action = (
      <>
        <BookStep orgId={orgId} job={job} act={choose} busy={busy} />
        {can("repair:assess") && (
          <details className="wf-alt"><summary>It can no longer be driven: reassess</summary>
            <AssessStep orgId={orgId} job={job} act={choose} busy={busy} />
          </details>
        )}
      </>
    );
  } else if (s === "awaiting_assessment" && !needsBooking && can("repair:assess")) {
    action = <AssessStep orgId={orgId} job={job} act={choose} busy={busy} />;
  } else if ((s === "booked" || s === "towing") && can("repair:book")) {
    action = (
      <div className="wf-actions">
        {s === "booked" && (
          <ReasonButton label="Cancel booking" busyLabel="Cancelling…" placeholder="Unit needed on the haul today"
                        busy={busy === "cancel"} onSend={(r) => choose("cancel", () => cancelBooking(orgId, job.id, r), "Booking cancelled.")} />
        )}
        <button type="button" className="sp4-submit-btn" disabled={!!busy}
                onClick={() => choose("arrive", () => arriveJob(orgId, job.id), (t) => `Checked in. Ticket ${t?.ticketNo ?? ""}.`,
                  job.ticketNo ? "Check the unit in" : undefined)}>
          {busy === "arrive" ? "Checking in…" : job.ticketNo ? "Unit has arrived: check it in" : "Unit has arrived: issue the ticket"}
        </button>
      </div>
    );
  } else if ((s === "in_workshop" || s === "field_inspection") && canWork) {
    staged = false;
    action = <WorkHint>Log the diagnosis in the work log below: it starts the repair.</WorkHint>;
  } else if (s === "fixing" && canWork) {
    staged = false;
    action = <WorkHint>Log the repair, then a passed test, in the work log below: the test completes the job.</WorkHint>;
  } else if (s === "completed" && can("repair:verify")) {
    staged = false;
    action = <WorkHint>Log the verification in the work log below: verified closes the job, rejected sends it back.</WorkHint>;
  }

  const closed = !!job.resolvedAt;
  // A job FactorySuite is carrying: say what its card says, not the workflow's generic next step.
  const card = closed ? null : liveCard(job);
  const nextWhat = needsBooking ? "Book a workshop day" : next.what;
  const nextWho = needsBooking ? "Control Room" : next.who;

  return (
    <div className="wf-job">
      <header className="wf-job__head">
        <div className="wf-job__id">
          <span className="wf-job__plate">{job.vehicle?.registrationPlate}</span>
          <span className="wf-job__fault">{jobLabel(job)}</span>
        </div>
        {job.ticketNo
          ? <span className="wf-ticket" title={job.ticketNo.startsWith("JC-") ? "FactorySuite job card number" : "Repair ticket number"}>{job.ticketNo}</span>
          : <span className="wf-ticket wf-ticket--none">No ticket yet</span>}
      </header>

      <PhaseLadder stage={s}
                   onPick={canMove ? (k, label) => choose("phase", () => movePhase(orgId, job.id, k), `Moved to ${label}.`, `Move to ${label}`, k) : null}
                   picked={pending?.key === "phase" ? pending.phase : null}
                   canPick={(k) => k !== "triage" || job.queue === "controltech"} />
      {canMove && <p className="wf-muted wf-ladder-hint">Click a phase to move the job back or forward, then save.</p>}

      {malicious && (
        <div className="wf-banner" role="note">
          <i className="ti ti-shield-exclamation" aria-hidden="true" />
          <span>
            <b>Suspected malicious damage.</b> Head of Security notified
            {job.securityInvestigation ? ` · investigation ${INVESTIGATION_LABEL[job.securityInvestigation.status]?.toLowerCase()}` : ""}
            {job.warrantyVoid ? " · warranty void" : ""}. The repair continues.
          </span>
        </div>
      )}

      {/* A job a FactorySuite card is carrying has no box: the card moves it (operator, 21 Nov). */}
      {!card && (
      <section className={"wf-next" + (closed ? " wf-next--closed" : "")} aria-label="Next step">
          <div className="wf-next__head">
            <span className={`sp4-pill sp4-pill--${stagePillOf(job) ?? "none"}`}>{stageLabelOf(job)}</span>
            {!closed && nextWho && <span className="wf-next__who">Next: {nextWho}</span>}
          </div>
          <p className="wf-next__what">{closed ? (s === "fixed" ? "Verified fixed and available" : next.what) : nextWhat}</p>
          {s === "void" && job.voidReason && <p className="wf-muted">{job.voidReason}</p>}
          {action && <div className="wf-next__step" hidden={!!pending}>{action}</div>}
          {pending && (
            <div className="wf-pending" role="status">
              <span className="wf-pending__text">Chosen, not saved: <b>{pending.label}</b></span>
              <button type="button" className="sp4-ghost-btn" disabled={!!busy} onClick={() => setPending(null)}>
                <i className="ti ti-arrow-back-up" aria-hidden="true" /> Back
              </button>
            </div>
          )}
          {!action && !closed && !card && (s === "spare_outsourced" || (s === "forwarded" && job.assignedToId)) && (
            <p className="wf-muted">
              {s === "spare_outsourced" ? "Waiting on spare parts. Each part's progress is under Spare parts below."
                : `Claimed by ${job.assignedTo?.fullName ?? "a technician"}.`}
            </p>
          )}
      </section>
      )}

      <Section title="The fault">
        <dl className="wf-facts">
          <Fact label="Suspected fault">{job.suspectedFault ?? job.problemNote}</Fact>
          <Fact label="Flagged">{[job.report?.source === "factorysuite" ? "FactorySuite workshop" : job.report?.reportedBy?.fullName, at(job.report?.reportedAt)].filter(Boolean).join(" · ")}</Fact>
          <Fact label="Route">{job.queue === "controltech" ? "ControlTech queue" : job.queue === "workshop" ? "Workshop" : null}</Fact>
          <Fact label="ControlTech">{job.assignedTo?.fullName}</Fact>
          <Fact label="Path">{job.path ? `${PATH_LABEL[job.path]}${job.pathNote ? ` · ${job.pathNote}` : ""}` : null}</Fact>
          <Fact label="Ticket">{job.ticketNo ? [job.ticketNo, job.ticketIssuedAt && at(job.ticketIssuedAt)].filter(Boolean).join(" · ") : null}</Fact>
        </dl>
      </Section>

      <FactoryCards cards={job.fsJobCards} />

      {(job.assessments?.length ?? 0) > 0 && (
        <Section title="Assessment">
          <ul className="wf-plain">
            {job.assessments.map((a) => (
              <li key={a.id}>
                <b>{a.roadworthy ? "Roadworthy" : "Not roadworthy"}</b> · {INTERVENTION_LABEL[a.intervention]}
                {a.reason ? ` · ${a.reason}` : ""}
                <span className="wf-muted"> · {a.assessedBy ?? ""} {at(a.assessedAt)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(booking || job.workshopTechnicianName || (job.ticketNo && job.path === "physical")) && (
        <Section title="Workshop">
          <dl className="wf-facts">
            <Fact label="Booked">{booking ? `${booking.workshop?.name ?? "Workshop"} · ${dayLabel(booking.bookingDate)}${booking.status === "arrived" ? " · arrived" : ""}` : null}</Fact>
            <Fact label="Technician">{job.workshopTechnicianName}</Fact>
          </dl>
          {job.ticketNo && job.path === "physical" && !closed && (can("repair:book") || can("repair:assess")) && (
            <WorkshopTech orgId={orgId} job={job} act={act} busy={busy} />
          )}
        </Section>
      )}

      <DamageRecord orgId={orgId} job={job} act={act} busy={busy} canWork={canWork} canSecurity={can("security_case:update")} />

      {(job.ticketNo || (job.spareParts?.length ?? 0) > 0) && (
        <Parts orgId={orgId} job={job} act={act} busy={busy}
               canWork={canWork && ["in_workshop", "field_inspection", "fixing", "spare_outsourced"].includes(s)}
               canIssue={can("repair:parts_issue")} canSource={can("repair:parts_source")}
               stores={(job.fsJobCards?.length ?? 0) > 0 || job.report?.source === "factorysuite"} />
      )}

      <WorkLog orgId={orgId} job={job} act={act} busy={busy} kinds={workKindsFor(job, can, userId)} userId={userId}
               locked={!can("repair:resolve") && !can("repair:verify")} />
      <Trail job={job} />

      {((action && staged) || canMove) && !closed && (
        <div className="wf-save">
          <span className="wf-save__note">{pending ? `Unsaved: ${pending.label}` : "Choose the next step above, then save it"}</span>
          <button type="button" className="sp4-submit-btn" disabled={!pending || !!busy} onClick={save}>
            {pending && busy === pending.key ? "Saving…" : "Save"}
          </button>
        </div>
      )}

      <footer className="wf-job__foot">
        <button type="button" className="sp4-ghost-btn" onClick={() => printTicket(job)}>
          <i className="ti ti-printer" aria-hidden="true" /> Print ticket
        </button>
        {!closed && can("repair:verify") && (
          <ReasonButton label="Void this job" busyLabel="Voiding…" tone="danger" placeholder="Raised in error: duplicate of another job"
                        busy={busy === "void"} onSend={(r) => act("void", () => voidJob(orgId, job.id, r), "Job void.")} />
        )}
      </footer>
    </div>
  );
}

/** FactorySuite's technicians and ours, read once per organisation per page. */
const technicianCache = new Map();
function useTechnicians(orgId) {
  const [choices, setChoices] = useState(() => technicianCache.get(orgId) ?? null);
  useEffect(() => {
    if (technicianCache.has(orgId)) { setChoices(technicianCache.get(orgId)); return undefined; }
    let live = true;
    fetchTechnicians(orgId)
      .then((c) => { technicianCache.set(orgId, c); if (live) setChoices(c); })
      .catch(() => { if (live) setChoices({ factorySuite: [], factorySuiteOk: false, accounts: [] }); });
    return () => { live = false; };
  }, [orgId]);
  return choices;
}

/** One select: FactorySuite technicians, then our accounts, then a typed name. */
function TechnicianPicker({ orgId, value, name, onChange, label, emptyLabel }) {
  const choices = useTechnicians(orgId);
  const groups = technicianGroups(choices);
  const note = registerNote(choices);
  const hint = groups.flatMap((g) => g.options).find((o) => o.value === value)?.hint;
  return (
    <>
      <label className="sp4-field wf-field">
        <span className="sp4-label">{label}</span>
        <select className="sp4-input" value={value} disabled={!choices}
                onChange={(e) => onChange({ value: e.target.value, name })}>
          <option value="">{choices ? emptyLabel : "Loading technicians…"}</option>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          ))}
          <option value={NAMED}>Someone else: type a name</option>
        </select>
        {hint && <span className="wf-muted">{hint}</span>}
        {!hint && note && <span className="wf-muted">{note}</span>}
      </label>
      {value === NAMED && (
        <label className="sp4-field wf-field">
          <span className="sp4-label">{"The technician's name"}</span>
          <input className="sp4-input" value={name} maxLength={200} onChange={(e) => onChange({ value, name: e.target.value })} />
        </label>
      )}
    </>
  );
}

function WorkshopTech({ orgId, job, act, busy }) {
  const [open, setOpen] = useState(false);
  const [tech, setTech] = useState({ value: "", name: "" });
  const body = pickBody(tech.value, tech.name);
  if (!open) {
    return (
      <button type="button" className="sp4-ghost-btn wf-add" onClick={() => setOpen(true)}>
        {job.workshopTechnicianName ? "Change technician" : "Assign a technician"}
      </button>
    );
  }
  return (
    <div className="wf-form wf-form--inline">
      <TechnicianPicker orgId={orgId} value={tech.value} name={tech.name} onChange={setTech}
                        label="Technician" emptyLabel="Pick a technician" />
      <div className="wf-actions">
        <button type="button" className="sp4-ghost-btn" onClick={() => setOpen(false)}>Cancel</button>
        <button type="button" className="sp4-submit-btn" disabled={!body || !!busy}
                onClick={async () => { if (await act("ws", () => assignWorkshop(orgId, job.id, body), "Technician assigned.")) setOpen(false); }}>
          {busy === "ws" ? "Saving…" : "Assign"}
        </button>
      </div>
    </div>
  );
}
