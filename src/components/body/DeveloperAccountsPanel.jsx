/*
 * IAM › Developers: approving the people who signed up on /developers.
 *
 * An approved account reads the chosen organisations' sensor job events,
 * which carry vehicle plates and technicians' names, emails and phone numbers.
 * That is why approval is here, for the System Administrator only, and why it
 * names the organisations explicitly instead of defaulting to all of them.
 *
 * Deleting stops the account at once; the server keeps it, inactive, for 30
 * days and then removes it for good (fleet-server developer.admin.ts).
 */

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import "./DeveloperAccountsPanel.css";

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never");
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

const STATUS = { pending: "Awaiting approval", approved: "Approved", suspended: "Suspended", deleted: "Deleted" };
// Who needs a decision first; deleted accounts last.
const ORDER = { pending: 0, approved: 1, suspended: 2, deleted: 3 };

function Row({ d, orgs, onDone }) {
  const [picked, setPicked] = useState(d.organisationIds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const orgName = (id) => orgs.find((o) => o.id === id)?.name ?? id;
  const deleted = d.status === "deleted";

  const act = async (method, path, body) => {
    setBusy(true); setError(null);
    try {
      await apiFetch(`/api/v1/developer-accounts/${d.id}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      await onDone();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <li className={`ua-dev__band${deleted ? " ua-dev__band--deleted" : ""}`} aria-busy={busy || undefined}>
      <div className="ua-dev__who">
        <h3 className="ua-dev__title">
          <span className="ua-dev__name">{d.name}</span>
          <span className={`ua-dev__badge ua-dev__badge--${d.status}`}>{STATUS[d.status] ?? d.status}</span>
        </h3>
        <span className="ua-dev__company">{d.company || "No company given"}</span>
        <span className="ua-dev__email">{d.email}</span>
        {d.intendedUse && <p className="ua-dev__use">“{d.intendedUse}”</p>}
      </div>

      <dl className="ua-dev__facts">
        <dt>Wants</dt><dd>{d.mode === "hooks" ? "Hooks (push)" : "The API (pull)"}</dd>
        <dt>Signed up</dt><dd>{when(d.createdAt)}</dd>
        <dt>Last sign-in</dt><dd>{when(d.lastLoginAt)}</dd>
        <dt>Uses</dt><dd>{plural(d.keys, "key")}, {plural(d.hooks, "hook")}</dd>
        {d.status === "approved" && <><dt>Reads</dt><dd>{d.organisationIds.map(orgName).join(", ")}</dd></>}
      </dl>

      {deleted ? (
        <p className="ua-dev__purge ua-dev__foot">
          Signed out and stopped. Kept, inactive, until {d.purgeAt ? day(d.purgeAt) : "30 days after deletion"}, then removed for good.
        </p>
      ) : (
        <>
          <fieldset className="ua-dev__orgs" disabled={busy}>
            <legend>Organisations this account may read</legend>
            <div className="ua-dev__chips">
              {orgs.map((o) => (
                <label key={o.id} className="ua-dev__chip">
                  <input type="checkbox" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} />
                  <span>{o.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="ua-dev__foot">
            <button type="button" className="ua-dev__btn ua-dev__btn--primary" disabled={busy || picked.length === 0}
                    onClick={() => act("POST", "/approve", { organisationIds: picked })}>
              {d.status === "approved" ? "Save organisations" : "Approve"}
            </button>
            {d.status !== "suspended" && (
              <button type="button" className="ua-dev__btn ua-dev__btn--danger" disabled={busy}
                      onClick={() => window.confirm(`Suspend ${d.name}? Their keys and hooks stop at once.`) && act("POST", "/suspend", {})}>
                Suspend
              </button>
            )}
            <button type="button" className="ua-dev__btn ua-dev__btn--danger" disabled={busy}
                    onClick={() => window.confirm(`Delete ${d.name}'s account? It stops at once, is kept inactive for 30 days, then removed for good with its keys, hooks and logs.`) && act("DELETE", "")}>
              Delete
            </button>
            {busy && <span className="ua-dev__busy" role="status">Saving…</span>}
          </div>
        </>
      )}
      {error && <p className="ua-dev__error" role="alert">{error}</p>}
    </li>
  );
}

export default function DeveloperAccountsPanel() {
  const { orgs } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const sortedOrgs = [...(orgs ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  const load = useCallback(async () => {
    try { setList((await apiFetch("/api/v1/developer-accounts")).data.developers); setError(null); }
    catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const count = (s) => (list ?? []).filter((d) => d.status === s).length;
  const live = (list ?? []).filter((d) => d.status !== "deleted").length;
  const shown = [...(list ?? [])].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9));

  return (
    <div className="ua-dev">
      <header className="ua-dev__masthead">
        {list && (
          <dl className="ua-dev__kpis">
            <div className="ua-dev__kpi"><dt>Accounts</dt><dd>{live}</dd></div>
            <div className="ua-dev__kpi ua-dev__kpi--wait"><dt>Awaiting approval</dt><dd>{count("pending")}</dd></div>
            <div className="ua-dev__kpi ua-dev__kpi--ok"><dt>Approved</dt><dd>{count("approved")}</dd></div>
          </dl>
        )}
        <p className="ua-dev__lede">
          People who signed up on <a href="/developers" target="_blank" rel="noreferrer">/developers</a>.
          An approved account reads the chosen organisations&rsquo; sensor job events, technicians&rsquo; contact details included.
        </p>
      </header>

      {error && <p className="ua-dev__error" role="alert">{error}</p>}
      {!list && !error && <p className="ua-dev__note" role="status">Loading accounts…</p>}
      {list && list.length === 0 && <p className="ua-dev__note">Nobody has signed up yet.</p>}
      {shown.length > 0 && (
        <ul className="ua-dev__list">
          {shown.map((d) => <Row key={d.id} d={d} orgs={sortedOrgs} onDone={load} />)}
        </ul>
      )}
    </div>
  );
}
