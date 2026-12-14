// The Driver Conduct dashboard (operator, 14 Dec 2026): how much of the fleet
// we can see, what it did, what was done about it, and whether that changed
// anything.
//
// Built from a prototype rendered against live Sukari data and approved panel
// by panel. The panel order, the wording and what was deliberately LEFT OFF
// are recorded in fleet-server prototypes/DRIVER-CONDUCT-SPEC.md.
//
// This file draws and nothing more. Every definition — what counts as a
// breach, an action against a dismissal, whose vehicles these are, which
// group a unit belongs to, who is in the re-offence cohort — is applied on
// the server (fleet-server conduct-dashboard.service). Working any of it out
// again here is how the page and the figures drift apart.

import { useEffect, useMemo, useState } from 'react';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { getConductDashboard } from '../../api/conductDashboard';
import {
  num, percent, shortDate, coverageWords, breachChange, dailyWords,
  reoffenceWords, thingsUnderReview, barShares, chartPoints,
} from '../../lib/conductDashboard';
import EmptyNote from '../shared/EmptyNote';
import './DriverConductDashboard.css';

/** The windows the page offers. 31 is the server's cap. */
const PERIODS = [
  { days: 7, label: '7 days' },
  { days: 14, label: '14 days' },
  { days: 30, label: '30 days' },
];

export default function DriverConductDashboard() {
  const { orgId } = useFleetLiveShared();
  const [days, setDays] = useState(7);
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });

  useEffect(() => {
    if (!orgId) return undefined;
    const ac = new AbortController();
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    getConductDashboard(orgId, days, ac.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (ac.signal.aborted) return;
        setState({ status: 'failed', data: null, error: err?.message || 'The dashboard could not be read' });
      });
    return () => ac.abort();
  }, [orgId, days]);

  const { status, data, error } = state;

  if (status === 'failed') {
    return (
      <div className="dcd">
        <Header days={days} onDays={setDays} meta={null} />
        <EmptyNote>{error}</EmptyNote>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="dcd">
        <Header days={days} onDays={setDays} meta={null} />
        <div className="dcd-loading">Reading the period…</div>
      </div>
    );
  }

  return (
    <div className={`dcd${status === 'loading' ? ' dcd--busy' : ''}`}>
      <Header days={days} onDays={setDays} meta={data.meta} />
      <Coverage coverage={data.coverage} />
      <Kpis kpis={data.kpis} days={data.meta.days} />
      <Groups groups={data.groups} />
      <BreachTypes rows={data.breachesByType} />
      <DailyChart daily={data.daily} />
      <ActionsAndTrend actions={data.actionsByType} trend={data.trend} days={data.meta.days} />
      <Effect effect={data.effect} meta={data.meta} />
      <RepeatOffenders rows={data.repeatOffenders} />
      <UnderReview integrity={data.integrity} />
    </div>
  );
}

function Header({ days, onDays, meta }) {
  return (
    <div className="dcd-head">
      <h1>Driver Conduct report dashboard</h1>
      <div className="dcd-period">
        {meta && (
          <span className="dcd-dates">
            Reporting period <b>{shortDate(meta.from)} – {shortDate(meta.to)}</b>
          </span>
        )}
        <div className="dcd-days" role="group" aria-label="Reporting period">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              className={p.days === days ? 'is-on' : ''}
              onClick={() => onDays(p.days)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Coverage comes before any count, deliberately (see lib coverageWords). */
function Coverage({ coverage }) {
  const pc = coverage?.percent ?? 0;
  return (
    <section className="dcd-card dcd-cov">
      <div className="dcd-cov-figure">
        <div className="dcd-cov-label">Fleet coverage</div>
        <div className="dcd-cov-pc">{percent(coverage?.percent)}</div>
        <div className="dcd-cov-sub">
          {num(coverage?.reportingUnits)} of {num(coverage?.activeUnits)} active units reported
        </div>
      </div>
      <div className="dcd-cov-say">
        <p><b>Fleet coverage.</b> {coverageWords(coverage)}</p>
        <p className="dcd-tail">All figures reflect reporting units only.</p>
        <div className="dcd-bar" role="img"
          aria-label={`${coverage?.reportingUnits ?? 0} of ${coverage?.activeUnits ?? 0} units reported`}>
          <i style={{ width: `${pc}%` }} />
        </div>
        <div className="dcd-key">
          <span><i className="dcd-dot dcd-dot--on" /> Reported — {num(coverage?.reportingUnits)} units</span>
          <span><i className="dcd-dot" /> No data — {num((coverage?.activeUnits ?? 0) - (coverage?.reportingUnits ?? 0))} units</span>
        </div>
      </div>
    </section>
  );
}

function Kpis({ kpis, days }) {
  const change = breachChange(kpis.breaches, kpis.breachesPrev, days);
  return (
    <div className="dcd-kpis">
      <Tile label="Breaches recorded" value={num(kpis.breaches)}
        sub={change?.text} tone={change?.tone} />
      <Tile label="Action taken" value={num(kpis.acted)} valueTone="good"
        sub={kpis.actionRate == null ? 'No cases raised' : `${kpis.actionRate}% of ${num(kpis.cases)} cases`} />
      <Tile label="Overdue actions" value={num(kpis.overdue)} valueTone="bad"
        sub="No action within 48 h" />
      <Tile label="Repeat offenders" value={num(kpis.repeatOffenders)} valueTone="warn"
        sub="3 or more cases in 30 days" />
      <Tile label="Breach rate / 1,000 km" value={kpis.ratePer1000 == null ? '—' : kpis.ratePer1000.toFixed(2)}
        sub={`${num(kpis.km)} km driven`} />
    </div>
  );
}

function Tile({ label, value, sub, tone, valueTone }) {
  return (
    <div className="dcd-kpi">
      <div className="dcd-kpi-label">{label}</div>
      <div className={`dcd-kpi-value${valueTone ? ` is-${valueTone}` : ''}`}>{value}</div>
      {sub && <div className={`dcd-kpi-sub${tone ? ` is-${tone}` : ''}`}>{sub}</div>}
    </div>
  );
}

function Groups({ groups }) {
  if (!groups?.length) return null;
  return (
    <>
      <h2 className="dcd-sec">Fleet group performance</h2>
      <div className="dcd-groups">
        {groups.map((g) => (
          <section className="dcd-card dcd-group" key={g.group}>
            <div className="dcd-group-head">
              <div>
                <div className="dcd-group-name">{g.group}</div>
                {/* Nothing records who supervises a fleet group. Rather than
                    print a plausible name, the page says it is not set. */}
                <div className="dcd-group-owner">Supervisor not assigned</div>
              </div>
              <div className="dcd-group-rate">
                <b>{percent(g.actionRate)}</b>
                <span>Action rate</span>
              </div>
            </div>
            <div className="dcd-bar dcd-bar--thin">
              <i style={{ width: `${g.actionRate ?? 0}%` }} />
            </div>
            <table className="dcd-rows">
              <tbody>
                <tr><td>Cases raised</td><td>{num(g.cases)}</td></tr>
                <tr><td>Action taken</td><td>{num(g.acted)}</td></tr>
                <tr><td>Overdue actions</td><td><span className="dcd-pill">{num(g.overdue)}</span></td></tr>
              </tbody>
            </table>
            <div className="dcd-group-foot">
              Coverage: {num(g.coverage?.reporting)} of {num(g.coverage?.active)} units
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function BreachTypes({ rows }) {
  return (
    <>
      <h2 className="dcd-sec">Breach patterns</h2>
      <section className="dcd-card">
        <h3>Breaches by type</h3>
        {rows?.length
          ? (
            <ul className="dcd-hbars">
              {barShares(rows).map((r) => (
                <li key={r.type}>
                  <span className="dcd-hbar-label">{r.type}</span>
                  <span className="dcd-hbar-track"><i style={{ width: `${r.share}%` }} /></span>
                  <span className="dcd-hbar-value">{num(r.count)}</span>
                </li>
              ))}
            </ul>
          )
          : <EmptyNote>Nothing detected in this period.</EmptyNote>}
      </section>
    </>
  );
}

/**
 * Whole fleet days only, with the average drawn over them.
 *
 * The prototype first drew the trailing seven days and the line always fell
 * at the right-hand end — the first and last days of that window were
 * partial, so the chart reported the window and not the fleet.
 */
function DailyChart({ daily }) {
  const { points, average, max } = useMemo(() => chartPoints(daily), [daily]);
  if (points.length < 2) {
    return (
      <section className="dcd-card">
        <h3>Breaches per day</h3>
        <EmptyNote>The period is too short to show a daily trend.</EmptyNote>
      </section>
    );
  }
  const path = (list) => list.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
  return (
    <section className="dcd-card">
      <h3>Breaches per day</h3>
      <div className="dcd-sub">{dailyWords(daily)}</div>
      <div className="dcd-chart">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="dcd-line" d={path(points)} vectorEffect="non-scaling-stroke" />
          {average.length > 1 && (
            <path className="dcd-line dcd-line--avg" d={path(average)} vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <div className="dcd-chart-dots">
          {points.map((p) => (
            <span key={p.day} className="dcd-dot-point"
              style={{ left: `${p.x}%`, top: `${p.y}%` }}
              title={`${shortDate(p.day)} — ${num(p.value)} breaches`} />
          ))}
        </div>
      </div>
      <div className="dcd-chart-foot">
        <span>{shortDate(points[0].day)}</span>
        <span className="dcd-chart-key">
          <i className="dcd-swatch" /> Breaches
          <i className="dcd-swatch dcd-swatch--avg" /> 7-day average
        </span>
        <span>{shortDate(points[points.length - 1].day)} · peak {num(max)}</span>
      </div>
    </section>
  );
}

function ActionsAndTrend({ actions, trend, days }) {
  const max = Math.max(1, ...(trend ?? []).map((t) => t.cases));
  return (
    <div className="dcd-two">
      <section className="dcd-card">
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
      </section>

      <section className="dcd-card">
        <h3>Cases &amp; actions — 4-week trend</h3>
        <div className="dcd-sub">Cases raised against those actioned, {days} days at a time</div>
        <div className="dcd-grouped">
          {(trend ?? []).map((t) => (
            <div className="dcd-grouped-col" key={t.from}>
              <div className="dcd-grouped-bars">
                <i className="dcd-gb dcd-gb--cases" style={{ height: `${(t.cases / max) * 100}%` }}
                  title={`${num(t.cases)} cases raised`} />
                <i className="dcd-gb dcd-gb--done" style={{ height: `${(t.actioned / max) * 100}%` }}
                  title={`${num(t.actioned)} actioned`} />
              </div>
              <div className="dcd-grouped-label">{shortDate(t.from).slice(0, 5)}</div>
            </div>
          ))}
        </div>
        <div className="dcd-chart-key">
          <i className="dcd-swatch" /> Cases raised
          <i className="dcd-swatch dcd-swatch--done" /> Action taken
        </div>
      </section>
    </div>
  );
}

/** Does the ladder work? The whole reason the page has a second half. */
function Effect({ effect, meta }) {
  const words = reoffenceWords(effect, meta);
  return (
    <>
      <h2 className="dcd-sec">Effect of action taken</h2>
      {words && (
        <section className="dcd-callout">
          <div className="dcd-callout-figure">{percent(effect.rate)}</div>
          <p>{words}</p>
        </section>
      )}
      <div className="dcd-two">
        <section className="dcd-card">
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
        </section>

        <section className="dcd-card">
          <h3>Comparison — actioned vs not actioned</h3>
          <div className="dcd-sub">Re-offence rate across all tracked drivers</div>
          <table className="dcd-table">
            <tbody>
              <tr>
                <td>Drivers actioned</td>
                <td className="r">{num(effect?.cohort)}</td>
                <td className="r">{percent(effect?.rate)} re-offended</td>
              </tr>
              <tr>
                <td>Drivers not actioned</td>
                <td className="r">{num(effect?.control?.drivers)}</td>
                <td className="r">{percent(effect?.control?.rate)} re-offended</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>

      {!!effect?.drivers?.length && (
        <section className="dcd-card">
          <h3>Driver conduct following action</h3>
          <table className="dcd-table">
            <thead>
              <tr>
                <th>Driver</th><th>Fleet group</th><th>Action</th><th>Taken</th>
                <th className="r">Subsequent cases</th><th className="r">Days to first</th>
              </tr>
            </thead>
            <tbody>
              {effect.drivers.map((r) => (
                <tr key={`${r.driver}|${r.actedAt}`} className={r.since >= 3 ? 'is-heavy' : ''}>
                  <td>{r.driver}</td>
                  <td>{r.group ?? '—'}</td>
                  <td>{r.action}</td>
                  <td>{shortDate(r.actedAt)}</td>
                  <td className="r">{num(r.since)}</td>
                  <td className="r">{r.daysTo == null ? '—' : r.daysTo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {!!effect?.repeatedlyActioned?.length && (
        <section className="dcd-card">
          <h3>Drivers actioned more than three times</h3>
          <table className="dcd-table">
            <thead><tr><th>Driver</th><th>Fleet group</th><th className="r">Actions</th><th>Measures used</th></tr></thead>
            <tbody>
              {effect.repeatedlyActioned.map((r) => (
                <tr key={r.driver}>
                  <td>{r.driver}</td>
                  <td>{r.group ?? '—'}</td>
                  <td className="r">{num(r.actions)}</td>
                  <td>{r.measures.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

/** Last of the tables, by his instruction on 14 Dec. */
function RepeatOffenders({ rows }) {
  return (
    <>
      <h2 className="dcd-sec">Repeat offenders — 30-day view</h2>
      <section className="dcd-card">
        {rows?.length
          ? (
            <table className="dcd-table">
              <thead>
                <tr>
                  <th>Driver</th><th>Fleet group</th><th className="r">Cases</th>
                  <th className="r">Action taken</th><th className="r">Closed, no action</th>
                  <th className="r">Still open</th><th>Measures used</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.driver}>
                    <td>{r.driver}</td>
                    <td>{r.group ?? '—'}</td>
                    <td className="r">{num(r.cases)}</td>
                    <td className="r">{num(r.acted)}</td>
                    <td className="r">{num(r.dismissed)}</td>
                    <td className="r">{num(r.open)}</td>
                    <td>{r.measures.length ? r.measures.join(', ') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
          : <EmptyNote>No driver reached three cases in the last 30 days.</EmptyNote>}
      </section>
    </>
  );
}

/** Honest blanks: what the page cannot show, said plainly. */
function UnderReview({ integrity }) {
  const notes = thingsUnderReview(integrity);
  if (!notes.length) return null;
  return (
    <section className="dcd-card dcd-review">
      <h3>Things under review</h3>
      <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </section>
  );
}
