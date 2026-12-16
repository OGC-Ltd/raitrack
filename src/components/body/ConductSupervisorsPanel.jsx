/*
 * Users › IAM › Supervisors (operator, 16 Dec 2026): "a systems page where
 * admin only can add supervisors of specific organizations, whose names would
 * also appear under the drop down".
 *
 * The dropdown is "Feedback provided by" on the Record action dialog (Reports
 * › Driver conduct). Before this list existed the field was free text, and 23
 * people had been typed 101 different ways, so no report could count who had
 * given feedback.
 *
 * ## Why names used on cases are shown here too
 *
 * The server answers with the stored list AND every name already written on
 * the organisation's cases. A name in the second group is offered with "Add
 * to list", so the list fills itself from what is already in use instead of
 * 23 names being retyped — and a name an operator types under "Someone else…"
 * turns up here to be adopted or left alone.
 *
 * ## Nothing here takes anybody off the list
 *
 * There is no Retire and no Delete: the operator judged retiring too risky for
 * a page an administrator passes through (16 Dec 2026). Adding, renaming and
 * retitling are all it does. The server can still retire somebody (the `active`
 * flag, PUT /iam/conduct-supervisors/:id) and a row that is somehow retired
 * shows a "Put back", so nobody can be stranded off the list with no way back.
 *
 * Renaming does not rewrite the cases already carrying the old name either: a
 * case records who said what at the time.
 *
 * One organisation at a time, as its neighbour Unit Status is, because the
 * server's routes and access checks are per organisation.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useCompanies } from "../../context/AppContext";
import { ORG_CODE_BY_COMPANY } from "../../api/org";
import { addSupervisor, listSupervisors, saveSupervisor } from "../../api/conductSupervisors";
import { NAME_MAX, nameProblem, splitActive, splitPeople } from "../../lib/supervisorAdmin";
import EmptyNote from "../shared/EmptyNote";
import "./ConductSupervisorsPanel.css";

/**
 * The dialog's state: null when it is shut, otherwise { id, name, title }.
 * `id` null means somebody new. One dialog does both, because adding and
 * renaming ask for exactly the same two things.
 */
const SHUT = null;

/**
 * One group of people as a framed table, laid out as the panels beside this
 * one are: the head stays pinned while the rows scroll.
 *
 * `kind` says which group: "listed" (on the list), "suggested" (a name used on
 * a case that nobody has added) or "retired". Only the suggested table drops
 * the title column, because a name nobody has added has no title to show.
 *
 * Exported so it can be tested: the project runs vitest in node, not jsdom, so
 * a panel full of effects renders nothing worth asserting, while this is pure.
 */
export function PeopleTable({ title = null, note = null, rows, kind, busy = false, onEdit, onAdopt, onPutBack }) {
  return (
    <section className="cs__block">
      {/* The people on the list need no heading: they are what the page is.
          The other two groups do, because they are exceptions to it. */}
      {(title || note) && (
        <div className="cs__blockhead">
          {title && <h2 className="cs__h2">{title} <span className="cs__count">{rows.length}</span></h2>}
          {note && <p className="cs__note">{note}</p>}
        </div>
      )}
      <div className="cs__tablewrap">
        <table className="cs__table">
          <thead>
            <tr>
              <th>Name</th>
              {kind !== "suggested" && <th>What they do</th>}
              <th className="cs__num">Feedback received</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id ?? p.name} className={kind === "retired" ? "cs__row--off" : undefined}>
                <td className="cs__name">{p.name}</td>
                {kind !== "suggested" && (
                  <td>{p.title || <span className="cs__muted">Not recorded</span>}</td>
                )}
                <td className="cs__num">{p.cases > 0 ? p.cases : <span className="cs__muted">&mdash;</span>}</td>
                <td className="cs__do">
                  {kind === "suggested" ? (
                    <button type="button" className="cs__btn" disabled={busy}
                            onClick={() => onAdopt(p.name)}>Add to list</button>
                  ) : (
                    <>
                      <button type="button" className="cs__btn" disabled={busy}
                              onClick={() => onEdit(p)}>Edit</button>
                      {/* No way to retire anybody from here (operator, 16 Dec
                          2026: too risky). Putting one back is kept, so a row
                          retired another way cannot be stranded off the list. */}
                      {!p.active && (
                        <button type="button" className="cs__btn" disabled={busy}
                                onClick={() => onPutBack(p)}>Put back</button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ConductSupervisorsPanel() {
  const { orgs } = useAuth();
  const { activeCompany } = useCompanies();

  // Every organisation this administrator can reach; the server refuses the rest.
  const choices = useMemo(() => (orgs ?? []), [orgs]);
  const hereCode = String(activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id] ?? "").toUpperCase();
  const defaultOrg = useMemo(() => {
    const here = choices.find((o) => String(o.code ?? "").toUpperCase() === hereCode);
    return (here ?? choices[0])?.id ?? null;
  }, [choices, hereCode]);

  const [chosenOrg, setChosenOrg] = useState(null);
  const orgId = choices.some((o) => o.id === chosenOrg) ? chosenOrg : defaultOrg;

  const [state, setState] = useState({ status: "idle", people: [], error: null });
  const [busy, setBusy] = useState(null);     // what is being saved
  const [problem, setProblem] = useState(null);
  const [form, setForm] = useState(SHUT);

  // One request in flight: switching organisation abandons the old answer
  // rather than letting a slow one overwrite the new one.
  const live = useRef(null);
  const load = useCallback(async () => {
    if (!orgId) return;
    live.current?.abort();
    const ctl = new AbortController();
    live.current = ctl;
    setState((s) => ({ ...s, status: "loading", error: null }));
    try {
      const people = await listSupervisors(orgId, { signal: ctl.signal });
      if (!ctl.signal.aborted) setState({ status: "done", people, error: null });
    } catch (err) {
      if (ctl.signal.aborted || err?.name === "AbortError") return;
      setState({ status: "error", people: [], error: err?.message ?? String(err) });
    }
  }, [orgId]);

  useEffect(() => { load(); return () => live.current?.abort(); }, [load]);
  // A different organisation is a different list: nothing half-typed carries over.
  useEffect(() => { setForm(SHUT); setProblem(null); }, [orgId]);

  /* Escape shuts the dialog, as every other dialog here behaves. Capture, and
     stopped, so the same key does not ALSO close the IAM page underneath:
     UserAdminScreen listens for it and leaves unless the event was handled. */
  useEffect(() => {
    if (!form) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setForm(SHUT);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [form]);

  const people = state.people;
  const { listed, suggested } = useMemo(() => splitPeople(people), [people]);
  const { active, retired } = useMemo(() => splitActive(listed), [listed]);

  const run = async (what, work) => {
    setBusy(what);
    setProblem(null);
    try {
      await work();
      await load();
      return true;
    } catch (err) {
      setProblem(err?.message ?? String(err));
      return false;
    } finally {
      setBusy(null);
    }
  };

  /** Add straight from a name already used on a case: no dialog, nothing to type. */
  const adopt = (name) => run(`add:${name}`, () => addSupervisor(orgId, { name, title: "" }));

  /** Save the dialog, whichever it is. */
  const saveForm = async () => {
    const why = nameProblem(form.name, people, form.id);
    if (why) { setProblem(why); return; }
    const ok = await run(form.id ? `edit:${form.id}` : `add:${form.name}`, () => (form.id
      ? saveSupervisor(orgId, form.id, { name: form.name, title: form.title })
      : addSupervisor(orgId, { name: form.name, title: form.title })));
    if (ok) setForm(SHUT);
  };

  const openEdit = (p) => { setProblem(null); setForm({ id: p.id, name: p.name, title: p.title ?? "" }); };

  const setActive = (person, next) =>
    run(`active:${person.id}`, () => saveSupervisor(orgId, person.id, { active: next }));

  const loading = state.status === "loading";
  const ready = state.status === "done";

  return (
    <section className="cs" aria-labelledby="cs-title">
      <header className="cs__masthead">
        <h1 id="cs-title" className="cs__title">Supervisors</h1>
        <div className="cs__tools">
          <button type="button" className="cs__btn cs__btn--lead" disabled={Boolean(busy) || !orgId}
                  onClick={() => { setProblem(null); setForm({ id: null, name: "", title: "" }); }}>
            Add person
          </button>
          <label className="cs__org">
            <span className="cs__label">Organisation</span>
            <select value={orgId ?? ""} onChange={(e) => setChosenOrg(e.target.value)}
                    disabled={choices.length < 2 || Boolean(busy)}>
              {choices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
        </div>
      </header>

      {((problem && !form) || state.status === "error") && (
        <p className="cs__problem" role="alert">
          {problem ?? `The list could not be read: ${state.error}`}
        </p>
      )}

      <div className="cs__scroll">
        {loading && (
          <EmptyNote tone="busy" title="Reading the list">One moment.</EmptyNote>
        )}

        {ready && active.length > 0 && (
          <PeopleTable rows={active} kind="listed" busy={Boolean(busy)}
                       onEdit={openEdit} onPutBack={(p) => setActive(p, true)} />
        )}

        {ready && active.length === 0 && (
          <EmptyNote tone="info" title="Nobody on the list yet">
            Add someone above, or take one of the names already used on this organisation&rsquo;s cases.
          </EmptyNote>
        )}

        {ready && suggested.length > 0 && (
          <PeopleTable title="Used on cases, not on the list" rows={suggested} kind="suggested"
                       busy={Boolean(busy)} onAdopt={adopt}
                       note="Typed on a case before this list existed, or under “Someone else…”. The dialog offers them already; adding one here lets you give them a title." />
        )}

        {ready && retired.length > 0 && (
          <PeopleTable title="Retired" rows={retired} kind="retired" busy={Boolean(busy)}
                       onEdit={openEdit} onPutBack={(p) => setActive(p, true)}
                       note="No longer offered in the dialog. Their name stays on the cases they are already on." />
        )}
      </div>

      {form && (
        <div className="cs__scrim" role="presentation"
             onMouseDown={(e) => { if (e.target === e.currentTarget) setForm(SHUT); }}>
          <form className="cs__dialog" role="dialog" aria-modal="true"
                aria-labelledby="cs-form-title" noValidate
                onSubmit={(e) => { e.preventDefault(); saveForm(); }}>
            <div className="cs__dialoghead">
              <h2 id="cs-form-title" className="cs__dialogtitle">
                {form.id ? "Edit person" : "Add person"}
              </h2>
              <button type="button" className="cs__x" onClick={() => setForm(SHUT)} aria-label="Close">×</button>
            </div>

            <div className="cs__dialogbody">
              <label className="cs__field">
                <span className="cs__label">Name</span>
                {/* autoFocus: the dialog exists to be typed in, and it is
                    opened by a deliberate click, never on arrival. */}
                <input className="cs__input" type="text" maxLength={NAME_MAX} value={form.name} autoFocus
                       onChange={(e) => setForm({ ...form, name: e.target.value })}
                       placeholder="As it should read on the case" />
              </label>
              <label className="cs__field">
                <span className="cs__label">What they do</span>
                <input className="cs__input" type="text" maxLength={120} value={form.title}
                       onChange={(e) => setForm({ ...form, title: e.target.value })}
                       placeholder="Site manager" />
              </label>
              {problem && <p className="cs__dialogproblem" role="alert">{problem}</p>}
              {form.id && (
                <p className="cs__note">
                  Renaming changes what the dialog offers from now on. Cases already recorded keep the
                  name they were saved with.
                </p>
              )}
            </div>

            <div className="cs__dialogfoot">
              <button type="button" className="cs__btn" onClick={() => setForm(SHUT)}>Cancel</button>
              <button type="submit" className="cs__btn cs__btn--lead" disabled={Boolean(busy) || !form.name.trim()}>
                {busy ? "Saving…" : form.id ? "Save" : "Add"}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
