// Desktop Drivers tab — real driver analytics from the fleet-server DB
// (/analytics/drivers). A four-cell strip reads the whole roster — drivers,
// tonnes and mileage trends, incident summary; the full-width grid compares
// the drivers, and a row opens one driver's figures in the side panel. Design mirrors the Analytics and
// Maintenance pages (cards, KPI tiles, ranked bars, Inter, --color-* tokens).

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import "./DriversScreen.css";
import { getDriversOverview, getDriverScores } from "../../api/drivers";
import { loadDashcamAlarms } from "../../api/fleetReports";
import { complianceTiles, complianceWords, DASHCAM_DAYS } from "../../lib/driverCompliance";
import { resolveOrgId, ORG_CODE_BY_COMPANY } from "../../api/org";
import { loadWeighbridgeCredit } from "../../api/weighbridgeTonnage";
import { withWeighbridgeTonnes } from "../../lib/weighbridgeTonnage";
import DriverScorecard from "./DriverScorecard";
import SupervisorScorecard from "./SupervisorScorecard";
import OperatorsView from "./OperatorsView";
import UnitDriverDaysView from "./UnitDriverDaysView";
import { hasOperators } from "../../lib/factoryOperators";
import StaffLoading from "./StaffLoading";
import TrendStat from "./TrendStat";
import { useAppSelector, useCompanies } from "../../context/AppContext";
import { pendingDriver, clearPendingDriver, driverNameMatches } from "../../lib/driverHandoff";
import { useFleetLiveShared } from "../../context/FleetLiveContext";
import { useApiData } from "../../hooks/useApiData";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import DownloadReportButton from "../shared/DownloadReportButton";
import { makeReportDoc } from "../../api/reports";
import { saveFile } from "../../api/tripReport";
import { driverDoc, driversDoc } from "../../lib/driverReportDocs";
import ErrorBoundary from "../shared/ErrorBoundary";
import LoadError from "../shared/LoadError";
import TabEmptyState from "../shared/TabEmptyState";
import { DriversIcon } from "../footer/NavIcons";
import { navLabel, peopleWords } from "../../lib/orgLabels";
import { claimSidePanel, onSidePanelClaim } from "../../lib/sidePanels";
import { fleetType, fleetTypeLabel } from "../../lib/vehicleMap";
import TablePager from "../body/TablePager";
import DateRangePicker from "../layout/DateRangePicker";

// Vehicle-type filter. A driver's type is the class of the unit on their row
// (last driven, else posted), resolved by the same fleetType the map's Fleets
// funnel uses, so "Tractor" here means the drivers of the units the map draws
// as tractors. Drivers with no unit on record get a bucket of their own rather
// than disappearing from every type: the options must sum to the roster.
const ALL_TYPES = "all";
const NO_UNIT = "__none";
const driverFleetType = (d) =>
  d.vehicle ? fleetType({ id: d.vehicle, name: d.vehicleName, vehicleType: d.vehicleType }) : NO_UNIT;
const driverTypeLabel = (kind) => (kind === NO_UNIT ? "No vehicle" : fleetTypeLabel(kind));

/** The roster's own types, biggest first — no row for a machine nobody drives. */
function driverTypeOptions(drivers) {
  const counts = new Map();
  for (const d of drivers) {
    const k = driverFleetType(d);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, label: driverTypeLabel(kind), count }))
    // "No vehicle" last whatever its size: it is a gap, not a class.
    .sort((a, b) => (a.kind === NO_UNIT) - (b.kind === NO_UNIT) || b.count - a.count || a.label.localeCompare(b.label));
}

const fmt = (n, d = 0) =>
  Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

const initialsOf = (name = "") =>
  name.split(" ").map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase() || "–";

// Rating → performance tier (drives the avatar ring + pill colour), mirroring the
// dash ManagerCard's status pill. A driver who hasn't earned any rating yet
// (score still at its 0 default) reads as "NEW", not a judgment call -- but a
// driver whose harsh driving took the rating to 0 has band "Poor" and is a
// low performer, not new (2026-10-29). Below
// "FAIR" (rating < 3) never shows a pill — the UI intentionally hides any
// "Needs Work" style label for low performers.
// The tier is a TONE name; its colour lives in DriversScreen.css, per theme.
const unrated = (d) => !(Number(d?.rating) > 0) && d?.ratingBand !== "Poor";
const ratingTier = (r = 0, band) => {
  if (r === 0 && band !== "Poor") return { label: "NEW", tone: "new" };
  if (r >= 4.5) return { label: "EXCELLENT", tone: "good" };
  if (r >= 4) return { label: "GOOD", tone: "good" };
  if (r >= 3) return { label: "FAIR", tone: "fair" };
  return { label: "", tone: "new" };
};

/**
 * A person's name, drawn as a name.
 *
 * The registry is synced from RaiFactorySuite and typed by hand for the orgs
 * the sync does not cover, so the same roster carries "JOSEPH OTIENO", "joseph
 * otieno" and "Joseph Otieno" — three spellings of one person, and a column of
 * them reads as three different kinds of record rather than one list.
 *
 * Case is REPAIRED, not forced. A word that already mixes cases is left exactly
 * as it was typed, because that is the only case a human chose on purpose —
 * "McOmbaka" and "DeSouza" survive, where a blanket `text-transform:
 * capitalize` would have kept "JOSEPH" shouting and a blanket lowercase-then-
 * capitalise would have flattened them. Hyphens and apostrophes are word
 * boundaries: "achieng'-odhiambo" is two names, not one.
 *
 * The stored value is untouched — this is a rendering, so search, sort and
 * every export still see what the server sent.
 */
const titleCase = (name = "") =>
  String(name).replace(/[^\s'’-]+/g, (w) =>
    (/[a-z]/.test(w) && /[A-Z]/.test(w))
      ? w
      : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

const fmtDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * The window a driver's figures actually cover.
 *
 * The roster is pulled over a fixed 90-day window, so "the period" as a page
 * fact is the same sentence on every row and worth no column. What differs per
 * driver is when they were ACTIVE inside it — `byDay` is only the days that
 * carry a trip — and that is the fact the grid was missing: a driver with 12
 * trips over three days and one with 12 over three months read identically.
 *
 * Taken from `details[id].byDay`, which the overview already returns in the
 * same payload as the roster, so this costs no request. Nothing is invented:
 * a driver with no activity gets no window and the cell says so.
 */
const activeWindow = (detail) => {
  const byDay = detail?.byDay ?? [];
  if (byDay.length === 0) return null;
  const from = byDay[0].day, to = byDay.at(-1).day;
  return { from, to, days: byDay.length, label: from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}` };
};

/**
 * The Analytics tab's periods (operator, 2026-12-23: "on the analytics we need
 * also to filter by period"). The 90 days the page always read stay the
 * default, and the server keeps that window warm; any other period is read on
 * demand. Fleet days (EAT), both ends included.
 */
const PERIOD_DAY = 86_400_000;
const PERIOD_MAX_DAYS = 366;
const eatToday = (now = Date.now()) => new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
function analyticsPeriods(now = Date.now()) {
  const today = eatToday(now);
  const t0 = Date.parse(`${today}T00:00:00Z`);
  const firstOfMonth = `${today.slice(0, 8)}01`;
  const lastMonthEnd = Date.parse(`${firstOfMonth}T00:00:00Z`) - PERIOD_DAY;
  return [
    { key: "90d", label: "90 days", text: "the last 90 days", from: isoDay(t0 - 89 * PERIOD_DAY), to: today },
    { key: "30d", label: "30 days", text: "the last 30 days", from: isoDay(t0 - 29 * PERIOD_DAY), to: today },
    { key: "month", label: "This month", text: "this month", from: firstOfMonth, to: today },
    { key: "last", label: "Last month", text: "last month", from: `${isoDay(lastMonthEnd).slice(0, 8)}01`, to: isoDay(lastMonthEnd) },
  ];
}
const periodDays = (p) => Math.round((Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) / PERIOD_DAY) + 1;
/** "the last 90 days", or "1 Dec – 10 Dec" for a picked range. */
const periodText = (p) => p.text ?? (p.from === p.to ? fmtDay(p.from) : `${fmtDay(p.from)} – ${fmtDay(p.to)}`);

// Roster table shows the top drivers a page at a time; the rest paginate.
const ROSTER_PAGE_SIZE = 6;

// Full driver datagrid (search + metric filter + sort + pages), mirroring
// the Maintenance grid. The metric chips rank the grid by one of the numbers.
//
// PAGES, Prev / Next — the Sensor Monitor's pager (operator, 2026-10-03).
// The rank number on each row carries the position across pages, so page two
// still reads as 16th to 30th rather than as a fresh list.
//
// The step is smaller on a phone because a row IS bigger there: the table
// becomes a stack of cards, each about 133px tall, so 15 of those is a
// ~2,000px page. The query is the same 700px the stylesheet switches on (see
// DriversScreen.css) — the step and the row shape have to change at the same
// width, or a tablet gets table rows counted out for cards.
const GRID_CARDS_QUERY = "(max-width: 700px)";
const GRID_STEP = 15;
const GRID_STEP_PHONE = 10;
// Columns that are a count the roster can be RANKED on. Sorting by one of these
// numbers the rows (1 = best by that measure, whichever way the sort runs) and
// draws a bar in that column against the roster's largest value — the gap
// between first and fifth is what a ranking is for, and a column of bare
// figures makes the reader do that subtraction row by row.
const RANKED_KEYS = new Set(["rating", "trips", "tonnes", "mileageKm", "fuelTheftCases", "overspeedingCases",
  "harshAccelerationCases", "harshBrakingCases"]);
const BAR_KEYS = new Set(["rating", "trips", "tonnes", "mileageKm"]);
const GRID_METRICS = [
  { key: "tonnes", label: "Tonnes" },
  { key: "mileageKm", label: "Mileage" },
  { key: "trips", label: "Trips" },
  { key: "rating", label: "Rating" },
];

// Driver employment status (UserStatus enum) → label + tone for the grid badge.
/* The status badge carries a TONE NAME, not a hex.
 *
 * These were three literals handed to the cell as an inline `--tone`, which
 * made the badge the one thing in the grid the theme could not reach: #22c55e
 * measures 2.3:1 on the light page and #f59e0b 2.1:1, both far under the 4.5
 * an 11px label needs, and no stylesheet could correct them because the value
 * arrived after the cascade. The name goes to a class and the colour lives in
 * DriversScreen.css, per theme, like every other colour on this page. */
const DRIVER_STATUS = {
  ACTIVE: { label: "Active", tone: "active" },
  SUSPENDED: { label: "Suspended", tone: "suspended" },
  TERMINATED: { label: "Terminated", tone: "terminated" },
};
const statusMeta = (s) => DRIVER_STATUS[s] || { label: s || "-", tone: "unknown" };

/**
 * The whole roster in one reading, for the strip at the top of the page
 * (operator, 2026-10-13: the strip covers all the drivers; one driver's
 * figures live in the side panel). Everything is summed from the overview the
 * page already holds — the roster rows for the window's totals, each driver's
 * `byDay` for the daily series — so it costs no request and agrees with the
 * grid below it to the unit.
 */
function fleetOf(drivers, details, liveVehicles) {
  const days = new Map();
  let drove = 0;
  for (const d of drivers) {
    const byDay = details?.[d.id]?.byDay ?? [];
    if (byDay.length) drove += 1;
    for (const x of byDay) {
      const cur = days.get(x.day) ?? { day: x.day, tonnes: 0, mileageKm: 0 };
      cur.tonnes += Number(x.tonnes) || 0;
      cur.mileageKm += Number(x.mileageKm) || 0;
      days.set(x.day, cur);
    }
  }
  const byDay = [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  const sum = (k) => drivers.reduce((n, d) => n + (Number(d[k]) || 0), 0);
  const involved = (k) => drivers.filter((d) => Number(d[k]) > 0).length;
  // On the road: a roster driver named on a unit whose engine is running now,
  // matched the way the panel matches a driver to their unit.
  const live = new Set(liveVehicles.filter((v) => v.driver && v.engine === "on").map((v) => v.driver));
  const rated = drivers.filter((d) => !unrated(d));
  const mix = { good: 0, fair: 0, low: 0, new: 0 };
  for (const d of drivers) {
    const r = Number(d.rating) || 0;
    mix[unrated(d) ? "new" : r >= 4 ? "good" : r >= 3 ? "fair" : "low"] += 1;
  }
  return {
    count: drivers.length,
    active: drivers.filter((d) => d.status === "ACTIVE").length,
    onRoad: drivers.filter((d) => live.has(d.fullName)).length,
    drove,
    avgRating: rated.length ? rated.reduce((n, d) => n + Number(d.rating), 0) / rated.length : null,
    mix,
    byDay,
    totals: {
      trips: sum("trips"), tonnes: sum("tonnes"), mileageKm: sum("mileageKm"),
      fuelTheftCases: sum("fuelTheftCases"), overspeedingCases: sum("overspeedingCases"),
      harshAccelerationCases: sum("harshAccelerationCases"), harshBrakingCases: sum("harshBrakingCases"),
    },
    involved: {
      theft: involved("fuelTheftCases"), speed: involved("overspeedingCases"),
      accel: involved("harshAccelerationCases"), brake: involved("harshBrakingCases"),
    },
  };
}

export default function DriversScreen() {
  const activeCompanyId = useAppSelector((a) => a.activeCompanyId);
  const { activeCompany } = useCompanies();

  // Live fleet (shared SSE stream) — powers the selected driver's realtime
  // gauges/radar. Same list the map renders, no extra request.
  const { vehicles: liveVehicles, orgId: liveOrgId } = useFleetLiveShared();

  // One batched request: roster + EVERY driver's analytics (kept warm on the
  // server). Selecting a driver is then a pure in-memory lookup — instant,
  // no per-selection fetch — and the localStorage cache repaints the whole
  // page on revisit without waiting on the network.
  const periodOptions = useMemo(() => analyticsPeriods(), []);
  const [period, setPeriod] = useState(periodOptions[0]);
  const defaultPeriod = period.key === "90d";
  const { data: freshOverview, loading, error, retry } = useApiData(
    () => getDriversOverview(defaultPeriod
      ? { companyId: activeCompanyId }
      : { companyId: activeCompanyId, from: period.from, to: period.to }),
    [activeCompanyId, period.from, period.to, defaultPeriod],
    { cacheKey: defaultPeriod ? `ft-drivers-ov:${activeCompanyId}` : `ft-drivers-ov:${activeCompanyId}:${period.from}:${period.to}` }
  );
  // A new period with nothing cached keeps the last figures on screen (same
  // company only) while it reads. Dropping them swapped the whole page for the
  // loader, which took the period picker with it mid-pick.
  const lastOverview = useRef({ company: null, data: null });
  if (freshOverview) lastOverview.current = { company: activeCompanyId, data: freshOverview };
  const serverOverview = freshOverview
    ?? (lastOverview.current.company === activeCompanyId ? lastOverview.current.data : null);

  // Cane tonnes from the weighbridge (lib/weighbridgeTonnage). The server
  // counts only the tonnage typed on a sales run, so every cane driver read
  // 0 t; each weighbridge ticket is credited to the driver of the trip the
  // truck was on, or failing that to the driver the ticket names. Read in the
  // background; the page shows the server's figures until it is in.
  const wb = useWeighbridgeCredit(activeCompanyId, serverOverview?.drivers, period);
  const overview = useMemo(
    () => withWeighbridgeTonnes(serverOverview, wb.credit),
    [serverOverview, wb.credit],
  );
  const roster = useMemo(() => overview?.drivers ?? [], [overview]);

  // Vehicle-type filter — the whole page follows it: strip, trends and grid.
  // A type the current roster no longer has (company switched, refresh) reads
  // as "all" rather than an empty page with nothing on screen saying why.
  const [typePick, setTypePick] = useState(ALL_TYPES);
  const typeOptions = useMemo(() => driverTypeOptions(roster), [roster]);
  const vehicleType = typeOptions.some((o) => o.kind === typePick) ? typePick : ALL_TYPES;
  const drivers = useMemo(
    () => (vehicleType === ALL_TYPES ? roster : roster.filter((d) => driverFleetType(d) === vehicleType)),
    [roster, vehicleType],
  );

  const [selectedId, setSelectedId] = useState(null);
  // The driver panel: opened by picking a row (operator, 2026-10-13: "when we
  // click the driver a sidebar should be populated with the details of the
  // driver and all the stats"). The first-row default selection does not open it.
  const [panelOpen, setPanelOpen] = useState(false);
  const openDriver = (id) => { setSelectedId(id); setPanelOpen(true); };
  const closeDriver = useCallback(() => setPanelOpen(false), []);
  const [leaderView, setLeaderView] = useState("top"); // "top" | "bottom" 6 by tonnes
  // "analytics" — the roster and its trends; "scorecard" — the pay proposal's
  // speed and safety points per driver (DriverScorecard).
  const [viewPick, setView] = useState("analytics");
  // Operators (operator 2026-11-19): FactorySuite's machine operators off the
  // work plans, for the organisations whose factory keeps them (Mufindi). An
  // org without them never lands on the tab.
  const operatorsTab = hasOperators(activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id]);
  const view = viewPick === "operators" && !operatorsTab ? "analytics" : viewPick;
  const [operatorsSub, setOperatorsSub] = useState("");
  // Scorecard › Supervisors (operator 2026-11-19): the work plans' supervisors
  // with the hours their machines ran, beside the drivers' pay scorecard, for
  // the same organisations. Supervisors first: Mufindi's drivers are not yet
  // on the platform.
  const [scoreWhoPick, setScoreWho] = useState("supervisors");
  const scoreWho = operatorsTab ? scoreWhoPick : "drivers";

  // Default to the first driver in the table; keep a valid selection on refresh.
  useEffect(() => {
    const list = overview?.drivers ?? [];
    if (list.length === 0) { setSelectedId(null); return; }
    // Opened from a vehicle's driver link → select that driver once.
    const wanted = pendingDriver();
    if (wanted) {
      const hit = list.find((d) => driverNameMatches(d.fullName, wanted));
      clearPendingDriver();
      if (hit) { setSelectedId(hit.id); return; }
    }
    setSelectedId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0].id));
  }, [overview]);

  const detail = (selectedId && overview?.details?.[selectedId]) || null;

  // The selected driver's vehicle in the live fleet — matched by driver name
  // (the telemetry stream carries the assigned driver on every vehicle).
  const selectedName = detail?.driver?.fullName
    ?? drivers.find((d) => d.id === selectedId)?.fullName;
  const liveVehicle = selectedName
    ? liveVehicles.find((v) => v.driver === selectedName) ?? null
    : null;

  // Leaderboard shows the top or bottom 6 drivers by tonnes ferried — the list
  // arrives already sorted by tonnes, highest first.
  const leaderDrivers =
    leaderView === "bottom" ? drivers.slice(-ROSTER_PAGE_SIZE) : drivers.slice(0, ROSTER_PAGE_SIZE);

  // The strip reads the whole roster, not the selected driver.
  const fleet = useMemo(
    () => fleetOf(drivers, overview?.details, liveVehicles),
    [drivers, overview?.details, liveVehicles],
  );
  // Sub caption for the trend stat charts — the delta pill's "this half vs
  // previous half" framing, matching the Analytics page.
  const dayCount = fleet.byDay.length;
  const dHalf = Math.max(1, Math.floor(dayCount / 2));
  const fleetSub = dayCount > 1 ? `last ${dHalf}d vs previous ${dHalf}d, all drivers` : dayCount ? "single day" : "";

  // ── PDF reports: letterhead documents the server draws (reports/document.pdf),
  // the same format as every report on the Reports page. Read off the rows on
  // screen, so the weighbridge tonnes and the vehicle-type filter carry over.
  const fleetName = activeCompany?.name || "Fleet";
  const orgCode = activeCompany?.code ?? ORG_CODE_BY_COMPANY[activeCompany?.id] ?? null;
  const who = peopleWords(orgCode);
  const savePdf = async (doc) => {
    const orgId = await resolveOrgId(activeCompanyId);
    if (!orgId) throw new Error("This company has no backend organisation to report on");
    const { blob, filename } = await makeReportDoc({ orgId, doc, landscape: doc.landscape });
    saveFile(blob, filename);
  };

  // Every driver in the grid (under the type filter), over the roster's
  // 90-day window (api/drivers getDriversOverview).
  const handleAllDriversReport = () =>
    savePdf(driversDoc(drivers, {
      details: overview?.details, fleet: fleetName, orgCode, days: periodDays(period),
      range: defaultPeriod ? null : { from: period.from, to: period.to },
      typeName: vehicleType === ALL_TYPES ? null : driverTypeLabel(vehicleType),
      // Said only when some ticket was credited to a driver.
      weighbridge: ((overview?.weighbridge?.viaTrip ?? 0) + (overview?.weighbridge?.viaName ?? 0)) > 0,
    }));

  // Selected driver: the performance statement, each flagged case with its
  // time and unit, and daily activity — the /analytics/drivers/:id payload the
  // panel renders. Hours on road and the heaviest load live only here.
  const handleDriverReport = () => {
    if (!detail?.driver) return undefined;
    const vehicle = drivers.find((d) => d.id === detail.driver.id)?.vehicle ?? null;
    return savePdf(driverDoc(detail, { fleet: fleetName, orgCode, vehicle, range: defaultPeriod ? null : { from: period.from, to: period.to } }));
  };

  const isEmpty = !loading && roster.length === 0;
  // Mufindi has operators but no drivers yet: open on the tab that has people.
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || loading) return;
    landed.current = true;
    if (isEmpty && operatorsTab) setView("operators");
  }, [loading, isEmpty, operatorsTab]);
  useEffect(() => { landed.current = false; }, [activeCompanyId]);
  const views = [["analytics", "Analytics"], ["scorecard", "Scorecard"], ["unit", "By unit"], ...(operatorsTab ? [["operators", "Operators"]] : [])];
  const typeName = vehicleType === ALL_TYPES ? null : driverTypeLabel(vehicleType);

  return (
    <div className="drivers-page">
      <div className="drivers-page__inner">
        {/* The empty state already names the page — no header needed then. */}
        {(!isEmpty || view !== "analytics" || operatorsTab) && (
          <div className="dr-head">
            <div>
              <h1 className="dr-title">{view === "unit" ? `${who.title} by unit` : view === "scorecard" ? `${scoreWho === "supervisors" ? "Supervisor" : who.title} Scorecard` : view === "operators" ? "Operators" : `${who.title} Analytics`}</h1>
              <div className="dr-subtitle">
                {view === "unit"
                  ? `Who each unit was assigned to, day by day · ${activeCompany?.name || "Fleet"}`
                  : view === "operators"
                  ? operatorsSub || "Loading…"
                  : view === "scorecard" && scoreWho === "supervisors"
                  ? `Supervisors' machines and shifts against the hours run · ${activeCompany?.name || "Fleet"}`
                  : view === "scorecard"
                  ? `Speed and safety points per ${who.one} · ${activeCompany?.name || "Fleet"}`
                  : loading
                  ? `Loading the ${who.many}…`
                  : typeName
                    ? `${fmt(drivers.length)} of ${fmt(roster.length)} ${who.many} · ${typeName} · ${activeCompany?.name || "Fleet"}`
                    : `${fmt(drivers.length)} ${drivers.length === 1 ? who.one : who.many} · ${activeCompany?.name || "Fleet"}`}
                {view === "analytics" && !loading && <WeighbridgeNote wb={wb} />}
              </div>
            </div>
            <div className="dr-viewswitch" role="tablist" aria-label={`${navLabel("drivers", "Drivers", orgCode)} view`}>
              {views.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={view === key}
                  className={`dr-viewswitch__btn${view === key ? " is-on" : ""}`} onClick={() => setView(key)}>
                  {label}
                </button>
              ))}
            </div>
            {/* The two PDF buttons used to sit here, beside the page title.
                They are on the TABLE now — see AllDriversSection — because
                that is what they export and it is where Sensor Monitor keeps
                its own: an export control at the top of a page claims the
                page, and a reader looking at a roster should not have to
                travel back up to a header to take it away. */}
          </div>
        )}

        {view === "scorecard" ? (
          scoreWho === "supervisors" ? (
            <ErrorBoundary label="Supervisor scorecard">
              <SupervisorScorecard companyId={activeCompanyId} lead={<ScoreWhoSwitch who={scoreWho} onPick={setScoreWho} driversLabel={who.title} />} />
            </ErrorBoundary>
          ) : (
            <ErrorBoundary label="Driver scorecard">
              <DriverScorecard lead={operatorsTab ? <ScoreWhoSwitch who={scoreWho} onPick={setScoreWho} driversLabel={who.title} /> : null} />
            </ErrorBoundary>
          )
        ) : view === "unit" ? (
          <ErrorBoundary label={`${who.title} by unit`}>
            <UnitDriverDaysView who={who} fleet={fleetName} orgCode={orgCode} />
          </ErrorBoundary>
        ) : view === "operators" ? (
          <OperatorsView companyId={activeCompanyId} company={activeCompany?.name || "Fleet"} onSubtitle={setOperatorsSub} />
        ) : error ? (
          <LoadError label={navLabel("drivers", "Drivers", orgCode)} onRetry={retry} fullSection />
        ) : loading && !serverOverview ? (
          // The first read only: the cache repaints a revisit straight away.
          <StaffLoading what={who.many} />
        ) : isEmpty ? (
          <TabEmptyState
            icon={<DriversIcon size={44} />}
            title={navLabel("drivers", "Drivers", orgCode)}
            hint={`No ${who.many} yet. ${who.title} profiles and analytics will appear here once the live integration is connected.`}
          />
        ) : (
          <ErrorBoundary label="Drivers">
            <div className="dr-layout">
              {/* The whole roster in one strip (operator, 2026-10-13): who is on
                  it, what they hauled, how far, and what went wrong. One
                  driver's figures are in the panel a row opens. */}
              <section className="dr-strip" aria-label="All drivers">
                <FleetCard fleet={fleet} loading={loading} periodLabel={periodText(period)} />
                <TrendStat
                  title="Tonnes ferried"
                  series={fleet.byDay}
                  valueKey="tonnes"
                  value={loading ? "-" : fmt(fleet.totals.tonnes, 1)}
                  unit="t"
                  tone="tonnes"
                  type="bar"
                  sub={fleetSub}
                  loading={loading}
                />
                <TrendStat
                  title="Mileage covered"
                  series={fleet.byDay}
                  valueKey="mileageKm"
                  value={loading ? "-" : fmt(fleet.totals.mileageKm)}
                  unit="km"
                  tone="mileage"
                  type="line"
                  sub={fleetSub}
                  loading={loading}
                />
                <FleetSummary fleet={fleet} loading={loading} />
              </section>
            </div>

            {/* All drivers — the datagrid, full width, in the Maintenance
                tab's grid grammar. It used to be a master-detail pair with a
                Performance statement card beside it at 38%; that card restated
                the selected driver's trips, tonnes, mileage, incidents and
                rating, all of which are columns in the grid it sat next to and
                most of which are also in the Summary card above. The grid gets
                the whole row now, which is the width eight columns needed. */}
            <AllDriversSection
              drivers={drivers}
              details={overview?.details}
              selectedId={selectedId}
              onSelect={openDriver}
              selectedName={selectedName}
              onDriverReport={detail?.driver ? handleDriverReport : null}
              onAllDriversReport={handleAllDriversReport}
              periodBar={
                <PeriodBar options={periodOptions} period={period} onChange={setPeriod}
                           busy={loading && !!serverOverview} />
              }
              typePicker={
                <TypePicker value={vehicleType} options={typeOptions} total={roster.length} onChange={setTypePick} />
              }
            />
          </ErrorBoundary>
        )}
      </div>
      {view === "analytics" && panelOpen && detail?.driver && (
        <DriverPanel
          companyId={activeCompanyId}
          orgId={liveOrgId}
          detail={detail}
          row={drivers.find((d) => d.id === selectedId)}
          liveVehicle={liveVehicle}
          onReport={handleDriverReport}
          onClose={closeDriver}
          period={period}
        />
      )}
    </div>
  );
}

/** A reverse-geocoded address cut to what a list row can hold: the road, and
 *  the "n km from a place" part where there is one. The full text is the title. */
const shortPlace = (where) => {
  const parts = String(where).split(",").map((x) => x.trim()).filter(Boolean);
  const near = parts.find((x) => / from /.test(x));
  return near && near !== parts[0] ? `${parts[0]}, ${near}` : parts[0] ?? "";
};

// How many cases each list shows before "Show all".
const PANEL_CASES = 6;

/**
 * The driver panel: everything the overview holds on one driver, down the
 * right of the page. Who they are and what they are driving now, the window's
 * figures and what they come to per trip, the heaviest load, the two daily
 * charts, and every fuel and overspeeding case behind the counts. All of it is
 * already in the overview payload, so opening it costs no request.
 */
/**
 * Weighbridge tonnes per driver, read once per organisation and roster (the
 * roster's names are what a ticket without a trip is matched by).
 */
function useWeighbridgeCredit(companyId, rosterDrivers, period = null) {
  const [state, setState] = useState({ credit: null, step: null, done: 0, total: 0, error: null, loading: false });
  const names = useMemo(() => (rosterDrivers ?? []).map((d) => ({ id: d.id, fullName: d.fullName })), [rosterDrivers]);
  const span = period && period.key !== "90d" ? { from: period.from, to: period.to } : null;
  const key = names.length ? `${companyId}|${names.length}|${names[0].id}|${span ? `${span.from}..${span.to}` : "90"}` : null;
  const spanRef = useRef(span);
  spanRef.current = span;
  const namesRef = useRef(names);
  namesRef.current = names;
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    setState({ credit: null, step: "tickets", done: 0, total: 0, error: null, loading: true });
    (async () => {
      try {
        const orgId = await resolveOrgId(companyId);
        if (!orgId) throw new Error("No organisation");
        const credit = await loadWeighbridgeCredit({
          orgId, drivers: namesRef.current, period: spanRef.current,
          onProgress: ({ step, done, total }) => { if (live) setState((s) => ({ ...s, step, done, total })); },
          // Tickets matched by name are shown while the trips are still being read.
          onPartial: (partial) => { if (live) setState((s) => ({ ...s, credit: partial, step: "trips", done: 0, total: 0 })); },
        });
        if (live) setState({ credit, step: null, done: 0, total: 0, error: null, loading: false });
      } catch (err) {
        if (live) setState({ credit: null, step: null, done: 0, total: 0, error: err?.message ?? String(err), loading: false });
      }
    })();
    return () => { live = false; };
  }, [key, companyId]);
  return state;
}

/** One line under the page title: where the tonnes come from, and progress. */
function WeighbridgeNote({ wb }) {
  if (wb.loading) {
    const what = wb.step === "trips" ? "matching weighbridge tickets to trips" : "reading weighbridge tickets";
    return <span className="dr-wbnote"> · Tonnes: {what}{wb.total ? ` (${fmt(wb.done)} of ${fmt(wb.total)})` : "…"}</span>;
  }
  if (wb.error) return <span className="dr-wbnote" title={wb.error}> · Weighbridge tonnes could not be read</span>;
  if (!wb.credit) return null;
  const s = wb.credit.stats;
  const used = s.viaTrip + s.viaName;
  const title = [
    `${fmt(s.tickets)} weighbridge tickets over ${fmt(wb.credit.days)} days.`,
    `${fmt(s.viaTrip)} credited by the trip the truck was on, ${fmt(s.viaName)} by the driver named on the ticket.`,
    s.review ? `${fmt(s.review)} set aside: the ticket names a different driver from the trip.` : null,
    s.unmatched ? `${fmt(s.unmatched)} matched no trip and no single driver.` : null,
    wb.credit.tripsRead ? null : "Trips could not be read, so tickets were matched by name only.",
  ].filter(Boolean).join(" ");
  return (
    <span className="dr-wbnote" title={title}>
      {" · "}Tonnes include {fmt(used)} of {fmt(s.tickets)} weighbridge ticket{s.tickets === 1 ? "" : "s"}
    </span>
  );
}

function DriverPanel({ companyId, orgId, detail, row, liveVehicle, onReport, onClose, period = null }) {
  const { driver, totals, heaviestLoad, byDay = [], incidents } = detail;
  const tier = ratingTier(driver.rating, driver.ratingBand);
  const st = statusMeta(row?.status ?? driver.status);
  const w = activeWindow(detail);
  const ref = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // A new driver starts at the top of the panel, not where the last one was left.
  useEffect(() => { ref.current?.scrollTo?.({ top: 0 }); }, [driver.id]);
  // One side panel at a time (lib/sidePanels): this closes the notifications
  // feed, and the feed opening closes this.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    claimSidePanel("driver");
    return onSidePanelClaim("driver", () => closeRef.current?.());
  }, []);

  const per = (n, d) => (d > 0 ? n / d : null);
  const dash = (v, dec, unit) => (v == null ? "-" : `${fmt(v, dec)}${unit}`);
  const windowDays = totals.windowDays ?? 90;
  const headline = [
    { label: "Trips", value: fmt(totals.trips) },
    { label: "Tonnes", value: fmt(totals.tonnes, 1), unit: "t" },
    { label: "Mileage", value: fmt(totals.mileageKm), unit: "km" },
  ];
  const rates = [
    { label: "Hours on road", value: `${fmt(totals.hoursOnRoad, 1)} h` },
    { label: "Tonnes per trip", value: dash(per(totals.tonnes, totals.trips), 1, " t") },
    { label: "Km per trip", value: dash(per(totals.mileageKm, totals.trips), 0, " km") },
    // Not km per hour on road: those hours run from trip start to trip end,
    // waiting at the mill included, so the quotient read as 3 km/h.
    { label: "Km per active day", value: dash(per(totals.mileageKm, w?.days ?? 0), 0, " km") },
  ];
  const thefts = incidents?.thefts ?? [];
  const overspeeds = incidents?.overspeeds ?? [];
  const harsh = incidents?.harsh ?? [];
  const daysSub = `${fmt(byDay.length)} active day${byDay.length === 1 ? "" : "s"}`;

  return (
    <aside className="dr-panel" role="dialog" aria-label={`${titleCase(driver.fullName)}, driver details`}>
      <header className="dr-panel__head">
        <span className="dr-panel__title">Driver</span>
        <button type="button" className="dr-panel__x" onClick={onClose} aria-label="Close driver details">×</button>
      </header>

      <div className="dr-panel__body" ref={ref}>
        <DriverIdCard driver={driver} tier={tier} st={st} row={row} w={w} liveVehicle={liveVehicle}
                      totals={totals} windowDays={totals.windowDays ?? 90} companyId={companyId} orgId={orgId} />

        <section className="dr-panel__sec">
          <h3 className="dr-panel__h">{!period || period.key === "90d" ? `Last ${fmt(windowDays)} Days` : periodText(period).replace(/^\w/, (c) => c.toUpperCase())}</h3>
          <dl className="dr-window__lead">
            {headline.map((x) => (
              <div key={x.label}>
                <dt>{x.label}</dt>
                <dd>{x.value}{x.unit && <span className="dr-window__unit"> {x.unit}</span>}</dd>
              </div>
            ))}
          </dl>
          {totals.weighbridgeLoads > 0 && (
            <p className="dr-window__wb">
              Tonnes include {fmt(totals.weighbridgeTonnes, 1)} t from {fmt(totals.weighbridgeLoads)} weighbridge ticket{totals.weighbridgeLoads === 1 ? "" : "s"}
            </p>
          )}
          <ActivityStrip byDay={byDay} days={windowDays} endDay={period?.to ?? null} />
          <dl className="dr-window__rates">
            {rates.map((x) => (
              <div key={x.label}><dt>{x.label}</dt><dd>{x.value}</dd></div>
            ))}
            {heaviestLoad && (
              <div className="dr-window__heavy">
                <dt>Heaviest load</dt>
                <dd>
                  {fmt(heaviestLoad.tonnes, 1)} t
                  <span className="dr-window__heavyon">
                    {fmtDay(heaviestLoad.date)}{heaviestLoad.route ? ` · ${heaviestLoad.route}` : ""}
                  </span>
                </dd>
              </div>
            )}
          </dl>
        </section>

        {byDay.length > 0 && (
          <section className="dr-panel__sec dr-panel__charts">
            <TrendStat title="Tonnes per day" series={byDay} valueKey="tonnes" unit="t" tone="tonnes" type="bar"
                       value={fmt(totals.tonnes, 1)} sub={daysSub} />
            <TrendStat title="Mileage per day" series={byDay} valueKey="mileageKm" unit="km" tone="mileage" type="line"
                       value={fmt(totals.mileageKm)} sub={daysSub} />
          </section>
        )}

        <TheftCases key={driver.id} thefts={thefts} />
        <SpeedCases overspeeds={overspeeds} count={totals.overspeedingCases} />
        <HarshCases harsh={harsh} accel={totals.harshAccelerationCases ?? 0} brake={totals.harshBrakingCases ?? 0} />
      </div>

      <footer className="dr-panel__foot">
        <DownloadReportButton onGenerate={onReport} permission="driver:export" label="Driver PDF" />
      </footer>
    </aside>
  );
}

/** The day an incident happened, as a block: day number over month, the time
 *  under it. Read down a list, the blocks are the timeline. */
function DayBlock({ iso }) {
  const d = new Date(iso);
  return (
    <span className="dr-dayblock" aria-hidden="true">
      <span className="dr-dayblock__d">{d.getDate()}</span>
      <span className="dr-dayblock__m">{d.toLocaleDateString("en-GB", { month: "short" })}</span>
    </span>
  );
}
const fmtTime = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const ymd = (d) => d.toISOString().slice(0, 10);

/**
 * The window as a row of days, one tick each, filled where the driver had a
 * trip. "41 of 90" says how many; the strip says whether they were steady
 * or all at the start, which the count cannot.
 */
function ActivityStrip({ byDay, days, endDay = null }) {
  const on = new Set(byDay.map((x) => x.day));
  // The period's last day, or today for the trailing window.
  const today = endDay ? new Date(`${endDay}T00:00:00Z`) : new Date();
  const isToday = !endDay || endDay === eatToday();
  const cells = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1 - i)));
    return ymd(d);
  });
  const active = cells.filter((c) => on.has(c)).length;
  return (
    <div className="dr-activity">
      <div className="dr-activity__head">
        <span>Active days</span>
        <b>{fmt(active)} <span>of {fmt(days)}</span></b>
      </div>
      <div className="dr-activity__strip" role="img"
           aria-label={`Active on ${active} of ${days} days`}
           style={{ "--n": days }}>
        {cells.map((c) => (
          <span key={c} className={`dr-activity__day${on.has(c) ? " dr-activity__day--on" : ""}`} title={fmtDay(c)} />
        ))}
      </div>
      <div className="dr-activity__ends" aria-hidden="true">
        <span>{fmtDay(cells[0])}</span><span>{isToday ? "Today" : fmtDay(cells.at(-1))}</span>
      </div>
    </div>
  );
}

/** Show the first PANEL_CASES, then all. */
function useFold(items) {
  const [all, setAll] = useState(false);
  return {
    shown: all ? items : items.slice(0, PANEL_CASES),
    more: items.length > PANEL_CASES ? (
      <button type="button" className="dr-panel__more" onClick={() => setAll((v) => !v)}>
        {all ? "Show fewer" : `Show all ${fmt(items.length)}`}
      </button>
    ) : null,
  };
}

/** Where one flagged case stands: confirmed (the only kind that counts against
 *  the driver, 2026-10-29), cleared by a reviewer, or still awaiting review. */
const theftStanding = (t) =>
  t.review === "confirmed" ? { key: "confirmed", label: "Confirmed theft", on: true }
  : t.review === "not_theft" ? { key: "cleared", label: "De-escalated" }
  : t.review === "probe_fault" ? { key: "cleared", label: "Probe fault" }
  : { key: "suspected", label: "Awaiting review" };

/**
 * Fuel theft: the cases flagged as theft on their units -- the detector's
 * siphon, or a reviewer escalating it -- and where review took each one
 * (operator, 2026-10-29: "we are interested on the flagged cases only").
 * Slosh, burn and the other fuel events are left off the card.
 */
function TheftCases({ thefts: events }) {
  const thefts = events.filter((t) => t.cause === "SIPHON" || t.review === "confirmed");
  const confirmed = thefts.filter((t) => t.review === "confirmed");
  const deescalated = thefts.filter((t) => t.review === "not_theft" || t.review === "probe_fault");
  const awaiting = thefts.length - confirmed.length - deescalated.length;
  // Cases from before anyone was posted to the unit are shown on the card of
  // whoever holds it now, but never counted against them.
  const beforePosting = thefts.filter((t) => t.attributedBy === "posted").length;
  // A view only where it narrows the list.
  const views = [
    { key: "all", label: "Flagged", list: thefts },
    confirmed.length > 0 && confirmed.length < thefts.length && { key: "confirmed", label: "Confirmed", list: confirmed },
    deescalated.length > 0 && deescalated.length < thefts.length && { key: "cleared", label: "De-escalated", list: deescalated },
  ].filter(Boolean);
  const [view, setView] = useState("all");
  const list = views.find((v) => v.key === view)?.list ?? thefts;
  const { shown, more } = useFold(list);
  const litres = confirmed.reduce((n, t) => n + (Number(t.litres) || 0), 0);
  return (
    <section className="dr-panel__sec dr-cases-sec dr-cases-sec--theft">
      <h3 className="dr-panel__h">
        Fuel Theft
        <span className={`dr-panel__count${thefts.length ? " dr-panel__count--theft" : ""}`}>{fmt(thefts.length)}</span>
      </h3>
      <ul className="dr-panel__stats dr-panel__stats--3 dr-theft-tally" aria-label="Theft cases by review">
        <li><span className="dr-panel__k">Flagged theft</span><b className="dr-panel__v">{fmt(thefts.length)}</b></li>
        <li><span className="dr-panel__k">De-escalated</span>
          <b className="dr-panel__v dr-theft-tally__v--cleared">{fmt(deescalated.length)}</b></li>
        <li><span className="dr-panel__k">Confirmed theft</span>
          <b className={`dr-panel__v${confirmed.length ? " dr-theft-tally__v--confirmed" : ""}`}>{fmt(confirmed.length)}</b></li>
      </ul>
      {thefts.length === 0 ? (
        <p className="dr-panel__note">No theft flagged on their units.</p>
      ) : (
        <>
          <p className="dr-panel__note">
            {confirmed.length
              ? <><b>{fmt(confirmed.length)} confirmed</b>, {fmt(litres, 1)} L</>
              : "None confirmed"}
            {awaiting > 0 ? ` · ${fmt(awaiting)} awaiting review, not counted until confirmed` : ""}
            {beforePosting ? ` · ${fmt(beforePosting)} from before they were posted to the unit, not counted against them` : ""}
          </p>
          {views.length > 1 && (
            <div className="dr-seg dr-cases__filter" role="group" aria-label="Show fuel events">
              {views.map((v) => (
                <button key={v.key} type="button" className={`dr-chip${view === v.key ? " dr-chip--active" : ""}`}
                        aria-pressed={view === v.key} onClick={() => setView(v.key)}>
                  {v.label} {fmt(v.list.length)}
                </button>
              ))}
            </div>
          )}
          <ul className="dr-cases">
            {shown.map((t) => {
              const st = theftStanding(t);
              return (
                <li key={t.id} className={`dr-case${st.on ? " dr-case--on" : ""}`}>
                  <DayBlock iso={t.at} />
                  <span className="dr-case__body">
                    <span className="dr-case__line">
                      <b className="dr-case__qty">−{fmt(t.litres, 1)} L</b>
                      <span className="dr-case__plate">{t.plate ?? "Unit"}</span>
                      <span className="dr-case__time">{fmtTime(t.at)}</span>
                    </span>
                    <span className="dr-case__sub" title={t.where ?? undefined}>
                      {t.fromL != null && t.toL != null ? `${fmt(t.fromL)} → ${fmt(t.toL)} L` : ""}
                      {t.fromL != null && t.toL != null && t.where ? " · " : ""}
                      {t.where ? shortPlace(t.where) : ""}
                    </span>
                  </span>
                  <span className={`dr-case__tag dr-case__tag--${st.key}`}
                        title={t.reviewNote ?? t.causeReason ?? t.verdictReason ?? undefined}>
                    {st.label}
                  </span>
                </li>
              );
            })}
          </ul>
          {more}
        </>
      )}
    </section>
  );
}

/**
 * Overspeeding: the alerts on their trips, a row per day and unit with each
 * alert's time as a chip. The count in the head is every alert, which is what
 * the roster ranks on and what the rating takes points off for (2026-10-28).
 */
/** How a case reached this driver, for its chip's tooltip. */
const SPEED_CREDIT = {
  trip:    "their trip was running",
  posting: "they were posted to the unit",
  posted:  "before anyone was posted to the unit; they are posted to it now",
};

function SpeedCases({ overspeeds, count }) {
  // Cases from before the unit had a driver posted are credited to the one
  // posted now; the note says so, so nobody reads them as certain.
  const viaPosting = overspeeds.filter((o) => o.attributedBy === "posted").length;
  const groups = [];
  const byKey = new Map();
  for (const o of overspeeds) {
    const key = `${new Date(o.at).toDateString()}|${o.plate ?? ""}|${o.route ?? ""}`;
    let g = byKey.get(key);
    if (!g) { g = { key, at: o.at, plate: o.plate, route: o.route, times: [] }; byKey.set(key, g); groups.push(g); }
    g.times.push(o);
  }
  const { shown, more } = useFold(groups);
  return (
    <section className="dr-panel__sec dr-cases-sec dr-cases-sec--speed">
      <h3 className="dr-panel__h">
        Overspeeding
        <span className={`dr-panel__count${count ? " dr-panel__count--speed" : ""}`}>{fmt(count)}</span>
      </h3>
      {overspeeds.length === 0 ? (
        <p className="dr-panel__note">No overspeeding recorded against them.</p>
      ) : (
        <>
          <p className="dr-panel__note">
            Each case lowers their rating.
            {viaPosting > 0 && ` ${fmt(viaPosting)} from before a driver was posted to the unit, credited to them as its driver now.`}
          </p>
          <ul className="dr-cases">
            {shown.map((g) => (
              <li key={g.key} className="dr-case dr-case--on">
                <DayBlock iso={g.at} />
                <span className="dr-case__body">
                  <span className="dr-case__line">
                    <span className="dr-case__plate">{g.plate ?? "Unit"}</span>
                    {g.route && <span className="dr-case__route">{g.route}</span>}
                  </span>
                  <span className="dr-case__times">
                    {g.times.slice().sort((x, y) => x.at.localeCompare(y.at)).map((o) => (
                      <span key={o.id} className="dr-case__chip"
                            title={[
                              o.peakKmh != null ? `${fmt(o.peakKmh)} km/h in a ${fmt(o.limitKmh)} km/h limit` : null,
                              SPEED_CREDIT[o.attributedBy] ? `Credited: ${SPEED_CREDIT[o.attributedBy]}` : null,
                            ].filter(Boolean).join(" · ") || undefined}>
                        {fmtTime(o.at)}
                      </span>
                    ))}
                  </span>
                </span>
                <span className="dr-case__n">{fmt(g.times.length)}×</span>
              </li>
            ))}
          </ul>
          {more}
        </>
      )}
    </section>
  );
}

const HARSH_KIND = { acceleration: "Harsh acceleration", braking: "Hard braking" };

/**
 * Harsh driving: the tracker's harsh acceleration and hard braking reports on
 * their trips, a row per day, unit and kind with each report's time as a chip,
 * the same grammar as overspeeding. Each one lowers the rating.
 */
function HarshCases({ harsh, accel, brake }) {
  const total = accel + brake;
  const groups = [];
  const byKey = new Map();
  for (const h of harsh) {
    const key = `${new Date(h.at).toDateString()}|${h.plate ?? ""}|${h.kind}`;
    let g = byKey.get(key);
    if (!g) { g = { key, at: h.at, plate: h.plate, kind: h.kind, times: [] }; byKey.set(key, g); groups.push(g); }
    g.times.push(h.at);
  }
  const { shown, more } = useFold(groups);
  return (
    <section className="dr-panel__sec dr-cases-sec dr-cases-sec--speed">
      <h3 className="dr-panel__h">
        Harsh driving
        <span className={`dr-panel__count${total ? " dr-panel__count--speed" : ""}`}>{fmt(total)}</span>
      </h3>
      {total === 0 ? (
        <p className="dr-panel__note">No harsh acceleration or hard braking on their trips.</p>
      ) : (
        <>
          <p className="dr-panel__note">
            <b>{fmt(accel)}</b> harsh acceleration · <b>{fmt(brake)}</b> hard braking. Each takes 0.2 off their rating, down to 0.
          </p>
          <ul className="dr-cases">
            {shown.map((g) => (
              <li key={g.key} className="dr-case dr-case--on">
                <DayBlock iso={g.at} />
                <span className="dr-case__body">
                  <span className="dr-case__line">
                    <span className="dr-case__plate">{g.plate ?? "Unit"}</span>
                    <span className="dr-case__route">{HARSH_KIND[g.kind] ?? g.kind}</span>
                  </span>
                  <span className="dr-case__times">
                    {g.times.slice().sort().map((t, i) => <span key={i} className="dr-case__chip">{fmtTime(t)}</span>)}
                  </span>
                </span>
                <span className="dr-case__n">{fmt(g.times.length)}×</span>
              </li>
            ))}
          </ul>
          {more}
        </>
      )}
    </section>
  );
}

const MIX = [
  { key: "good", label: "4+" },
  { key: "fair", label: "3 to 4" },
  { key: "low", label: "Under 3" },
  { key: "new", label: "Unrated" },
];

/**
 * The roster cell: how many drivers, how many are driving now and drove at
 * all in the window, and how the ratings fall — a stacked bar rather than one
 * average, because an average of 3.4 hides whether that is everyone at 3.4 or
 * half the roster at 5 and half unrated.
 */
function FleetCard({ fleet, loading, periodLabel = "the last 90 days" }) {
  if (loading && !fleet.count) {
    return (
      <div className="dr-cell dr-fleet">
        <div className="dr-cell__empty" aria-busy="true">Loading drivers…</div>
      </div>
    );
  }
  const facts = [
    { label: "Driving now", value: fmt(fleet.onRoad), live: fleet.onRoad > 0 },
    { label: `Drove in ${periodLabel.replace(/^the /, "")}`, value: fmt(fleet.drove) },
    { label: "Average rating", value: fleet.avgRating == null ? "-" : `${fmt(fleet.avgRating, 1)} / 5` },
  ];
  return (
    <div className="dr-cell dr-fleet">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">Drivers</span>
      </div>
      <div className="dr-summary__lead">
        <span className="dr-summary__figure">{fmt(fleet.count)}</span>
        <span className="dr-summary__caption">on the roster,<br />{fmt(fleet.active)} active</span>
      </div>
      <dl className="dr-fleet__facts">
        {facts.map((f) => (
          <div key={f.label} className={`dr-fleet__fact${f.live ? " dr-fleet__fact--live" : ""}`}>
            <dt>{f.live && <span className="dr-live__dot" aria-hidden="true" />}{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      <div className="dr-fleet__mix">
        <span className="dr-fleet__mixlabel">Ratings</span>
        <span className="dr-fleet__bar" role="img"
              aria-label={MIX.map((m) => `${fleet.mix[m.key]} ${m.label}`).join(", ")}>
          {MIX.map((m) => fleet.mix[m.key] > 0 && (
            <span key={m.key} className={`dr-fleet__seg dr-fleet__seg--${m.key}`}
                  style={{ flexGrow: fleet.mix[m.key] }}
                  title={`${m.label}: ${fmt(fleet.mix[m.key])} driver${fleet.mix[m.key] === 1 ? "" : "s"}`} />
          ))}
        </span>
        <ul className="dr-fleet__legend">
          {MIX.map((m) => (
            <li key={m.key} className={`dr-fleet__key dr-fleet__key--${m.key}`}>
              <span className="dr-fleet__swatch" aria-hidden="true" />{m.label}<b>{fmt(fleet.mix[m.key])}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * The driver's ID card, at the top of the panel (operator, 2026-10-13: "we
 * need the driver id card back, with the gauges for speed, fuel, load, temp
 * and oil, and the radar"). Who they are, then their unit right now off the
 * shared live stream: five ring gauges, each with its figure and unit, and the
 * radar beside them giving the same five as one shape. The radar is the
 * glance; the rings are the reading, which is why both are here.
 *
 * Engine off, or no unit of theirs in this fleet: the rings empty, the
 * figures read "—", the radar greys, and the state line says which it is.
 */
function DriverIdCard({ driver, tier, st, row, w, liveVehicle, totals, windowDays, companyId, orgId }) {
  const v        = liveVehicle;
  const engineOn = v?.engine === "on";
  const liveState = !v ? "No vehicle on record"
    : engineOn ? (v.noSpeed ? "Live" : `Live · ${Math.round(v.speed ?? 0)} km/h`)
    : "Engine off";
  const dash = useDashcamBreaches(companyId, orgId);
  const tiles = complianceTiles(totals, dash, { driver, vehicle: row?.vehicle ?? v?.id ?? null, windowDays });
  const sum = complianceWords(tiles);

  return (
    <section className={`dr-idcard${engineOn ? " dr-idcard--on" : ""}`} aria-label="Driver ID card">
      <div className="dr-idcard__who">
        <span className={`dr-profile__avatar dr-idcard__avatar dr-tier--${tier.tone}`}>{initialsOf(driver.fullName)}</span>
        <div className="dr-panel__ident">
          <div className="dr-profile__namerow">
            <span className="dr-panel__name">{titleCase(driver.fullName)}</span>
            {tier.label && <span className={`dr-profile__pill dr-tier--${tier.tone}`}>{tier.label}</span>}
          </div>
          <div className="dr-profile__meta">
            {driver.employeeId ? `#${driver.employeeId}` : "Driver"}
            {driver.licenceNumber ? ` · Lic ${driver.licenceNumber}` : ""}
          </div>
          <StarRating value={driver.rating} />
        </div>
      </div>

      <dl className="dr-idcard__facts">
        <div>
          <dt>Status</dt>
          <dd>
            <span className={`dr-grid__badge dr-grid__badge--${st.tone}`}>
              <span className="dr-grid__dot" aria-hidden="true" />{st.label}
            </span>
          </dd>
        </div>
        <div>
          <dt>{row?.vehicleFrom === "assignment" ? "Assigned to" : "Last drove"}</dt>
          <dd>{row?.vehicle ?? "-"}</dd>
        </div>
        <div>
          <dt>Active</dt>
          <dd>{w ? w.label : "No activity"}</dd>
        </div>
      </dl>

      <div className="dr-idcard__live">
        <div className="dr-live__head">
          <span className="dr-live__state">
            <span className="dr-live__dot" aria-hidden="true" />
            {liveState}
          </span>
          {v && <span className="dr-live__unit">{v.id}</span>}
        </div>
        <ComplianceCard tiles={tiles} sum={sum} dash={dash} />
      </div>
    </section>
  );
}

/** One drawing per compliance tile, by ITEMS key. */
const COMPLIANCE_ICONS = {
  overspeed: <><path d="M4.5 18.5a9.5 9.5 0 1 1 15 0" /><path d="M12 14l4.5-5" /><circle cx="12" cy="14" r="1.2" /></>,
  accel: <><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>,
  brake: <><circle cx="12" cy="12" r="6" /><path d="M4.6 6.5a9.5 9.5 0 0 0 0 11" /><path d="M19.4 6.5a9.5 9.5 0 0 1 0 11" /><path d="M12 9v3.2" /><path d="M12 15h.01" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></>,
  seatbelt: <><circle cx="12" cy="5" r="2.5" /><path d="M6 21v-6a6 6 0 0 1 12 0v6" /><path d="M8 10.5L16.5 20" /></>,
  freewheel: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12h.01" /></>,
  covered: <><path d="M15 11l6-3.5v9L15 13" /><path d="M15 15.5V9a2 2 0 0 0-2-2H8" /><path d="M4 7.3A2 2 0 0 0 3 9v6a2 2 0 0 0 2 2h9" /><path d="M3 3l18 18" /></>,
};

/**
 * Compliance, where the live gauges were (operator, 4 Nov 2026): each breach
 * our reports count, how many times this driver did it, green at none and red
 * past it, with the days each covers (lib/driverCompliance).
 */
function ComplianceCard({ tiles, sum, dash }) {
  return (
    <div className="dr-comp" aria-label="Compliance">
      <div className="dr-comp__head">
        <span className="dr-comp__title">Compliance</span>
        <span className={`dr-comp__sum dr-comp__sum--${sum.tone}`}>{sum.words}</span>
      </div>
      <ul className="dr-comp__grid">
        {tiles.map((t) => (
          <li key={t.key} className={`dr-comp__tile${t.count == null ? " dr-comp__tile--na" : t.count > 0 ? " dr-comp__tile--bad" : " dr-comp__tile--ok"}`}
              title={`${t.label}: ${t.count == null ? (t.why ?? "not read") : t.count} · last ${t.days} days`}>
            <span className="dr-comp__top">
              <span className="dr-comp__n">{t.count == null ? "-" : t.count.toLocaleString("en-GB")}</span>
              <svg className="dr-comp__i" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{COMPLIANCE_ICONS[t.key]}</svg>
            </span>
            <span className="dr-comp__l">{t.label}</span>
            <span className="dr-comp__d">{t.count == null && t.why ? t.why : `Last ${t.days} days`}</span>
          </li>
        ))}
      </ul>
      {dash.note && <p className="dr-comp__note">{dash.note}</p>}
    </div>
  );
}

/** Driver Scorecard lines and dashcam alarms for the last DASHCAM_DAYS, once per organisation for a few minutes. */
const dashKept = new Map();
const DASH_KEEP_MS = 5 * 60_000;
function useDashcamBreaches(companyId, orgId) {
  const key = `${companyId ?? ""}|${orgId ?? ""}`;
  const [state, setState] = useState(() => {
    const k = dashKept.get(key);
    return k && Date.now() - k.at < DASH_KEEP_MS ? k.value : { status: "idle" };
  });
  useEffect(() => {
    if (!companyId || !orgId) return undefined;
    const k = dashKept.get(key);
    if (k && Date.now() - k.at < DASH_KEEP_MS) { setState(k.value); return undefined; }
    let live = true;
    setState({ status: "loading" });
    const day = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);
    const now = Date.now();
    const from = now - DASHCAM_DAYS * 86_400_000;
    Promise.all([
      getDriverScores({ companyId, from: day(from), to: day(now) }),
      loadDashcamAlarms({ orgId, from }),
    ]).then(([scores, cams]) => {
      const value = { status: "done", scores, alarms: cams.alarms, cameras: cams.cameras,
        note: cams.failed ? "The camera server did not answer, so camera covered may be short." : scores?.dashcam?.complete === false ? scores.dashcam.note : null };
      dashKept.set(key, { at: Date.now(), value });
      if (live) setState(value);
    }).catch(() => { if (live) setState({ status: "error" }); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function StarRating({ value }) {
  const v = Number(value ?? 0);
  return (
    <div className="dr-rating" aria-label={`Rating ${fmt(v, 1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} className={"dr-rating__star" + (i <= Math.round(v) ? " dr-rating__star--on" : "")}
             width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" />
        </svg>
      ))}
      <span className="dr-rating__num">{fmt(v, 1)}/5</span>
    </div>
  );
}

// Summary — the roster's trips, and its fuel-theft and overspeeding cases with
// how many drivers they fall on: ten cases on one driver and ten across ten
// are different problems.
function FleetSummary({ fleet, loading }) {
  if (loading && !fleet.count) {
    return (
      <div className="dr-cell dr-summary">
        <div className="dr-cell__empty" aria-busy="true">Loading…</div>
      </div>
    );
  }
  const { totals, involved } = fleet;
  const incidents = [
    { name: "Fuel theft", n: totals.fuelTheftCases, who: involved.theft, tone: "theft" },
    { name: "Overspeeding", n: totals.overspeedingCases, who: involved.speed, tone: "speed" },
    { name: "Harsh acceleration", n: totals.harshAccelerationCases, who: involved.accel, tone: "speed" },
    { name: "Hard braking", n: totals.harshBrakingCases, who: involved.brake, tone: "speed" },
  ];
  const clean = incidents.every((i) => !i.n);

  return (
    <div className="dr-cell dr-summary">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">Summary</span>
        {clean && <span className="dr-summary__clean">Clean</span>}
      </div>

      <div className="dr-summary__lead">
        <span className="dr-summary__figure">{fmt(totals.trips)}</span>
        <span className="dr-summary__caption">trips completed<br />by all drivers</span>
      </div>

      <div className="dr-summary__incidents">
        {incidents.map((i) => (
          <div
            key={i.name}
            className={`dr-summary__incident${i.n ? ` dr-summary__incident--${i.tone}` : ""}`}
          >
            <span className="dr-summary__dot" aria-hidden="true" />
            <span className="dr-summary__name">
              {i.name}
              {i.n > 0 && <span className="dr-summary__who"> · {fmt(i.who)} driver{i.who === 1 ? "" : "s"}</span>}
            </span>
            <span className="dr-summary__count">{fmt(i.n)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// "All drivers" section — mirrors the Maintenance page's vehicle datagrid: a
// full-width filter row (metric chips + word search) above the edge-to-edge
// grid card — sticky header, sortable, paginated — which takes the whole row.
/**
 * The vehicle type filter. It sits in the table's toolbar beside the search
 * (operator, 2026-10-28: looked for it there), and is always drawn: a filter
 * that comes and goes with the data reads as missing. It filters the whole
 * page, strip and trends included, not only the table.
 */
function TypePicker({ value, options, total, onChange }) {
  return (
    <label className="dr-typepick">
      <span className="dr-typepick__label">Vehicle type</span>
      <select className="dr-typepick__select" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={ALL_TYPES}>All types ({fmt(total)})</option>
        {options.map((o) => (
          <option key={o.kind} value={o.kind}>{o.label} ({fmt(o.count)})</option>
        ))}
      </select>
    </label>
  );
}

/** Period chips and a from–to calendar: strip, grid, panel and PDFs follow it. */
function PeriodBar({ options, period, onChange, busy }) {
  return (
    <div className="dr-filters dr-period">
      <div className="dr-filters__chips" role="group" aria-label="Period">
        <span className="dr-rankby__label" aria-hidden="true">Period</span>
        <span className="dr-seg">
          {options.map((p) => (
            <button key={p.key} type="button" aria-pressed={period.key === p.key}
                    className={`dr-chip${period.key === p.key ? " dr-chip--active" : ""}`}
                    onClick={() => onChange(p)}>{p.label}</button>
          ))}
        </span>
        <DateRangePicker from={period.from} to={period.to} today={options[0].to} maxDays={PERIOD_MAX_DAYS}
                         quickPicks={false} label="Period" pickRange
                         onChange={(from, to) => onChange({ key: null, from, to })} />
      </div>
      {busy && <span className="dr-period__busy" role="status">Reading {periodText(period)}…</span>}
    </div>
  );
}

function AllDriversSection({
  drivers, details, selectedId, onSelect,
  selectedName, onDriverReport, onAllDriversReport, typePicker = null, periodBar = null,
}) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState("mileageKm");
  const [sortDir, setSortDir] = useState("desc");
  const cardView = useMediaQuery(GRID_CARDS_QUERY);
  const step = cardView ? GRID_STEP_PHONE : GRID_STEP;
  const [page, setPage] = useState(0);

  const q = query.trim().toLowerCase();
  const filtered = drivers.filter((d) =>
    !q ||
    d.fullName.toLowerCase().includes(q) ||
    String(d.employeeId ?? "").toLowerCase().includes(q) ||
    String(d.licenceNumber ?? "").toLowerCase().includes(q) ||
    String(d.vehicle ?? "").toLowerCase().includes(q)
  );

  const windowFor = (id) => activeWindow(details?.[id]);

  // Bars measure against the WHOLE roster, not the filtered rows: a search
  // that leaves three drivers must not stretch the smallest of them to full
  // width. Rating is out of 5 whatever anybody scored.
  const ranked = RANKED_KEYS.has(sortKey);
  const barMax = sortKey === "rating" ? 5 : Math.max(1, ...drivers.map((d) => d[sortKey] ?? 0));

  const sorted = [...filtered].sort((a, b) => {
    let cmp;
    if (sortKey === "driver") cmp = a.fullName.localeCompare(b.fullName);
    else if (sortKey === "status") cmp = String(a.status ?? "").localeCompare(String(b.status ?? ""));
    // By the LAST active day, not by the length of the window: the question a
    // reader asks of this column is "who has been driving lately". ISO days
    // compare correctly as strings, and a driver with no activity sorts to the
    // bottom of a descending sort rather than to the top of it.
    // `vehicle` IS the plate — a string, the way the filter above it and the
    // cell that renders it both read it. This reached for `.plate`, a shape it
    // has not had since the roster started sending the registration itself, so
    // every row resolved to undefined, every comparison returned 0, and the
    // column kept whatever order it was already in. A dead sort looks exactly
    // like a sort on a column whose values happen to be tied.
    // By PLATE, not by whether the posting is open: sorting a column of
    // registrations on a hidden boolean puts two units of the same fleet
    // number in different halves of the list for a reason nothing on screen
    // explains. Rows with no vehicle sort last either way.
    else if (sortKey === "vehicle") cmp = String(a.vehicle ?? "\uffff").localeCompare(String(b.vehicle ?? "\uffff"));
    else if (sortKey === "period") cmp = String(windowFor(a.id)?.to ?? "").localeCompare(String(windowFor(b.id)?.to ?? ""));
    else cmp = (a[sortKey] ?? 0) - (b[sortKey] ?? 0);
    return sortDir === "asc" ? cmp : -cmp;
  });

  // Pages of one step each, Prev / Next — the Sensor Monitor's pager, so the
  // two tables on either side of the Fuel report page the same way. The page
  // is clamped rather than trusted: a search that leaves 9 drivers, or a phone
  // rotated into a smaller step, would otherwise point past the last page.
  const pageCount = Math.max(1, Math.ceil(sorted.length / step));
  const at = Math.min(page, pageCount - 1);
  const pageRows = sorted.slice(at * step, at * step + step);

  // Re-ranking or searching goes back to page one: what the reader asked for
  // is the TOP of the new order, not whatever slice of it page four now holds.
  const toggleSort = (key) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir(key === "driver" ? "asc" : "desc"); }
    setPage(0);
  };
  // Metric chips rank the grid by that number, highest first.
  const rankBy = (key) => { setSortKey(key); setSortDir("desc"); setPage(0); };
  const update = (fn) => { fn(); setPage(0); };

  return (
    <>
      {/* The period every figure on the page covers, set beside the table it
          ranks (operator, 2026-12-23). */}
      {periodBar}
      {/* Filters — chips + search, full width above the row (like maint-filters). */}
      <div data-tour="page-filters" className="dr-filters">
        {/* `display: contents` at every width above 768px, so the chips still
            lay out as direct children of the wrapping flex row and the desktop
            bar is unchanged. Below 768 the wrapper becomes a real box and takes
            one horizontally-scrolling line — see DriversScreen.css. */}
        {/* One control with four positions rather than four loose chips: the
            grid is ranked by exactly one measure at a time, and a segmented
            switch says so where a row of pills reads as filters that stack. */}
        <div className="dr-filters__chips" role="group" aria-label="Rank drivers by">
          <span className="dr-rankby__label" aria-hidden="true">Rank by</span>
          <span className="dr-seg">
            {GRID_METRICS.map((m) => (
              <GridChip key={m.key} active={sortKey === m.key} onClick={() => rankBy(m.key)} label={m.label} />
            ))}
          </span>
        </div>
        {/* The glyph is drawn, not imported — the page carries no icon set, and
            it is the same two elements the Sensor Monitor bar and the User
            accounts roster draw, so the three search fields cannot fall out of
            step with each other. */}
        {typePicker}
        <div className="dr-searchwrap">
          <svg className="dr-searchwrap__icon" width="13" height="13" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            className="dr-search"
            value={query}
            onChange={(e) => update(() => setQuery(e.target.value))}
            placeholder="Search driver, ID or licence…"
          />
        </div>
        {/* The two exports, inline with the search that precedes them: this row
            is the table's toolbar, and a control that acts on the table belongs
            in it. They used to sit beside the page title, four cards above the
            grid they export.

            The titles say what each one covers, because neither follows this
            row's search box or chips — one is the selected driver's statement,
            the other the whole registry. */}
        <div className="dr-filters__tools">
          {onDriverReport && selectedName && (
            <DownloadReportButton
              onGenerate={onDriverReport}
              permission="driver:export"
              label={`${titleCase(selectedName).split(" ")[0]} PDF`}
            />
          )}
          <DownloadReportButton
            onGenerate={onAllDriversReport}
            permission="driver:export"
            label="All Drivers PDF"
          />
        </div>
      </div>

      <div data-tour="page-table" className="dr-grid-card">
        <div className="dr-grid-scroll">
          <table className="dr-grid">
            <thead>
              <tr>
                <GridTh label="Driver" k="driver" sortKey={sortKey} dir={sortDir} onClick={toggleSort} />
                {/* The unit they were last in, beside the person who drove it. */}
                <GridTh label="Vehicle" k="vehicle" sortKey={sortKey} dir={sortDir} onClick={toggleSort} />
                <GridTh label="Status" k="status" sortKey={sortKey} dir={sortDir} onClick={toggleSort} />
                {/* The window the row's figures cover. It sits with the WORDS,
                    before the measurements, because it qualifies all six of
                    them — the same place Sensor Monitor puts the day its fuel
                    columns are counted over. */}
                <GridTh label="Period" k="period" sortKey={sortKey} dir={sortDir} onClick={toggleSort} />
                <GridTh label="Rating" k="rating" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Trips" k="trips" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Tonnes" k="tonnes" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Mileage" k="mileageKm" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Fuel theft" k="fuelTheftCases" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Overspeed" k="overspeedingCases" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Harsh accel." k="harshAccelerationCases" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
                <GridTh label="Hard braking" k="harshBrakingCases" sortKey={sortKey} dir={sortDir} onClick={toggleSort} num />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((d, i) => {
                const st = statusMeta(d.status);
                // Position by the measure, best first, whichever way it sorts.
                const pos = at * step + i;
                const rank = sortDir === "desc" ? pos + 1 : sorted.length - pos;
                // The row IS the control — this is a master-detail grid and
                // picking a driver is the point of it. It was mouse-only: no
                // tabindex, no key handler, no selected state announced.
                return (
                  <tr
                    key={d.id}
                    className={d.id === selectedId ? "dr-grid__row--selected" : ""}
                    onClick={() => onSelect(d.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(d.id); }
                    }}
                    tabIndex={0}
                    aria-selected={d.id === selectedId}
                  >
                    <td className="dr-drivercell">
                      <span className="dr-driver">
                        <span className="dr-rank" aria-label={ranked ? `Rank ${rank}` : undefined}>
                          {ranked ? rank : ""}
                        </span>
                        {/* Neutral, not per-driver. An identity hash paints a
                            colour that means nothing, and the eye reads it as
                            a status — next to the status badge and the two
                            incident columns, which DO carry colour, that is
                            six hues competing in one row. The initials are
                            the identifier; grey lets them be. This is the one
                            thing the User accounts row does that this row
                            does not: that table spends no other colour, so a
                            hue per person costs it nothing. */}
                        <span className="dr-avatar">
                          {initialsOf(d.fullName)}
                        </span>
                        {/* Name over identifier, which is the roster's stack.
                            The employee number and the licence were already
                            SEARCHABLE from the box above this grid and were
                            nowhere on screen — so a search by staff number
                            returned a row that could not be checked against
                            the number typed. The second line is also what
                            separates two drivers with one name, which a
                            registry synced from three sources has. */}
                        <span className="dr-driver__ident">
                          <span className="dr-driver__name">{titleCase(d.fullName)}</span>
                          {(d.employeeId || d.licenceNumber) && (
                            <span className="dr-driver__sub"
                                  /* The column is capped, and on a tablet the
                                     cap is 108px — a licence clipped mid-code
                                     is recoverable from a pointer rather than
                                     from the detail panel. */
                                  title={[
                                    d.employeeId ? `#${d.employeeId}` : null,
                                    d.licenceNumber ? `Licence ${d.licenceNumber}` : null,
                                  ].filter(Boolean).join(" · ")}>
                              {d.employeeId ? `#${d.employeeId}` : ""}
                              {d.employeeId && d.licenceNumber ? " · " : ""}
                              {d.licenceNumber ? `Lic ${d.licenceNumber}` : ""}
                            </span>
                          )}
                        </span>
                      </span>
                    </td>
                    <VehicleCell plate={d.vehicle} from={d.vehicleFrom} />
                    <td>
                      {/* The dot is kept INSIDE the badge rather than replaced
                          by it: a wash carries its meaning in its fill, which
                          is the part a red-green reader cannot use, and this
                          row already asks the eye to separate an amber column
                          from a red one. */}
                      <span className={`dr-grid__badge dr-grid__badge--${st.tone}`}>
                        <span className="dr-grid__dot" aria-hidden="true" />
                        {st.label}
                      </span>
                    </td>
                    <PeriodCell w={windowFor(d.id)} />
                    {/* `data-label` is what lets a row become a card under
                        768px: with no table head above it, each figure has to
                        carry the column name it came from. Inert on a desk,
                        where the head is still doing that job. */}
                    <MetricCell label="Rating" k="rating" value={d.rating} decimals={1} sortKey={sortKey} max={barMax}
                                prefix={<span className="dr-star" aria-hidden="true">★</span>} />
                    <MetricCell label="Trips" k="trips" value={d.trips} sortKey={sortKey} max={barMax} />
                    <MetricCell label="Tonnes" k="tonnes" value={d.tonnes} decimals={1} sortKey={sortKey} max={barMax} />
                    <MetricCell label="Mileage" k="mileageKm" value={d.mileageKm} sortKey={sortKey} max={barMax} />
                    {/* Incidents carry a DOT as well as a colour. Red-on-amber
                        is exactly the pair a red-green dichromat cannot
                        separate, and these two columns sit side by side. The
                        marker says "there is something here" without asking
                        the reader to name the hue. */}
                    <IncidentCell n={d.fuelTheftCases} tone="theft" label="Fuel theft" />
                    <IncidentCell n={d.overspeedingCases} tone="speed" label="Overspeed" />
                    <IncidentCell n={d.harshAccelerationCases ?? 0} tone="speed" label="Harsh accel." />
                    <IncidentCell n={d.harshBrakingCases ?? 0} tone="speed" label="Hard braking" />
                  </tr>
                );
              })}
              {sorted.length === 0 && (
                <tr><td colSpan={12} className="dr-grid__empty">No drivers match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {/* Prev · where you are · Next, centred under the last row. The
            buttons stay in place and grey out at either end rather than
            vanishing, so the pair never shifts under a pointer that is
            clicking through pages. */}
        {pageCount > 1 && (
          <TablePager label="Driver pages" pager={{
            page: at, pageCount, total: sorted.length,
            from: sorted.length ? at * step + 1 : 0, to: at * step + pageRows.length, setPage,
          }} />
        )}
      </div>
    </>
  );
}


function GridChip({ label, active, onClick }) {
  return (
    <button
      type="button"
      className={`dr-chip${active ? " dr-chip--active" : ""}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/**
 * A figure, and — in the column the grid is ranked by — a bar under it.
 *
 * Only the ranked column draws one. Bars in all four would be four rankings at
 * once, which is a chart nobody asked for; one bar says which column the order
 * comes from and how far apart the rows are on it.
 */
function MetricCell({ label, k, value, decimals = 0, sortKey, max, prefix = null }) {
  const barred = BAR_KEYS.has(k) && sortKey === k;
  return (
    <td className={"dr-num" + (barred ? " dr-num--ranked" : "")} data-label={label}>
      <span className="dr-metric">
        <span className="dr-metric__num">{prefix}{prefix ? " " : ""}{fmt(value, decimals)}</span>
        {barred && (
          <span className="dr-metric__track" aria-hidden="true">
            <span className="dr-metric__fill" style={{ "--share": Math.max(0, Math.min((value ?? 0) / max, 1)) }} />
          </span>
        )}
      </span>
    </td>
  );
}

function GridTh({ label, k, sortKey, dir, onClick, num }) {
  const active = sortKey === k;
  return (
    <th
      className={num ? "dr-num" : undefined}
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
    >
      {/* A real button, not a th with onClick. Sorting is this grid's second
          interaction after selection, and it was reachable only by mouse.
          aria-sort goes on the header cell, where a screen reader looks for it. */}
      <button type="button" className="dr-grid__sort" onClick={() => onClick(k)}
              title={`Sort by ${label.toLowerCase()}`}>
        <span>{label}</span>
        {/* Drawn in CSS rather than ▲/▼: those sit on a different baseline in
            every fallback font and drift against the label. */}
        <span className={"dr-caret" + (active ? ` dr-caret--${dir}` : "")} aria-hidden="true" />
      </button>
    </th>
  );
}

/**
 * The unit this driver is on.
 *
 * The registration from their most recent trip — the truck they actually got
 * into — and where the roster holds no trip for them, the unit they are
 * POSTED to, which the server hands over as `vehicleFrom: 'assignment'`. A
 * driver who has not driven inside the history the payload covers is not a
 * driver on no lorry, and a column of em-dashes down the night shift is worse
 * than the weaker fact, so the weaker fact is shown and marked: dimmer, with
 * the distinction in the title rather than in a second line of type.
 *
 * An em-dash is left for the case where the data genuinely has no answer —
 * neither a trip nor a posting, or a server that predates the field. That is
 * a roster gap to be filled by attaching a vehicle to the driver, not by this
 * page inventing a plate for them.
 */
function VehicleCell({ plate, from }) {
  if (!plate) {
    return (
      <td className="dr-veh dr-veh--none" data-label="Vehicle" title="No trip on record and no vehicle assigned">
        -
      </td>
    );
  }
  const posted = from === "assignment";
  return (
    <td
      className={`dr-veh${posted ? " dr-veh--posted" : ""}`}
      data-label="Vehicle"
      title={posted ? "Assigned to this unit, no trip on record yet" : "Last unit driven"}
    >
      {plate}
    </td>
  );
}

/**
 * The active window, or an honest blank.
 *
 * The count of active days rides in the title rather than in the cell: two
 * dates already tell the reader where the row sits in the quarter, and a third
 * figure in the same cell would be the only column here carrying two numbers.
 */
function PeriodCell({ w }) {
  if (!w) return <td className="dr-when dr-when--none" data-label="Period">No activity</td>;
  return (
    <td className="dr-when" data-label="Period" title={`${w.days} active day${w.days === 1 ? "" : "s"} in the period`}>
      {w.label}
    </td>
  );
}

/** A count that is zero, or a count that wants attention. */
function IncidentCell({ n, tone, label }) {
  if (!n) return <td className="dr-num dr-num--zero" data-label={label}>0</td>;
  return (
    <td className={`dr-num dr-incident dr-incident--${tone}`} data-label={label}>
      <span className="dr-incident__dot" aria-hidden="true" />
      {fmt(n)}
    </td>
  );
}

/** Scorecard › Supervisors | Drivers, for the organisations with work plan supervisors. */
function ScoreWhoSwitch({ who, onPick, driversLabel }) {
  return (
    <>
      <span className="dr-rankby__label" aria-hidden="true">Who</span>
      <span className="dr-seg" role="group" aria-label="Scorecard for">
        {[["supervisors", "Supervisors"], ["drivers", driversLabel]].map(([k, label]) => (
          <button key={k} type="button" className={`dr-chip${who === k ? " dr-chip--active" : ""}`}
                  aria-pressed={who === k} onClick={() => onPick(k)}>
            {label}
          </button>
        ))}
      </span>
    </>
  );
}
