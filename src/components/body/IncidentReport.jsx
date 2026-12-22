/**
 * One master/detail incident report, shared by the Speed and Malfunction tabs.
 *
 * ## Why one component and not two
 *
 * Both tabs ask the same two questions in the same order — "which units, this
 * day" and then "show me every case for that one" — over ledgers with the
 * same shape. SensorPanel is already 1,581 lines; two near-identical
 * master/detail reports is how it becomes 2,400 and how the two drift apart.
 * The differences are entirely in the columns and the endpoints, so those are
 * props.
 *
 * ## What the screens must not claim
 *
 * These reports are read by people deciding whether to speak to a driver, so
 * the honesty rules are part of the component, not decoration:
 *
 * - Peak speed is the peak OBSERVED. The median gap between fixes is 28 s and
 *   the true peak between two of them is unknowable.
 * - The limit is the fleet's POLICY limit, not a posted road limit. The column
 *   header says so.
 * - Duration and distance are LOWER BOUNDS — both ends of an episode are real
 *   fixes, so the real one is always at least this long.
 * - `frames` is shown, because three frames at that cadence is about a minute
 *   of evidence and the reader is entitled to know how much there was.
 * - A window that starts before capture did says so, rather than rendering a
 *   quiet zero that looks like a clean day.
 */

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { whenLabel, dateLabel, timeLabel } from "../../api/incidents";
import { readingCounts, readingName, readingValue, readingVerdict, readingsSection, withSiteVerdicts } from "../../lib/trackerReadings";
import TableToolbar from "./TableToolbar";
import TablePager, { usePager, withMore } from "./TablePager";
import { downloadTableCsv } from "../../utils/tableExport";
// PDFs on the report letterhead, named for the organisation on screen (operator, 17 Nov 2026).
import { downloadLetterheadTablePdf, makeLetterheadTablePdf } from "../../api/tableLetterheadPdf";
import { useLetterheadFleet } from "../../hooks/useLetterheadFleet";
import DetailSidebar, { DetailSidebarIdent, DetailSidebarSection } from "../shared/DetailSidebar";
import PdfPreview from "../shared/PdfPreview";
import { usePdfPreview } from "../../hooks/usePdfPreview";
import "./IncidentReport.css";
// The preview dialog's own styles (ReportsScreen.css's mvr-pv rules): this
// panel lives under Maintenance, which never loads the Reports page.
import "../screens/ReportsScreen.css";

/* Rendered by the panel that owns this report, not by the report itself — the
   window and the sort live in the panel's filter bar alongside the search and
   the Activity chips, the same place the Fuel FSL tab keeps its day picker.
   Exported so the chips and the fetch cannot name different keys. */
export const SORTS = [
  { key: "count",    label: "Most cases" },
  { key: "duration", label: "Longest" },
  { key: "peak",     label: "Most severe" },
  { key: "recent",   label: "Most recent" },
];

/* Loading, error and empty are the PANEL's, not this component's.
 *
 * They were an `.ir-empty` block and a shimmering `.ir-skel` grid of grey
 * cells — a second loading language on a screen whose other two tabs show a
 * spinner and a line of text. The skeleton also promised a shape it could not
 * keep: six rows of five, whatever the table was about to hold.
 */
const Loading = ({ label }) => (
  <div className="sp4-loading" aria-busy="true" aria-live="polite">
    <div className="sp4-spinner" />{label}
  </div>
);
const Failed = ({ children }) => <div className="sp4-error">⚠ {children}</div>;
const Empty  = ({ children }) => <div className="sp4-empty-tab">{children}</div>;

/* One cell rule for both tables: the unit registration reads as the row's
   name, a measurement is tabular and right-aligned, everything else is body
   text. Same three treatments the fuel table uses one component over.

   No stretch column any more. `.sp4-table` is width:100% and a browser shares
   the leftover width across the columns — which is what the fuel grid does,
   and what these do now that they carry eleven columns rather than seven.
   Handing the whole remainder to one column instead made every other column
   hug its content, which is the opposite of giving each of them room. */
// The first column names the row, so on a phone it is the one held at the
// left edge while the rest scroll (`.sp4-keep-table`, SensorPanel.css).
const cellClass = (c, first) =>
  first ? "sp4-reg sp4-td--pin" : c.numeric ? "sp4-num" : undefined;
/* No right-aligned headers. `.sp4-num` left-aligns its cells to match the fuel
   table, so a right-aligned header would sit over a left-aligned column. */
const headClass = (c, first) => (first ? "sp4-th--pin" : undefined);

/**
 * A column as an EXPORT column, or null if it does not belong in a file.
 *
 * Two kinds are dropped. A column with no label is chrome — the "View on map"
 * cell that ends every summary row is a button, and a button is nothing in a
 * CSV. And a column whose `render` returns an element rather than a string
 * needs a `text` twin: a pill or a row of chips has to be spelled out, and the
 * spelling is the column's own business, not this file's guesswork. Rather
 * than exporting "[object Object]" it exports nothing, which is why the
 * columns that render markup carry `text` beside `render`.
 */
const exportable = (c) => c.label && (c.text || typeof c.render === "function");

const cellText = (c, r) => {
  if (c.text) return String(c.text(r) ?? "");
  const v = c.render(r);
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
};

/** head/body for the rows currently on screen — the export IS the filtered set. */
const tableFor = (columns, rows) => {
  const cols = columns.filter(exportable);
  return { head: cols.map(c => c.label), body: rows.map(r => cols.map(c => cellText(c, r))) };
};

/**
 * The detail table for one unit.
 *
 * Its own cursor, independent of the summary's: opening a unit deep in a long
 * list must not re-fetch the list, and paging its cases must not disturb the
 * page behind it.
 */
function Detail({ unit, columns, fetchPage, range, reportTitle, exportSlug, caption, timeline = false, fetchReadings = null, actions = null }) {
  const fleet = useLetterheadFleet();

  /* The unit's tracker readings now, where the panel offers them (the Wialon view; operator,
     2026-11-27: every reading the tracker sends, with its status at the time of the report,
     before the fault history). Only on asking ("a place where we can select ... then it gets
     included"): off by default, nothing is read from Wialon until "Include tracker status now"
     is ticked; ticked, the readings show here and go into the PDF. A failed read leaves the cases. */
  const [includeReadings, setIncludeReadings] = useState(false);
  const [readings, setReadings] = useState(null);
  const [readingsState, setReadingsState] = useState("off");
  useEffect(() => {
    if (!fetchReadings || !includeReadings) { setReadings(null); setReadingsState("off"); return undefined; }
    let cancelled = false;
    setReadingsState("loading");
    fetchReadings(unit.vehicleId)
      .then((d) => { if (!cancelled) { setReadings(withSiteVerdicts(d)); setReadingsState("ready"); } })
      .catch(() => { if (!cancelled) { setReadings(null); setReadingsState("error"); } });
    return () => { cancelled = true; };
  }, [fetchReadings, includeReadings, unit.vehicleId]);
  const readingsAt = readings?.lastMessageAt ? `${dateLabel(readings.lastMessageAt)} ${timeLabel(readings.lastMessageAt)}` : null;
  const counts = readingCounts(readings?.readings);
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (nextCursor) => {
    setLoading(true);
    try {
      const res = await fetchPage({ vehicleId: unit.vehicleId, ...range, cursor: nextCursor });
      // Append on paging, replace on a fresh open.
      setRows((prev) => (nextCursor ? [...prev, ...res.rows] : res.rows));
      setCursor(res.cursor);
      setMore(res.hasNextPage);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [fetchPage, unit.vehicleId, range]);

  useEffect(() => { void load(undefined); }, [load]);

  const plate = unit.plate ?? unit.vehicleId;
  const pager = usePager(rows, unit.vehicleId);
  const lastPage = pager.page === pager.pageCount - 1;
  // The next batch is read when the last page loaded is reached, so the pager's
  // Next carries on into it: one pager everywhere, no "Load more" (2026-10-12).
  useEffect(() => {
    if (lastPage && more && !loading && !error) void load(cursor);
  }, [lastPage, more, loading, error, load, cursor]);

  return (
    <>
      {/* The unit heads the sidebar it opens in (shared/DetailSidebar); the
          panel's own × closes it. */}
      <DetailSidebarIdent
        name={plate}
        sub={`${unit.name ? `${unit.name} · ` : ""}every case in the window`}
      />
      {actions}

      {/* The same three buttons the list behind it carries, over this unit's
          cases rather than the fleet's units — somebody who opened a unit to
          read its cases is exactly the person who wants those cases in a file,
          and sending them back a level to export the summary instead would
          hand them the wrong document. */}
      <TableToolbar
        summary={<><b>{rows.length}</b> case{rows.length === 1 ? "" : "s"} loaded{more ? " so far" : ""}</>}
        note={`${plate}${unit.name ? ` · ${unit.name}` : ""} · ${caption}`}
        loading={loading}
        onReload={() => void load(undefined)}
        onCsv={() => downloadTableCsv({
          ...tableFor(columns, rows),
          filenameSlug: `${exportSlug}-${plate}`.replace(/\s+/g, "-").toLowerCase(),
        })}
        onPdf={() => downloadLetterheadTablePdf({
          ...fleet,
          reportTitle: `${reportTitle} - ${plate}`,
          sectionTitle: `${plate}, every case loaded`,
          filterNote: `${caption}. ${rows.length} case${rows.length === 1 ? "" : "s"} loaded${more ? ", more available, load them before exporting for a complete file" : ""}.`,
          cards: [
            { label: "Unit",           value: plate },
            ...(readings?.readings?.length ? [{ label: "Readings at fault now", value: String(counts.faults) }] : []),
            { label: "Cases in file",  value: String(rows.length) },
          ],
          before: readings?.readings?.length
            ? [readingsSection(readings, `Generated ${dateLabel(new Date().toISOString())} ${timeLabel(new Date().toISOString())}${readingsAt ? ` · last message ${readingsAt}` : ""}`)]
            : [],
          ...tableFor(columns, rows),
          filenameSlug: `${exportSlug}-${plate}`.replace(/\s+/g, "-").toLowerCase(),
        })}
        disabled={!rows.length && !readings?.readings?.length}
      />

      {fetchReadings && (
        <label className="dsb-rd__pick">
          <input type="checkbox" checked={includeReadings} onChange={(e) => setIncludeReadings(e.target.checked)} />
          Include tracker status now
        </label>
      )}

      {fetchReadings && includeReadings && (
        <DetailSidebarSection
          title="Tracker status now"
          aside={readingsState === "ready" && readings?.readings?.length
            ? <span className="dsb-rd__aside">{counts.faults ? `${counts.faults} fault${counts.faults === 1 ? "" : "s"}` : "No faults"}{readingsAt ? ` · last message ${readingsAt}` : ""}</span>
            : null}
        >
          {readingsState === "loading" && <Loading label="Reading the tracker…" />}
          {readingsState === "error" && <Failed>Could not read the tracker now.</Failed>}
          {readingsState === "ready" && !readings?.readings?.length && (
            <Empty>{readings?.reason === "no_tracker" ? "No tracker on this unit." : "No readings from the tracker."}</Empty>
          )}
          {readingsState === "ready" && readings?.readings?.length > 0 && (
            <table className="dsb-rd">
              <tbody>
                {[...readings.readings].sort((a, b) => (b.verdict === "fault") - (a.verdict === "fault")).map((r) => (
                  <tr key={r.id} className={r.verdict === "fault" ? "dsb-rd--fault" : r.value == null ? "dsb-rd--none" : ""}>
                    <th scope="row">{readingName(r)}</th>
                    <td className="dsb-rd__v">{readingValue(r)}</td>
                    <td className="dsb-rd__l">{r.label ?? ""}{r.verdict ? <b className={`dsb-rd__s dsb-rd__s--${r.verdict}`}>{readingVerdict(r)}</b> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DetailSidebarSection>
      )}

      {error && <Failed>Could not load this unit’s cases.</Failed>}
      {!error && loading && rows.length === 0 && <Loading label="Loading cases…" />}
      {!error && !loading && rows.length === 0 && <Empty>No cases for this unit in the window.</Empty>}

      {/* One card a case: in a sidebar's width the case table's eight or nine
          columns would scroll sideways, so the first column heads the card and
          the rest read down it as label and value. The CSV and PDF above still
          carry every column as a table. */}
      {rows.length > 0 && (
        <DetailSidebarSection title={`${rows.length} case${rows.length === 1 ? "" : "s"}${more ? " so far" : ""}`}>
          <ul className={"dsb__cards" + (timeline ? " dsb__cards--timeline" : "")}>
            {pager.pageRows.map((r) => (
              <li key={r.id} className={"dsb__card" + (timeline && !r.recoveredAt ? " dsb__card--open" : "")}>
                <div className="dsb__card-head">{columns[0].render(r)}</div>
                <dl>
                  {columns.slice(1).map((c) => (
                    <Fragment key={c.key}>
                      <dt title={c.title}>{c.label}</dt>
                      <dd>{c.render(r) ?? "-"}</dd>
                    </Fragment>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <TablePager pager={withMore(pager, more)} label="Case pages" />
        </DetailSidebarSection>
      )}
    </>
  );
}

/**
 * The rows that are going into the PDF, listed beside it.
 *
 * A reader looks at the preview and finds a unit that does not belong in the
 * report — a test rig, a unit already sold. The cross takes it out and the PDF
 * is drawn again, so the heading, the "Units in report" card and the row count
 * follow by themselves: they are counted from what is left, never typed in.
 * Nothing here touches the table on the page, and a cut row can be put back.
 */
export function PreviewRows({ rows, dropped, onCut, onRestore, onRestoreAll, subColumn }) {
  const out = dropped.size;
  /* A long report runs to fifty units and more, and cutting one meant scrolling
     for it (operator, 16 Dec 2026). This narrows the LIST only: it is a way of
     reaching a row, not a filter on the report, so the count above still reads
     against the whole report and the PDF is untouched until a cross is clicked. */
  const [find, setFind] = useState("");
  const needle = find.replace(/\s+/g, "").toLowerCase();
  const listed = needle
    ? rows.filter((r) => `${r.plate ?? ""}|${r.name ?? ""}|${subColumn ? cellText(subColumn, r) : ""}`
      .replace(/\s+/g, "").toLowerCase().includes(needle))
    : rows;
  return (
    <aside className="mvr-pv-rows" aria-label="Rows in this report">
      <div className="mvr-pv-rows__head">
        <h3 className="mvr-pv-rows__title">Rows in this report</h3>
        <p className="mvr-pv-rows__note">
          {rows.length - out} of {rows.length} kept{out ? `, ${out} taken out` : ""}
        </p>
        <div className="mvr-pv-rows__find">
          <i className="ti ti-search" aria-hidden="true" />
          <input
            type="search"
            className="mvr-pv-rows__search"
            placeholder="Find a unit…"
            aria-label="Find a unit in this list"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          {find && (
            <button type="button" className="mvr-pv-rows__findx" onClick={() => setFind("")} aria-label="Clear the search">
              <i className="ti ti-x" aria-hidden="true" />
            </button>
          )}
        </div>
        {out > 0 && (
          <button type="button" className="mvr-pv-rows__restore" onClick={onRestoreAll}>
            Put them all back
          </button>
        )}
      </div>
      <ul className="mvr-pv-rows__list">
        {needle && listed.length === 0 && (
          <li className="mvr-pv-rows__none">No unit on this report matches &ldquo;{find.trim()}&rdquo;.</li>
        )}
        {listed.map((r) => {
          const gone = dropped.has(r.vehicleId);
          const label = r.plate ?? r.name ?? r.vehicleId;
          return (
            <li key={r.vehicleId} className={"mvr-pv-rows__row" + (gone ? " mvr-pv-rows__row--out" : "")}>
              <span className="mvr-pv-rows__text">
                <span className="mvr-pv-rows__plate">{label}</span>
                {subColumn && <span className="mvr-pv-rows__sub">{cellText(subColumn, r)}</span>}
              </span>
              <button
                type="button"
                className="mvr-pv-rows__cut"
                title={gone ? `Put ${label} back` : `Take ${label} out of the report`}
                aria-label={gone ? `Put ${label} back` : `Take ${label} out of the report`}
                onClick={() => (gone ? onRestore(r.vehicleId) : onCut(r.vehicleId))}
              >
                <i className={gone ? "ti ti-arrow-back-up" : "ti ti-x"} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

export default function IncidentReport({
  orgId,
  range,              // { from, to } ISO instants — see lib/analyticsFilter rangeFor
  sort,               // one of SORTS[].key — owned by the panel's filter bar
  summaryColumns,
  detailColumns,
  fetchSummary,
  fetchDetail,
  caption,            // the .sp4-table-sub line — what these rows are, and when
  emptyLabel,
  loadingLabel,
  selectedId,
  captureStartedAt,
  reportTitle,        // names the PDF — "Sensor Monitor — Speed"
  exportSlug,         // names the file, so Speed and Malfunction don't collide
  panelTitle = "Cases", // heads the sidebar a unit opens in: "Overspeeding cases"
  timeline = false,   // the unit's cases as a -O-O- rail, newest first (Malfunction)
  search = "",        // plate or name, from the panel's search box
  filterKey = "",     // any other filter the fetchers close over (Wialon's error type): a new list when it changes
  fetchUnitReadings = null, // (vehicleId) => the unit's tracker readings now, shown before its cases (Wialon view)
  /* Ticking units, for a panel that acts on several at once (Wialon's Flag
     for repair, 22 Dec 2026): { picked: Set of vehicleIds, onTick(row),
     onTickPage(rows, add), note(row) → a line under the unit, e.g. Reported }.
     Null: no boxes, the table as it always was. */
  tick = null,
  selectionBar = null, // drawn above the table: what the ticked units can do
  unitActions = null,  // (unit) => buttons at the head of the unit's sidebar
}) {
  const fleet = useLetterheadFleet();
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unit, setUnit] = useState(null);

  /* The search goes to the SERVER, a beat after the last keystroke: the list
     is paged fifty units at a time, so filtering only what has been loaded
     would miss a unit on the next page. It is matched here as well, over the
     rows on hand, so the table narrows as you type rather than after the
     round trip — and against a server that predates `q`, which ignores it. */
  const [q, setQ] = useState(search.trim());
  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (nextCursor) => {
    setLoading(true);
    try {
      const res = await fetchSummary({ orgId, ...range, sort, q: q || undefined, cursor: nextCursor });
      setRows((prev) => (nextCursor ? [...prev, ...res.rows] : res.rows));
      setCursor(res.cursor);
      setMore(res.hasNextPage);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [fetchSummary, orgId, range, sort, q]);

  // A change of window, org or sort is a NEW list, so the open unit closes with
  // it — leaving a detail table open across a day change would show one day's
  // cases under another day's heading, and a re-sorted list is a different
  // list even when it holds the same rows.
  useEffect(() => {
    setUnit(null);
    void load(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, range.from, range.to, sort, q, filterKey]);

  /**
   * The window reaches back further than the ledger does.
   *
   * Said out loud rather than served as a quiet zero: a month that predates
   * capture is not a month with no incidents, and the difference is a fleet
   * that looks clean versus one nobody was watching yet.
   */
  const needle = search.replace(/\s+/g, "").toLowerCase();
  const shown = useMemo(
    () => (needle
      ? rows.filter((r) => `${r.plate ?? ""}|${r.name ?? ""}`.replace(/\s+/g, "").toLowerCase().includes(needle))
      : rows),
    [rows, needle],
  );
  const pager = usePager(shown, `${orgId}|${range.from}|${range.to}|${sort}|${needle}|${filterKey}`);

  /* Rows the reader took out of the PDF in the preview, by vehicle.
     They are the PDF's business only: the table on the page still shows every
     unit, and a new list (another window, sort or filter) starts over rather
     than carrying yesterday's cuts into today's report. */
  const [dropped, setDropped] = useState(() => new Set());
  useEffect(() => {
    setDropped(new Set());
  }, [orgId, range.from, range.to, sort, q, filterKey]);
  const cut = useCallback((id) => setDropped((d) => new Set(d).add(id)), []);
  const restore = useCallback((id) => setDropped((d) => { const n = new Set(d); n.delete(id); return n; }), []);
  const restoreAll = useCallback(() => setDropped(new Set()), []);
  const kept = useMemo(() => shown.filter((r) => !dropped.has(r.vehicleId)), [shown, dropped]);
  const lastPage = pager.page === pager.pageCount - 1;
  const pageAll = !!tick && pager.pageRows.length > 0 && pager.pageRows.every((r) => tick.picked.has(r.vehicleId));
  const pageSome = !!tick && pager.pageRows.some((r) => tick.picked.has(r.vehicleId));
  // As in the unit's cases: the next batch is read when the last page is reached.
  useEffect(() => {
    if (lastPage && more && !loading && !error) void load(cursor);
  }, [lastPage, more, loading, error, load, cursor]);
  /* One spec, counted from the rows that are left — so there is no second
     place where "18 units" could be written down and go stale. */
  const pdfSpec = useCallback(() => ({
    ...fleet,
    reportTitle,
    sectionTitle: `${kept.length} unit${kept.length === 1 ? "" : "s"}`,
    filterNote: `${caption}${needle ? `, matching "${search.trim()}"` : ""}.`
      + ` ${dropped.size ? `${dropped.size} unit${dropped.size === 1 ? " was" : "s were"} taken out before this file was made.` : ""}`
      + ` ${more ? "More units are available, load them before exporting for a complete file." : "Every unit in the window."}`,
    cards: [{ label: "Units in report", value: String(kept.length) }],
    ...tableFor(summaryColumns, kept),
    filenameSlug: exportSlug,
  }), [fleet, reportTitle, kept, caption, needle, search, dropped.size, more, summaryColumns, exportSlug]);

  const makePdf = useCallback(() => makeLetterheadTablePdf(pdfSpec()), [pdfSpec]);
  const preview = usePdfPreview(makePdf);

  /* Cutting a row redraws the file that is on screen. Debounced, because a
     reader cutting several in a row would otherwise start a worker per click. */
  const previewing = preview.state != null;
  useEffect(() => {
    if (!previewing) return undefined;
    const t = setTimeout(() => preview.retry(), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropped]);

  const closeUnit = useCallback(() => setUnit(null), []);
  // Stable per tab, so the open unit's cases are not read again on a re-render.
  const fetchUnitPage = useCallback((args) => fetchDetail({ orgId, ...args }), [fetchDetail, orgId]);

  const startsBeforeCapture =
    captureStartedAt && Date.parse(range.from) < Date.parse(captureStartedAt);

  /* A unit's cases open in the app's detail sidebar (operator, 2026-10-20:
     the Drivers page's panel, for Speed and Malfunction as for Alerts). They
     used to replace the list; now the list stays and another row swaps the
     unit in place. */
  const sidebar = unit && (
    <DetailSidebar
      title={panelTitle}
      label={`${panelTitle}, ${unit.plate ?? unit.vehicleId}`}
      itemKey={unit.vehicleId}
      onClose={closeUnit}
      room
    >
      <Detail
        key={unit.vehicleId}
        unit={unit}
        columns={detailColumns}
        fetchPage={fetchUnitPage}
        range={range}
        reportTitle={reportTitle}
        exportSlug={exportSlug}
        caption={caption}
        timeline={timeline}
        fetchReadings={fetchUnitReadings}
        actions={unitActions ? unitActions(unit) : null}
      />
    </DetailSidebar>
  );

  return (
    <div className="sp4-table-scroll">
      {sidebar}
      {/* The caption line and the export bar are the same row now.
          The caption was already the fuel table's own slot — one sentence
          naming what these rows are and which day they cover — and the three
          buttons belong beside it rather than in a panel header that could not
          see this window or this sort. Rendered ABOVE the loading and error
          states on purpose: Refresh is exactly what a reader wants when the
          table failed, and a bar that vanishes on failure takes the recovery
          with it. */}
      <TableToolbar
        summary={<><b>{shown.length}</b> unit{shown.length === 1 ? "" : "s"}{more ? " loaded so far" : ""}</>}
        note={caption}
        loading={loading}
        onReload={() => void load(undefined)}
        onCsv={() => downloadTableCsv({
          ...tableFor(summaryColumns, shown),
          filenameSlug: exportSlug,
        })}
        /* The PDF is looked at before it is kept (operator, 16 Dec 2026:
           "need a pdf viewer before generating"). Download, in the preview's
           head, saves the file on screen — so what was read is what is filed. */
        onPdf={() => preview.open(false)}
        disabled={!shown.length}
      />
      {preview.state && (
        <PdfPreview
          state={preview.state}
          title={reportTitle}
          caption={caption}
          edited={dropped.size}
          onRetry={preview.retry}
          onClose={preview.close}
          aside={(
            <PreviewRows
              rows={shown}
              dropped={dropped}
              onCut={cut}
              onRestore={restore}
              onRestoreAll={restoreAll}
              subColumn={summaryColumns.find((c, i) => i > 0 && exportable(c))}
            />
          )}
        />
      )}

      {error && <Failed>Could not load the report.</Failed>}
      {!error && loading && shown.length === 0 && <Loading label={loadingLabel} />}

      {error || (loading && shown.length === 0) ? null : shown.length === 0
        ? <Empty>{needle ? `No units match "${search.trim()}" on this day.` : emptyLabel}</Empty> : (
        <>
          {selectionBar}
          {/* Its own sideways scroller on a phone, so the bar above stays put. */}
          <div className="sp4-keep-table">
          <table className="sp4-table">
            <thead>
              <tr>
                {summaryColumns.map((c, i) => (
                  <th key={c.key} title={c.title} className={headClass(c, i === 0)}>
                    {tick && i === 0 ? (
                      <label className="sp4-ph-unit">
                        <input
                          type="checkbox" className="sp4-ph-tick"
                          checked={pageAll} onChange={() => tick.onTickPage(pager.pageRows, !pageAll)}
                          ref={(el) => { if (el) el.indeterminate = pageSome && !pageAll; }}
                          aria-label="Select every unit on this page"
                        />
                        <span>{c.label}</span>
                      </label>
                    ) : c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pager.pageRows.map((r) => (
                <tr
                  key={r.vehicleId}
                  /* Clickable, like every fuel row — and reachable by keyboard,
                     which the fuel table's rows are not. The chevron column that
                     used to end each row is gone: the fuel table carries no such
                     affordance and the tab strip already says "Click any row to
                     inspect", so it was a thirteenth column restating the hint. */
                  className={"sp4-tr sp4-tr--incident" + ((unit?.vehicleId ?? selectedId) === r.vehicleId ? " sp4-tr--selected" : "")}
                  tabIndex={0}
                  role="button"
                  aria-label={`Every case for ${r.plate ?? r.vehicleId}`}
                  onClick={() => setUnit(r)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setUnit(r); } }}
                >
                  {summaryColumns.map((c, i) => (
                    <td key={c.key} className={cellClass(c, i === 0)}>
                      {tick && i === 0 ? (
                        <span className="sp4-ph-unit">
                          {/* The box keeps its click to itself: the row still opens the unit. */}
                          <input
                            type="checkbox" className="sp4-ph-tick"
                            checked={tick.picked.has(r.vehicleId)}
                            onChange={() => tick.onTick(r)}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                            aria-label={`Select ${r.plate ?? r.vehicleId}`}
                          />
                          <span>
                            {c.render(r)}
                            {tick.note?.(r)}
                          </span>
                        </span>
                      ) : c.render(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <TablePager pager={withMore(pager, more)} label="Unit pages" />
        </>
      )}
    </div>
  );
}

/* The analysis strip is gone.
 *
 * It stacked seven stat tiles — Cases, Units, Open now, Worst peak, Total time,
 * Repeat units, vs previous — above a table that already carries every one of
 * those figures per unit, and it made these two tabs open on a wall of
 * aggregates while Fuel FSL, one tab to the left, opens on the rows. Three
 * tabs of one panel should not disagree about what the reader came for, and
 * what they came for is the units.
 *
 * The window note above survives, because it is not a statistic: a window that
 * predates capture has to say so, or an empty table reads as a clean day.
 * `captureStartedAt` still arrives as its own prop from the insights payload
 * the panel already fetches.
 */
