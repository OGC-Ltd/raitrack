/*
 * Dashcam Health Report — fitted dashcams that have stopped working, for the
 * organisation in view. PDF downloaded directly from the server.
 *
 * "Not working" means VSS has not had the camera connected and no alarm has
 * come from it within the server's window. A camera that is merely offline at
 * this moment is not a fault: dashcams are powered from the ignition, so a
 * parked truck's camera is off by design (fleet-server #230).
 *
 * "Nothing sent" is a note, not a fault: the camera is alive but has sent
 * nothing while the unit was actually driving.
 */

import { useEffect, useRef, useState } from 'react';
import { loadDashcamHealth, downloadDashcamHealthPdf } from '../../api/reports';
import { saveFile } from '../../api/tripReport';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import TableToolbar from '../body/TableToolbar';

const fmt = (n) => n.toLocaleString('en-GB');
const plural = (n, one) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;

const REASON_LABEL = {
  NOT_SEEN: 'Not working',
  QUIET:    'Nothing sent',
};

function reasonBadge(reason) {
  const cls = reason === 'NOT_SEEN' ? 'dch-badge dch-badge--critical' : 'dch-badge dch-badge--silent';
  return <span className={cls}>{REASON_LABEL[reason] ?? reason}</span>;
}

export default function DashcamHealthReport({ orgId, active = true }) {
  const [run, setRun] = useState({ status: 'idle' });
  const [pdf, setPdf] = useState({ busy: false, error: null });
  const runId = useRef(0);

  const execute = async () => {
    if (!orgId) return;
    const id = ++runId.current;
    setRun({ status: 'loading' });
    try {
      const data = await loadDashcamHealth({ orgId });
      if (id !== runId.current) return;
      setRun({ status: 'done', ...data });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  useEffect(() => { if (active && orgId && run.status === 'idle') execute(); }, [active, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = run.status === 'done' ? run : null;
  const rows = done?.rows ?? [];

  const savePdf = async () => {
    if (pdf.busy) return;
    setPdf({ busy: true, error: null });
    try {
      const { blob, filename } = await downloadDashcamHealthPdf({ orgId });
      saveFile(blob, filename);
      setPdf({ busy: false, error: null });
    } catch (err) {
      setPdf({ busy: false, error: `PDF could not be made: ${err?.message ?? err}` });
    }
  };

  return (
    <>
      <div className="sp4-header rpt-header">
        <div className="sp4-header-kpis">
          <div className="sp4-kpi"><span className="sp4-kpi-n">{done ? fmt(done.totalFitted) : '—'}</span><span className="sp4-kpi-l">Fitted</span></div>
          <div className="sp4-kpi"><span className="sp4-kpi-n">{done ? fmt(done.totalFaults ?? 0) : '—'}</span><span className="sp4-kpi-l">Not working</span></div>
          <div className="sp4-kpi"><span className="sp4-kpi-n">{done ? fmt(done.totalQuiet ?? 0) : '—'}</span><span className="sp4-kpi-l">Nothing sent</span></div>
          <div className="sp4-kpi"><span className="sp4-kpi-n">{done ? `${done.faultDays} d` : '—'}</span><span className="sp4-kpi-l">Not heard from</span></div>
        </div>
      </div>

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={execute}
                disabled={!orgId || run.status === 'loading'}>
          {run.status === 'loading' ? 'Running…' : 'Refresh'}
        </button>
      </div>

      <div className="sp4-body rpt-body">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="dashcamHealth" />} title="Dashcam Health Report">
            Fitted dashcams that have stopped working, and those sending nothing while the unit drives.
          </EmptyNote>
        )}
        {run.status === 'loading' && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Checking dashcam status">Querying VSS and alarm records…</EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="Could not load" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}
        {done && !rows.length && (
          <EmptyNote icon={<ReportIcon name="dashcamHealth" />} title="Every dashcam is working">
            All {fmt(done.totalFitted)} fitted cameras have been heard from within the last {done.faultDays} days.
          </EmptyNote>
        )}
        {done && rows.length > 0 && (
          <>
            <TableToolbar
              summary={<>
                Dashcam Health · <strong>{plural(done.totalFaults ?? 0, 'camera')} not working</strong> of {fmt(done.totalFitted)} fitted
                {done.totalQuiet ? <> · {plural(done.totalQuiet, 'unit')} sending nothing</> : null}
              </>}
              actions={<>
                {pdf.busy && <span className="rpt-sub">Making PDF…</span>}
                {pdf.error && <span className="rpt-warn">{pdf.error}</span>}
                <button type="button" className="sp4-action-btn" onClick={savePdf} disabled={pdf.busy} title="Download the report as a PDF">
                  <i className="ti ti-file-type-pdf" /> PDF
                </button>
              </>}
            />
            {/* One organisation per report, so one table: cameras that have
                stopped first, then the ones sending nothing. */}
            <div className="sp4-table-scroll sp4-keep-table rpt-scroll">
              <table className="sp4-table rpt-table">
                <thead>
                  <tr>
                    <th scope="col">Plate</th>
                    <th scope="col">Unit</th>
                    <th scope="col" className="rpt-num">Cameras</th>
                    <th scope="col">Last alarm</th>
                    <th scope="col" className="rpt-num">Days silent</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.vehicleId} className="sp4-tr">
                      <td className="rpt-unit">{r.plate}</td>
                      <td>{r.name}</td>
                      <td className="rpt-num">{r.channels}</td>
                      <td>{r.lastAlarmAt ? new Date(r.lastAlarmAt).toLocaleDateString('en-GB') : '—'}</td>
                      <td className="rpt-num">{r.daysSinceAlarm ?? '—'}</td>
                      <td>{reasonBadge(r.reason)}</td>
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
