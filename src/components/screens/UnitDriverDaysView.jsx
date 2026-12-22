// Drivers › By unit (operator, 2026-12-22: "filter a unit by a period of time
// to see the driver it was assigned to on each and every single day within the
// selected period"). One unit, a period of up to 92 days, and a row for every
// day — a day with nobody on the unit says so rather than dropping out.

import { useMemo, useState } from "react";
import { useFleetLiveShared } from "../../context/FleetLiveContext";
import { useApiData } from "../../hooks/useApiData";
import { getUnitDriverDays } from "../../api/drivers";
import UnitPicker from "../body/UnitPicker";
import DateRangePicker from "../layout/DateRangePicker";
import LoadError from "../shared/LoadError";
import { StaffSpinner } from "./StaffLoading";
import { downloadTableCsv } from "../../utils/tableExport";
import { displayPlate } from "../../lib/plate";
import { dayLabel, heldLabel, nameOf, csvRows, driverTally, SOURCE_LABEL } from "../../lib/unitDriverDays";

const DAY = 86_400_000;
const MAX_DAYS = 92;
const eatDay = (ms) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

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

export default function UnitDriverDaysView({ who, initialUnit = null }) {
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
  const days = useMemo(() => [...(data?.days ?? [])].reverse(), [data]); // newest first
  const tally = useMemo(() => driverTally(data?.days), [data]);
  const plate = data?.plate ?? (unit ? displayPlate(unit) : "");

  const csv = () => downloadTableCsv({
    head: ["Date", who.title, "Employee no. / role", "On the unit", "Source"],
    body: csvRows(data?.days),
    filenameSlug: `${String(plate).replace(/\s+/g, "")}-drivers-${period.from}-to-${period.to}`,
  });

  return (
    <section className="ud" aria-label={`${who.title} by unit`}>
      <div className="dr-filters ud-filters">
        <div className="ud-unit"><UnitPicker vehicles={vehicles} value={unitId} onChange={setUnitId} /></div>
        <div className="dr-filters__chips" role="group" aria-label="Period">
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
        <button type="button" className="dr-pager__btn" disabled={!data?.days?.length} onClick={csv}
                title="Every day of the period as a CSV (opens in Excel)">CSV</button>
      </div>

      {!unitId ? (
        <p className="ud-note">Pick a unit to see who it was assigned to on each day of the period.</p>
      ) : error ? (
        <LoadError label={`${plate} ${who.many}`} onRetry={retry}
                   message={error?.status === 404 ? "The server doesn't offer this view yet. It needs the fleet-server update." : error?.status === 422 ? error.message : undefined} />
      ) : loading && !data ? (
        <StaffSpinner what={`${plate} days`} />
      ) : data ? (
        <>
          <p className="ud-summary">
            <strong>{plate}</strong>: a {who.one} on {data.coveredDays} of {data.days.length} days
            {tally.length > 0 && <> · {tally.slice(0, 4).map((t) => `${t.name} (${t.days} ${t.days === 1 ? "day" : "days"})`).join(", ")}{tally.length > 4 ? `, and ${tally.length - 4} more` : ""}</>}
            {data.workPlansOk === false && <> · FactorySuite work plans could not be read just now</>}
          </p>
          <div className="dr-grid-card">
            <div className="dr-grid-scroll">
              <table className="dr-grid ud-grid">
                <thead>
                  <tr><th>Date</th><th>{who.title}</th><th>On the unit</th><th>Source</th></tr>
                </thead>
                <tbody>
                  {days.map(({ day, drivers }) => drivers.length === 0 ? (
                    <tr key={day} className="ud-gap">
                      <td className="ud-day">{dayLabel(day)}</td>
                      <td colSpan={3}>No {who.one} recorded</td>
                    </tr>
                  ) : drivers.map((d, i) => (
                    <tr key={`${day}-${i}`} className={i > 0 ? "ud-more" : undefined}>
                      <td className="ud-day">{i === 0 ? dayLabel(day) : ""}</td>
                      <td>
                        <span className="ud-name">{nameOf(d)}</span>
                        {(d.employeeId || d.role) && <span className="ud-sub">{d.employeeId ?? d.role}</span>}
                      </td>
                      <td>{heldLabel(d, day)}{d.returnedAt ? <span className="ud-sub">signed in at the yard</span> : null}</td>
                      <td>{SOURCE_LABEL[d.source] ?? d.source}</td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
