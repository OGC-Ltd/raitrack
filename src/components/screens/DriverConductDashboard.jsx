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
// This file draws and nothing more. Every definition — what counts as a
// breach, an action against a dismissal, whose vehicles these are, which
// group a unit belongs to, who is in the re-offence cohort — is applied on
// the server (fleet-server conduct-dashboard.service). Every sentence, tile
// and chart is shaped in lib/conductDashboard, which the PDF reads too.

import { useEffect, useMemo, useState } from 'react';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { getConductDashboard } from '../../api/conductDashboard';
import {
  num, percent, longDate, periodWords, fleetDayOf, trendStepDays, initials, rating, groupsWorstFirst, summaryWords, kpiTiles,
  RATING_KEY, dailyWords, reoffenceWords, thingsUnderReview, barShares, trendBarsSvg, dailyLineSvg,
} from '../../lib/conductDashboard';
import EmptyNote from '../shared/EmptyNote';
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
  }, [orgId, periodKey]);

  const { status, data, error } = state;
  const header = (shown) => (
    <Header period={period} onPeriod={setPeriod} data={status === 'ready' ? shown : null} meta={shown?.meta} />
  );

  // The panel the page sits in does not scroll (App.css .app-tab-panel), so
  // the page brings its own scroller, full width so the wheel works in the
  // gutters too. The ring sits over it, in the middle of what is in view,
  // and never scrolls away.
  return (
    <div className="dcd-frame">
      <div className="dcd-scroll">
        {status === 'failed' ? (
          <div className="dcd">
            {header(null)}
            <EmptyNote>{error}</EmptyNote>
          </div>
        ) : !data ? (
          <div className="dcd">{header(null)}</div>
        ) : (
          <div className={`dcd${status === 'loading' ? ' dcd--busy' : ''}`} aria-busy={status === 'loading'}>
            {header(data)}
            <Summary data={data} />
            <Trends data={data} />
            <Groups groups={data.groups} />
            <Patterns types={data.breachesByType} actions={data.actionsByType} />
            <Effect effect={data.effect} meta={data.meta} />
            <RepeatOffenders rows={data.repeatOffenders} />
            <UnderReview integrity={data.integrity} />
          </div>
        )}
      </div>
      {status === 'loading' && <Loader first={!data} />}
    </div>
  );
}

/**
 * The loader: one ring in the middle of the page, the arc running round a
 * faint track. Over figures already on screen it sits on a light veil, so
 * the old numbers read as old; with nothing yet it stands alone.
 */
function Loader({ first }) {
  return (
    <div className={`dcd-veil${first ? ' is-first' : ''}`} role="status" aria-live="polite">
      <svg className="dcd-ring" viewBox="0 0 48 48" aria-hidden="true">
        <circle className="dcd-ring-track" cx="24" cy="24" r="20" />
        <circle className="dcd-ring-arc" cx="24" cy="24" r="20" pathLength="100" />
      </svg>
      <span className="dcd-veil-words">Reading the period…</span>
    </div>
  );
}

function Header({ period, onPeriod, data, meta = data?.meta }) {
  const today = fleetDayOf(new Date().toISOString());
  return (
    <header className="dcd-head">
      <div className="dcd-title">
        <h1>Driver Conduct report dashboard</h1>
        {meta && (
          <p className="dcd-dates">
            Reporting period <b>{periodWords(meta).replace(/^(from|on) /, '')}</b>, data as at {longDate(meta.builtAt)}
          </p>
        )}
      </div>
      <div className="dcd-tools">
        <div className="dcd-days" role="group" aria-label="Reporting period">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              className={period.kind === 'days' && p.days === period.days ? 'is-on' : ''}
              aria-pressed={period.kind === 'days' && p.days === period.days}
              onClick={() => onPeriod({ kind: 'days', days: p.days })}
            >
              {p.label}
            </button>
          ))}
        </div>
        <ConductPeriodPicker period={period} today={today} onPick={onPeriod} />
        <PdfButton data={data} />
      </div>
    </header>
  );
}

/**
 * The page as a PDF, on the report letterhead. Loaded only when pressed: the
 * letterhead, html2canvas and jsPDF are a weight the page itself never needs.
 */
function PdfButton({ data }) {
  const [pdf, setPdf] = useState({ busy: false, words: '', error: '' });
  useEffect(() => { setPdf({ busy: false, words: '', error: '' }); }, [data]);
  const make = async () => {
    if (!data || pdf.busy) return;
    setPdf({ busy: true, words: 'Making the PDF', error: '' });
    try {
      const [{ conductDashboardHtml }, { saveLetterheadPdf, letterheadLogos }] = await Promise.all([
        import('../../lib/conductDashboardDoc'), import('../../api/letterheadPdf'),
      ]);
      const doc = conductDashboardHtml(data, { logos: letterheadLogos() });
      await saveLetterheadPdf(doc.html, {
        filename: doc.filename, landscape: true,
        onProgress: (words) => setPdf((p) => (p.busy ? { ...p, words } : p)),
      });
      setPdf({ busy: false, words: '', error: '' });
    } catch (err) {
      setPdf({ busy: false, words: '', error: `The PDF could not be made: ${err?.message ?? err}` });
    }
  };
  return (
    <span className="dcd-pdf">
      <button type="button" className="dcd-btn" onClick={make} disabled={!data || pdf.busy} aria-busy={pdf.busy}>
        {pdf.busy ? pdf.words : 'Download PDF'}
      </button>
      {pdf.error && <span className="dcd-pdf-error" role="alert">{pdf.error}</span>}
    </span>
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
 * The two charts, drawn as SVG by lib/conductDashboard so the PDF draws the
 * very same ones. The daily line covers whole fleet days only (see the
 * server): a partial first or last day made the line fall at the end.
 */
function Trends({ data }) {
  const bars = useMemo(() => trendBarsSvg(data.trend), [data.trend]);
  const line = useMemo(() => dailyLineSvg(data.daily), [data.daily]);
  return (
    <section aria-labelledby="dcd-trends">
      <h2 className="dcd-sec" id="dcd-trends">Trends</h2>
      <div className="dcd-two">
        <div className="dcd-card">
          <h3>Cases raised and actioned</h3>
          <div className="dcd-sub">Cases raised against those actioned, {trendStepDays(data)} days at a time</div>
          <div className="dcd-key">
            <span><i className="dcd-swatch" /> Cases raised</span>
            <span><i className="dcd-swatch dcd-swatch--done" /> Action taken</span>
          </div>
          {data.trend?.length
            ? <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: bars }} />
            : <EmptyNote>No cases were raised in the last four periods.</EmptyNote>}
        </div>
        <div className="dcd-card">
          <h3>Breaches per day</h3>
          <div className="dcd-sub">{dailyWords(data.daily)}</div>
          <div className="dcd-key">
            <span><i className="dcd-swatch" /> Breaches</span>
            <span><i className="dcd-swatch dcd-swatch--avg" /> 7-day average</span>
          </div>
          {line
            ? <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: line }} />
            : <EmptyNote>The period is too short to show a daily trend.</EmptyNote>}
        </div>
      </div>
    </section>
  );
}

/** The sample's supervisor table: one row per fleet group, rated, worst first. */
function Groups({ groups }) {
  if (!groups?.length) return null;
  return (
    <section aria-labelledby="dcd-groups">
      <h2 className="dcd-sec" id="dcd-groups">Fleet group performance</h2>
      {/* Nothing records who supervises a fleet group. Rather than print a
          plausible name, the page says so. */}
      <p className="dcd-note">{RATING_KEY} Nothing records who supervises a fleet group yet.</p>
      <div className="dcd-scroll">
        <table className="dcd-table">
          <thead>
            <tr>
              <th>Fleet group</th><th className="r">Units reporting</th><th className="r">Breaches</th>
              <th className="r">Cases raised</th><th className="r">Action taken</th><th className="r">Action rate</th>
              <th className="r">Overdue</th><th className="r">Per 1,000 km</th><th>Rating</th>
            </tr>
          </thead>
          <tbody>
            {groupsWorstFirst(groups).map((g) => {
              const r = rating(g.actionRate);
              return (
                <tr key={g.group}>
                  <td className="b">{g.group}</td>
                  <td className="r">{g.coverage ? `${num(g.coverage.reporting)} of ${num(g.coverage.active)}` : '—'}</td>
                  <td className="r">{num(g.breaches)}</td>
                  <td className="r">{num(g.cases)}</td>
                  <td className="r">{num(g.acted)}</td>
                  <td className="r">{percent(g.actionRate)}</td>
                  <td className="r">{g.overdue ? <span className="dcd-pill">{num(g.overdue)}</span> : '0'}</td>
                  <td className="r">{g.ratePer1000 == null ? '—' : g.ratePer1000.toFixed(2)}</td>
                  <td>{r ? <span className={`dcd-rate is-${r.tone}`}>{r.label}</span> : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Patterns({ types, actions }) {
  return (
    <section aria-labelledby="dcd-patterns">
      <h2 className="dcd-sec" id="dcd-patterns">Breach patterns</h2>
      <div className="dcd-two">
        <div className="dcd-card">
          <h3>Breaches by type</h3>
          {types?.length
            ? (
              <ul className="dcd-hbars">
                {barShares(types).map((r) => (
                  <li key={r.type}>
                    <span className="dcd-hbar-label">{r.type}</span>
                    <span className="dcd-hbar-track"><i style={{ width: `${r.share}%` }} /></span>
                    <span className="dcd-hbar-value">{num(r.count)}</span>
                  </li>
                ))}
              </ul>
            )
            : <EmptyNote>Nothing detected in this period.</EmptyNote>}
        </div>
        <div className="dcd-card">
          <h3>Action taken, by type</h3>
          <div className="dcd-sub">{num(actions?.reduce((s, a) => s + a.count, 0) ?? 0)} actions closed this period</div>
          {actions?.length
            ? (
              <table className="dcd-table">
                <thead><tr><th>Action</th><th className="r">Count</th></tr></thead>
                <tbody>
                  {actions.map((a) => (
                    <tr key={a.action}><td>{a.action}</td><td className="r">{num(a.count)}</td></tr>
                  ))}
                </tbody>
              </table>
            )
            : <EmptyNote>No case in this period has been closed with an action recorded.</EmptyNote>}
        </div>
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

/** Does the ladder work? The whole reason the page has a second half. */
function Effect({ effect, meta }) {
  const words = reoffenceWords(effect, meta);
  return (
    <section aria-labelledby="dcd-effect">
      <h2 className="dcd-sec" id="dcd-effect">Effect of action taken</h2>
      {words && (
        <div className="dcd-callout">
          <div className="dcd-callout-figure">{percent(effect.rate)}</div>
          <p>{words}</p>
        </div>
      )}
      <div className="dcd-two">
        <div className="dcd-card">
          <h3>Re-offence by action taken</h3>
          {effect?.byAction?.length
            ? (
              <table className="dcd-table">
                <thead><tr><th>Action</th><th className="r">Drivers</th><th className="r">Re-offended</th></tr></thead>
                <tbody>
                  {effect.byAction.map((r) => (
                    <tr key={r.action}>
                      <td>{r.action}</td>
                      <td className="r">{num(r.drivers)}</td>
                      <td className="r">{percent(r.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
            : <EmptyNote>No driver was subject to action in the cohort window.</EmptyNote>}
        </div>
        <div className="dcd-card">
          <h3>Actioned against not actioned</h3>
          <div className="dcd-sub">Re-offence rate across all tracked drivers</div>
          <table className="dcd-table">
            <thead><tr><th>Drivers</th><th className="r">Count</th><th className="r">Re-offended</th></tr></thead>
            <tbody>
              <tr>
                <td>Drivers actioned</td>
                <td className="r">{num(effect?.cohort)}</td>
                <td className="r">{percent(effect?.rate)}</td>
              </tr>
              <tr>
                <td>Drivers not actioned</td>
                <td className="r">{num(effect?.control?.drivers)}</td>
                <td className="r">{percent(effect?.control?.rate)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {(!!effect?.drivers?.length || !!effect?.repeatedlyActioned?.length) && (
        <div className="dcd-two">
          {!!effect?.drivers?.length && (
            <div className="dcd-card">
              <h3>Driver conduct following action</h3>
              <div className="dcd-sub">Cases recorded after action, driver by driver</div>
              <div className="dcd-scroll">
                <table className="dcd-table">
                  <thead>
                    <tr>
                      <th>Driver</th><th>Fleet group</th><th>Action taken</th><th>Date</th>
                      <th className="r">Cases after action</th><th className="r">Days to first</th>
                    </tr>
                  </thead>
                  <tbody>
                    {effect.drivers.map((r) => (
                      <tr key={`${r.driver}|${r.actedAt}`}>
                        <td><Driver name={r.driver} /></td>
                        <td>{r.group ?? '—'}</td>
                        <td>{r.action}</td>
                        <td className="nw">{longDate(r.actedAt)}</td>
                        <td className="r"><span className="dcd-pill">{num(r.since)}</span></td>
                        <td className="r">{r.daysTo == null ? '—' : r.daysTo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {!!effect?.repeatedlyActioned?.length && (
            <div className="dcd-card">
              <h3>Drivers actioned more than three times</h3>
              <div className="dcd-sub">Candidates for escalation</div>
              <div className="dcd-scroll">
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
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Last of the tables, by his instruction on 14 Dec. */
function RepeatOffenders({ rows }) {
  return (
    <section className="dcd-card dcd-card--wide" aria-labelledby="dcd-repeat">
      <h2 className="dcd-card-title" id="dcd-repeat">Repeat offenders in the last 30 days</h2>
      <div className="dcd-sub">Drivers with 3 or more cases in the last 30 days</div>
      {rows?.length
        ? (
          <div className="dcd-scroll">
            <table className="dcd-table">
              <thead>
                <tr>
                  <th>Driver</th><th>Fleet group</th><th className="r">Cases</th>
                  <th className="r">Still open</th><th className="r">Action taken</th>
                  <th className="r">Closed, no action</th><th>Measures used</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.driver}>
                    <td><Driver name={r.driver} /></td>
                    <td>{r.group ?? '—'}</td>
                    <td className="r b">{num(r.cases)}</td>
                    <td className="r"><span className="dcd-pill">{num(r.open)}</span></td>
                    <td className="r">{num(r.acted)}</td>
                    <td className="r">{num(r.dismissed)}</td>
                    <td className={r.measures.length ? '' : 'q'}>{r.measures.length ? r.measures.join(', ') : 'None'}</td>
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
