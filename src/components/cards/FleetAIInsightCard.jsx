// The organisation's brief, at the foot of the left sidebar.
//
// Redesigned 2026-10-15 (Hallmark, component scope):
//
//   · Risk is a tinted badge in the head, beside the title, where it is read
//     first — not a coloured "↗ Risk:" line under the text.
//   · The brief is held to four lines with "Show more", where it used to
//     scroll inside the card. The card is pinned at the sidebar's foot, so
//     its height is taken from the menu above it; a toggle the operator
//     chooses beats a second scrollbar inside the first.
//   · Loading is three placeholder lines in the brief's own shape, so the
//     foot does not jump when the brief lands.
//   · The local fallback says what it is. "Fleet summary", and an
//     "AI unavailable" note where the time would be: it is the same counts
//     in fixed sentences, written whenever the server has no brief.
//
// Icons back, 2026-10-15 (operator: "return the icons… apply them with
// caution"). Four, each where it carries meaning a word alone does not: the
// sparkles that mark an AI brief (and only an AI brief), a shape per risk
// level so the badge reads without its colour, a clock on the time, and the
// chevron that says which way Show more goes. Tabler, like the rest of the app.
//
// One unit at a time, 2026-10-19 (operator: "the fleet ai insight should be
// for individual car, that i click on the map"). With a unit picked the card
// speaks for that unit; with none it is the fleet's. The title stays "Fleet AI
// Insight" either way (operator: "the title should remain as it was").
//
// The unit's insight, 2026-10-20 (operator: "make it smart by giving it memory
// and access to data … it should run on the background and when a unit is
// clicked it should be instantaneous"). The server writes each unit's insight
// in the background from fourteen days of its records and its own earlier
// insights (fleet-server vehicles/vehicle-insight); a pick reads the stored
// one at once: the headline, up to three findings and one action. The day's
// sentence (vehicles/:id/brief, fresh per pick) follows underneath as "Today".
//
// The fleet's alone, 2026-12-09 (operator: "not llm request per each unit but
// rather ensure that a fleet summary is given and update every 30 minutes").
// A pick no longer turns the card to the unit: it is the fleet's brief at all
// times, which the server rewrites every thirty minutes, and no unit asks the
// model (the unit panel's "Today" line is written from its readings).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./FleetAIInsightCard.css";
import { getFleetInsight } from "../../api/fleetInsight";
import { useApiData } from "../../hooks/useApiData";
import LoadError from "../shared/LoadError";

// A different shape per level, so the badge reads without its colour.
const RISK_ICON = { Low: "shield-check", Medium: "alert-triangle", High: "alert-octagon" };
const riskWord = (r) => (r ? r.charAt(0).toUpperCase() + r.slice(1).toLowerCase() : null);

// The server regenerates each org's AI brief in the background and
// always answers from memory, so refreshing here is instant. Poll every
// 5 min: the server rewrites each brief every 30 (2026-12-09), and asking
// within its 15-minute window is what keeps this org on its refresh list.
// The SWR cacheKey means every render paints from the last-known brief with
// no flicker.
const REFRESH_MS = 5 * 60_000;

/** Whether the operator has opened the summary. Shut is the default. */
const OPEN_KEY = "ft-fleet-summary-open";

const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });

/* The head's mark. Sparkles only when the model wrote the brief; the
   fixed-sentence summary gets a plain info mark, so the AI sign is never
   worn by text no model touched. */
function Mark({ ai }) {
  return <i className={`ti ti-${ai ? "sparkles" : "info-circle"} fai-mark`} aria-hidden="true" />;
}

function Head({ ai, risk, title, open, onToggle, bodyId }) {
  const r = RISK_ICON[risk] ? risk : null;
  /* The risk badge stays visible while the card is shut. It is the one thing
     here worth seeing without reading: a High on a folded card is why you
     would open it. Hiding it would make folding the card cost information
     rather than space. */
  const inner = (
    <>
      <Mark ai={ai} />
      {/* Only the server's brief is the model's. The local fallback is the
          same counts in fixed sentences, and is titled as what it is. */}
      <h3 className="fai-title">{title}</h3>
      {r && (
        <span className="fai-risk" data-risk={r.toLowerCase()} title={`Risk: ${r}`}>
          <i className={`ti ti-${RISK_ICON[r]}`} aria-hidden="true" />
          {r}
        </span>
      )}
    </>
  );
  if (!onToggle) return <header className="fai-head">{inner}</header>;
  return (
    <header className="fai-head">
      <button
        type="button"
        className="fai-head-btn"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        title={open ? "Hide the fleet summary" : "Show the fleet summary"}
      >
        {inner}
        <i className={`ti ti-chevron-${open ? "up" : "down"} fai-head-chev`} aria-hidden="true" />
      </button>
    </header>
  );
}

function Skeleton({ cardClass }) {
  return (
    <section className={cardClass} aria-busy="true" aria-label="Fleet AI insight, loading">
      <Head ai title="Fleet AI Insight" />
      <div className="fai-skeleton" aria-hidden="true">
        <span /><span /><span />
      </div>
    </section>
  );
}

/** Folded to a few lines with Show more, measured rather than guessed. */
function useFold(deps) {
  const ref = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  // A new brief starts folded again.
  useEffect(() => { setExpanded(false); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  // "Show more" only when the fold actually hides something. Measured folded,
  // when the text changes and when the window does (the sidebar's width
  // follows it). No ResizeObserver, as elsewhere in this app.
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (!el || el.classList.contains("fai-body--open")) return;
      const next = el.scrollHeight > el.clientHeight + 1;
      setClamped((prev) => (prev === next ? prev : next));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [...deps, expanded]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ref, expanded, setExpanded, clamped };
}

function Foot({ meta, fold, bodyId }) {
  return (
    <footer className="fai-foot">
      <span className="fai-meta">{meta}</span>
      {(fold.clamped || fold.expanded) && (
        <button
          type="button"
          className="fai-more"
          aria-expanded={fold.expanded}
          aria-controls={bodyId}
          onClick={() => fold.setExpanded((v) => !v)}
        >
          {fold.expanded ? "Show less" : "Show more"}
          <i className={`ti ti-chevron-${fold.expanded ? "up" : "down"}`} aria-hidden="true" />
        </button>
      )}
    </footer>
  );
}

/** The fleet's brief, whatever unit is picked on the map. */
export default function FleetAIInsightCard({ companyId, className = "" }) {
  const cardClass = `fleet-ai-card${className ? ` ${className}` : ""}`;
  return <FleetBrief companyId={companyId} cardClass={cardClass} />;
}

/* ── the fleet's brief ───────────────────────────────────────────────────── */

function FleetBrief({ companyId, cardClass }) {
  const { data: insight, loading, error, retry } = useApiData(
    () => getFleetInsight({ companyId }),
    [companyId],
    { cacheKey: `ft-ai-insight:${companyId}` }
  );

  useEffect(() => {
    const t = setInterval(retry, REFRESH_MS);
    return () => clearInterval(t);
  }, [retry]);

  const msg = insight?.msg ?? "";
  const fold = useFold([msg, loading]);
  const bodyId = `fai-body-${companyId ?? "org"}`;

  /* Shut by default (operator, 11 Dec 2026: declutter the sidebar). The brief
   * is reference, not a control: it is read when somebody wants the picture,
   * and it was holding the foot of every sidebar open to four lines of text.
   *
   * The choice is remembered across sessions and across organisations — it is
   * a preference about this card, not about one fleet — so an operator who
   * works from the brief opens it once.
   *
   * It is still FETCHED while shut, deliberately. Asking inside the server's
   * 15-minute window is what keeps this organisation on the brief's refresh
   * list (see REFRESH_MS above), so a shut card must not stop the asking, or
   * opening it later would show a stale brief and start the clock again. */
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; }
  });
  const toggle = () => setOpen((v) => {
    const next = !v;
    try { localStorage.setItem(OPEN_KEY, next ? "1" : "0"); } catch { /* private mode */ }
    return next;
  });

  if (error) {
    return (
      <div className={cardClass}>
        <LoadError label="Fleet AI insight" onRetry={retry} />
      </div>
    );
  }
  if (!loading && !insight) return null;
  /* Shut, the card is its own header and nothing else — so a brief still
     loading shows the header rather than three placeholder lines inside a
     card nobody has opened. */
  if ((loading || !insight) && !open) {
    return (
      <section className={`${cardClass} fleet-ai-card--shut`} aria-label="Fleet summary">
        <Head ai title="Fleet summary" open={false} onToggle={toggle} bodyId={bodyId} />
      </section>
    );
  }
  if (loading || !insight) return <Skeleton cardClass={cardClass} />;

  // Not the model's: the browser's own summary (`local`), or the server's
  // facts-only brief, which it sends whenever the model failed or its reply
  // was rejected (`source: "facts"`).
  const notAi = insight.local || insight.source === "facts";
  const title = notAi ? "Fleet summary" : "Fleet AI Insight";

  return (
    <section
      className={`${cardClass}${open ? "" : " fleet-ai-card--shut"}`}
      data-local={notAi ? "" : undefined}
      aria-label={title}
    >
      <Head ai={!notAi} risk={riskWord(insight.risk)} title={title} open={open} onToggle={toggle} bodyId={bodyId} />

      {!open ? null : <>
      {/* The brief alone. The card used to open with an "N/M active:" ratio
          (engines on over the fleet that reports), but the first sentence of
          the brief already says how the fleet is running — online, in transit,
          idling, parked — and those are the counts an operator acts on. The
          ratio only invited the question of which of the two numbers to trust. */}
      <p ref={fold.ref} id={bodyId} className={`fai-body${fold.expanded ? " fai-body--open" : ""}`}>
        {msg}
      </p>

      <Foot
        fold={fold}
        bodyId={bodyId}
        meta={insight.generatedAt
          ? <><i className="ti ti-clock" aria-hidden="true" />{`${notAi ? "AI unavailable · " : ""}Updated ${clock(insight.generatedAt)}`}</>
          : notAi ? "AI unavailable" : null}
      />
      </>}
    </section>
  );
}

