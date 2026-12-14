/*
 * Geofence Report (operator, 3 Nov 2026; West Kenya's sheet first): every
 * visit a vehicle made to a geofence over a period the operator picks, one
 * row a visit (Registration, Geofence, Time in, Time out, Duration in
 * geofence). A template (lib/reportTemplates): each organisation that has it
 * makes its own, and where it is one of a family (West Kenya: West Sugar,
 * Kabras, Nzoia) the operator may tick the others to make it for them
 * together. lib/geofenceReport does the reading; this is the page, its
 * pickers, and the PDF, JPEG and CSV.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchSnapshot } from '../../services/snapshot';
import { mapSnapshotVehicle } from '../../lib/vehicleMap';
import { fleetDay, lastSevenDays } from '../../lib/fleetReports';
import { useReportOrgs } from '../../hooks/useReportOrgs';
import {
  LEAD_MS, MAX_DAYS, COLUMNS, placesIn, placeNames, geofenceRows, rowCells, counts, periodProblem, periodWords, pickedPeriod, endsNow, csvTable, geofencePdfBody,
  vehicleName,
} from '../../lib/geofenceReport';
import { loadPings } from '../../api/fleetReports';
import { loadZones } from '../../hooks/useEstateZones';
import { makeReportPdf } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import { savePdfAsJpeg } from '../../api/pdfJpeg';
import JpegButton, { PreviewButton } from '../shared/JpegButton';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import PdfPreview from '../shared/PdfPreview';
import { downloadTableCsv } from '../../utils/tableExport';
import TableToolbar from '../body/TableToolbar';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import CheckPicker from './CheckPicker';
import UnitsPicker from './UnitsPicker';
import { ALL, groupsOf as unitGroupsOf, rowsOfGroup, withGroups } from '../../lib/reportUnits';
import { useReportEditor } from './ReportEditor';
import { geofenceDoc } from '../../lib/reportDocs';
import DateRangePicker, { pickedText } from '../layout/DateRangePicker';
import HourWindow, { hh, hoursText } from './HourWindow';
import ReportStrip from './ReportStrip';


export default function GeofenceReport({ orgId, orgCode, vehicles, companyName }) {
  // This organisation, or several of its family together (hooks/useReportOrgs)
  const { code, picked: pickedOrgs, several, orgIdOf, nameOf, keepUnit, pickedWords, picker, typePicker } = useReportOrgs('geofences', { orgId, orgCode, companyName });

  // The period: from today's midnight to now, unless picked
  const today = fleetDay(Date.now());
  // The last 7 days, today included (operator, 10 Dec 2026: every report opens on them)
  const [days, setDays] = useState(() => { const w = lastSevenDays(); return { fromDay: w.from, toDay: w.to, start: 0, end: 24 }; });
  const now = Date.now();
  const { from, to } = pickedPeriod(days, now);     // to null: now
  const period = { from, to: to ?? now };

  // The geofences of the organisations picked, for the geofence picker
  const [zonesBy, setZonesBy] = useState({});      // code → FeatureCollection | 'error'
  useEffect(() => {
    if (!orgId) return undefined;
    let live = true;
    pickedOrgs.filter((c) => !zonesBy[c]).forEach(async (c) => {
      try {
        const id = await orgIdOf(c);
        const z = id ? await loadZones(id) : null;
        if (live) setZonesBy((m) => ({ ...m, [c]: z ?? { features: [] } }));
      } catch {
        if (live) setZonesBy((m) => ({ ...m, [c]: 'error' }));
      }
    });
    return () => { live = false; };
  }, [orgId, pickedOrgs.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = useMemo(() => [...new Set(pickedOrgs.flatMap((c) => (zonesBy[c] && zonesBy[c] !== 'error' ? placeNames(zonesBy[c]) : [])))]
    .sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })), [zonesBy, pickedOrgs.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const [places, setPlaces] = useState(null);       // null: every geofence
  // Other organisations, other geofences: the pick starts over
  useEffect(() => { setPlaces(null); }, [pickedOrgs.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const zonesReady = pickedOrgs.every((c) => zonesBy[c]);

  const [run, setRun] = useState({ status: 'idle' });
  // Which units the report shows (operator, 14 Dec 2026).
  const [group, setGroup] = useState(ALL);
  const [file, setFile] = useState({ busy: false, error: null });
  const runId = useRef(0);

  const problem = !orgId ? 'Waiting for the organisation to load'
    : periodProblem(period, now)
      ?? (zonesReady && !names.length ? 'There are no geofences on the platform for this organisation' : null)
      ?? (places && !places.length ? 'Pick at least one geofence' : null);

  const execute = async () => {
    if (problem) return;
    const id = ++runId.current;
    const live = () => id === runId.current;
    const ctx = { from: period.from, to: to ?? Date.now() };
    const rows = [];
    let failed = 0;
    let unread = [];
    try {
      for (const [n, c] of pickedOrgs.entries()) {
        const who = several ? `${nameOf(c)}: ` : '';
        setRun({ status: 'loading', words: `${who}Finding the geofences and vehicles`, done: 0, total: 0, part: [n + 1, pickedOrgs.length] });
        const oid = await orgIdOf(c);
        if (!oid) { unread.push(c); continue; }
        const [zones, fleet] = await Promise.all([
          loadZones(oid),
          c === code ? vehicles : fetchSnapshot(oid).then((r) => (Array.isArray(r.data) ? r.data : []).map(mapSnapshotVehicle)),
        ]);
        if (!live()) return;
        const list = placesIn(zones, places);
        const units = fleet.filter((v) => v.vehicleId && keepUnit(c, vehicleName(v)));
        if (!list.length || !units.length) continue;
        const r = await loadPings({
          orgId: oid, vehicles: units, from: ctx.from - LEAD_MS, to: ctx.to,
          onProgress: ({ done, total }) => { if (live()) setRun({ status: 'loading', words: `${who}Reading each vehicle’s positions`, done, total, part: [n + 1, pickedOrgs.length] }); },
        });
        if (!live()) return;
        rows.push(...geofenceRows(units, (vid) => r.pings.get(vid), list, ctx));
        failed += r.failed.size;
      }
      if (several) rows.sort((a, b) => a.vehicle.localeCompare(b.vehicle, 'en', { sensitivity: 'base', numeric: true }) || a.in - b.in);
      setRun({ status: 'done', rows: withGroups(rows, vehicles, orgCode), ctx, failed, unread, fleet: pickedWords, places });
    } catch (err) {
      if (live()) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  const done = run.status === 'done' ? run : null;
  const groups = useMemo(() => unitGroupsOf(done?.rows), [done]);
  // The table, the cards, the counts, the CSV and the PDF all read these rows,
  // so the filter reaches every one of them at once.
  const rows = useMemo(() => rowsOfGroup(done?.rows ?? [], group), [done, group]);
  const c = done ? counts(rows) : null;
  const stillShown = done && endsNow(done.ctx.to);
  // Driver conduct's cards (operator, 10 Dec 2026): the visits, the busiest geofences, the vehicles that visited most
  const tally = (key, other) => {
    const m = new Map();
    for (const r of done?.rows ?? []) {
      const k = key(r); const e = m.get(k) ?? { name: k, n: 0, who: new Set() };
      e.n += 1; e.who.add(other(r)); m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name))).slice(0, 6);
  };
  const cells = c ? [
    { kind: 'lead', title: 'Visits', figure: c.visits, caption: <>in the period,<br />{c.vehicles.toLocaleString('en-GB')} {c.vehicles === 1 ? 'vehicle' : 'vehicles'}</>,
      facts: [
        { label: 'Vehicles', value: c.vehicles },
        { label: 'Geofences visited', value: c.places },
        ...(stillShown ? [{ label: 'Still inside', value: c.still, tone: c.still ? 'ok' : undefined }] : []),
      ],
      ...(stillShown ? { mix: { label: 'Visits', unit: ['visit', 'visits'], parts: [
        { label: 'Left', n: c.visits - c.still, tone: 'done' },
        { label: 'Still inside', n: c.still, tone: 'good' },
      ] } } : {}) },
    { kind: 'list', title: 'Busiest geofences', figure: c.places, caption: <>geofences<br />visited</>,
      rows: tally((r) => r.place, (r) => r.vehicle).map((e) => ({ name: e.name, n: e.n, note: `${e.who.size} ${e.who.size === 1 ? 'vehicle' : 'vehicles'}` })) },
    { kind: 'list', title: 'Most visits', figure: c.vehicles, caption: <>vehicles<br />inside one</>,
      rows: tally((r) => r.vehicle, (r) => r.place).map((e) => ({ name: e.name, n: e.n, note: `${e.who.size} ${e.who.size === 1 ? 'geofence' : 'geofences'}` })) },
  ] : null;

  const editor = useReportEditor({ orgId, source: done, build: () => geofenceDoc(rows, { ...done.ctx, fleet: done.fleet, places: done.places, failed: done.failed, orgCode }) });

  // The file the PDF, the JPEG and the Preview share, the way up asked
  const makePdf = (landscape) => (editor.edited ? editor.make(landscape)
    : makeReportPdf({ orgId, kind: 'geofences', landscape, body: geofencePdfBody(rows, { ...done.ctx, fleet: done.fleet, places: done.places, failed: done.failed }) }));
  const preview = usePdfPreview(makePdf);
  const save = async (as, landscape = false) => {
    if (!done || file.busy) return;
    setFile({ busy: as, error: null });
    try {
      const { blob, filename } = await makePdf(landscape);
      if (as === 'jpeg') await savePdfAsJpeg(blob, filename);
      else saveFile(blob, filename);
      setFile({ busy: false, error: null });
    } catch (err) {
      setFile({ busy: false, error: `The ${as === 'jpeg' ? 'JPEG' : 'PDF'} could not be made: ${err?.message ?? err}` });
    }
  };
  const saveCsv = () => {
    if (!done) return;
    downloadTableCsv({ ...csvTable(rows, done.ctx), filenameSlug: `geofences-${fleetDay(done.ctx.from)}` });
  };

  return (
    <>
      <ReportStrip label="Geofence visits in the period" status={run.status} cells={cells} empty={['Visits', 'Busiest geofences', 'Most visits']} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        {/* One field for the period: days on the calendar, hours under it, as Movements has it */}
        <DateRangePicker
          from={days.fromDay} to={days.toDay} today={today} maxDays={MAX_DAYS} spans={[MAX_DAYS]}
          label="Period" on
          text={`${pickedText(days.fromDay, days.toDay, today)} · ${to == null ? `${hh(days.start)}/now` : hoursText(days.start, days.end)}`}
          onChange={(f, t) => setDays((d) => ({ ...d, fromDay: f, toDay: t }))}
        >
          {({ close }) => (
            <>
              <HourWindow start={days.start} end={days.end} label={days.fromDay === days.toDay ? 'Hours' : 'First day from, last day to'}
                          onChange={(a, b) => setDays((d) => ({ ...d, start: a, end: b }))} />
              <div className="mvr-hours__foot">
                {problem && <span className="rpt-problem" role="status">{problem}</span>}
                <button type="button" className="sp4-submit-btn frp-run"
                        disabled={run.status === 'loading' || Boolean(problem)}
                        onClick={() => { close(); editor.guard('Make the report again', execute); }}>
                  {run.status === 'loading' ? 'Running…' : 'Run report'}
                </button>
              </div>
            </>
          )}
        </DateRangePicker>
        <UnitsPicker groups={groups} value={group} onChange={setGroup} total={done?.rows?.length} guard={editor.guard} />
        {picker && <CheckPicker {...picker} />}
        {typePicker && <CheckPicker {...typePicker} />}
        <CheckPicker icon="ti-map-pin" label="Geofences" noun="geofences" allWord="All geofences" search
                     options={names.map((n) => ({ value: n, label: n }))} picked={places}
                     onChange={setPlaces} />
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={() => editor.guard('Make the report again', execute)}
                disabled={Boolean(problem) || run.status === 'loading'} title={problem ?? 'Make the report'}>
          {run.status === 'loading' ? 'Running…' : 'Run report'}
        </button>
        {problem && orgId && <span className="rpt-problem" role="status">{problem}</span>}
      </div>

      {editor.overlay}

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="geofences" />} title="Geofences">
            Every visit a vehicle made to a geofence over the period: when it went in, when it came out, and how long it stayed.
            Pick the period ({MAX_DAYS} days at most) and the geofences, then press Run report.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report" progress={run.total ? run.done / run.total : null}>
            {run.part?.[1] > 1 ? `Organisation ${run.part[0]} of ${run.part[1]}. ` : ''}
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
                Geofence Visits · <strong>{rows.length.toLocaleString('en-GB')}</strong> visit{rows.length === 1 ? '' : 's'}
                <span className="rpt-sub"> · {done.fleet} · {periodWords(done.ctx)}</span>
                {done.failed > 0 && <span className="rpt-warn"> · {done.failed} vehicle{done.failed === 1 ? '' : 's'} could not be read</span>}
                {done.unread.length > 0 && <span className="rpt-warn"> · {done.unread.join(', ')} could not be opened</span>}
              </>}
              onCsv={rows.length ? saveCsv : undefined}
              onPdf={file.busy ? undefined : (landscape) => save('pdf', landscape)} pdfWays
              actions={<>
                {editor.button}
                {file.busy ? <span className="rpt-sub">{file.busy === 'jpeg' ? 'Making the JPEG…' : 'Making the PDF…'}</span>
                  : file.error ? <span className="rpt-warn">{file.error}</span> : null}
                <JpegButton onSave={(landscape) => save('jpeg', landscape)} disabled={Boolean(file.busy)} title="The PDF report as an image" />
                <PreviewButton onPreview={preview.open} disabled={Boolean(file.busy)} />
              </>}
            />
            {preview.state && <PdfPreview state={preview.state} title="Geofence report" edited={editor.edited ? 1 : 0} onRetry={preview.retry} onClose={preview.close} />}
            {!rows.length ? (
              <EmptyNote icon="ti-circle-check" title="Nothing to Report">
                No vehicle was in {done.places ? 'the geofences picked' : 'a geofence'} over the period.
              </EmptyNote>
            ) : (
              <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
                <table className="sp4-table rpt-table gfr-table">
                  <thead>
                    <tr>{COLUMNS.map((h, i) => <th key={h} scope="col" className={i === 4 ? 'rpt-num' : undefined}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {rows.map((r, k) => {
                      const v = rowCells(r, done.ctx);
                      return (
                        <tr key={`${r.vehicleId}-${r.place}-${r.in}-${k}`} className="sp4-tr">
                          {v.map((x, i) => (
                            <td key={i} className={i === 0 ? 'rpt-unit' : i === 4 ? 'rpt-num' : undefined}>
                              {i === 3 && x === 'Still inside' ? <b>{x}</b> : x}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
