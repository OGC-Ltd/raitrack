/**
 * The Logbook PDF, edited before it is downloaded (operator, 2026-12-19:
 * "make the logbook pdf report editable"; chosen: edit before download).
 *
 * Opens down the right of the Logbook (DetailSidebar), filled with what the
 * PDF would print as it stands: the server's draft (pdf-draft), so the key
 * findings and the place names read exactly as the download would. Words may
 * change, figures may not: each finding's figure is shown, not offered.
 *
 * Only what differs from the draft is sent, and a field left as it was (or
 * emptied) prints as computed. The form lives with the page (`form` /
 * `setForm`), so closing the panel keeps the changes and the PDF button
 * prints them too.
 */

import { useEffect, useState } from "react";
import DetailSidebar from "../shared/DetailSidebar";

/** Room on the page, as the server allows (usage-review.edits EDIT_LIMITS). */
export const PDF_LIMITS = { title: 60, subject: 80, driver: 120, preparedBy: 80, findingTitle: 60, findingText: 170, place: 120, notes: 2000 };

const COVER = [
  ["title", "Report title", "Printed over the plate on page 1"],
  ["subject", "Subject", null],
  ["driver", "Driver", null],
  ["preparedBy", "Prepared by", "On the cover and every page's footer"],
];
const PLACES_SHOWN = 12;

/** The form, filled from the draft: every field as the PDF would print it. */
export function formFromDraft(draft) {
  return {
    cover: { ...draft.cover },
    findings: draft.findings.map((f) => ({ title: f.title, text: f.text })),
    places: Object.fromEntries(draft.places.map((p) => [p.id, p.name])),
    notes: "",
  };
}

/**
 * What the download sends: only the fields that differ from the draft, or
 * null when none do. An emptied field is not sent, so it prints as computed.
 */
export function editsFrom(form, draft) {
  if (!form || !draft) return null;
  const e = {};
  const changed = (v, was) => v.trim() !== (was ?? "").trim();
  for (const [k] of COVER) {
    const v = form.cover[k] ?? "";
    if (v.trim() && changed(v, draft.cover[k])) e[k] = v.trim();
  }
  const findings = draft.findings.map((f, i) => {
    const g = {};
    const t = form.findings[i]?.title ?? "", x = form.findings[i]?.text ?? "";
    if (t.trim() && changed(t, f.title)) g.title = t.trim();
    if (x.trim() && changed(x, f.text)) g.text = x.trim();
    return Object.keys(g).length ? g : null;
  });
  while (findings.length && !findings[findings.length - 1]) findings.pop();
  if (findings.length) e.findings = findings;
  const places = {};
  for (const p of draft.places) {
    const v = form.places[p.id] ?? "";
    if (v.trim() && changed(v, p.name)) places[p.id] = v.trim();
  }
  if (Object.keys(places).length) e.places = places;
  if (form.notes.trim()) e.notes = form.notes.trim();
  return Object.keys(e).length ? e : null;
}

/** How many things were changed, for the button and the panel's foot. */
export function changeCount(edits) {
  if (!edits) return 0;
  return ["title", "subject", "driver", "preparedBy", "notes"].filter((k) => k in edits).length
    + (edits.findings ?? []).reduce((n, f) => n + (f ? Object.keys(f).length : 0), 0)
    + Object.keys(edits.places ?? {}).length;
}

function Field({ label, hint, value, onChange, max, area = false, rows = 2, placeholder }) {
  const Tag = area ? "textarea" : "input";
  const near = value.length > max * 0.85;
  return (
    <label className="sp4-field urv-edit__field">
      <span className="sp4-label">{label}</span>
      <Tag className={area ? "sp4-textarea" : "sp4-input"} value={value} maxLength={max} rows={area ? rows : undefined}
           placeholder={placeholder} onChange={(ev) => onChange(ev.target.value)} />
      {(hint || near) && (
        <span className="urv-edit__hint">
          {hint}{hint && near ? " · " : ""}{near ? `${value.length} / ${max}` : ""}
        </span>
      )}
    </label>
  );
}

export default function LogbookPdfEditor({ plate, draft, draftError, form, setForm, onRetry, onClose, onDownload, busy, dlError }) {
  const [allPlaces, setAllPlaces] = useState(false);
  useEffect(() => { setAllPlaces(false); }, [draft]);

  const edits = editsFrom(form, draft);
  const n = changeCount(edits);
  const set = (fn) => setForm((f) => fn(structuredClone(f)));

  const footer = (
    <>
      <span className="urv-edit__count" aria-live="polite">{n ? `${n} change${n === 1 ? "" : "s"}` : "No changes yet"}</span>
      <button type="button" className="sp4-ghost-btn" disabled={!n || busy} onClick={() => setForm(formFromDraft(draft))}>
        <i className="ti ti-arrow-back-up" aria-hidden="true" /> Reset
      </button>
      <button type="button" className="urv-edit__go" disabled={!draft || busy} onClick={() => onDownload(edits)}>
        <i className="ti ti-file-type-pdf" aria-hidden="true" /> {busy ? "Preparing…" : "Download PDF"}
      </button>
    </>
  );

  return (
    <DetailSidebar title="Edit the PDF" label={`Edit the PDF report for ${plate}`} onClose={onClose} footer={footer}>
      {dlError && <p className="frp-warn urv-edit__err">{dlError}</p>}
      {!draft && !draftError && (
        <div className="urv-edit__wait" role="status">
          <i className="ti ti-loader-2 urv-edit__spin" aria-hidden="true" /> Reading the report…
        </div>
      )}
      {draftError && (
        <div className="urv-edit__wait">
          <p className="frp-warn">{draftError}</p>
          <button type="button" className="sp4-ghost-btn" onClick={onRetry}>Try again</button>
        </div>
      )}
      {draft && form && (
        <>
          <p className="dsb__note urv-edit__intro">
            Change the words before you download. The figures stay as measured, and anything you leave as it is prints as it would.
          </p>

          <section className="dsb__sec">
            <h3 className="dsb__h">Cover</h3>
            <div className="urv-edit__grid">
              {COVER.map(([k, label, hint]) => (
                <Field key={k} label={label} hint={hint} max={PDF_LIMITS[k]} value={form.cover[k] ?? ""}
                       placeholder={draft.cover[k] || "None on the vehicle"}
                       onChange={(v) => set((f) => { f.cover[k] = v; return f; })} />
              ))}
            </div>
          </section>

          <section className="dsb__sec">
            <h3 className="dsb__h">Key findings</h3>
            <ol className="urv-edit__findings">
              {draft.findings.map((d, i) => (
                <li key={i} className="urv-edit__finding">
                  <div className="urv-edit__stat">
                    <b>{d.stat}</b> <span>{d.statLabel}</span>
                  </div>
                  <Field label={`Finding ${i + 1}`} max={PDF_LIMITS.findingTitle} value={form.findings[i]?.title ?? ""}
                         placeholder={d.title} onChange={(v) => set((f) => { f.findings[i].title = v; return f; })} />
                  <Field label="What it says" area max={PDF_LIMITS.findingText} value={form.findings[i]?.text ?? ""}
                         placeholder={d.text} onChange={(v) => set((f) => { f.findings[i].text = v; return f; })} />
                </li>
              ))}
            </ol>
          </section>

          {draft.places.length > 0 && (
            <section className="dsb__sec">
              <h3 className="dsb__h">
                Place names
                <span className="urv-edit__aside">used in every section and on the map</span>
              </h3>
              <ul className="urv-edit__places">
                {(allPlaces ? draft.places : draft.places.slice(0, PLACES_SHOWN)).map((p) => (
                  <li key={p.id} className="urv-edit__place">
                    <span className="urv-edit__pid" aria-hidden="true">{p.id}</span>
                    <input className="sp4-input" value={form.places[p.id] ?? ""} maxLength={PDF_LIMITS.place}
                           placeholder={p.name} aria-label={`Name for place ${p.id}, ${p.name}`}
                           onChange={(ev) => { const v = ev.target.value; set((f) => { f.places[p.id] = v; return f; }); }} />
                    <span className="urv-edit__hours">{p.hours.toLocaleString("en-GB", { maximumFractionDigits: 1 })} h</span>
                  </li>
                ))}
              </ul>
              {draft.places.length > PLACES_SHOWN && (
                <button type="button" className="sp4-ghost-btn urv-edit__more" onClick={() => setAllPlaces((x) => !x)}>
                  {allPlaces ? `Show the first ${PLACES_SHOWN}` : `Show all ${draft.places.length}`}
                </button>
              )}
            </section>
          )}

          <section className="dsb__sec">
            <h3 className="dsb__h">Notes</h3>
            <Field label="Printed as the last section" area rows={5} max={PDF_LIMITS.notes} value={form.notes}
                   placeholder="Anything the reader should know: what was checked, what was asked of the driver…"
                   onChange={(v) => set((f) => { f.notes = v; return f; })} />
          </section>
        </>
      )}
    </DetailSidebar>
  );
}
