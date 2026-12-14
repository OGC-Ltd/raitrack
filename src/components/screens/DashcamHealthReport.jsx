/*
 * Dashcam Health Report — every fitted dashcam of the organisation in view,
 * working or not (fleet-server reports/dashcam-health `cameras`).
 *
 * Laid out as Driver conduct is (Hallmark redesign, 10 Dec 2026): its stats
 * strip, its search field, a filter for working and not working, and its
 * boxed grid. Preview, PDF, CSV and Excel carry the cameras on screen.
 *
 * "Not working" means VSS has not had the camera connected and no alarm has
 * come from it within the server's window. A camera that is merely offline at
 * this moment is not a fault: dashcams are powered from the ignition, so a
 * parked truck's camera is off by design (fleet-server #230).
 *
 * "Nothing sent" is a note, not a fault: the camera is alive but has sent
 * nothing while the unit was actually driving. It counts as working.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { loadDashcamHealth } from '../../api/reports';
import { saveLetterheadPdf, letterheadLogos } from '../../api/letterheadPdf';
import { docHtml } from '../../lib/docHtml';
import { STATE, SHOW, HEAD, camerasShown, cameraRows, cameraFigures, healthDoc, plateWords } from '../../lib/dashcamHealthDoc';
import { downloadTableCsv } from '../../utils/tableExport';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import EmptyNote from '../shared/EmptyNote';
import ReportIcon from '../shared/ReportIcon';
import TableToolbar from '../body/TableToolbar';
import UnitsPicker from './UnitsPicker';
import { ALL, groupsOf as unitGroupsOf, rowsOfGroup, withGroups } from '../../lib/reportUnits';
import PdfPreview from '../shared/PdfPreview';
import { PreviewButton } from '../shared/JpegButton';
import './DriversScreen.css';
import './DashcamHealth.css';

const fmt = (n) => (n == null ? '-' : Number(n).toLocaleString('en-GB'));
const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
const dayWords = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null);

export default function DashcamHealthReport({ orgId, vehicles, orgCode, active = true }) {
  const [run, setRun] = useState({ status: 'idle' });
  const [show, setShow] = useState('all');
  // Which units the report shows (operator, 14 Dec 2026).
  const [group, setGroup] = useState(ALL);
  const [find, setFind] = useState('');
  const [pdf, setPdf] = useState({ busy: false, error: null });
  const runId = useRef(0);

  const execute = async () => {
    if (!orgId) return;
    const id = ++runId.current;
    setRun((r) => ({ ...r, status: 'loading' }));
    try {
      const data = await loadDashcamHealth({ orgId });
      if (id === runId.current) setRun({ status: 'done', ...data });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };

  useEffect(() => { if (active && orgId && run.status === 'idle') execute(); }, [active, orgId]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = run.cameras ? run : null;
  const grouped = useMemo(() => withGroups(done?.cameras ?? [], vehicles, orgCode), [done, vehicles, orgCode]);
  const unitGroups = useMemo(() => unitGroupsOf(grouped), [grouped]);
  const all = useMemo(() => rowsOfGroup(grouped, group), [grouped, group]);
  const searched = useMemo(() => camerasShown(all, 'all', find), [all, find]);
  const rows = useMemo(() => camerasShown(all, show, find), [all, show, find]);
  const counts = useMemo(() => Object.fromEntries(SHOW.map((s) => [s.key, camerasShown(searched, s.key, '').length])), [searched]);

  const showing = [
    SHOW.find((s) => s.key === show)?.label === 'All' ? 'Every fitted camera' : SHOW.find((s) => s.key === show)?.label,
    find.trim() ? `matching “${find.trim()}”` : null,
  ].filter(Boolean).join(', ');

  const makePdf = (landscape, keep) => {
    const doc = healthDoc({
      list: rows, company: done.organisationName, orgCode: done.organisationCode, showing, seenDays: done.faultDays,
    });
    const html = docHtml(doc, { logos: letterheadLogos(), landscape: Boolean(landscape), continuous: false });
    return saveLetterheadPdf(html, { filename: `dashcam-health-${show}-${doc.reportNo}.pdf`, landscape: Boolean(landscape), keep });
  };
  const preview = usePdfPreview((landscape) => makePdf(landscape, true));
  const savePdf = async (landscape) => {
    setPdf({ busy: true, error: null });
    try { await makePdf(landscape, false); setPdf({ busy: false, error: null }); }
    catch (err) { setPdf({ busy: false, error: `The PDF could not be made: ${err?.message ?? err}` }); }
  };
  const saveCsv = () => {
    if (!done || !rows.length) return;
    downloadTableCsv({
      head: HEAD, body: cameraRows(rows), filenameSlug: `dashcam-health-${show}`, sheetName: 'Dashcam health',
      title: `Dashcam health, ${done.organisationName}`,
      meta: [['Showing', showing], ['Working', `Connected now, or an alarm within the last ${done.faultDays} days`]],
    });
  };

  // A server not yet sending `cameras` (before fleet-server's deploy) says so rather than showing nothing.
  const oldServer = run.status === 'done' && !run.cameras;

  return (
    <>
      <div className="rpt-conduct-stats dr-tones">
        <HealthStrip list={searched} status={done ? 'done' : run.status} seenDays={done?.faultDays}
                     scope={find.trim() ? `matching “${find.trim()}”` : 'every fitted camera'} />
      </div>

      <div className="sp4-filterbar frp-filterbar rpt-filterbar">
        <div className="rpt-find" role="search">
          <svg className="rpt-find__icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input className="rpt-find__input" type="search" value={find} onChange={(e) => setFind(e.target.value)}
                 placeholder="Search plate" aria-label="Search a plate" />
        </div>
        <UnitsPicker groups={unitGroups} value={group} onChange={setGroup} total={grouped.length} />
        <div className="dch-seg" role="group" aria-label="Show">
          {SHOW.map((s) => (
            <button key={s.key} type="button" aria-pressed={show === s.key}
                    className={`dch-seg__opt${show === s.key ? ' dch-seg__opt--on' : ''}`}
                    onClick={() => setShow(s.key)} disabled={!done}>
              {s.label}<span className="dch-seg__n">{done ? fmt(counts[s.key]) : ''}</span>
            </button>
          ))}
        </div>
        <button type="button" className="sp4-submit-btn frp-run rpt-run" onClick={execute}
                disabled={!orgId || run.status === 'loading'}>
          {run.status === 'loading' ? 'Running…' : 'Refresh'}
        </button>
      </div>

      <div className="sp4-body rpt-body rpt-body--conduct">
        {run.status === 'idle' && (
          <EmptyNote icon={<ReportIcon name="dashcamHealth" />} title="Dashcam health">
            Every fitted dashcam, working or not.
          </EmptyNote>
        )}
        {run.status === 'loading' && !done && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Checking the dashcams">Asking VSS and reading the alarm records…</EmptyNote>
        )}
        {run.status === 'error' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="Could not load" action={{ label: 'Try again', onClick: execute }}>
            {run.message}
          </EmptyNote>
        )}
        {oldServer && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The server has no camera list yet">
            This report needs the fleet-server update that lists every fitted camera.
          </EmptyNote>
        )}
        {done && !all.length && (
          <EmptyNote icon={<ReportIcon name="dashcamHealth" />} title="No dashcams fitted">
            VSS lists no camera on this organisation’s units.
          </EmptyNote>
        )}
        {done && all.length > 0 && (
          <>
            <TableToolbar
              summary={<>
                <strong>{fmt(rows.length)}</strong> of {fmt(all.length)} {plural(all.length, 'camera')}, {showing.charAt(0).toLowerCase() + showing.slice(1)}
              </>}
              loading={run.status === 'loading'}
              onCsv={rows.length ? saveCsv : undefined}
              onPdf={rows.length && !pdf.busy ? savePdf : undefined}
              pdfWays
              disabled={!rows.length}
              actions={<>
                {pdf.busy ? <span className="rpt-sub">Making the PDF…</span>
                  : pdf.error ? <span className="rpt-warn">{pdf.error}</span> : null}
                <PreviewButton onPreview={preview.open} disabled={!rows.length || pdf.busy} />
              </>}
            />
            {preview.state && (
              <PdfPreview state={preview.state} title="Dashcam health" onRetry={preview.retry} onClose={preview.close} />
            )}
            {rows.length ? (
              <div className="conduct-grid">
                <table className="sp4-table rpt-table">
                  <thead>
                    <tr>
                      <th scope="col">Plate</th>
                      <th scope="col">Cameras</th>
                      <th scope="col">Connected now</th>
                      <th scope="col">Last alarm</th>
                      <th scope="col">Days since alarm</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => {
                      const st = STATE[c.state] ?? STATE.NOT_SEEN;
                      return (
                        <tr key={c.vehicleId} className="sp4-tr">
                          <td className="rpt-unit">{plateWords(c.plate)}</td>
                          <td className="dch-days">{c.channels}</td>
                          <td className={c.onlineNow ? undefined : 'dch-quiet'}>{c.onlineNow ? 'Yes' : 'No'}</td>
                          <td className={c.lastAlarmAt ? undefined : 'dch-quiet'}>{dayWords(c.lastAlarmAt) ?? 'None on record'}</td>
                          <td className="dch-days">{c.daysSinceAlarm ?? '-'}</td>
                          <td><span className={`conduct-badge conduct-badge--${st.badge}`}
                                    title={c.state === 'QUIET' ? `Drove on ${c.daysDriven} of the last 7 days and sent nothing` : undefined}>{st.word}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyNote icon="ti-search" tone="info" title="No camera matches"
                         action={{ label: 'Show all', onClick: () => { setShow('all'); setFind(''); } }}>
                Nothing is {showing.toLowerCase()} here.
              </EmptyNote>
            )}
          </>
        )}
      </div>
    </>
  );
}

/** Driver conduct's strip, read for the cameras: how many, which work, which do not. */
function HealthStrip({ list, status, scope, seenDays }) {
  if (status !== 'done') {
    const words = status === 'loading' ? 'Reading…' : '-';
    return (
      <section className="dr-strip rpt-conduct-strip dch-strip" aria-label="Dashcam health" aria-busy={status === 'loading'}>
        {['Cameras', 'Working', 'Not working'].map((t) => (
          <div key={t} className="dr-cell">
            <div className="dr-statchart__head"><span className="dr-statchart__label">{t}</span></div>
            <div className="dr-cell__empty">{words}</div>
          </div>
        ))}
      </section>
    );
  }
  const f = cameraFigures(list);
  const mix = [
    { key: 'working', label: 'Working', tone: 'good', n: f.working },
    { key: 'faulty', label: 'Not working', tone: 'low', n: f.faulty },
  ];
  const cell = (title, figure, caption, facts, clean) => (
    <div className="dr-cell dr-fleet">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">{title}</span>
        {clean && <span className="dr-summary__clean">Clear</span>}
      </div>
      <div className="dr-summary__lead">
        <span className="dr-summary__figure">{fmt(figure)}</span>
        <span className="dr-summary__caption">{caption}</span>
      </div>
      <dl className="dr-fleet__facts">
        {facts.map((x) => (
          <div key={x.label} className="dr-fleet__fact"><dt>{x.label}</dt><dd>{fmt(x.value)}</dd></div>
        ))}
      </dl>
    </div>
  );

  return (
    <section className="dr-strip rpt-conduct-strip dch-strip" aria-label="Dashcam health">
      <div className="dr-cell dr-fleet">
        <div className="dr-statchart__head"><span className="dr-statchart__label">Cameras</span></div>
        <div className="dr-summary__lead">
          <span className="dr-summary__figure">{fmt(f.fitted)}</span>
          <span className="dr-summary__caption">fitted,<br />{scope}</span>
        </div>
        <div className="dr-fleet__mix">
          <span className="dr-fleet__mixlabel">Status</span>
          <span className="dr-fleet__bar" role="img"
                aria-label={f.fitted ? mix.map((m) => `${m.n} ${m.label.toLowerCase()}`).join(', ') : 'No cameras'}>
            {mix.map((m) => m.n > 0 && (
              <span key={m.key} className={`dr-fleet__seg dr-fleet__seg--${m.tone}`} style={{ flexGrow: m.n }}
                    title={`${m.label}: ${fmt(m.n)} ${plural(m.n, 'camera')}`} />
            ))}
          </span>
          <ul className="dr-fleet__legend">
            {mix.map((m) => (
              <li key={m.key} className={`dr-fleet__key dr-fleet__key--${m.tone}`}>
                <span className="dr-fleet__swatch" aria-hidden="true" />{m.label}<b>{fmt(m.n)}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {cell('Working', f.working, <>connected now, or an<br />alarm in {seenDays} days</>, [
        { label: 'Online now', value: f.online },
        { label: 'Alarm sent', value: f.alarmed },
        { label: 'Nothing sent', value: f.quiet },
      ])}
      {cell('Not working', f.faulty, <>not heard from<br />in {seenDays} days</>, [
        { label: 'No alarm on record', value: f.neverSent },
        { label: 'Silent over 30 days', value: f.over30 },
      ], f.faulty === 0)}
    </section>
  );
}
