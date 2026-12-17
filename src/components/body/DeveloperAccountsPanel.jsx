/*
 * IAM › Developers: approving the people who signed up on /developers.
 *
 * An approved account reads the chosen organisations' sensor job events,
 * which carry vehicle plates and technicians' names, emails and phone numbers.
 * That is why approval is here, for the System Administrator only, and why it
 * names the organisations explicitly instead of defaulting to all of them.
 */

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

const STATUS = { pending: "Awaiting approval", approved: "Approved", suspended: "Suspended" };

function Row({ d, orgs, onDone }) {
  const [picked, setPicked] = useState(d.organisationIds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const orgName = (id) => orgs.find((o) => o.id === id)?.name ?? id;

  const act = async (path, body) => {
    setBusy(true); setError(null);
    try { await apiFetch(`/api/v1/developer-accounts/${d.id}/${path}`, { method: "POST", body: JSON.stringify(body) }); await onDone(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div style={{ border: "1px solid var(--color-border)", borderRadius: 10, padding: 16, background: "var(--color-surface)", display: "grid", gap: 8 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong>{d.name}</strong>
        <span>{d.company || "No company given"}</span>
        <span style={{ color: "var(--text-secondary)" }}>{d.email}</span>
        <span style={{ marginLeft: "auto", fontWeight: 600, color: d.status === "approved" ? "var(--accent-ok)" : d.status === "suspended" ? "var(--accent-crit)" : "var(--accent-warn)" }}>
          {STATUS[d.status] ?? d.status}
        </span>
      </div>
      <div style={{ color: "var(--text-secondary)", fontSize: 13 }}>
        Wants {d.mode === "hooks" ? "hooks (push)" : "the API (pull)"} · signed up {when(d.createdAt)} · last sign-in {when(d.lastLoginAt)} · {d.keys} key{d.keys === 1 ? "" : "s"}, {d.hooks} hook{d.hooks === 1 ? "" : "s"}
        {d.status === "approved" && <> · reads {d.organisationIds.map(orgName).join(", ")}</>}
      </div>
      {d.intendedUse && <div style={{ fontSize: 14 }}>“{d.intendedUse}”</div>}

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>Organisations this account may read</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>
          {orgs.map((o) => (
            <label key={o.id} style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 14 }}>
              <input type="checkbox" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} />
              {o.name}
            </label>
          ))}
        </div>
      </fieldset>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary" disabled={busy || picked.length === 0}
                style={{ background: "var(--accent)", color: "#fff", border: 0, borderRadius: 8, padding: "7px 14px", fontWeight: 600, cursor: "pointer" }}
                onClick={() => act("approve", { organisationIds: picked })}>
          {d.status === "approved" ? "Save organisations" : "Approve"}
        </button>
        {d.status !== "suspended" && (
          <button type="button" disabled={busy}
                  style={{ background: "transparent", color: "var(--accent-crit)", border: "1px solid var(--accent-crit)", borderRadius: 8, padding: "7px 14px", fontWeight: 600, cursor: "pointer" }}
                  onClick={() => window.confirm(`Suspend ${d.name}? Their keys and hooks stop at once.`) && act("suspend", {})}>
            Suspend
          </button>
        )}
      </div>
      {error && <div style={{ color: "var(--accent-crit)" }}>{error}</div>}
    </div>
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

  const pending = (list ?? []).filter((d) => d.status === "pending").length;

  return (
    <div style={{ padding: "16px var(--maint-gutter, 20px)", display: "grid", gap: 12, maxWidth: 1000 }}>
      <p style={{ margin: 0, color: "var(--text-secondary)" }}>
        People who signed up on <a href="/developers" target="_blank" rel="noreferrer">/developers</a>.
        {list && ` ${list.length} account${list.length === 1 ? "" : "s"}, ${pending} awaiting approval.`}
        {" "}An approved account reads the chosen organisations&rsquo; sensor job events, technicians&rsquo; contact details included.
      </p>
      {error && <p style={{ color: "var(--accent-crit)" }}>{error}</p>}
      {list && list.length === 0 && <p>Nobody has signed up yet.</p>}
      {list?.map((d) => <Row key={d.id} d={d} orgs={sortedOrgs} onDone={load} />)}
    </div>
  );
}
