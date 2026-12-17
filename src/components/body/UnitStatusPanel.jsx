/*
 * Users › IAM › Unit Status (operator, 9 Dec 2026): "a page where admin can
 * view the status of the units as per the organization — the vss status, if
 * dashcams are installed or not, and if they have connected to the server",
 * with a green dot for online, grey for offline with its last-online time,
 * and red for anything over a week, plus the same thing as a file.
 *
 * Read-only: fleet-server /api/v1/vss/unit-status (api/unitStatus). One
 * organisation at a time, because the server's route is per organisation and
 * the access checks are too — the picker opens on the one the admin is in.
 *
 * ## Two dots per row, deliberately
 *
 * A unit's TRACKER and its DASHCAM are different systems that fail
 * independently. The row worth finding is the one whose tracker is fine and
 * whose camera is dead, so the states are never merged into one verdict.
 *
 * ## Last connected is not live, and says so
 *
 * The camera's last-connected time comes from a nightly sweep: VSS has no bulk
 * call for it, so a full pass takes about 11.5 minutes and runs at 03:00. The
 * toolbar prints when the readings were taken, so the column is never read as
 * "now". Whether a camera is online IS live.
 *
 * ## A green dot with an old date is not a contradiction
 *
 * The dot is Wialon's connection flag — the tracker's SIM is dialled in — and
 * Last message is the newest position we hold. A box whose GPS has stopped
 * keeps talking without its fix time advancing, so it reads Online with a date
 * from months back: KCY 509U of West Kenya is connected and last fixed on
 * 13 January 2026. Both cells are right, so the DATE is marked red past a week
 * rather than the dot being changed, and the masthead counts the dates.
 *
 * ## The fuel probe column (operator, 17 Dec 2026)
 *
 * A third system that fails on its own, so a third pair of cells: whether a
 * fuel probe is fitted in Wialon, and the last frame that carried a level.
 * Over a week with nothing is red on screen AND in the Excel and PDF files —
 * the cell is marked once, as `{ text, fill }`, and every export reads that
 * same mark (utils/tableExport).
 *
 * The date goes back further than the telemetry does: the server reads it from
 * the daily rollup. KCC 386Z of Menengai, the unit this was asked for, last
 * sent a level on 28 October 2026 and still names that date.
 *
 * Laid out as its neighbour Deactivated Units (UserDeactivatedUnitsPanel).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useCompanies } from "../../context/AppContext";
import { ORG_CODE_BY_COMPANY } from "../../api/org";
import { fetchUnitStatus } from "../../api/unitStatus";
import {
  DOT_KEYS, DOT_TEXT, DOT_TONE, PROBE_TEXT, countRows, filenameSlug, filterNote,
  filterRows, isFiltering, sortRows, trackerOverdue,
} from "../../lib/unitStatusView";
import { downloadTableCsv, downloadTablePdf, exportExcelVia } from "../../utils/tableExport";
import EmptyNote from "../shared/EmptyNote";
import "./UnitStatusPanel.css";

const NAIROBI = "Africa/Nairobi";
const dayFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: NAIROBI, day: "numeric", month: "short", year: "numeric",
});
const fullFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: NAIROBI, day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hour12: false,
});

const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: NAIROBI, hour: "2-digit", minute: "2-digit", hour12: false,
});

const when = (iso) => (iso ? dayFmt.format(new Date(iso)) : "—");
const timeOnly = (iso) => (iso ? timeFmt.format(new Date(iso)) : "—");

/** Today's sweep says "Today 03:00"; an older one names its day. */
const sweepWhen = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const sameDay = dayFmt.format(d) === dayFmt.format(new Date());
  return sameDay ? `Today ${timeFmt.format(d)}` : `${dayFmt.format(d)} ${timeFmt.format(d)}`;
};
const whenFull = (iso) => (iso ? fullFmt.format(new Date(iso)) : "—");

/** The one filter that is still a single choice. */
const FITTED = [["all", "All"], ["yes", "Dashcam fitted"], ["no", "No dashcam"]];

/**
 * Several states at once (operator, 9 Dec 2026: a report of "over a week"
 * together with "never connected"). Nothing ticked means every state, so the
 * table can never go empty because the reader cleared the list.
 */
function StatePicker({ label, picked, onChange }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  // Clicking away or pressing Escape closes it, as a native select does.
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", key, true); };
  }, [open]);

  const toggle = (dot) => onChange(picked.includes(dot) ? picked.filter((d) => d !== dot) : [...picked, dot]);
  const summary = picked.length === 0 || picked.length === DOT_KEYS.length
    ? "All"
    : picked.length === 1 ? DOT_TEXT[picked[0]] : `${picked.length} selected`;

  return (
    <div className="us__picker" ref={box}>
      <span className="us__label">{label}</span>
      <button type="button" className="us__pickbtn" aria-expanded={open} aria-haspopup="true"
              onClick={() => setOpen((v) => !v)}>
        {summary}
        <i className="ti ti-chevron-down" aria-hidden="true" />
      </button>
      {open && (
        <div className="us__pickmenu" role="group" aria-label={`${label} state`}>
          {DOT_KEYS.map((dot) => (
            <label key={dot} className="us__pickitem">
              <input type="checkbox" checked={picked.includes(dot)} onChange={() => toggle(dot)} />
              <i className={`us__dot us__dot--${DOT_TONE[dot]}`} aria-hidden="true" />
              <span>{DOT_TEXT[dot]}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A probe with no reading for over a week is RED in the file as well as on the
 * screen (operator, 17 Dec 2026: "highlighted in red even when printing pdf or
 * excel"). One styled cell, `{ text, fill }`, which the CSV reads as its text,
 * the workbook fills and the PDF paints — see utils/tableExport.
 */
const RED_FILL = "#fdecea";
const RED_INK = "#b3261e";
const redIf = (bad, text) => (bad ? { text, fill: RED_FILL, color: RED_INK, bold: true } : text);
/** Over a week with nothing, or never a reading at all, on a probe that IS fitted. */
export const probeOverdue = (r) => r.probeFitted && (r.probeDot === "stale" || r.probeDot === "never");

/** A coloured dot with its state in words beside it — never colour alone. */
function State({ dot, fitted = true, words = DOT_TEXT }) {
  if (!fitted) return <span className="us__muted">—</span>;
  return (
    <span className="us__state">
      <i className={`us__dot us__dot--${DOT_TONE[dot] ?? "none"}`} aria-hidden="true" />
      {words[dot] ?? words.unknown}
    </span>
  );
}

export default function UnitStatusPanel() {
  const { orgs } = useAuth();
  const { activeCompany } = useCompanies();

  // The organisations this admin can ask about. The server refuses the rest.
  const choices = useMemo(
    () => (orgs ?? []).filter((o) => (o.permissions ?? []).includes("vehicle:read") || (o.permissions ?? []).includes("platform:admin")),
    [orgs],
  );
  // Opens on the organisation the admin is in (operator's choice), which is
  // the open company's; otherwise the first they can see.
  const hereCode = String(activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id] ?? "").toUpperCase();
  const defaultOrg = useMemo(() => {
    const here = choices.find((o) => String(o.code ?? "").toUpperCase() === hereCode);
    return (here ?? choices[0])?.id ?? null;
  }, [choices, hereCode]);

  const [chosenOrg, setChosenOrg] = useState(null);
  const orgId = choices.some((o) => o.id === chosenOrg) ? chosenOrg : defaultOrg;
  const org = choices.find((o) => o.id === orgId) ?? null;

  const [state, setState] = useState({ status: "idle", data: null, error: null });
  const [query, setQuery] = useState("");
  const [fitted, setFitted] = useState("all");
  const [tracker, setTracker] = useState([]);
  const [dashcam, setDashcam] = useState([]);
  const [file, setFile] = useState({ busy: null, error: null });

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
      const data = await fetchUnitStatus(orgId, { signal: ctl.signal });
      if (!ctl.signal.aborted) setState({ status: "done", data, error: null });
    } catch (err) {
      if (ctl.signal.aborted || err?.name === "AbortError") return;
      setState({ status: "error", data: null, error: err?.message ?? String(err) });
    }
  }, [orgId]);

  useEffect(() => { load(); return () => live.current?.abort(); }, [load]);

  const data = state.data;
  const loading = state.status === "loading";
  const filters = useMemo(() => ({ query, fitted, tracker, dashcam }), [query, fitted, tracker, dashcam]);
  const list = useMemo(() => sortRows(filterRows(data?.rows, filters)), [data, filters]);
  // Counted off the rows on screen: what a saved file is, and what the
  // "showing N of M" line reports.
  const seen = useMemo(() => countRows(list), [list]);
  /* The tiles describe the ORGANISATION and do not move when a filter does
     (operator, 9 Dec 2026). Filtering to "Camera: Online" had them read 38
     units for an organisation of 644, which reads as the fleet being that
     size. The table alone answers to the filters, and the line above it says
     how much of the fleet is on screen. */
  const all = data?.totals ?? null;
  const filtering = isFiltering(filters);
  const clearFilters = () => { setQuery(""); setFitted("all"); setTracker([]); setDashcam([]); };

  /* The file IS the filtered set — all of it when nothing is filtered, which
     is the "download all or filtered" the operator asked for. */
  const head = ["Unit", "Plate", "Tracker", "Tracker last message", "Dashcam", "Camera", "Camera last connected",
    "Fuel probe", "Probe last reported", "VSS device"];
  const body = list.map((r) => {
    const overdue = probeOverdue(r);
    const dark = trackerOverdue(r);
    return [
      r.name,
      r.registration ?? "—",
      DOT_TEXT[r.trackerDot] ?? DOT_TEXT.unknown,
      redIf(dark, whenFull(r.trackerLastAt)),
      r.dashcamFitted ? "Fitted" : "Not fitted",
      r.dashcamFitted ? (DOT_TEXT[r.vssDot] ?? DOT_TEXT.unknown) : "—",
      r.dashcamFitted ? whenFull(r.vssLastOnlineAt) : "—",
      redIf(overdue, r.probeFitted ? (PROBE_TEXT[r.probeDot] ?? PROBE_TEXT.unknown) : PROBE_TEXT.unknown),
      redIf(overdue, r.probeFitted ? whenFull(r.probeLastAt) : "—"),
      r.vssDeviceId ?? "—",
    ];
  });
  const note = filterNote(filters, org?.name);
  const slug = filenameSlug(filters, org?.code ?? org?.name);

  const exportCsv = () => downloadTableCsv({
    head, body, filenameSlug: slug,
    title: "Unit Status",
    sheetName: "Unit status",
  });
  const exportExcel = async () => {
    setFile({ busy: "excel", error: null });
    try {
      await exportExcelVia(exportCsv);
      setFile({ busy: null, error: null });
    } catch (err) {
      setFile({ busy: null, error: err?.message ?? String(err) });
    }
  };
  const exportPdf = () => {
    setFile({ busy: "pdf", error: null });
    try {
      downloadTablePdf({
        reportTitle: "Unit Status",
        sectionTitle: "Units",
        filterNote: data?.sweptAt ? `${note} · offline cameras' dates at worst from ${whenFull(data.sweptAt)}` : note,
        cards: [
          { label: "Units", value: String(seen.units) },
          { label: "Dashcam fitted", value: String(seen.fitted) },
          { label: "Cameras online", value: String(seen.vssOnline) },
          { label: "Over a week", value: String(seen.vssStale) },
          { label: "Probes overdue", value: String(seen.probeStale) },
          { label: "Trackers overdue", value: String(seen.trackerOverdue) },
        ],
        head, body, filenameSlug: slug,
      });
      setFile({ busy: null, error: null });
    } catch (err) {
      setFile({ busy: null, error: err?.message ?? String(err) });
    }
  };

  return (
    <section className="us" aria-labelledby="us-title">
      <header className="us__masthead">
        <h1 id="us-title" className="us__visually-hidden">Unit Status</h1>
        <dl className="us__kpis" aria-live="polite" aria-busy={loading}>
          <div className="us__kpi"><dd>{all ? all.units : "–"}</dd><dt>Units</dt></div>
          <div className="us__kpi"><dd>{all ? all.fitted : "–"}</dd><dt>Dashcam</dt></div>
          <div className="us__kpi us__kpi--ok"><dd>{all ? all.vssOnline : "–"}</dd><dt>Online</dt></div>
          <div className="us__kpi us__kpi--crit"><dd>{all ? all.vssStale + all.vssNever : "–"}</dd><dt>Over a week</dt></div>
          {/* The probes that have sent nothing for over a week — what the
              column was added for (operator, 17 Dec 2026). */}
          <div className="us__kpi us__kpi--crit"><dd>{all ? all.probeStale + all.probeNever : "–"}</dd><dt>Probes overdue</dt></div>
          {/* By the DATE, not the dot: a tracker with a live SIM and a stopped
              GPS reads green and has sent nothing for months (operator, 17 Dec
              2026). The dot-driven count cannot see those. */}
          <div className="us__kpi us__kpi--crit"><dd>{all ? all.trackerOverdue : "–"}</dd><dt>Trackers overdue</dt></div>
        </dl>
        <label className="us__org">
          <span className="us__label">Organisation</span>
          <select value={orgId ?? ""} onChange={(e) => setChosenOrg(e.target.value)} disabled={choices.length < 2}>
            {choices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
      </header>

      <div className="us__toolbar">
        <label className="us__search">
          <i className="ti ti-search" aria-hidden="true" />
          <span className="us__visually-hidden">Search units</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                 placeholder="Search unit, plate or device" />
        </label>
        <label className="us__filter">
          <span className="us__label">Dashcam</span>
          <select value={fitted} onChange={(e) => setFitted(e.target.value)}>
            {FITTED.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <StatePicker label="Tracker" picked={tracker} onChange={setTracker} />
        <StatePicker label="Camera" picked={dashcam} onChange={setDashcam} />
        {filtering && (
          <button type="button" className="us__clear" onClick={clearFilters}>
            <i className="ti ti-x" aria-hidden="true" /> Clear filters
          </button>
        )}
        <div className="us__tools">
          {data && (data.vssListAt || data.sweptAt) && (
            /* Two different ages, so two figures rather than one sentence
               carrying both: the camera state is minutes old, the
               last-connected times come from the 03:00 sweep. */
            <dl className="us__asof"
                title={"Camera state comes from the video server and is up to 10 minutes old. "
                  + "A camera that is online now shows the current time and is recorded as you look. "
                  + "A camera that is offline shows what the nightly sweep last read, so its date is "
                  + "at worst as old as the time shown."}>
              {data.vssListAt && (
                <div><dt>Camera state</dt><dd>{timeOnly(data.vssListAt)}</dd></div>
              )}
              {data.sweptAt && (
                /* The WORST case, not the best: the oldest reading behind the
                   offline cameras' dates. A newest would be made fresh by any
                   one camera read a moment ago. */
                <div><dt>Offline dates as old as</dt><dd>{sweepWhen(data.sweptAt)}</dd></div>
              )}
            </dl>
          )}
          <button type="button" className="us__btn" onClick={load} disabled={loading || !orgId}>
            <i className="ti ti-refresh" aria-hidden="true" /> {loading ? "Reading…" : "Refresh"}
          </button>
          <button type="button" className="us__btn" onClick={exportCsv} disabled={!body.length}>
            <i className="ti ti-file-type-csv" aria-hidden="true" /> CSV
          </button>
          <button type="button" className="us__btn" onClick={exportExcel} disabled={!body.length || file.busy}>
            <i className="ti ti-file-spreadsheet" aria-hidden="true" /> {file.busy === "excel" ? "Preparing…" : "Excel"}
          </button>
          <button type="button" className="us__btn" onClick={exportPdf} disabled={!body.length || file.busy}>
            <i className="ti ti-file-type-pdf" aria-hidden="true" /> {file.busy === "pdf" ? "Preparing…" : "PDF"}
          </button>
        </div>
      </div>

      {(state.error || file.error || (data && !data.vssReachable)) && (
        <div className="us__notices" role="alert">
          {state.error && <p className="us__error">Unit status could not be read: {state.error}</p>}
          {file.error && <p className="us__error">File not prepared: {file.error}</p>}
          {data && !data.vssReachable && (
            <p className="us__warn">
              The camera service is not answering, so the dashcam columns are unknown rather than &ldquo;no camera&rdquo;.
              The tracker columns are unaffected.
            </p>
          )}
        </div>
      )}

      <p className="us__legend">
        <span><i className="us__dot us__dot--ok" aria-hidden="true" /> {DOT_TEXT.online}</span>
        <span><i className="us__dot us__dot--muted" aria-hidden="true" /> {DOT_TEXT.quiet}, with when it last connected</span>
        <span><i className="us__dot us__dot--bad" aria-hidden="true" /> {DOT_TEXT.stale} or {DOT_TEXT.never.toLowerCase()}</span>
        <span><i className="us__dot us__dot--none" aria-hidden="true" /> {DOT_TEXT.unknown}</span>
        {/* The dot is the connection; the date is what was last heard. A box
            with a live SIM and a stopped GPS is green with a date months old. */}
        <span className="us__legendred">A date in red is over a week old</span>
      </p>

      {data && (
        <p className="us__showing">
          {filtering
            ? `Showing ${seen.units} of ${all?.units ?? seen.units} units`
            : `${all?.units ?? seen.units} units`}
        </p>
      )}

      <div className="us__tablewrap">
        {!data && loading ? (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Reading unit status" />
        ) : !data ? (
          <EmptyNote icon="ti-alert-triangle" tone="warn" title="Nothing to show" />
        ) : list.length === 0 ? (
          <EmptyNote icon={filtering ? "ti-search" : "ti-circle-check"} tone="info"
                     title={filtering ? "No matching units" : "No units"} />
        ) : (
          <table className="us__table">
            <thead>
              <tr className="us__group">
                <th colSpan={2}>Unit</th>
                <th colSpan={2} className="us__rule">Tracker</th>
                <th colSpan={3} className="us__rule">Dashcam</th>
                <th colSpan={2} className="us__rule">Fuel probe</th>
                <th className="us__rule" />
              </tr>
              <tr>
                <th>Unit</th>
                <th>Plate</th>
                <th className="us__rule">State</th>
                <th>Last message</th>
                <th className="us__rule">Fitted</th>
                <th>Camera</th>
                <th>Last connected</th>
                <th className="us__rule">State</th>
                <th>Last reported</th>
                <th className="us__rule">Device</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.vehicleId}>
                  <td className="us__unit">{r.name}</td>
                  <td>{r.registration ?? "—"}</td>
                  <td className="us__rule"><State dot={r.trackerDot} /></td>
                  <td className={trackerOverdue(r) ? "us__bad" : "us__muted"}>{when(r.trackerLastAt)}</td>
                  <td className="us__rule">{r.dashcamFitted ? "Yes" : <span className="us__muted">No</span>}</td>
                  <td><State dot={r.vssDot} fitted={r.dashcamFitted} /></td>
                  <td className="us__muted">{r.dashcamFitted ? when(r.vssLastOnlineAt) : "—"}</td>
                  <td className={`us__rule${probeOverdue(r) ? " us__bad" : ""}`}>
                    <State dot={r.probeDot} fitted={r.probeFitted} words={PROBE_TEXT} />
                  </td>
                  <td className={probeOverdue(r) ? "us__bad" : "us__muted"}>
                    {r.probeFitted ? when(r.probeLastAt) : "—"}
                  </td>
                  <td className="us__muted us__rule">{r.vssDeviceId ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
