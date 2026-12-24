/*
 * Trip breakdown, under Movements › Trips (operator, 24 Dec 2026): a unit's
 * day cut into 20 km sections with the fuel used over each, as a PDF made on
 * the server (fleet-server reports/trip-breakdown.pdf), the same as the
 * hand-made Menengai reports. Today by default; up to 7 days, one report a day.
 */

import { useMemo, useState } from 'react';
import { downloadTripBreakdown } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import { fleetDay } from '../../lib/fleetReports';
import EmptyNote from '../shared/EmptyNote';
import DateRangePicker from '../layout/DateRangePicker';

export const TRIP_BREAKDOWN_MAX_DAYS = 7;

const plateOf = (v) => String(v?.regPlate ?? v?.name ?? v?.vehicleId ?? '').trim();

export default function TripBreakdownReport({ orgId, vehicles = [] }) {
  const today = fleetDay(Date.now());
  const [days, setDays] = useState({ from: today, to: today });
  const [vehicleId, setVehicleId] = useState('');
  const [file, setFile] = useState({ busy: false, error: null });

  const units = useMemo(() => {
    const seen = new Map();
    for (const v of vehicles) if (v?.vehicleId && !seen.has(v.vehicleId)) seen.set(v.vehicleId, plateOf(v));
    return [...seen].map(([id, plate]) => ({ id, plate })).sort((a, b) => a.plate.localeCompare(b.plate));
  }, [vehicles]);

  const problem = !orgId ? 'Waiting for the organisation to load'
    : !vehicleId ? 'Pick a unit'
      : days.from > today ? 'That day has not started yet' : null;

  const download = async () => {
    if (problem || file.busy) return;
    setFile({ busy: true, error: null });
    try {
      const { blob, filename } = await downloadTripBreakdown({ orgId, vehicleId, from: days.from, to: days.to });
      saveFile(blob, filename);
      setFile({ busy: false, error: null });
    } catch (err) {
      setFile({ busy: false, error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };

  return (
    <>
      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <DateRangePicker from={days.from} to={days.to} today={today} maxDays={TRIP_BREAKDOWN_MAX_DAYS} spans={[]} label="Days"
                        onChange={(from, to) => setDays({ from, to: to ?? from })} />
        <label className="rpt-field">
          <span className="rpt-field__l">Unit</span>
          <select className="rpt-select" value={vehicleId} aria-label="Unit" onChange={(event) => setVehicleId(event.target.value)}>
            <option value="">Pick a unit</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.plate}</option>)}
          </select>
        </label>
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={download}
                disabled={Boolean(problem) || file.busy} title={problem ?? 'Download the report as a PDF'}>
          {file.busy ? 'Making the PDF…' : 'Download PDF'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      <div className="sp4-body rpt-body">
        {file.busy
          ? <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">Reading the unit’s tracker and fuel probe. A long day can take up to a minute.</EmptyNote>
          : file.error
            ? <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: download }}>{file.error}</EmptyNote>
            : <EmptyNote icon="ti-route" title="Trip breakdown">The unit’s day in 20 km sections, with the fuel used over each. Up to {TRIP_BREAKDOWN_MAX_DAYS} days, one report a day.</EmptyNote>}
      </div>
    </>
  );
}
