/**
 * /developers: for people outside the company building against our events.
 *
 * Their own accounts, not fleet logins (devApi.js says why). Anyone can sign
 * up and read the docs; keys and hooks wait until the Logistics team approves
 * the account and picks its organisations (IAM › Developers).
 */

import { useCallback, useEffect, useState } from "react";
import * as dev from "./devApi";
import DeveloperDocs from "./DeveloperDocs";
import { versionLabel, copyrightLabel, buildDetail } from "../lib/version";
import "../components/screens/LoginScreen.css";
import "./DeveloperPortal.css";

const TABS = [
  ["overview", "Overview", "layout-dashboard"],
  ["keys", "API keys", "key"],
  ["hooks", "Hooks", "webhook"],
  ["activity", "Activity", "activity"],
  ["docs", "Docs", "book"],
];

const when = (iso) => (iso ? new Date(iso).toLocaleString(undefined, {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
}) : "—");

const took = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);

function ago(iso) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = useCallback(async (fn) => {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError(e.message); return undefined; } finally { setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

/** A secret or key shown the one time it exists. */
function OnceBox({ label, value, onDone }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="dev-once" role="alert">
      <p><strong>{label}</strong> Copy it now: it will not be shown again.</p>
      <div className="dev-once__row">
        <code>{value}</code>
        <button type="button" className="dev-btn" onClick={async () => {
          try { await navigator.clipboard.writeText(value); setCopied(true); } catch { /* no clipboard */ }
        }}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <button type="button" className="dev-link" onClick={onDone}>I have saved it</button>
    </div>
  );
}

// ── Signed out ────────────────────────────────────────────────────────────

function Welcome({ onSignedIn, onDocs }) {
  const [view, setView] = useState("signin");
  const [showPw, setShowPw] = useState(false);
  const { busy, error, setError, run } = useAction();
  const [form, setForm] = useState({ email: "", password: "" });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const signingUp = view === "signup";
  const ready = Boolean(form.email && form.password);
  const switchTo = (next) => { setView(next); setError(null); };

  // No mode is sent: the server starts every account on API (pull), and the
  // developer changes it on Overview once they know which way they want.
  const submit = (e) => {
    e.preventDefault();
    if (busy || !ready) return;
    run(async () => {
      const out = signingUp
        ? await dev.signUp({ email: form.email, password: form.password })
        : await dev.signIn({ email: form.email, password: form.password });
      dev.setSession(out.token);
      onSignedIn();
    });
  };

  // The fleet sign-in's own markup and classes (LoginScreen.css), so this gate
  // and that one are one design: change the fleet sign-in and this follows.
  return (
    <div className="login">
      <div className="login__shell">
        <div className="login__panel">
          <div className="login__brand">
            <img className="login__mark" src="/logo-icon.png" alt="" width="38" height="38" />
            <span className="login__wordmark">RAI GROUP</span>
          </div>

          <h1 className="login__title">{signingUp ? "Create a developer account." : "Connect your systems to the fleet."}</h1>

          <form className="login__form" onSubmit={submit} noValidate>
            <label className="login__field">
              <span className="login__label">Email</span>
              <input className="login__input" type="email" name="email" autoComplete={signingUp ? "email" : "username"} required
                     value={form.email} onChange={set("email")} disabled={busy}
                     aria-invalid={error && !signingUp ? true : undefined} aria-describedby={error ? "dev-auth-error" : undefined} />
            </label>

            <label className="login__field">
              <span className="login__label">{signingUp ? "Password, at least 10 characters" : "Password"}</span>
              <span className="login__pwwrap">
                <input className="login__input login__input--pw" type={showPw ? "text" : "password"} name="password" required
                       minLength={signingUp ? 10 : 1} autoComplete={signingUp ? "new-password" : "current-password"}
                       value={form.password} onChange={set("password")} disabled={busy}
                       aria-invalid={error && !signingUp ? true : undefined} aria-describedby={error ? "dev-auth-error" : undefined} />
                <button className="login__eye" type="button" onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw} disabled={busy}>
                  <EyeIcon off={showPw} />
                </button>
              </span>
            </label>


            <div id="dev-auth-error" className="login__error" role="alert" aria-live="polite">{error ?? ""}</div>

            <button className="login__submit" type="submit" disabled={busy || !ready} aria-busy={busy || undefined}>
              {busy ? (signingUp ? "Creating account…" : "Signing in…") : signingUp ? "Create account" : "Sign in"}
            </button>

            <button className="login__link" type="button" onClick={() => switchTo(signingUp ? "signin" : "signup")}>
              {signingUp ? "Back to sign in" : "Create a developer account"}
            </button>
          </form>

          <p className="login__foot">
            {signingUp
              ? "The Logistics team approves new accounts before keys and hooks work."
              : "Anyone can read the docs, no account needed."}
            <br />
            <button type="button" className="login__link dev-auth-docs" onClick={onDocs}>Read the docs</button>
          </p>

          <p className="login__version dev-auth-version" title={buildDetail()}>
            <span>{versionLabel()}</span><span>{copyrightLabel()}</span>
          </p>
          {/* CC BY 4.0 asks for the credit where the art is shown. Ferris is CC0. */}
          <p className="dev-credit">
            Go gopher by Renée French, Ziggy by the Zig project, both{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.
          </p>
        </div>

        <section className="login__hero" aria-label="What you get">
          <div className="login__stat dev-mascots">
            <span className="dev-mascots__row">
              <img src="/mascots/gopher.svg" alt="The Go gopher" width="34" height="40" />
              <img src="/mascots/ferris.svg" alt="Ferris, the Rust crab" width="54" height="36" />
              <img src="/mascots/ziggy.svg" alt="Ziggy, the Zig mascot" width="48" height="40" />
            </span>
          </div>

          <div className="login__hero-copy">
            <span className="login__hero-title dev-hero-title">Events by API or signed hook</span>
          </div>

          <div className="login__tags">
            <span className="login__tag login__tag--ok"><i className="ti ti-key dev-tag-ic" aria-hidden="true" />API key</span>
            <span className="login__tag login__tag--info"><i className="ti ti-webhook dev-tag-ic" aria-hidden="true" />Signed hooks</span>
            <span className="login__tag login__tag--warn"><i className="ti ti-activity dev-tag-ic" aria-hidden="true" />Delivery log</span>
          </div>
        </section>
      </div>
    </div>
  );
}

/** The fleet sign-in's eye, drawn the same way. */
function EyeIcon({ off }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.9" />
      {off ? <path d="M4 20 20 4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /> : null}
    </svg>
  );
}

/** The company's lockup, as the fleet app draws it: the tree mark in the text's
 *  own ink, RAI GROUP, then which part of it this is. */
function Brand({ href }) {
  const inner = (
    <>
      <span className="dev-brand__mark" aria-hidden="true" />
      <span className="dev-brand__word">RAI GROUP</span>
      <span className="dev-brand__part">Developers</span>
    </>
  );
  return href
    ? <a className="dev-brand" href={href}>{inner}</a>
    : <div className="dev-brand">{inner}</div>;
}

// Pick one or both. The account stores "api", "hooks" or "both"; at least one stays on,
// so unticking the only one left does nothing. Display only: both work once approved.
const MODES = [
  ["api", "API (pull)", "You call our event feed with an API key, on your schedule."],
  ["hooks", "Hooks (push)", "We POST each event to your URL as it happens, signed with your secret."],
];
const modeHas = (mode, id) => mode === id || mode === "both";
const modeWith = (mode, id, on) => {
  const api = id === "api" ? on : modeHas(mode, "api");
  const hooks = id === "hooks" ? on : modeHas(mode, "hooks");
  return api && hooks ? "both" : hooks ? "hooks" : api ? "api" : mode;
};

function ModeChoice({ value, onChange }) {
  return (
    <fieldset className="dev-modes">
      <legend>Pick one or both</legend>
      <div className="dev-modes__grid">
        {MODES.map(([id, title, text]) => {
          const on = modeHas(value, id);
          return (
            <label key={id} className={`dev-mode${on ? " is-on" : ""}`}>
              <input type="checkbox" name="mode" value={id} checked={on}
                     onChange={(e) => { const next = modeWith(value, id, e.target.checked); if (next !== value) onChange(next); }} />
              <strong><i className={`ti ${on ? "ti-square-check-filled" : "ti-square"} dev-mode__box`} aria-hidden="true" />{title}</strong>
              <span>{text}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

// ── Signed in ─────────────────────────────────────────────────────────────

function StatusBanner({ account, organisations }) {
  if (account.status === "approved") {
    return (
      <div className="dev-banner dev-banner--ok">
        <i className="ti ti-circle-check" aria-hidden="true" /><span><strong>Approved.</strong> Reads events from {organisations.map((o) => o.name).join(", ") || "no organisation yet"}.</span>
      </div>
    );
  }
  if (account.status === "suspended") {
    return <div className="dev-banner dev-banner--bad"><i className="ti ti-ban" aria-hidden="true" /><span><strong>Suspended.</strong>{account.statusNote ? ` ${account.statusNote}.` : ""} Keys and hooks are stopped. Contact the Logistics team.</span></div>;
  }
  return <div className="dev-banner dev-banner--wait"><i className="ti ti-hourglass" aria-hidden="true" /><span><strong>Awaiting approval.</strong> The Logistics team will approve your account and choose which organisations it reads. Read the docs meanwhile.</span></div>;
}

function Overview({ me, reload, goTo }) {
  const { account, health } = me;
  const { busy, error, run } = useAction();
  const setMode = (mode) => run(async () => { await dev.updateMe({ mode }); await reload(); });
  const failedTotal = health.deliveries24h.failed + health.requests24h.failed;

  return (
    <div className="dev-stack">
      <div className="dev-tiles">
        <Tile label="Hook deliveries, 24 h" value={health.deliveries24h.ok} sub="succeeded" />
        <Tile label="Failed attempts, 24 h" value={health.deliveries24h.failed} sub={`${health.deliveries24h.pending} waiting to retry`} bad={health.deliveries24h.failed > 0} />
        <Tile label="API calls, 24 h" value={health.requests24h.ok} sub={`${health.requests24h.failed} refused`} subBad={health.requests24h.failed > 0} />
        <Tile label="Last delivered" value={ago(health.lastDeliveredAt)} sub={when(health.lastDeliveredAt)} />
      </div>

      {health.lastFailure && (
        <div className="dev-card dev-card--bad">
          <p><strong>Last failure</strong> {when(health.lastFailure.at)} ({ago(health.lastFailure.at)})</p>
          <code className="dev-err-line">{health.lastFailure.error}</code>
          <button type="button" className="dev-link" onClick={() => goTo("activity")}>See all failures</button>
        </div>
      )}
      {!health.lastFailure && failedTotal === 0 && account.status === "approved" && (
        <p className="dev-muted">No failures in the last 24 hours.</p>
      )}

      <div className="dev-card">
        <h3>How you take events</h3>
        <ModeChoice value={account.mode} onChange={setMode} />
        {busy && <p className="dev-muted">Saving…</p>}
        {error && <p className="dev-error">{error}</p>}
        <ol className="dev-steps">
          <li>{me.keys.some((k) => !k.revokedAt) ? <><i className="ti ti-check dev-done" aria-label="Done" />You have an API key.</> : <>Create an <button type="button" className="dev-link" onClick={() => goTo("keys")}>API key</button>{account.mode === "hooks" ? " (for acknowledgements)." : "."}</>}</li>
          {modeHas(account.mode, "hooks") && <li>{me.hooks.length ? <><i className="ti ti-check dev-done" aria-label="Done" />{me.hooks.length} hook{me.hooks.length > 1 ? "s" : ""} set up.</> : <>Add a <button type="button" className="dev-link" onClick={() => goTo("hooks")}>hook URL</button> and verify the signature.</>}</li>}
          {modeHas(account.mode, "api") && <li>Poll <code>GET /api/v1/integrations/events</code> with your key.</li>}
          <li>Acknowledge each event with your job card number. <button type="button" className="dev-link" onClick={() => goTo("docs")}>How</button></li>
        </ol>
      </div>

      <AccountCard account={account} reload={reload} />
    </div>
  );
}

function Tile({ label, value, sub, bad, subBad }) {
  return (
    <div className={`dev-tile${bad ? " dev-tile--bad" : ""}`}>
      <span className="dev-tile__label">{label}</span>
      <span className="dev-tile__value">{value}</span>
      <span className={`dev-tile__sub${subBad ? " is-bad" : ""}`}>{sub}</span>
    </div>
  );
}

function AccountCard({ account, reload }) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState(account.name);
  const [company, setCompany] = useState(account.company ?? "");
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [done, setDone] = useState(null);

  return (
    <div className="dev-card">
      <h3>Account</h3>
      <form className="dev-row" onSubmit={(e) => { e.preventDefault(); run(async () => { await dev.updateMe({ name, company }); await reload(); setDone("Saved"); }); }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} minLength={2} required /></label>
        <label>Company<input value={company} onChange={(e) => setCompany(e.target.value)} /></label>
        <button type="submit" className="dev-btn" disabled={busy}>Save</button>
      </form>
      <form className="dev-row" onSubmit={(e) => { e.preventDefault(); run(async () => { await dev.changePassword(pw); setPw({ currentPassword: "", newPassword: "" }); setDone("Password changed"); }); }}>
        <label>Current password<input type="password" value={pw.currentPassword} onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} autoComplete="current-password" required /></label>
        <label>New password<input type="password" minLength={10} value={pw.newPassword} onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} autoComplete="new-password" required /></label>
        <button type="submit" className="dev-btn" disabled={busy}>Change password</button>
      </form>
      <p className="dev-muted">Signed in as {account.email}. Signed up {when(account.createdAt)}.</p>
      {error && <p className="dev-error">{error}</p>}
      {done && !error && <p className="dev-ok">{done}</p>}
    </div>
  );
}

function Keys({ me, reload }) {
  const approved = me.account.status === "approved";
  const { busy, error, run } = useAction();
  const [label, setLabel] = useState("");
  const [fresh, setFresh] = useState(null);

  return (
    <div className="dev-stack">
      {fresh && <OnceBox label={`Your key "${fresh.label}".`} value={fresh.key} onDone={() => setFresh(null)} />}
      <form className="dev-card dev-row" onSubmit={(e) => {
        e.preventDefault();
        run(async () => { const k = await dev.createKey(label); setFresh(k); setLabel(""); await reload(); });
      }}>
        <label>New key’s name<input value={label} onChange={(e) => setLabel(e.target.value)} required maxLength={80} placeholder="e.g. production" disabled={!approved} /></label>
        <button type="submit" className="dev-btn dev-btn--primary" disabled={busy || !approved}>Create key</button>
        {!approved && <p className="dev-muted">Keys can be created once your account is approved.</p>}
      </form>
      {error && <p className="dev-error">{error}</p>}
      <table className="dev-table">
        <thead><tr><th>Name</th><th>Key</th><th>Created</th><th>Last used</th><th /></tr></thead>
        <tbody>
          {me.keys.length === 0 && <tr><td colSpan={5} className="dev-muted">No keys yet.</td></tr>}
          {me.keys.map((k) => (
            <tr key={k.id} className={k.revokedAt ? "is-off" : ""}>
              <td>{k.label}</td>
              <td><code>{k.prefix}…</code></td>
              <td>{when(k.createdAt)}</td>
              <td>{k.lastUsedAt ? `${ago(k.lastUsedAt)}` : "never"}</td>
              <td>{k.revokedAt ? `Revoked ${when(k.revokedAt)}` : (
                <button type="button" className="dev-btn dev-btn--danger" disabled={busy}
                        onClick={() => window.confirm(`Revoke "${k.label}"? Anything using it stops at once.`) && run(async () => { await dev.revokeKey(k.id); await reload(); })}>
                  Revoke
                </button>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The pseudo hook URL the server answers itself (fleet-server TEST_HOOK_URL). */
const TEST_INBOX = "test://inbox";

function Hooks({ me, reload }) {
  const approved = me.account.status === "approved";
  const { busy, error, run } = useAction();
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState(null);
  const [tests, setTests] = useState({});

  return (
    <div className="dev-stack">
      {secret && <OnceBox label={`Signing secret for ${secret.url}.`} value={secret.secret} onDone={() => setSecret(null)} />}
      <form className="dev-card dev-row" onSubmit={(e) => {
        e.preventDefault();
        run(async () => { const h = await dev.createHook({ url }); setSecret(h); setUrl(""); await reload(); });
      }}>
        <label className="dev-grow">Hook URL<input type="text" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="http(s)://your-system.example/hooks/rai" disabled={!approved} /></label>
        <button type="button" className="dev-btn" disabled={busy || !approved} onClick={() => setUrl(TEST_INBOX)}>Use the test inbox</button>
        <button type="submit" className="dev-btn dev-btn--primary" disabled={busy || !approved}>Add hook</button>
        {!approved && <p className="dev-muted">Hooks can be added once your account is approved.</p>}
        {approved && <p className="dev-muted">No server yet? <code>{TEST_INBOX}</code> takes every delivery without sending it anywhere; watch them on the Activity tab.</p>}
      </form>
      {error && <p className="dev-error">{error}</p>}

      {me.hooks.length === 0 && <p className="dev-muted">No hooks. Events are still on the feed for your API key.</p>}
      {me.hooks.map((h) => (
        <div key={h.id} className={`dev-card dev-hook${h.active ? "" : " is-off"}`}>
          <div className="dev-hook__head">
            <code className="dev-hook__url">{h.url}</code>
            <span className={`dev-pill${h.active ? " dev-pill--ok" : ""}`}>{h.active ? "Active" : "Paused"}</span>
          </div>
          <p className="dev-muted">Events: {h.events.join(", ")}. Added {when(h.createdAt)}.</p>
          <div className="dev-hook__actions">
            <button type="button" className="dev-btn" disabled={busy || !approved}
                    onClick={() => run(async () => { const r = await dev.testHook(h.id); setTests((t) => ({ ...t, [h.id]: r })); })}>
              Send test event
            </button>
            <button type="button" className="dev-btn" disabled={busy || !approved}
                    onClick={() => window.confirm("Regenerate the signing secret? The current one stops working at once.") && run(async () => { const r = await dev.updateHook(h.id, { rotateSecret: true }); setSecret(r); })}>
              Regenerate secret
            </button>
            <button type="button" className="dev-btn" disabled={busy || !approved}
                    onClick={() => run(async () => { await dev.updateHook(h.id, { active: !h.active }); await reload(); })}>
              {h.active ? "Pause" : "Resume"}
            </button>
            <button type="button" className="dev-btn dev-btn--danger" disabled={busy}
                    onClick={() => window.confirm("Delete this hook? Nothing more is sent to it.") && run(async () => { await dev.deleteHook(h.id); await reload(); })}>
              Delete
            </button>
          </div>
          {tests[h.id] && (
            <p className={tests[h.id].ok ? "dev-ok" : "dev-error"}>
              Test {tests[h.id].ok ? "delivered" : "failed"}: {tests[h.id].status ? `HTTP ${tests[h.id].status}` : "no answer"} in {tests[h.id].durationMs} ms
              {tests[h.id].error && !tests[h.id].ok ? <code className="dev-err-line">{tests[h.id].error}</code> : null}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function Activity({ me }) {
  const [kind, setKindState] = useState(modeHas(me.account.mode, "hooks") ? "deliveries" : "requests");
  // one list serves both tables: empty it on a switch, or the other table's rows are drawn
  // in this one until the load lands (API calls have no hook, and the page went blank)
  const setKind = (k) => { if (k !== kind) { setRows([]); setBefore(null); setKindState(k); } };
  const [result, setResult] = useState("all");
  const [rows, setRows] = useState([]);
  const [before, setBefore] = useState(null);
  const [retried, setRetried] = useState({});
  const { busy, error, run } = useAction();

  const load = useCallback((more) => run(async () => {
    const q = { result, limit: 50, before: more ? before : undefined };
    const out = kind === "deliveries" ? await dev.listDeliveries(q) : await dev.listRequests(q);
    const list = kind === "deliveries" ? out.attempts : out.requests;
    setRows((r) => (more ? [...r, ...list] : list));
    setBefore(out.before);
  }), [kind, result, before, run]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(false); }, [kind, result]);

  return (
    <div className="dev-stack">
      <div className="dev-filters">
        <div className="dev-seg" role="tablist">
          <button type="button" role="tab" aria-selected={kind === "deliveries"} onClick={() => setKind("deliveries")}>Hook deliveries</button>
          <button type="button" role="tab" aria-selected={kind === "requests"} onClick={() => setKind("requests")}>API calls</button>
        </div>
        <div className="dev-seg" role="tablist">
          {[["all", "All"], ["failed", "Failed"], ["ok", "Succeeded"]].map(([id, l]) => (
            <button key={id} type="button" role="tab" aria-selected={result === id} onClick={() => setResult(id)}>{l}</button>
          ))}
        </div>
        <button type="button" className="dev-btn" onClick={() => load(false)} disabled={busy}>Refresh</button>
      </div>
      {error && <p className="dev-error">{error}</p>}

      {kind === "deliveries" ? (
        <table className="dev-table">
          <thead><tr><th>Time</th><th>Event</th><th>Hook</th><th>Try</th><th>Result</th><th>Took</th><th>Now</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && !busy && <tr><td colSpan={8} className="dev-muted">Nothing here yet.</td></tr>}
            {rows.map((a) => (
              <tr key={a.id}>
                <td title={a.at}>{when(a.at)}</td>
                <td><code>{a.event}</code><br /><span className="dev-muted dev-small">{a.eventId}</span></td>
                <td className="dev-clip" title={a.hook?.url ?? ""}><code>{a.hook?.url ? a.hook.url.replace(/^https?:\/\//, "") : "—"}</code></td>
                <td>{a.attempt}{a.manual ? " (retry)" : ""}</td>
                <td>
                  <span className={`dev-pill ${a.ok ? "dev-pill--ok" : "dev-pill--bad"}`}>{a.ok ? "OK" : "Failed"}{a.status ? ` ${a.status}` : ""}</span>
                  {a.error && <div className="dev-err-line">{a.error}</div>}
                </td>
                <td>{took(a.durationMs)}</td>
                <td>{a.delivery === "retrying" ? `Retrying ${when(a.nextAttemptAt)}` : a.delivery === "delivered" ? "Delivered" : "Stopped"}</td>
                <td>{!a.ok && (
                  <button type="button" className="dev-btn" disabled={busy || retried[a.deliveryId]}
                          onClick={() => run(async () => { await dev.retryDelivery(a.deliveryId); setRetried((r) => ({ ...r, [a.deliveryId]: true })); await load(false); })}>
                    {retried[a.deliveryId] ? "Sent" : "Retry now"}
                  </button>
                )}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <table className="dev-table">
          <thead><tr><th>Time</th><th>Call</th><th>Key</th><th>Result</th><th>Took</th></tr></thead>
          <tbody>
            {rows.length === 0 && !busy && <tr><td colSpan={5} className="dev-muted">Nothing here yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id}>
                <td title={r.at}>{when(r.at)}</td>
                <td><code>{r.method} {r.path}</code></td>
                <td><code>{me.keys.find((k) => k.id === r.keyId)?.prefix ?? "—"}…</code></td>
                <td>
                  <span className={`dev-pill ${r.ok ? "dev-pill--ok" : "dev-pill--bad"}`}>{r.status}</span>
                  {r.error && <div className="dev-err-line">{r.error}</div>}
                </td>
                <td>{took(r.durationMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {before && <button type="button" className="dev-btn" onClick={() => load(true)} disabled={busy}>Load older</button>}
      <p className="dev-muted dev-small">Kept for 30 days. Times are in your browser’s time zone.</p>
    </div>
  );
}

// ── The page ──────────────────────────────────────────────────────────────

export default function DeveloperPortal() {
  const [signedIn, setSignedIn] = useState(() => Boolean(dev.getSession()));
  const [me, setMe] = useState(null);
  const [tab, setTab] = useState("overview");
  const [loadError, setLoadError] = useState(null);

  useEffect(() => { document.title = "Developers | RAI Group"; }, []);
  useEffect(() => dev.onSessionExpired(() => { setSignedIn(false); setMe(null); }), []);

  const reload = useCallback(async () => {
    try { setMe(await dev.getMe()); setLoadError(null); } catch (e) { setLoadError(e.message); }
  }, []);
  useEffect(() => { if (signedIn) reload(); }, [signedIn, reload]);

  const signOut = () => { dev.setSession(null); setSignedIn(false); setMe(null); setTab("overview"); };

  const gate = !signedIn && tab !== "docs";

  return (
    <div className={`dev-portal app--light${gate ? " dev-portal--gate" : ""}`}>
      {!gate && (
        <header className="dev-bar">
          <Brand href="/developers" />
          {signedIn && me && (
            <nav className="dev-tabs" aria-label="Developer portal">
              {TABS.map(([id, label, icon]) => (
                <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
                  <i className={`ti ti-${icon}`} aria-hidden="true" />{label}
                </button>
              ))}
            </nav>
          )}
          <div className="dev-bar__end">
            {signedIn
              ? <><span className="dev-bar__who">{me?.account.email}</span><button type="button" className="dev-btn" onClick={signOut}>Sign out</button></>
              : <button type="button" className="dev-btn dev-btn--primary" onClick={() => setTab("overview")}>Sign in</button>}
          </div>
        </header>
      )}

      {gate
        ? <Welcome onSignedIn={() => { setSignedIn(true); setTab("overview"); }} onDocs={() => setTab("docs")} />
        : (
          <main className="dev-main">
            {!signedIn && <DeveloperDocs />}
            {signedIn && !me && (loadError ? <p className="dev-error">{loadError} <button type="button" className="dev-link" onClick={reload}>Try again</button></p> : (
              <div className="dev-loading" role="status">
                <span className="dev-loading__spinner" aria-hidden="true" />
                <span className="dev-sr">Loading your account</span>
              </div>
            ))}
            {signedIn && me && (
              <>
                {tab !== "docs" && <StatusBanner account={me.account} organisations={me.organisations} />}
                {tab === "overview" && <Overview me={me} reload={reload} goTo={setTab} />}
                {tab === "keys" && <Keys me={me} reload={reload} />}
                {tab === "hooks" && <Hooks me={me} reload={reload} />}
                {tab === "activity" && <Activity me={me} />}
                {tab === "docs" && <DeveloperDocs />}
              </>
            )}
          </main>
        )}
    </div>
  );
}
