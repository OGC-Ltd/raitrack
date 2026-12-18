/*
 * IAM › Developers: approving the people who signed up on /developers.
 *
 * Drawn as the Users tab is drawn, on purpose: same masthead, state chips,
 * search, table and right-hand panel, from UserAdminPanel.css, so the two
 * rosters of IAM read as one page with two lists. Nothing here restyles a
 * ua-* class; DeveloperAccountsPanel.css adds only what Users has no part for.
 *
 * An approved account reads the chosen organisations' sensor and tracker job
 * events, which carry vehicle plates and technicians' names, emails and phone
 * numbers. That is why approval is here, for the System Administrator only,
 * and why it names the organisations explicitly instead of defaulting to all.
 *
 * Deleting stops the account at once; the server keeps it, inactive, for 30
 * days and then removes it for good (fleet-server developer.admin.ts).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { companyMark } from "../../lib/companyLogos";
import "./UserAdminPanel.css";
import "./DeveloperAccountsPanel.css";

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never");
const date = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "-");
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

/* Each developer state in the Users badge it means: approved reads as active,
   awaiting approval as pending, deleted as the red terminated badge. */
const STATES = {
  pending:   { key: "pending",    label: "Awaiting approval" },
  approved:  { key: "active",     label: "Approved" },
  suspended: { key: "suspended",  label: "Suspended" },
  deleted:   { key: "terminated", label: "Deleted" },
};
const stateOf = (d) => STATES[d.status] ?? { key: "pending", label: d.status };

const TABS = [
  { key: "all",       label: "All" },
  { key: "pending",   label: "Awaiting approval" },
  { key: "approved",  label: "Approved" },
  { key: "suspended", label: "Suspended" },
  { key: "deleted",   label: "Deleted" },
];
// Who needs a decision first; deleted accounts last.
const ORDER = { pending: 0, approved: 1, suspended: 2, deleted: 3 };

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), '
  + 'select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/* The Users panel's avatar, org mark and status badge, the same markup. */
function initialsOf(name, email) {
  const source = String(name ?? "").trim() || String(email ?? "").trim();
  if (!source) return "·";
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return source.slice(0, 2).toUpperCase();
}
function hueOf(text) {
  const source = String(text ?? "");
  let h = 0;
  for (let i = 0; i < source.length; i++) h = (h * 31 + source.charCodeAt(i)) % 360;
  return h;
}
function Avatar({ name, email }) {
  return (
    <span className="ua-avatar" aria-hidden="true" style={{ "--ua-avatar-h": hueOf(name || email) }}>
      {initialsOf(name, email)}
    </span>
  );
}
function OrgMark({ org, className = "" }) {
  const name = org?.name ?? "-";
  const mark = org ? companyMark(org) : null;
  if (mark) return <img className={"ua-orgbadge__mark " + className} src={mark} alt="" />;
  return (
    <span className={"ua-orgbadge__mark ua-orgbadge__mark--letter " + className}
          style={{ "--ua-avatar-h": hueOf(name) }} aria-hidden="true">
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
function OrgBadge({ org, id }) {
  const name = org?.name ?? id ?? "-";
  return (
    <span className="ua-orgbadge" title={name}>
      <OrgMark org={org} />
      <span className="ua-orgbadge__name">{name}</span>
    </span>
  );
}
function StatusBadge({ state }) {
  return (
    <span className={`ua-badge ua-badge--${state.key}`}>
      <span className="ua-state__dot" aria-hidden="true" />
      {state.label}
    </span>
  );
}

/* The Users panel's right-hand panel, copied whole: the slide-out timer, focus
   in and back, Tab kept inside, Escape that does not also leave IAM. */
function Drawer({ open, onClose, id, title, hint, children }) {
  /* Mounted-but-leaving. The panel has to stay in the DOM for the length of
     its slide out, and it must NOT be in the tab order while it does. */
  const [mounted, setMounted] = useState(open);
  const panelRef = useRef(null);
  const openerRef = useRef(null);

  useEffect(() => {
    if (open) { setMounted(true); return undefined; }
    if (!mounted) return undefined;
    const t = setTimeout(() => setMounted(false), 200);   // matches ua-drawer-out
    return () => clearTimeout(t);
  }, [open, mounted]);

  /* Focus lands on the first control and goes back to whatever opened the
     panel. Without the second half, dismissing it drops a keyboard user at the
     top of the document and they tab through the whole toolbar to get back. */
  useEffect(() => {
    if (!open || !mounted) return undefined;
    openerRef.current = document.activeElement;
    const first = panelRef.current?.querySelector(FOCUSABLE);
    if (first) first.focus();
    return () => {
      const back = openerRef.current;
      if (back && document.contains(back)) back.focus();
    };
  }, [open, mounted]);

  /**
   * Escape closes this, and Tab stays inside it.
   *
   * CAPTURE phase and `preventDefault`, both deliberately: UserAdminScreen
   * listens for Escape on the same document to leave the whole page, and it
   * registered first. Without this, dismissing a panel would throw the user
   * out of the roster entirely — the screen's handler reads defaultPrevented
   * and stands down.
   */
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const root = panelRef.current;
      if (!root) return;
      const stops = root.querySelectorAll(FOCUSABLE);
      if (stops.length === 0) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      // A modal covers the page behind it. Tabbing to something under the
      // scrim would move focus somewhere the pointer cannot reach.
      if (!root.contains(document.activeElement)) {
        e.preventDefault(); first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    /* Portalled to the body on purpose. A `position: fixed` panel is
       re-anchored by any ancestor carrying a transform, filter or containment
       — and this page's arrival animation puts a transform on exactly those
       ancestors. Rendered in place it would work until the first render and
       then start hanging off a scrolled container. */
    <div className={"ua-drawer-layer" + (open ? "" : " ua-drawer-layer--out")}>
      {/* The scrim closes it, which is the gesture people try first. It is
          also what makes this a modal rather than a sidebar: the roster stays
          legible behind it, and stays out of reach. */}
      <div className="ua-drawer__scrim" onClick={onClose} aria-hidden="true" />

      <aside
        className="ua-drawer"
        id={id}
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
      >
        <header className="ua-drawer__head">
          <span className="ua-drawer__heading">
            <h2 className="ua-drawer__title" id={`${id}-title`}>{title}</h2>
            {hint && <span className="ua-drawer__hint">{hint}</span>}
          </span>
          <button type="button" className="ua-drawer__close" aria-label="Close" onClick={onClose}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none"
                 stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {children}
      </aside>
    </div>,
    document.body,
  );
}

/** The right-hand panel for one account: what they asked for, then the decision. */
function Review({ d, orgs, onClose, onDone }) {
  const [picked, setPicked] = useState(d.organisationIds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const orgById = useMemo(() => new Map(orgs.map((o) => [o.id, o])), [orgs]);
  const deleted = d.status === "deleted";

  const act = async (method, path, body) => {
    setBusy(true); setError(null);
    try {
      await apiFetch(`/api/v1/developer-accounts/${d.id}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      await onDone();
      onClose();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const allOn = orgs.length > 0 && orgs.every((o) => picked.includes(o.id));

  return (
    <>
      <div className="ua-drawer__body" aria-busy={busy || undefined}>
        <section className="ua-sect">
          <h3 className="ua-sect__title">Account</h3>
          <div className="ua-acct"><StatusBadge state={stateOf(d)} /></div>
          <dl className="ua-facts">
            <dt>Email</dt><dd>{d.email}</dd>
            <dt>Company</dt><dd>{d.company || "-"}</dd>
            <dt>Wants</dt><dd>{d.mode === "both" ? "The API and hooks" : d.mode === "hooks" ? "Hooks (push)" : "The API (pull)"}</dd>
            <dt>Signed up</dt><dd>{when(d.createdAt)}</dd>
            <dt>Last sign-in</dt><dd>{when(d.lastLoginAt)}</dd>
            <dt>Uses</dt><dd>{plural(d.keys, "key")}, {plural(d.hooks, "hook")}</dd>
          </dl>
          {d.intendedUse && <p className="ua-dev__use">&ldquo;{d.intendedUse}&rdquo;</p>}
        </section>

        {deleted ? (
          <section className="ua-sect">
            <h3 className="ua-sect__title">Deleted</h3>
            <p className="ua-access__hint">
              Signed out and stopped. Kept, inactive, until {d.purgeAt ? day(d.purgeAt) : "30 days after deletion"}, then removed for good.
            </p>
          </section>
        ) : (
          <section className="ua-sect">
            <h3 className="ua-sect__title">Organisations this account may read</h3>
            <p className="ua-access__hint">Their events carry technicians&rsquo; names, emails and phone numbers.</p>
            <button type="button" className="ua-org__select-all" role="checkbox" aria-checked={allOn}
                    disabled={busy} onClick={() => setPicked(allOn ? [] : orgs.map((o) => o.id))}>
              <span className="ua-box" aria-hidden="true" />
              {allOn ? "Clear all" : "Select all"}
              <span className="ua-org__select-count">{picked.length} of {orgs.length}</span>
            </button>
            <ul className="ua-orgs">
              {orgs.map((o) => {
                const on = picked.includes(o.id);
                const was = d.status === "approved" && d.organisationIds.includes(o.id);
                return (
                  <li className={"ua-org" + (on ? " ua-org--on" : "")} key={o.id}>
                    <button type="button" className="ua-org__toggle" role="checkbox" aria-checked={on}
                            onClick={() => toggle(o.id)} disabled={busy}>
                      <span className="ua-box" aria-hidden="true" />
                      <OrgMark org={orgById.get(o.id)} className="ua-org__mark" />
                      <span className="ua-org__name">{o.name}</span>
                      {was && !on && <span className="ua-org__going">removing</span>}
                      {!was && on && d.status === "approved" && <span className="ua-org__here">adding</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <footer className="ua-drawer__foot">
        {error && <p className="ua-drawer__error" role="alert">{error}</p>}
        {!deleted && (
          <div className="ua-drawer__acts">
            <button type="button" className="ua-action ua-action--danger" disabled={busy}
                    onClick={() => window.confirm(`Delete ${d.name}'s account? It stops at once, is kept inactive for 30 days, then removed for good with its keys, hooks and logs.`) && act("DELETE", "")}>
              Delete
            </button>
            {d.status !== "suspended" && (
              <button type="button" className="ua-tbtn" disabled={busy}
                      onClick={() => window.confirm(`Suspend ${d.name}? Their keys and hooks stop at once.`) && act("POST", "/suspend", {})}>
                Suspend
              </button>
            )}
            <button type="button" className="ua-submit ua-submit--inline" disabled={busy || picked.length === 0}
                    onClick={() => act("POST", "/approve", { organisationIds: picked })}>
              {busy ? "Saving…" : d.status === "approved" ? "Save organisations" : "Approve"}
            </button>
          </div>
        )}
      </footer>
    </>
  );
}

export default function DeveloperAccountsPanel() {
  const { orgs } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const searchRef = useRef(null);
  const sortedOrgs = useMemo(() => [...(orgs ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [orgs]);
  const orgById = useMemo(() => new Map(sortedOrgs.map((o) => [o.id, o])), [sortedOrgs]);

  const load = useCallback(async () => {
    try { setList((await apiFetch("/api/v1/developer-accounts")).data.developers); setError(null); }
    catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const all = useMemo(() => list ?? [], [list]);
  const counts = useMemo(() => {
    const c = { all: all.length };
    for (const d of all) c[d.status] = (c[d.status] ?? 0) + 1;
    return c;
  }, [all]);
  const q = query.trim().toLowerCase();
  const shown = all
    .filter((d) => tab === "all" || d.status === tab)
    .filter((d) => !q || [d.name, d.email, d.company].some((v) => String(v ?? "").toLowerCase().includes(q)))
    .sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || String(b.createdAt).localeCompare(String(a.createdAt)));
  const filtering = tab !== "all" || q !== "";
  const open = all.find((d) => d.id === openId) ?? null;
  // Kept through the slide-out, so the panel does not empty as it leaves.
  const lastOpen = useRef(null);
  if (open) lastOpen.current = open;
  const inDrawer = open ?? lastOpen.current;
  const close = useCallback(() => setOpenId(null), []);

  return (
    <div className="ua-page">
      <div className="ua-page__inner">
        <header className="ua-masthead">
          <div className="ua-masthead__head">
            <h1 className="ua-masthead__title">Developers</h1>
            {list && (
              <p className="ua-masthead__roll">
                <span className="ua-badge ua-badge--active">
                  <span className="ua-state__dot" aria-hidden="true" />
                  {counts.approved ?? 0} approved
                </span>
                <span className="ua-badge ua-badge--pending">
                  <span className="ua-state__dot" aria-hidden="true" />
                  {counts.pending ?? 0} awaiting approval
                </span>
                {filtering && <span className="ua-masthead__showing">{shown.length} of {all.length} shown</span>}
              </p>
            )}
          </div>
          <span className="ua-dev__from">
            Signed up on <a className="ua-dev__portal" href="/developers" target="_blank" rel="noreferrer">the developer portal</a>
          </span>
        </header>

        <div className="ua-toolbar ua-dev__toolbar">
          <div className="ua-toolbar__right">
            <div className="ua-search">
              <svg className="ua-search__icon" width="13" height="13" viewBox="0 0 24 24"
                   fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input ref={searchRef} className="ua-search__input" type="search" value={query}
                     onChange={(e) => setQuery(e.target.value)}
                     onKeyDown={(e) => { if (e.key === "Escape" && query) { e.stopPropagation(); setQuery(""); } }}
                     placeholder="Search name, email or company" aria-label="Search developers" autoComplete="off" />
              {query && (
                <button type="button" className="ua-search__clear"
                        onClick={() => { setQuery(""); searchRef.current?.focus(); }}>
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="ua-filters">
          <div className="ua-filter-group">
            <span className="ua-filter-label" id="ua-dev-state">State</span>
            <div className="ua-chips" role="group" aria-labelledby="ua-dev-state">
              {TABS.map((t) => {
                const n = counts[t.key] ?? 0;
                return (
                  <button key={t.key} type="button"
                          className={"ua-chip" + (tab === t.key ? " ua-chip--on" : "")}
                          aria-pressed={tab === t.key}
                          disabled={n === 0 && tab !== t.key}
                          onClick={() => setTab(t.key)}>
                    {t.label}<span className="ua-chip__n">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {error && <p className="ua-drawer__error" role="alert">{error}</p>}
        {!list && !error && (
          <div className="ua-dev__loading" role="status">
            <span className="ua-dev__spinner" aria-hidden="true" />
            <span className="ua-dev__sr">Loading developer accounts</span>
          </div>
        )}
        {list && all.length === 0 && (
          <div className="ua-nomatch"><p className="ua-nomatch__line">Nobody has signed up on the developer portal yet.</p></div>
        )}
        {list && all.length > 0 && shown.length === 0 && (
          <div className="ua-nomatch">
            <p className="ua-nomatch__line">No developer account matches.</p>
            <button type="button" className="ua-action" onClick={() => { setTab("all"); setQuery(""); }}>Clear filters</button>
          </div>
        )}
        {shown.length > 0 && (
          <section className="ua-roster">
            <div className="ua-table-scroll">
              <table className="ua-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Company</th>
                    <th>Wants</th>
                    <th>Organisations</th>
                    <th>Status</th>
                    <th>Signed up</th>
                    <th>Last sign-in</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((d) => (
                    <tr key={d.id} className={"ua-row" + (openId === d.id ? " ua-row--open" : "")}>
                      <td className="ua-row__namecell" data-label="Name">
                        <span className="ua-who">
                          <Avatar name={d.name} email={d.email} />
                          <span className="ua-row__name">{d.name}</span>
                        </span>
                      </td>
                      <td data-label="Email"><span className="ua-row__email">{d.email}</span></td>
                      <td data-label="Company">{d.company || "-"}</td>
                      <td data-label="Wants">{d.mode === "both" ? "API and hooks" : d.mode === "hooks" ? "Hooks" : "API"}</td>
                      <td data-label="Organisations">
                        {d.status !== "deleted" && d.organisationIds.length > 0 ? (
                          <span className="ua-row__orgs">
                            {d.organisationIds.map((id) => <OrgBadge key={id} id={id} org={orgById.get(id)} />)}
                          </span>
                        ) : "-"}
                      </td>
                      <td data-label="Status"><StatusBadge state={stateOf(d)} /></td>
                      <td className="ua-row__num" data-label="Signed up">{date(d.createdAt)}</td>
                      <td className="ua-row__num" data-label="Last sign-in">{d.lastLoginAt ? when(d.lastLoginAt) : "Never"}</td>
                      <td className="ua-row__actionscell" data-label="Actions">
                        <div className="ua-row__actions">
                          <button type="button" className="ua-action" onClick={() => setOpenId(d.id)}>
                            {d.status === "pending" ? "Review" : d.status === "deleted" ? "View" : "Edit"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <Drawer open={!!open} onClose={close} id="ua-dev-review"
              title={inDrawer?.name ?? ""} hint={inDrawer?.email}>
        {inDrawer && <Review key={inDrawer.id} d={inDrawer} orgs={sortedOrgs} onClose={close} onDone={load} />}
      </Drawer>
    </div>
  );
}
