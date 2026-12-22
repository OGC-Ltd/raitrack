// Drivers › By unit (operator, 2026-12-22: "filter a unit by a period of time
// to see the driver it was assigned to on each and every single day within the
// selected period"). One unit, a period of up to 92 days, and a row for every
// day — a day with nobody on the unit says so rather than dropping out.
//
// Laid out in the Analytics tab's grammar (operator, 2026-12-22: "match the
// analytics page"): the toolbar row, then the hairline strip of cells — the
// unit with its days drawn as one bar, the drivers ranked by days, and who
// holds it on the last day — then the roster grid, avatar and badge included.

import { useMemo, useState } from "react";
import { useFleetLiveShared } from "../../context/FleetLiveContext";
import { useApiData } from "../../hooks/useApiData";
import { getUnitDriverDays } from "../../api/drivers";
import UnitPicker from "../body/UnitPicker";
import DateRangePicker from "../layout/DateRangePicker";
import LoadError from "../shared/LoadError";
import EmptyNote from "../shared/EmptyNote";
import { StaffSpinner } from "./StaffLoading";
import { downloadTableCsv } from "../../utils/tableExport";
import DownloadReportButton from "../shared/DownloadReportButton";
import { makeReportDoc } from "../../api/reports";
import { saveFile } from "../../api/tripReport";
import { unitDaysDoc } from "../../lib/unitDriverDaysDoc";
import { displayPlate } from "../../lib/plate";
import {
  dayLabel, heldLabel, nameOf, csvRows, driverTally, periodSummary, tableRows, initialsOf, eatTime, SOURCE_LABEL, hasCounts, countText, hasKm, kmText, tripRows, tripsKm,
} from "../../lib/unitDriverDays";

const DAY = 86_400_000;
const MAX_DAYS = 92;
const eatDay = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
/** "1 Dec", for the day bar's tooltips. */
const shortDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const fmt = (n) => Number(n ?? 0).toLocaleString("en-GB");
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
/** The badge tone per source: a run is the live link, a posting standing, a plan planned. */
const SOURCE_TONE = { run: "active", posting: "unknown", "work-plan": "plan" };

function periods(now = Date.now()) {
  const today = eatDay(now);
  const t0 = Date.parse(`${today}T00:00:00Z`);
  const firstOfMonth = `${today.slice(0, 8)}01`;
  const lastMonthEnd = Date.parse(`${firstOfMonth}T00:00:00Z`) - DAY;
  return [
    { key: "7d", label: "7 days", from: iso(t0 - 6 * DAY), to: today },
    { key: "30d", label: "30 days", from: iso(t0 - 29 * DAY), to: today },
    { key: "month", label: "This month", from: firstOfMonth, to: today },
    { key: "last", label: "Last month", from: `${iso(lastMonthEnd).slice(0, 8)}01`, to: iso(lastMonthEnd) },
  ];
}

export default function UnitDriverDaysView({ who, fleet = "Fleet", orgCode = null, initialUnit = null }) {
  const { vehicles = [], orgId } = useFleetLiveShared();
  const options = useMemo(() => periods(), []);
  const today = options[0].to;
  const [unitId, setUnitId] = useState(initialUnit);
  const [period, setPeriod] = useState({ key: "30d", from: options[1].from, to: options[1].to });
  const unit = useMemo(() => vehicles.find((v) => v.vehicleId === unitId) ?? null, [vehicles, unitId]);

  const { data, loading, error, retry } = useApiData(
    () => (unitId && orgId ? getUnitDriverDays({ orgId, vehicleId: unitId, from: period.from, to: period.to }) : Promise.resolve(null)),
    [orgId, unitId, period.from, period.to],
    { cacheKey: unitId ? `ft-unit-driver-days:${orgId}:${unitId}:${period.from}:${period.to}` : null },
  );
  const tally = useMemo(() => driverTally(data?.days), [data]);
  const summary = useMemo(() => periodSummary(data?.days), [data]);
  const rows = useMemo(() => tableRows(data?.days), [data]);
  const plate = data?.plate ?? (unit ? displayPlate(unit) : "");
  const counts = hasCounts(data?.days);
  const km = counts && hasKm(data?.days);
  const trips = useMemo(() => tripRows(data?.trips), [data]);

  const csv = () => downloadTableCsv({
    head: ["Date", who.title, "Employee no. / role", "On the unit", "Source", ...(counts ? ["Sign-outs", "Sign-ins", "Dispatches"] : []), ...(km ? ["Km"] : [])],
    body: csvRows(data?.days),
    filenameSlug: `${String(plate).replace(/\s+/g, "")}-drivers-${period.from}-to-${period.to}`,
  });

  // The same letterhead PDF as the Analytics tab's reports, off the days on screen.
  const pdf = async () => {
    const doc = unitDaysDoc(data, { fleet, orgCode, who });
    const { blob, filename } = await makeReportDoc({ orgId, doc, landscape: doc.landscape });
    saveFile(blob, filename);
  };

  return (
    <section className="ud" aria-label={`${who.title} by unit`}>
      {/* The toolbar, in the roster's row: what to read, then the export. */}
      <div className="dr-filters ud-filters">
        <div className="ud-unit">
          <span className="dr-rankby__label" aria-hidden="true">Unit</span>
          <UnitPicker vehicles={vehicles} value={unitId} onChange={setUnitId} />
        </div>
        <div className="dr-filters__chips" role="group" aria-label="Period">
          <span className="dr-rankby__label" aria-hidden="true">Period</span>
          <span className="dr-seg">
            {options.map((p) => (
              <button key={p.key} type="button" aria-pressed={period.key === p.key}
                      className={`dr-chip${period.key === p.key ? " dr-chip--active" : ""}`}
                      onClick={() => setPeriod(p)}>{p.label}</button>
            ))}
          </span>
          <DateRangePicker from={period.from} to={period.to} today={today} maxDays={MAX_DAYS} quickPicks={false}
                           label="Period" onChange={(from, to) => setPeriod({ key: null, from, to })} />
        </div>
        <div className="dr-filters__tools">
          <button type="button" className="dr-pager__btn" disabled={!data?.days?.length} onClick={csv}
                  title="Every day of the period as a CSV (opens in Excel)">CSV</button>
          <DownloadReportButton onGenerate={pdf} permission="driver:export" label={plate ? `${plate} PDF` : "Unit PDF"}
                                disabledReason={!data?.days?.length ? "Pick a unit first" : undefined} />
        </div>
      </div>

      {!unitId ? (
        <div className="dr-grid-card ud-empty">
          <EmptyNote icon="ti-truck" tone="info" title="No unit picked">
            Pick a unit to see who it was assigned to on each day of the period.
          </EmptyNote>
        </div>
      ) : error ? (
        <LoadError label={`${plate} ${who.many}`} onRetry={retry}
                   message={error?.status === 404 ? "The server doesn't offer this view yet. It needs the fleet-server update." : error?.status === 422 ? error.message : undefined} />
      ) : loading && !data ? (
        <div className="dr-grid-card"><StaffSpinner what={`${plate} days`} /></div>
      ) : data ? (
        <>
          <div className="dr-layout">
            <section className="dr-strip ud-strip" aria-label={`${plate}, ${data.from} to ${data.to}`}>
              <UnitCell plate={plate} days={data.days} summary={summary} tally={tally} who={who} />
              <DriversCell tally={tally} summary={summary} who={who} />
              <NowCell summary={summary} who={who} workPlansOk={data.workPlansOk} />
            </section>
          </div>

          <div className="dr-grid-card">
            <div className="dr-grid-scroll">
              <table className={`dr-grid ud-grid${counts ? " ud-grid--counts" : ""}${km ? " ud-grid--km" : ""}`}>
                <thead>
                  <tr>
                    <th>Date</th><th>{who.title}</th><th>On the unit</th><th>Source</th>
                    {counts && <>
                      <th className="ud-num" title="Times the gate signed the unit out that day">Sign-outs</th>
                      <th className="ud-num" title="Times the gate signed the unit back in that day">Sign-ins</th>
                      <th className="ud-num" title="Dispatch and sales runs that started that day">Dispatches</th>
                      {km && <th className="ud-num" title="Km of the trips signed out that day, from sign-out to sign-in">Km</th>}
                    </>}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => r.driver ? (
                    <tr key={r.key} className={r.first ? undefined : "ud-row--same"}>
                      <td className="ud-day" data-label="Date">{dayLabel(r.day)}</td>
                      <td className="dr-drivercell">
                        <span className="dr-driver">
                          <span className="dr-avatar">{initialsOf(r.driver)}</span>
                          <span className="dr-driver__ident">
                            <span className="dr-driver__name">{nameOf(r.driver)}</span>
                            {(r.driver.employeeId || r.driver.role) && (
                              <span className="dr-driver__sub">{r.driver.employeeId ?? r.driver.role}</span>
                            )}
                          </span>
                        </span>
                      </td>
                      <td className="ud-held" data-label="On the unit">
                        {heldLabel(r.driver, r.day)}
                        {r.driver.returnedAt && <span className="ud-sub">signed in at the yard {eatTime(r.driver.returnedAt)}</span>}
                      </td>
                      <td className="ud-src">
                        <span className={`dr-grid__badge dr-grid__badge--${SOURCE_TONE[r.driver.source] ?? "unknown"}`}>
                          {SOURCE_LABEL[r.driver.source] ?? r.driver.source}
                        </span>
                      </td>
                      {counts && <CountCells r={r} km={km} />}
                    </tr>
                  ) : (
                    <tr key={r.key} className="ud-row--gap">
                      <td className="ud-day" data-label="Date">{dayLabel(r.day)}</td>
                      <td className="dr-drivercell">
                        <span className="dr-driver">
                          <span className="dr-avatar ud-avatar--none" aria-hidden="true" />
                          <span className="dr-driver__name">No {who.one} recorded</span>
                        </span>
                      </td>
                      <td className="ud-held" data-label="On the unit" />
                      <td className="ud-src" />
                      {counts && <CountCells r={r} km={km} />}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {Array.isArray(data.trips) && <TripsCard trips={trips} total={tripsKm(data.trips)} who={who} />}
        </>
      ) : null}
    </section>
  );
}

/** The day's sign-outs, sign-ins and dispatches, on its first row only. */
function CountCells({ r, km }) {
  const keys = [["signOuts", "Sign-outs"], ["signIns", "Sign-ins"], ["dispatches", "Dispatches"], ...(km ? [["km", "Km"]] : [])];
  return keys.map(([k, label]) => (
    <td key={k} className="ud-num" data-label={label}
        title={r.first && r.counts[k] == null ? (k === "km" ? "The km could not be measured" : "The gate log could not be read") : undefined}>
      {r.first ? (k === "km" ? kmText(r.counts[k]) : countText(r.counts[k])) : ""}
    </td>
  ));
}

/** Every trip through the gate: sign-out, sign-in, who had the unit, and the km between. */
function TripsCard({ trips, total, who }) {
  return (
    <div className="dr-grid-card ud-trips">
      <div className="ud-trips__head">
        <h3 className="ud-trips__title">Trips</h3>
        <span className="ud-trips__aside">{plural(trips.length, "trip")}, {kmText(total)} km from sign-out to sign-in</span>
      </div>
      {trips.length === 0 ? (
        <p className="ud-quiet ud-trips__none">The gate signed this unit out on no trip in the period.</p>
      ) : (
        <div className="dr-grid-scroll">
          <table className="dr-grid ud-tripgrid">
            <thead>
              <tr>
                <th>Signed out</th><th>Signed in</th><th>Time out</th><th>{who.title}</th>
                <th className="ud-num" title="From sign-out to sign-in, on the tracker's odometer where it sends one, else the GPS">Km</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.key}>
                  <td className="ud-day" data-label="Signed out">{t.out}</td>
                  <td data-label="Signed in" className={t.noIn || t.open ? "ud-held ud-trips__muted" : "ud-held"}>{t.in}</td>
                  <td data-label="Time out" className="ud-held">{t.length}</td>
                  <td data-label={who.title} className="ud-held">{t.driver}</td>
                  <td className="ud-num" data-label="Km"
                      title={t.km ? (t.source === "odometer" ? "From the odometer" : "From the GPS") : t.noIn ? "No sign-in, so no km" : undefined}>{t.km}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The unit, its three facts, and the period drawn as one cell per day. */
function UnitCell({ plate, days, summary, tally, who }) {
  const facts = [
    { label: `${who.title}s`, value: fmt(tally.length) },
    { label: "Handovers", value: fmt(summary.handovers) },
    { label: "Days without", value: fmt(summary.gaps) },
  ];
  return (
    <div className="dr-cell dr-fleet ud-unitcell">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">Unit</span>
      </div>
      <div className="dr-summary__lead">
        <span className="dr-summary__figure ud-plate">{plate}</span>
        <span className="dr-summary__caption">a {who.one} on {fmt(summary.covered)} of {plural(summary.total, "day")}</span>
      </div>
      <dl className="dr-fleet__facts">
        {facts.map((f) => (
          <div key={f.label} className="dr-fleet__fact">
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      <div className="dr-fleet__mix">
        <span className="dr-fleet__mixlabel">Days, oldest first</span>
        <span className="dr-fleet__bar ud-daybar" role="img"
              aria-label={`${plural(summary.covered, "day")} with a ${who.one}, ${plural(summary.gaps, "day")} without`}>
          {days.map((d) => (
            <span key={d.day}
                  className={`dr-fleet__seg ${d.drivers.length ? "dr-fleet__seg--done" : "dr-fleet__seg--new"}`}
                  style={{ flexGrow: 1 }}
                  title={`${shortDay(d.day)}: ${d.drivers.length ? [...new Set(d.drivers.map(nameOf))].join(", ") : `no ${who.one}`}`} />
          ))}
        </span>
        <ul className="dr-fleet__legend">
          <li className="dr-fleet__key dr-fleet__key--done"><span className="dr-fleet__swatch" aria-hidden="true" />With a {who.one}<b>{fmt(summary.covered)}</b></li>
          <li className="dr-fleet__key dr-fleet__key--new"><span className="dr-fleet__swatch" aria-hidden="true" />No {who.one}<b>{fmt(summary.gaps)}</b></li>
        </ul>
      </div>
    </div>
  );
}

/** Who drove it, most days first, in the Summary cell's rows. */
function DriversCell({ tally, summary, who }) {
  const shown = tally.slice(0, 5);
  const lead = tally[0] ?? null;
  return (
    <div className="dr-cell dr-summary">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">{who.title}s</span>
      </div>
      <div className="dr-summary__lead">
        <span className="dr-summary__figure">{fmt(lead?.days ?? 0)}</span>
        <span className="dr-summary__caption">{lead ? <>days with<br />{lead.name}</> : <>days with<br />any {who.one}</>}</span>
      </div>
      <div className="dr-summary__incidents">
        {shown.length === 0 ? (
          <p className="ud-quiet">No {who.one} on this unit in the period.</p>
        ) : shown.map((t) => (
          <div key={t.name} className="dr-summary__incident ud-who" title={`${t.name} (${plural(t.days, "day")})`}>
            <span className="dr-summary__name">{t.name}</span>
            <span className="dr-summary__count">{fmt(t.days)}</span>
          </div>
        ))}
        {tally.length > shown.length && <p className="ud-quiet">and {fmt(tally.length - shown.length)} more</p>}
        {summary.signIns > 0 && <p className="ud-quiet">{plural(summary.signIns, "yard sign-in")} in the period</p>}
      </div>
    </div>
  );
}

/** Who holds it on the period's last day, and the days by where the link came from. */
function NowCell({ summary, who, workPlansOk }) {
  const now = summary.now;
  const rows = [
    { key: "run", label: SOURCE_LABEL.run },
    { key: "posting", label: SOURCE_LABEL.posting },
    { key: "work-plan", label: SOURCE_LABEL["work-plan"] },
  ];
  return (
    <div className="dr-cell dr-summary">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">{summary.lastDay ? dayLabel(summary.lastDay) : "Last day"}</span>
      </div>
      <div className="dr-summary__lead ud-now">
        {now ? (
          <>
            <span className="dr-avatar">{initialsOf(now)}</span>
            <span className="ud-now__who">
              <span className="ud-now__name">{nameOf(now)}</span>
              <span className="dr-summary__caption">{heldLabel(now, summary.lastDay)}</span>
            </span>
          </>
        ) : (
          <span className="dr-summary__caption">No {who.one} on the unit<br />on the last day</span>
        )}
      </div>
      <div className="dr-summary__incidents">
        {rows.map((r) => (
          <div key={r.key} className="dr-summary__incident ud-who">
            <span className="dr-summary__name">{r.label} days</span>
            <span className="dr-summary__count">{fmt(summary.sources[r.key])}</span>
          </div>
        ))}
        {workPlansOk === false && <p className="ud-quiet">FactorySuite work plans could not be read just now.</p>}
      </div>
    </div>
  );
}
