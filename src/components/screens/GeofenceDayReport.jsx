/*
 * Geofence 2 (operator, 22 Dec 2026): one day, a section a geofence, each
 * unit's visit to it with its time in, time out and duration. West Kenya's
 * weighbridges first (Amuka, Khalaba, Magut ticked to start); every other
 * geofence of the organisation is in the picker, so one drawn later is there
 * to tick. Beside the Geofences tab until it takes its place.
 * lib/geofenceDayReport shapes the tables; the visits are lib/geofenceReport's.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { fleetDay } from '../../lib/fleetReports';
import { LEAD_MS, placesIn, placeNames, geofenceRows, vehicleName, endsNow } from '../../lib/geofenceReport';
import {
  COLUMNS, NO_VISITS, startingPicks, dayPeriod, dayWords, clockWords, visitCells, sectionsOf, sectionWords, exportTables, pdfSpec,
} from '../../lib/geofenceDayReport';
import { loadPings } from '../../api/fleetReports';
import { loadZones } from '../../hooks/useEstateZones';
import { downloadTableCsv } from '../../utils/tableExport';
import { downloadLetterheadTablePdf } from '../../api/tableLetterheadPdf';
import { useLetterheadFleet } from '../../hooks/useLetterheadFleet';
import TableToolbar from '../body/TableToolbar';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import CheckPicker from './CheckPicker';
import UnitsPicker from './UnitsPicker';
import { ALL, groupsOf as unitGroupsOf, rowsOfGroup, withGroups } from '../../lib/reportUnits';
import DateRangePicker from '../layout/DateRangePicker';

const natural = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });

/** The geofences last picked, per organisation, kept on this browser. */
const memoryKey = (orgCode) => `geofence2.places.${orgCode ?? 'org'}`;
function remembered(orgCode) {
  try { return JSON.parse(localStorage.getItem(memoryKey(orgCode)) ?? 'null'); } catch { return null; }
}
function remember(orgCode, places) {
  try { localStorage.setItem(memoryKey(orgCode), JSON.stringify(places)); } catch { /* private mode: not kept */ }
}

export default function GeofenceDayReport({ orgId, orgCode, vehicles }) {
  const fleet = useLetterheadFleet();
  const today = fleetDay(Date.now());
  const [day, setDay] = useState(today);

  // The organisation's geofences, for the picker
  const [zones, setZones] = useState(null);         // FeatureCollection | 'error' | null (loading)
  useEffect(() => {
    if (!orgId) return undefined;
    let live = true;
    setZones(null);
    loadZones(orgId).then((z) => { if (live) setZones(z ?? { features: [] }); }, () => { if (live) setZones('error'); });
    return () => { live = false; };
  }, [orgId]);
  const names = useMemo(() => (zones && zones !== 'error' ? placeNames(zones) : []), [zones]);
  const [places, setPlaces] = useState(null);       // null: every geofence
  // Ticked to start: the last pick on this browser, else West Kenya's three weighbridges
  useEffect(() => { if (names.length) setPlaces(startingPicks(names, remembered(orgCode))); }, [names, orgCode]);
  const pickPlaces = (p) => { setPlaces(p); remember(orgCode, p); };

  const [run, setRun] = useState({ status: 'idle' });
  const [group, setGroup] = useState(ALL);
  const runId = useRef(0);

  const problem = !orgId ? 'Waiting for the organisation to load'
    : zones === 'error' ? 'The geofences could not be read'
      : zones && !names.length ? 'There are no geofences on the platform for this organisation'
        : places && !places.length ? 'Pick at least one geofence' : null;

  const execute = async () => {
    if (problem || !zones) return;
    const id = ++runId.current;
    const live = () => id === runId.current;
    const { from, to } = dayPeriod(day);
    const ctx = { from, to: to ?? Date.now() };
    const picked = (places ?? names).slice().sort(natural);
    try {
      setRun({ status: 'loading', words: 'Finding the geofences and units', done: 0, total: 0 });
      const list = placesIn(zones, picked);
      const units = (vehicles ?? []).filter((v) => v.vehicleId && vehicleName(v));
      let rows = [];
      let failed = 0;
      if (list.length && units.length) {
        const r = await loadPings({
          orgId, vehicles: units, from: ctx.from - LEAD_MS, to: ctx.to,
          onProgress: ({ done, total }) => { if (live()) setRun({ status: 'loading', words: 'Reading each unit’s positions', done, total }); },
        });
        if (!live()) return;
        rows = geofenceRows(units, (vid) => r.pings.get(vid), list, ctx);
        failed = r.failed.size;
      }
      setRun({ status: 'done', rows: withGroups(rows, vehicles, orgCode), ctx, day, places: picked, failed });
    } catch (err) {
      if (live()) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  const done = run.status === 'done' ? run : null;
  const groups = useMemo(() => unitGroupsOf(done?.rows), [done]);
  const sections = useMemo(() => (done ? sectionsOf(rowsOfGroup(done.rows, group), done.places, done.ctx) : []), [done, group]);
  const visits = sections.reduce((n, s) => n + s.rows.length, 0);
  const running = done && endsNow(done.ctx.to);
  const slug = done ? `geofence-visits-${done.day}` : 'geofence-visits';

  const saveCsv = () => {
    if (!done) return;
    downloadTableCsv({ ...exportTables(sections, done.ctx, done.day), filenameSlug: slug, title: 'Geofence Visits', meta: [['Day', dayWords(done.day)]] });
  };
  const savePdf = () => {
    if (!done) return;
    downloadLetterheadTablePdf({ ...fleet, ...pdfSpec(sections, done.ctx, done.day), filenameSlug: slug });
  };

  return (
    <>
      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <DateRangePicker
          from={day} to={day} today={today} maxDays={1} quickPicks={false}
          label="Day" on
          text={`${day === today ? 'Today' : dayWords(day)}${day === today ? ' · to now' : ''}`}
          onChange={(f) => setDay(f)}
        />
        <UnitsPicker groups={groups} value={group} onChange={setGroup} total={done?.rows?.length} />
        <CheckPicker icon="ti-map-pin" label="Geofences" noun="geofences" allWord="All geofences" search
                     options={names.map((n) => ({ value: n, label: n }))} picked={places}
                     onChange={pickPlaces} />
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={execute}
                disabled={Boolean(problem) || !zones || run.status === 'loading'} title={problem ?? 'Make the report'}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="geofences" />} title="Geofence 2">
            Each unit’s visit to the geofences picked on one day: time in, time out and duration.
            Pick the day and the geofences, then press Run report.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report" progress={run.total ? run.done / run.total : null}>
            {run.total ? `${run.words}: ${Math.min(run.done + 1, run.total)} of ${run.total}.` : `${run.words}…`}
          </EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}

        {done && (
          <>
            <TableToolbar
              summary={<>
                Geofence Visits · <strong>{visits.toLocaleString('en-GB')}</strong> visit{visits === 1 ? '' : 's'}
                <span className="rpt-sub"> · {dayWords(done.day)}{running ? `, to ${clockWords(done.ctx.to, done.ctx.from)}` : ''}</span>
                {done.failed > 0 && <span className="rpt-warn"> · {done.failed} unit{done.failed === 1 ? '' : 's'} could not be read</span>}
              </>}
              onCsv={visits ? saveCsv : undefined}
              onPdf={visits ? savePdf : undefined}
            />
            {sections.map((s) => (
              <section key={s.place} className="gf2-section">
                <h3 className="gf2-title">
                  <strong>{s.place}</strong> · {dayWords(done.day)}
                  <span className="rpt-sub"> · {s.rows.length ? sectionWords(s) : NO_VISITS}</span>
                </h3>
                {s.rows.length > 0 && (
                  <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
                    <table className="sp4-table rpt-table gfr-table gf2-table">
                      <thead>
                        <tr>{COLUMNS.map((h, i) => <th key={h} scope="col" className={i === 3 ? 'rpt-num' : undefined}>{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {s.rows.map((r, k) => (
                          <tr key={`${r.vehicleId}-${r.in}-${k}`} className="sp4-tr">
                            {visitCells(r, done.ctx).map((x, i) => (
                              <td key={i} className={i === 0 ? 'rpt-unit' : i === 3 ? 'rpt-num' : undefined}>
                                {i === 2 && x === 'Still inside' ? <b>{x}</b> : x}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </>
  );
}
