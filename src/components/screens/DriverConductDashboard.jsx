// The Driver Conduct dashboard (operator, 14 Dec 2026): how much of the fleet
// we can see, what it did, what was done about it, and whether that changed
// anything.
//
// Laid out since 15 Dec 2026 after the Supervisor Action Dashboard sample the
// operator shared: a summary for directors, six tiles, the trends side by
// side, fleet groups as one rated table worst first, then the effect of
// action and the driver tables in cards. The same layout downloads as a PDF
// (lib/conductDashboardDoc on the report letterhead).
//
// This file draws and nothing more. Every definition — what counts as an
// incident (the Driver conduct report's own), an action against a dismissal, whose vehicles these are, which
// group a unit belongs to, who is in the re-offence cohort — is applied on
// the server (fleet-server conduct-dashboard.service). Every sentence, tile
// and chart is shaped in lib/conductDashboard, which the PDF reads too.

import { useEffect, useMemo, useState } from 'react';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { useCompanies } from '../../context/AppContext';
import { companyLogo } from '../../lib/companyLogos';
import { getConductDashboard } from '../../api/conductDashboard';
import {
  num, percent, longDate, periodWords, fleetDayOf, initials, rating, summaryWords, kpiTiles, hoursText,
  groupsByOnTime, onTimeKey, statusMatrix, STATUS_COLUMNS, qualityWords, weeklyBarsSvg, weeklyWords, medianLineSvg,
  dailyWords, reoffenceWords, thingsUnderReview, dailyLineSvg, countingNotes, kindTable,
} from '../../lib/conductDashboard';
import EmptyNote from '../shared/EmptyNote';
// The Shift report's frame, bar and buttons (sp4-*, rpt-*, frp-run), whichever screen loaded first
import '../body/SensorPanel.css';
import './FuelReportScreen.css';
import './ReportsScreen.css';
import ConductPeriodPicker from './ConductPeriodPicker';
import './DriverConductDashboard.css';

/** The windows the page offers. 31 is the server's cap. */
const PERIODS = [
  { days: 7, label: '7 days' },
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
];

/** The period as the API takes it. */
const asQuery = (p) => (p.kind === 'range' ? { from: p.from, to: p.to } : p.kind === 'dates' ? { dates: p.dates } : { days: p.days });

export default function DriverConductDashboard() {
  const { orgId } = useFleetLiveShared();
  // { kind: 'days', days } | { kind: 'range', from, to } | { kind: 'dates', dates }
  const [period, setPeriod] = useState({ kind: 'days', days: 7 });
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [again, setAgain] = useState(0);                 // Refresh and Try again: the same period, read anew
  const periodKey = JSON.stringify(period);

  useEffect(() => {
    if (!orgId) return undefined;
    const ac = new AbortController();
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    getConductDashboard(orgId, asQuery(period), ac.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (ac.signal.aborted) return;
        setState({ status: 'failed', data: null, error: err?.message || 'The dashboard could not be read' });
      });
    return () => ac.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId, periodKey, again]);

  const { status, data, error } = state;
  const busy = status === 'loading';

  // Laid out as the Shift report is (operator, 15 Dec 2026: "the loader theme
  // and size should match that in the shift report … so as the buttons"): the
  // app's filter bar with its buttons on top, and under it a body that holds
  // either the one centred note ("Making the Report") or the report itself.
  // The panel the page sits in does not scroll (App.css .app-tab-panel), so
  // the body is the scroller.
  return (
    <div className="sp4-root rpt-root dcd-root" aria-label="Driver Conduct report dashboard">
      <Toolbar period={period} onPeriod={setPeriod} busy={busy} onRefresh={() => setAgain((n) => n + 1)}
               data={status === 'ready' ? data : null} orgId={orgId} query={asQuery(period)} />
      <div className="sp4-body rpt-body dcd-page">
        {busy && (
          <EmptyNote icon="ti-loader-2" tone="busy" title="Making the Report">
            The server is gathering the period. It takes a few seconds.
          </EmptyNote>
        )}
        {status === 'failed' && (
          <EmptyNote icon="ti-alert-triangle" tone="error" title="The Report Could Not Be Made"
                     action={{ label: 'Try again', onClick: () => setAgain((n) => n + 1) }}>
            {error}
          </EmptyNote>
        )}
        {status === 'ready' && data && (
          <div className="dcd">
            <Title meta={data.meta} />
            <Summary data={data} />
            <Trends data={data} />
            <Supervisors groups={data.groups} handling={data.handling} />
            <StatusAndQuality groups={data.groups} quality={data.quality} handling={data.handling} />
            <Flagged quality={data.quality} />
            <Effect effect={data.effect} meta={data.meta} />
            <Feedback rows={data.feedback} />
            <RepeatOffenders rows={data.repeatOffenders} />
            <CoverageAndIncidents data={data} />
            <UnderReview integrity={data.integrity} />
            <p className="dcd-confidential">Confidential: contains staff names. Not for distribution beyond the intended recipients.</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** The report's title and period, at the head of the report as the Shift sheet has its own. */
function Title({ meta }) {
  return (
    <header className="dcd-head">
      <h1>Driver Conduct report dashboard</h1>
      {meta && (
        <p className="dcd-dates">
          Reporting period <b>{periodWords(meta).replace(/^(from|on) /, '')}</b>, data as at {longDate(meta.builtAt)}
        </p>
      )}
    </header>
  );
}

/** The Shift report's bar: the period, Refresh, then the downloads at the far end. */
function Toolbar({ period, onPeriod, busy, onRefresh, data, orgId, query }) {
  const today = fleetDayOf(new Date().toISOString());
  return (
    <div className="sp4-filterbar frp-filterbar rpt-filterbar dcd-bar">
      <div className="dcd-days" role="group" aria-label="Reporting period">
        {PERIODS.map((p) => {
          const on = period.kind === 'days' && p.days === period.days;
          return (
            <button key={p.days} type="button" className={`sp4-ghost-btn rpt-log${on ? ' is-on' : ''}`} aria-pressed={on}
                    onClick={() => onPeriod({ kind: 'days', days: p.days })}>
              {p.label}
            </button>
          );
        })}
      </div>
      <ConductPeriodPicker period={period} today={today} onPick={onPeriod} />
      <button type="button" className="sp4-ghost-btn rpt-log" onClick={onRefresh} disabled={busy} title="Read the period again, up to now">
        <i className="ti ti-refresh" aria-hidden="true" /> Refresh
      </button>
      <PdfButtons data={data} orgId={orgId} query={query} />
    </div>
  );
}

/**
 * The page as a PDF, on the report letterhead, two ways (operator, 15 Dec
 * 2026: "an option of generating a report with the whole list"): as the
 * sample has it, the most recent flagged cases and the top repeat offenders;
 * or the whole list, every flagged case (read again with ?full=1, as the page
 * holds the most recent 50) and every repeat offender. Loaded only when
 * pressed: the letterhead, html2canvas and jsPDF are a weight the page itself
 * never needs.
 */
function PdfButtons({ data, orgId, query }) {
  // The company's own logo heads the letterhead, in the RAI Group's place (operator, 15 Dec 2026)
  const { activeCompany } = useCompanies();
  const [pdf, setPdf] = useState({ busy: null, words: '', error: '' });
  useEffect(() => { setPdf({ busy: null, words: '', error: '' }); }, [data]);
  const make = async (full) => {
    if (!data || pdf.busy) return;
    const which = full ? 'full' : 'short';
    setPdf({ busy: which, words: full ? 'Reading the whole list' : 'Making the PDF', error: '' });
    try {
      const [{ conductDashboardHtml }, { saveLetterheadPdf, letterheadLogos }, whole] = await Promise.all([
        import('../../lib/conductDashboardDoc'), import('../../api/letterheadPdf'),
        full ? getConductDashboard(orgId, { ...query, full: true }) : null,
      ]);
      const mine = companyLogo(activeCompany);
      const logos = { ...letterheadLogos(), ...(mine ? { company: new URL(mine, window.location.href).href } : {}) };
      const doc = conductDashboardHtml(whole ?? data, { logos, full });
      setPdf((p) => ({ ...p, words: 'Making the PDF' }));
      await saveLetterheadPdf(doc.html, {
        filename: doc.filename, landscape: true,
        onProgress: (words) => setPdf((p) => (p.busy ? { ...p, words } : p)),
      });
      setPdf({ busy: null, words: '', error: '' });
    } catch (err) {
      setPdf({ busy: null, words: '', error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };
  const off = !data || Boolean(pdf.busy);
  return (
    <>
      {pdf.error && <span className="rpt-problem" role="alert">{pdf.error}</span>}
      <button type="button" className="sp4-ghost-btn rpt-log dcd-full" onClick={() => make(true)} disabled={off}
              aria-busy={pdf.busy === 'full' || undefined} title="Every flagged case and every repeat offender, as a PDF">
        <i className={`ti ${pdf.busy === 'full' ? 'ti-loader-2 dcd-spin' : 'ti-list-details'}`} aria-hidden="true" />
        {' '}{pdf.busy === 'full' ? `${pdf.words}…` : 'Whole list PDF'}
      </button>
      <button type="button" className="sp4-submit-btn frp-run dcd-pdf" onClick={() => make(false)} disabled={off}
              aria-busy={pdf.busy === 'short' || undefined} title="The report as a PDF">
        <i className={`ti ${pdf.busy === 'short' ? 'ti-loader-2 dcd-spin' : 'ti-file-type-pdf'}`} aria-hidden="true" />
        {' '}{pdf.busy === 'short' ? `${pdf.words}…` : 'Download PDF'}
      </button>
    </>
  );
}

/** Coverage leads the summary, deliberately (see lib coverageWords). */
function Summary({ data }) {
  return (
    <section aria-labelledby="dcd-summary">
      <h2 className="dcd-sec" id="dcd-summary">Summary for directors</h2>
      <p className="dcd-sum">{summaryWords(data)}</p>
      <div className="dcd-kpis">
        {kpiTiles(data).map((t) => (
          <div key={t.key} className={`dcd-kpi${t.tone ? ` is-${t.tone}` : ''}`}>
            <div className="dcd-kpi-label">{t.label}</div>
            <div className="dcd-kpi-value">{t.value}</div>
            {t.sub && <div className={`dcd-kpi-sub${t.subTone ? ` is-${t.subTone}` : ''}`}>{t.sub}</div>}
            {t.sub2 && <div className="dcd-kpi-sub">{t.sub2}</div>}
            {t.bar != null && (
              <div className="dcd-kpi-bar" role="img" aria-label={`${t.bar}%`}>
                <i style={{ width: `${Math.max(0, Math.min(100, t.bar))}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The sample's two charts, drawn as SVG by lib/conductDashboard so the PDF
 * draws the very same ones: cases reported and actioned week by week, and
 * the median time to a first action against the 24-hour target.
 */
function Trends({ data }) {
  const bars = useMemo(() => weeklyBarsSvg(data.weekly), [data.weekly]);
  const target = data.handling?.targetHours ?? 24;
  const line = useMemo(() => medianLineSvg(data.weekly, target), [data.weekly, target]);
  return (
    <section aria-labelledby="dcd-trends">
      <h2 className="dcd-sec" id="dcd-trends">Trends</h2>
      <div className="dcd-two">
        <div className="dcd-card">
          <h3>Cases reported and actioned per week</h3>
          <div className="dcd-sub">{weeklyWords(data.weekly)}</div>
          <div className="dcd-key">
            <span><i className="dcd-swatch" /> Reported</span>
            <span><i className="dcd-swatch dcd-swatch--done" /> Actioned</span>
          </div>
          {data.weekly?.some((w) => w.reported || w.actioned)
            ? <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: bars }} />
            : <EmptyNote>No cases were reported in these eight weeks.</EmptyNote>}
        </div>
        <div className="dcd-card">
          <h3>Median time to first action, by week reported</h3>
          <div className="dcd-sub">Lower is better. Target: a first action within {target} h of the case being reported.</div>
          {line
            ? <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: line }} />
            : <EmptyNote>No case in these eight weeks has an action recorded yet.</EmptyNote>}
        </div>
      </div>
    </section>
  );
}

/**
 * The sample's supervisor table. Nothing records who supervises a fleet
 * group, so it is one row per fleet group, rated on cases acted on in time.
 */
function Supervisors({ groups, handling }) {
  const rows = groupsByOnTime(groups).filter((g) => g.cases > 0);
  return (
    <section aria-labelledby="dcd-sup">
      <h2 className="dcd-sec" id="dcd-sup">Supervisor performance</h2>
      <p className="dcd-note">{onTimeKey(handling)}</p>
      {rows.length ? (
        <div className="dcd-x">
          <table className="dcd-table">
            <thead>
              <tr>
                <th>Fleet group</th><th className="r">Assigned</th><th className="r">Actioned</th>
                <th className="r">Actioned within target</th><th className="r">Median response</th>
                <th className="r">Open</th><th className="r">Overdue</th><th>Rating</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => {
                const r = rating(g.onTimeRate);
                return (
                  <tr key={g.group}>
                    <td className="b">{g.group}</td>
                    <td className="r">{num(g.cases)}</td>
                    <td className="r">{num(g.acted)}</td>
                    <td className="r">{percent(g.onTimeRate)}</td>
                    <td className="r">{hoursText(g.medianHours)}</td>
                    <td className="r">{num(g.open)}</td>
                    <td className="r">{g.overdue ? <span className="dcd-pill">{num(g.overdue)}</span> : '0'}</td>
                    <td>{r ? <span className={`dcd-rate is-${r.tone}`}>{r.label}</span> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyNote>No cases were reported in this period.</EmptyNote>}
    </section>
  );
}

/** Cases by fleet group and status, shaded; beside it, the action quality table. */
function StatusAndQuality({ groups, quality, handling }) {
  const { rows, total } = statusMatrix(groups);
  return (
    <div className="dcd-two">
      <section aria-labelledby="dcd-status">
        <h2 className="dcd-sec" id="dcd-status">Cases by fleet group and status</h2>
        <p className="dcd-note">
          Number of cases; darker means more. On time is a first action within {handling?.targetHours ?? 24} h;
          overdue is open past {handling?.overdueHours ?? 48} h.
        </p>
        {rows.length ? (
          <div className="dcd-x">
            <table className="dcd-table dcd-heat">
              <thead>
                <tr>
                  <th>Fleet group</th>
                  {STATUS_COLUMNS.map((c) => <th key={c.key} className="c">{c.label}</th>)}
                  <th className="r">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.group}>
                    <td>{r.group}</td>
                    {STATUS_COLUMNS.map((c) => (
                      <td key={c.key} className={`c dcd-cell is-${c.tone} s${r.shades[c.key]}`}>{num(r[c.key])}</td>
                    ))}
                    <td className="r b">{num(r.total)}</td>
                  </tr>
                ))}
                <tr className="dcd-total">
                  <td className="b">Total</td>
                  {STATUS_COLUMNS.map((c) => <td key={c.key} className="c b">{num(total[c.key])}</td>)}
                  <td className="r b">{num(total.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : <EmptyNote>No cases were reported in this period.</EmptyNote>}
      </section>
      <section aria-labelledby="dcd-quality">
        <h2 className="dcd-sec" id="dcd-quality">Action quality</h2>
        <p className="dcd-note">{qualityWords(quality)}</p>
        {!!quality?.byGroup?.length && (
          <div className="dcd-x">
            <table className="dcd-table">
              <thead>
                <tr>
                  <th>Fleet group</th><th className="r">Blank</th><th className="r">Vague</th>
                  <th className="r" title="Closed with no action recorded">No action</th><th className="r" title="No action needed, with no reason given">No reason</th>
                  <th className="r">Flagged</th><th className="r" title="Share of the group's cases">Share</th>
                </tr>
              </thead>
              <tbody>
                {quality.byGroup.map((g) => (
                  <tr key={g.group}>
                    <td>{g.group}</td>
                    <td className="r">{num(g.blank)}</td>
                    <td className="r">{num(g.vague)}</td>
                    <td className="r">{num(g.closedNoAction)}</td>
                    <td className="r">{num(g.noReason)}</td>
                    <td className="r b">{num(g.flagged)}</td>
                    <td className="r">{percent(g.share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** The flagged cases themselves, most recent first. */
function Flagged({ quality }) {
  const rows = quality?.events ?? [];
  if (!rows.length) return null;
  return (
    <section aria-labelledby="dcd-flagged">
      <h2 className="dcd-sec" id="dcd-flagged">Flagged cases</h2>
      {quality.flagged > rows.length && (
        <p className="dcd-note">The {num(rows.length)} most recent of {num(quality.flagged)} flagged cases.</p>
      )}
      <div className="dcd-x">
        <table className="dcd-table">
          <thead>
            <tr>
              <th>Reported</th><th>Unit</th><th>Fleet group</th><th>Driver</th>
              <th>Status</th><th>Action recorded</th><th>Issue</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.plate}|${r.openedAt}`}>
                <td className="nw">{longDate(r.openedAt)}</td>
                <td className="nw">{r.plate}</td>
                <td>{r.group ?? '—'}</td>
                <td className={r.driver ? '' : 'q'}>{r.driver || 'Not recorded'}</td>
                <td>{r.status === 'done' ? 'Closed' : 'Open'}</td>
                <td className={r.action ? '' : 'q'}>{r.action ? `“${r.action}”` : 'None'}</td>
                <td><span className="dcd-tag">{r.issue}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** A driver's name with the sample's initials chip. */
function Driver({ name }) {
  return (
    <span className="dcd-who">
      <span className="dcd-av" aria-hidden="true">{initials(name)}</span>
      {name}
    </span>
  );
}

/** Does the ladder work? The drivers after action, and those actioned again and again. */
function Effect({ effect, meta }) {
  const words = reoffenceWords(effect, meta);
  return (
    <div className="dcd-two dcd-two--gap">
      <section className="dcd-card" aria-labelledby="dcd-after">
        <h2 className="dcd-card-title" id="dcd-after">Driver conduct following action</h2>
        <div className="dcd-sub">Cases recorded in the 30 days after action</div>
        {effect?.drivers?.length ? (
          <div className="dcd-x">
            <table className="dcd-table">
              <thead>
                <tr><th>Driver</th><th>Fleet group</th><th>Action taken</th><th>Date</th><th className="r">Cases after action</th></tr>
              </thead>
              <tbody>
                {effect.drivers.map((r) => (
                  <tr key={`${r.driver}|${r.actedAt}`}>
                    <td><Driver name={r.driver} /></td>
                    <td>{r.group ?? '—'}</td>
                    <td>{r.action}</td>
                    <td className="nw">{longDate(r.actedAt)}</td>
                    <td className="r"><span className="dcd-pill">{num(r.since)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyNote>No driver was subject to action in the cohort window.</EmptyNote>}
        {words && <p className="dcd-foot">{words}</p>}
      </section>
      <section className="dcd-card" aria-labelledby="dcd-many">
        <h2 className="dcd-card-title" id="dcd-many">Drivers actioned more than three times</h2>
        <div className="dcd-sub">Candidates for escalation, over the last 90 days</div>
        {effect?.repeatedlyActioned?.length ? (
          <div className="dcd-x">
            <table className="dcd-table">
              <thead><tr><th>Driver</th><th>Fleet group</th><th className="r">Actions</th><th>Measures used</th></tr></thead>
              <tbody>
                {effect.repeatedlyActioned.map((r) => (
                  <tr key={r.driver}>
                    <td><Driver name={r.driver} /></td>
                    <td>{r.group ?? '—'}</td>
                    <td className="r b">{num(r.actions)}</td>
                    <td>{r.measures.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyNote>No driver was actioned more than three times in 90 days.</EmptyNote>}
      </section>
    </div>
  );
}

/** Who gave the feedback recorded on the period's cases. */
function Feedback({ rows }) {
  if (!rows?.length) return null;
  return (
    <section className="dcd-card dcd-card--wide" aria-labelledby="dcd-feedback">
      <h2 className="dcd-card-title" id="dcd-feedback">Feedback provided by</h2>
      <div className="dcd-x">
        <table className="dcd-table">
          <thead><tr><th>Name</th><th className="r">Cases</th><th>Most recent</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td className="b"><Driver name={r.name} /></td>
                <td className="r">{num(r.cases)}</td>
                <td className="nw">{longDate(r.mostRecent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RepeatOffenders({ rows }) {
  return (
    <section className="dcd-card dcd-card--wide" aria-labelledby="dcd-repeat">
      <h2 className="dcd-card-title" id="dcd-repeat">Repeat offenders in the last 30 days</h2>
      <div className="dcd-sub">{rows?.length ? `${num(rows.length)} drivers with 3 or more cases in the last 30 days` : 'Drivers with 3 or more cases in the last 30 days'}</div>
      {rows?.length
        ? (
          <div className="dcd-x">
            <table className="dcd-table">
              <thead>
                <tr>
                  <th>Driver</th><th>Fleet group</th><th className="r">Cases</th>
                  <th className="r">Still open</th><th className="r">Closed, no action</th>
                  <th>Last action taken</th><th>Most recent</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.driver}>
                    <td><Driver name={r.driver} /></td>
                    <td>{r.group ?? '—'}</td>
                    <td className="r b">{num(r.cases)}</td>
                    <td className="r"><span className="dcd-pill">{num(r.open)}</span></td>
                    <td className="r">{num(r.dismissed)}</td>
                    <td className={r.lastAction ? '' : 'q'}>{r.lastAction ?? 'None'}</td>
                    <td className="nw">{r.mostRecent ? longDate(r.mostRecent) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
        : <EmptyNote>No driver reached three cases in the last 30 days.</EmptyNote>}
    </section>
  );
}

/**
 * Kept beside the sample by the operator's choice (15 Dec 2026): how much of
 * the fleet reported, what the trackers and cameras recorded, and the rate.
 */
/**
 * The incidents, as the Driver conduct report counts them: each day, and by
 * kind with the vehicles behind each, as the report's strip gives them, with
 * the report's own notes on how they were counted.
 */
function CoverageAndIncidents({ data }) {
  const line = useMemo(() => dailyLineSvg(data.daily), [data.daily]);
  const groups = [...(data.groups ?? [])].sort((a, b) => b.breaches - a.breaches);
  const kinds = kindTable(data);
  const notes = countingNotes(data);
  return (
    <section aria-labelledby="dcd-cover">
      <h2 className="dcd-sec" id="dcd-cover">Coverage and incidents</h2>
      <div className="dcd-two">
        <div className="dcd-card">
          <h3>Incidents per day</h3>
          <div className="dcd-sub">{dailyWords(data.daily)}</div>
          <div className="dcd-key">
            <span><i className="dcd-swatch" /> Incidents</span>
            <span><i className="dcd-swatch dcd-swatch--avg" /> 7-day average</span>
          </div>
          {line
            ? <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: line }} />
            : <EmptyNote>The period is too short to show a daily trend.</EmptyNote>}
        </div>
        <div className="dcd-card">
          <h3>Incidents by kind</h3>
          <div className="dcd-sub">As the Driver conduct report counts them.</div>
          {kinds.rows.length
            ? (
              <div className="dcd-x">
                <table className="dcd-table">
                  <thead><tr><th>Kind</th><th className="r">Incidents</th><th className="r">Vehicles</th></tr></thead>
                  <tbody>
                    {kinds.rows.map((k) => (
                      <tr key={k.type}>
                        <td>{k.type}</td><td className="r">{num(k.count)}</td><td className="r">{num(k.vehicles)}</td>
                      </tr>
                    ))}
                    <tr className="dcd-total">
                      <td className="b">All kinds</td><td className="r b">{num(kinds.total.count)}</td><td className="r b">{num(kinds.total.vehicles)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )
            : <EmptyNote>Nothing detected in this period.</EmptyNote>}
          {notes.map((n) => <p key={n} className="dcd-sub">{n}</p>)}
        </div>
      </div>
      {!!groups.length && (
        <div className="dcd-x">
          <table className="dcd-table">
            <thead>
              <tr>
                <th>Fleet group</th><th className="r">Units reporting</th><th className="r">Incidents</th>
                <th className="r">Km driven</th><th className="r">Per 1,000 km</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.group}>
                  <td className="b">{g.group}</td>
                  <td className="r">{g.coverage ? `${num(g.coverage.reporting)} of ${num(g.coverage.active)}` : '—'}</td>
                  <td className="r">{num(g.breaches)}</td>
                  <td className="r">{g.km == null ? '—' : num(g.km)}</td>
                  <td className="r">{g.ratePer1000 == null ? '—' : g.ratePer1000.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Honest blanks: what the page cannot show, said plainly. */
function UnderReview({ integrity }) {
  const notes = thingsUnderReview(integrity);
  if (!notes.length) return null;
  return (
    <section className="dcd-card dcd-review" aria-labelledby="dcd-review">
      <h2 className="dcd-card-title" id="dcd-review">Things under review</h2>
      <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </section>
  );
}
