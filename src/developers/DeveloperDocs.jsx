/**
 * Developers › Docs. Readable without an account: someone deciding whether to
 * integrate should not have to sign up to find out how.
 */

import { useState } from "react";
import { LANGS, PULL, VERIFY, CURL, SAMPLE_EVENT } from "./docsSamples";
import { apiOrigin } from "./devApi";

function Code({ text }) {
  const [copied, setCopied] = useState(false);
  const shown = text.replaceAll("{{ORIGIN}}", apiOrigin());
  const copy = async () => {
    try { await navigator.clipboard.writeText(shown); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no clipboard */ }
  };
  return (
    <div className="dev-code">
      <button type="button" className="dev-code__copy" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      <pre><code>{shown}</code></pre>
    </div>
  );
}

function LangCode({ samples, lang }) {
  return <Code text={samples[lang]} />;
}

export default function DeveloperDocs() {
  const [lang, setLang] = useState("go");
  const origin = apiOrigin();

  return (
    <article className="dev-docs">
      <nav className="dev-docs__toc" aria-label="On this page">
        <a href="#start">Getting started</a>
        <a href="#auth">Authentication</a>
        <a href="#pull">Pull with the API</a>
        <a href="#ack">Acknowledge</a>
        <a href="#hooks">Signed hooks</a>
        <a href="#events">Events</a>
        <a href="#progress">After you acknowledge</a>
        <a href="#errors">Errors and limits</a>
      </nav>

      <div className="dev-docs__body">
        <div className="dev-docs__lang" role="tablist" aria-label="Code samples in">
          <span>Code samples in</span>
          {LANGS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={lang === id}
                    className="dev-chip" onClick={() => setLang(id)}>{label}</button>
          ))}
        </div>

        <section id="start">
          <h2>Getting started</h2>
          <ol>
            <li>Create an account on this page. The Logistics team approves it and chooses which organisations’ events it may read.</li>
            <li>Once approved, create an <strong>API key</strong>. You need one either way: it reads the feed and sends acknowledgements.</li>
            <li>Choose how events reach you:
              <ul>
                <li><strong>API (pull)</strong>: you call <code>GET /api/v1/integrations/events</code> on your own schedule.</li>
                <li><strong>Hooks (push)</strong>: add a hook URL and we POST each event to it as it happens, signed with a secret only you and we hold.</li>
              </ul>
              Both can run together; the feed always has every event, hooks or not.</li>
            <li>For each <code>event.probe.accepted</code>, open your job card and acknowledge the event with its number.</li>
          </ol>
          <p>Every event is about a sensor job a ControlTech technician has accepted: the ticket, the unit, its sensors and the technician.</p>
        </section>

        <section id="auth">
          <h2>Authentication</h2>
          <p>Send your key with every call, as <code>X-Api-Key: rk_live_…</code> or <code>Authorization: Bearer rk_live_…</code>. Keys are shown once, when you create them; we keep only a hash. Revoke a key from the Keys tab and it stops working at once.</p>
          <p>The API is at <code>{origin}/api/v1/integrations</code>.</p>
          <Code text={CURL} />
        </section>

        <section id="pull">
          <h2>Pull with the API</h2>
          <p><code>GET /events?after=&lt;cursor&gt;&amp;limit=1–500&amp;type=</code> returns events oldest first, after the cursor. Start at <code>0</code>, keep the <code>next</code> you get back, and ask again with it. <code>more: true</code> means there is another page now; otherwise wait (30 seconds is plenty) and ask again. Store the cursor and you will never miss or repeat an event.</p>
          <Code text={`{
  "status": "success",
  "data": {
    "events": [
      { "seq": "41", "eventId": "…", "event": "event.probe.accepted",
        "createdAt": "…", "acknowledged": false, "jobCardNumber": null, "data": { … } }
    ],
    "next": "41",
    "more": false
  }
}`} />
          <LangCode samples={PULL} lang={lang} />
        </section>

        <section id="ack">
          <h2>Acknowledge</h2>
          <p><code>POST /acknowledgements</code> with the <code>eventId</code> (or our <code>ticketNumber</code>) and the <code>jobCardNumber</code> you opened. You may acknowledge first without a card and again once you have one; each new card number is recorded.</p>
          <Code text={`{ "eventId": "6f1c2e0a-…", "jobCardNumber": "JC-2026-0412" }

→ { "status": "success", "data": { "result": "acknowledged" } }   // or "repeat"`} />
        </section>

        <section id="hooks">
          <h2>Signed hooks</h2>
          <p>Add a hook URL on the Hooks tab: http or https, at a public address. Every body is signed, so verify it on http too. No server yet? Use <code>test://inbox</code>: deliveries to it never leave Logistics and show on the Activity tab as answered, so you can watch events arrive before you point a hook at your own address. You get a signing secret (<code>whsec_…</code>) once; regenerate it there whenever you need to, and the old one stops at once.</p>
          <p>Each event is a <code>POST</code> of the event as JSON, with these headers:</p>
          <table className="dev-table dev-table--plain">
            <tbody>
              <tr><td><code>X-Signature</code></td><td><code>sha256=</code> and the hex HMAC-SHA256 of the exact body, keyed with your secret</td></tr>
              <tr><td><code>X-Event-Id</code></td><td>The event’s id. The same on every retry: use it to ignore repeats.</td></tr>
              <tr><td><code>X-Event-Type</code></td><td>e.g. <code>event.probe.accepted</code></td></tr>
              <tr><td><code>X-Subscription-Id</code></td><td>Which of your hooks this is</td></tr>
            </tbody>
          </table>
          <p>Answer any <strong>2xx</strong> within 10 seconds. Anything else, a timeout, or a redirect is a failure, retried after 30 s, then doubling up to every hour, for 3 days. Every attempt shows on the Activity tab with the time, the status your endpoint answered, and the error; you can retry one from there. <strong>Send test event</strong> on a hook posts a signed <code>event.ping</code> to check your verification.</p>
          <LangCode samples={VERIFY} lang={lang} />
        </section>

        <section id="events">
          <h2>Events</h2>
          <p>Every event Logistics sends. Ask for them by name on a hook, or <code>*</code> for all of them; <code>type=</code> filters the feed the same way.</p>
          <table className="dev-table">
            <thead><tr><th scope="col">Event</th><th scope="col">Sent when</th><th scope="col">Where</th></tr></thead>
            <tbody>
              <tr>
                <td><code>event.probe.accepted</code></td>
                <td>A fuel-probe fault ticket is accepted in Logistics and needs a workshop job card. Carries the ticket, the vehicle and the technician who accepted it.</td>
                <td>Feed and hooks</td>
              </tr>
              <tr>
                <td><code>event.ping</code></td>
                <td>You press <strong>Send test event</strong> on a hook. Not a real event: check your signature handling with it, then ignore it.</td>
                <td>That hook only</td>
              </tr>
            </tbody>
          </table>
          <h3><code>event.probe.accepted</code></h3>
          <p>Version 1. Fields are added, never renamed or removed, within a version. New events are added to this list before they are sent.</p>
          <Code text={SAMPLE_EVENT} />
        </section>

        <section id="progress">
          <h2>After you acknowledge</h2>
          <p>Your job card is linked to our ticket. From then on its progress moves the ticket in Logistics: in workshop, fixing, waiting on parts. When the card is released, the ticket goes to the Control Room to verify the repair. Name our ticket number (<code>RT-YYYY-NNNNN</code>) on the card as well; it links the two even without an acknowledgement.</p>
        </section>

        <section id="errors">
          <h2>Errors and limits</h2>
          <table className="dev-table dev-table--plain">
            <tbody>
              <tr><td><code>400</code></td><td>Something in the request is wrong; <code>message</code> says what.</td></tr>
              <tr><td><code>401</code></td><td>No key, an unknown key, or a revoked one.</td></tr>
              <tr><td><code>403</code></td><td>The account is awaiting approval or suspended.</td></tr>
              <tr><td><code>404</code></td><td>No event of yours matches that eventId or ticket.</td></tr>
              <tr><td><code>429</code></td><td>Too many calls; wait a minute.</td></tr>
            </tbody>
          </table>
          <p>Every call made with your key, failures included, shows on the Activity tab for 30 days.</p>
        </section>
      </div>
    </article>
  );
}
