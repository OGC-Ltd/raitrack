/*
 * Fleet Register — every active unit of the organisation in view, with its GPS
 * tracker and dashcam: fitted or not, and working or not (fleet-server
 * reports/fleet-register).
 *
 * The columns are the operator's FleetRegister sheet, in its order:
 * Registration Number, Vehicle Type, Company, GPS Tracker, GPS Status,
 * Dashcam, Dashcam Status, Monitoring Category. Excel and CSV carry exactly
 * those, for the rows the filters leave on screen.
 *
 * Statuses are the app's own, not new ones: GPS as on the map (online inside
 * 2 h, offline inside 24 h), dashcam as in Dashcam Health (a parked camera that
 * alarmed in the last 7 days is Working, not broken). Monitoring Category says
 * what is FITTED.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadFleetRegister } from '../../api/reports';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import TableToolbar from '../body/TableToolbar';
import { downloadTableCsv, downloadTablePdf } from '../../utils/tableExport';
import ReportStrip from './ReportStrip';

const fmt = (n) => n.toLocaleString('en-GB');

export const GPS_LABEL = {
  ONLINE: 'Online', OFFLINE: 'Offline', NOT_REPORTING: 'Not reporting', NOT_FITTED: 'Not fitted',
};
export const DASHCAM_LABEL = {
  ONLINE: 'Online', WORKING: 'Working', NOT_SEEN: 'Not working', NOT_FITTED: 'Not fitted', UNKNOWN: 'Unknown',
};
export const CATEGORY_LABEL = {
  GPS_AND_DASHCAM: 'GPS + Dashcam', GPS_ONLY: 'GPS only', DASHCAM_ONLY: 'Dashcam only', NOT_MONITORED: 'Not monitored',
};
// The Dashcam Health badges (ReportsScreen.css), plus a green one for working
const TONE = {
  ONLINE: 'ok', WORKING: 'ok', OFFLINE: 'warn', NOT_REPORTING: 'critical', NOT_SEEN: 'critical', NOT_FITTED: 'silent', UNKNOWN: 'silent',
};

export const HEAD = [
  'Registration Number', 'Vehicle Type', 'Company', 'GPS Tracker', 'GPS Status',
  'Dashcam', 'Dashcam Status', 'Monitoring Category',
];

/** "COMPANY_VEHICLE" → "Company vehicle". */
export const typeLabel = (t) => {
  const s = String(t ?? '').replace(/_/g, ' ').toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : '';
};

/** One row as the sheet's eight cells. */
export const cellsOf = (r) => [
  r.registrationNumber,
  typeLabel(r.vehicleType),
  r.company,
  r.gpsTracker ? 'Yes' : 'No',
  GPS_LABEL[r.gpsStatus] ?? r.gpsStatus,
  r.dashcam ? 'Yes' : 'No',
  DASHCAM_LABEL[r.dashcamStatus] ?? r.dashcamStatus,
  CATEGORY_LABEL[r.monitoringCategory] ?? r.monitoringCategory,
];

const ago = (iso) => {
  if (!iso) return null;
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function Status({ value, labels, title }) {
  return <span className={`dch-badge dch-badge--${TONE[value] ?? 'silent'}`} title={title ?? undefined}>{labels[value] ?? value}</span>;
}

export default function FleetRegisterReport({ orgId, active = true }) {
  const [run, setRun] = useState({ status: 'idle' });
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const runId = useRef(0);

  const execute = async () => {
    if (!orgId) return;
    const id = ++runId.current;
    setRun({ status: 'loading' });
    try {
      const data = await loadFleetRegister({ orgId });
      if (id === runId.current) setRun({ status: 'done', ...data });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  useEffect(() => { if (active && orgId && run.status === 'idle') execute(); }, [active, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = run.status === 'done' ? run : null;
  const all = useMemo(() => done?.rows ?? [], [done]);
  const types = useMemo(() => [...new Set(all.map((r) => r.vehicleType))].sort(), [all]);
  const rows = useMemo(() => {
    const needle = q.trim().toUpperCase().replace(/\s+/g, '');
    return all.filter((r) =>
      (!needle || r.registrationNumber.toUpperCase().replace(/\s+/g, '').includes(needle))
      && (!category || r.monitoringCategory === category)
      && (!type || r.vehicleType === type));
  }, [all, q, category, type]);

  const filterNote = [
    category && CATEGORY_LABEL[category], type && typeLabel(type), q.trim() && `plate contains "${q.trim()}"`,
  ].filter(Boolean).join(' · ') || 'All active units';

  const saveCsv = () => {
    if (!done) return;
    downloadTableCsv({
      head: HEAD, body: rows.map(cellsOf), filenameSlug: 'fleet-register', sheetName: 'FleetRegister',
      title: `Fleet Register — ${done.organisationName}`, meta: [['Showing', filterNote]],
    });
  };

  const savePdf = () => {
    if (!done) return;
    downloadTablePdf({
      reportTitle: 'Fleet Register', sectionTitle: done.organisationName, filterNote,
      cards: [
        { label: 'Units', value: fmt(rows.length) },
        { label: 'GPS fitted', value: fmt(rows.filter((r) => r.gpsTracker).length) },
        { label: 'Dashcam fitted', value: fmt(rows.filter((r) => r.dashcam).length) },
        { label: 'Not monitored', value: fmt(rows.filter((r) => r.monitoringCategory === 'NOT_MONITORED').length) },
      ],
      head: HEAD, body: rows.map(cellsOf), filenameSlug: 'fleet-register',
    });
  };

  // Driver conduct's cards (operator, 10 Dec 2026): the units and how they are watched, the trackers, the dashcams; the rows on screen
  const n = (f) => rows.filter(f).length;
  const gpsFitted = n((r) => r.gpsTracker), dashFitted = n((r) => r.dashcam);
  const cells = done ? [
    { kind: 'lead', title: 'Units', figure: rows.length, caption: <>on the<br />register</>,
      facts: [
        { label: 'GPS fitted', value: gpsFitted },
        { label: 'Dashcam fitted', value: dashFitted },
        { label: 'Not monitored', value: n((r) => r.monitoringCategory === 'NOT_MONITORED'), tone: n((r) => r.monitoringCategory === 'NOT_MONITORED') ? 'warn' : undefined },
      ],
      mix: { label: 'Monitoring', parts: [
        { label: CATEGORY_LABEL.GPS_AND_DASHCAM, n: n((r) => r.monitoringCategory === 'GPS_AND_DASHCAM'), tone: 'good' },
        { label: CATEGORY_LABEL.GPS_ONLY, n: n((r) => r.monitoringCategory === 'GPS_ONLY'), tone: 'done' },
        { label: CATEGORY_LABEL.DASHCAM_ONLY, n: n((r) => r.monitoringCategory === 'DASHCAM_ONLY'), tone: 'fair' },
        { label: CATEGORY_LABEL.NOT_MONITORED, n: n((r) => r.monitoringCategory === 'NOT_MONITORED'), tone: 'new' },
      ] } },
    { kind: 'list', title: 'GPS', figure: n((r) => r.gpsStatus === 'ONLINE'), caption: <>online of<br />{gpsFitted.toLocaleString('en-GB')} fitted</>,
      rows: ['ONLINE', 'OFFLINE', 'NOT_REPORTING'].map((k) => ({ name: GPS_LABEL[k], n: n((r) => r.gpsStatus === k), tone: k === 'ONLINE' ? 'ok' : k === 'OFFLINE' ? 'warn' : 'crit' })) },
    { kind: 'list', title: 'Dashcams', figure: n((r) => ['ONLINE', 'WORKING'].includes(r.dashcamStatus)), caption: <>working of<br />{dashFitted.toLocaleString('en-GB')} fitted</>,
      rows: ['ONLINE', 'WORKING', 'NOT_SEEN', 'UNKNOWN'].map((k) => ({ name: DASHCAM_LABEL[k], n: n((r) => r.dashcamStatus === k), tone: k === 'NOT_SEEN' ? 'crit' : k === 'UNKNOWN' ? undefined : 'ok' })) },
  ] : null;


  return (
    <>
      <ReportStrip label="The fleet register" status={run.status} cells={cells} empty={['Units', 'GPS', 'Dashcams']} />

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <input type="search" className="sp4-search" placeholder="Search plate" value={q}
               onChange={(e) => setQ(e.target.value)} aria-label="Search plate" />
        <select className="rpt-select" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Monitoring category">
          <option value="">All categories</option>
          {Object.entries(CATEGORY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select className="rpt-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Vehicle type">
          <option value="">All vehicle types</option>
          {types.map((k) => <option key={k} value={k}>{typeLabel(k)}</option>)}
        </select>
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={execute}
                disabled={!orgId || run.status === 'loading'}>
          {run.status === 'loading' ? 'Running…' : 'Refresh'}
        </button>
      </div>

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="dashcamHealth" />} title="Fleet Register">
            Every active unit with its GPS tracker and dashcam: fitted or not, and working or not.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Building the register">Reading trackers and dashcams…</EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="Could not load" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}
        {done && !all.length && (
          <EmptyNote icon={<ReportIcon name="dashcamHealth" />} title="No active units">This organisation has no active units.</EmptyNote>
        )}
        {done && all.length > 0 && (
          <>
            <TableToolbar
              summary={<>Fleet Register · <strong>{fmt(rows.length)}</strong> of {fmt(all.length)} units · {filterNote}</>}
              onCsv={rows.length ? saveCsv : undefined}
              onPdf={rows.length ? savePdf : undefined}
              disabled={!rows.length}
            />
            {!done.dashcamsKnown && (
              <p className="rpt-missing rpt-warn" role="status">
                The dashcam service could not be reached, so dashcam status reads Unknown. Refresh to try again.
              </p>
            )}
            <p className="rpt-missing">
              GPS: online = data in the last {done.rules.gpsOnlineMinutes / 60} h, offline = in the last {done.rules.gpsConnectedHours} h.
              {' '}Dashcam: online = connected now, working = alarm in the last {done.rules.dashcamSeenDays} days (parked cameras are off with the ignition).
            </p>
            <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
              <table className="sp4-table rpt-table">
                <thead>
                  <tr>{HEAD.map((h) => <th key={h} scope="col">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.vehicleId} className="sp4-tr">
                      <td className="rpt-unit">{r.registrationNumber}</td>
                      <td>{typeLabel(r.vehicleType)}</td>
                      <td>{r.company}</td>
                      <td title={r.gpsUnitId ? `Wialon unit ${r.gpsUnitId}` : undefined}>{r.gpsTracker ? 'Yes' : 'No'}</td>
                      <td><Status value={r.gpsStatus} labels={GPS_LABEL} title={r.gpsLastSeenAt ? `Last data ${ago(r.gpsLastSeenAt)}` : null} /></td>
                      <td title={r.dashcamDeviceId ? `VSS device ${r.dashcamDeviceId}` : undefined}>{r.dashcam ? 'Yes' : 'No'}</td>
                      <td><Status value={r.dashcamStatus} labels={DASHCAM_LABEL} title={r.dashcamLastAlarmAt ? `Last alarm ${ago(r.dashcamLastAlarmAt)}` : null} /></td>
                      <td>{CATEGORY_LABEL[r.monitoringCategory] ?? r.monitoringCategory}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </>
  );
}
