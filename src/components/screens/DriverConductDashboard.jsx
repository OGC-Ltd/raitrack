// The Driver Conduct dashboard (operator, 14 Dec 2026): how much of the fleet
// we can see, what it did, what was done about it, and whether that changed
// anything.
//
// Laid out since 17 Dec 2026 after the Supervisor Action Report sample the
// operator shared, section for section as the PDF prints it (operator: "i
// want this page to look like pdf before generating"): the summary, the five
// figures, what needs attention, the week beside the actions, the fleet
// groups as cards, what the cameras picked up, who reported, and the drivers.
// lib/conductDashboardDoc draws the same sections on the letterhead, from the
// same helpers, so the screen and the paper cannot drift apart.
//
// This file draws and nothing more. Every definition — what counts as an
// incident (the Driver conduct report's own), an action against a dismissal, whose vehicles these are, which
// group a unit belongs to, who is in the re-offence cohort — is applied on
// the server (fleet-server conduct-dashboard.service). Every sentence, tile
// and chart is shaped in lib/conductDashboard, which the PDF reads too.

import { Fragment, useEffect, useMemo, useState } from 'react';
import { useFleetLiveShared } from '../../context/FleetLiveContext';
import { useCompanies } from '../../context/AppContext';
import { companyLogo } from '../../lib/companyLogos';
import { getConductDashboard } from '../../api/conductDashboard';
import {
  num, percent, longDate, periodWords, fleetDayOf, initials, summaryWords, kpiTiles,
  thingsUnderReview, kindTable, weekSpans, attentionTiles, groupShares,
  incidentsPerWeekSvg, actionedPerWeekSvg, actionedWords,
  repeatRows, cohortWindowWords, actionEffectWords, dayShort, groupSharedWords,
  caseBreakdown, CASE_BREAKDOWN_COLUMNS,
} from '../../lib/conductDashboard';
import { groupIcon, groupColour, kindIcon, TILE_ICONS, REVIEW_ICONS } from '../../lib/conductIcons';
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
    <div className="sp4-root rpt-root dcd-root" aria-label="Supervisor Action report">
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
        {status === 'ready' && data && <ConductReport data={data} />}
      </div>
    </div>
  );
}

/**
 * The report itself, section for section as the PDF prints it.
 *
 * Exported so it can be drawn from a payload in a test: the page's own tests
 * run in `node` rather than jsdom (vite.config.js), so the effect that fetches
 * never runs and the sections would otherwise never be seen.
 */
export function ConductReport({ data }) {
  return (
    <div className="dcd">
      <Title meta={data.meta} />
      <Summary data={data} />
      <Attention data={data} />
      <WeekByWeek data={data} />
      <CaseBreakdown data={data} />
      <FollowUp data={data} />
      <PickedUp data={data} />
      <Sources data={data} />
      <Drivers data={data} />
      <UnderReview data={data} />
      <p className="dcd-confidential">Confidential: contains staff names. Not for distribution beyond the intended recipients.</p>
    </div>
  );
}

/** The report's title and period, at the head of the report as the Shift sheet has its own. */
function Title({ meta }) {
  return (
    <header className="dcd-head">
      <h1>Supervisor Action report</h1>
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

/** An icon from lib/conductIcons, which hands back SVG markup. */
function Icon({ svg }) {
  if (!svg) return null;
  return <span className="dcd-i" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />;
}

const ICON_BY_TILE = ['cases', 'acted', 'dashcam', 'system', 'coverage'];

/**
 * Coverage leads the summary, deliberately (see lib coverageWords), and the
 * sentence that measures follow-up against the target is picked out — the
 * same rule the PDF applies, so neither emphasises anything the other does not.
 */
function Summary({ data }) {
  const sentences = String(summaryWords(data) ?? '').split(/(?<=\.)\s+/).filter(Boolean);
  const half = Math.ceil(sentences.length / 2);
  const paras = [sentences.slice(0, half), sentences.slice(half)].filter((s) => s.length);
  return (
    <section aria-labelledby="dcd-summary">
      <h2 className="dcd-sec" id="dcd-summary">Summary for directors</h2>
      <div className="dcd-sum">
        {paras.map((para, i) => (
          <p key={i}>
            {para.map((s, n) => (/target/i.test(s)
              ? <em key={n} className="dcd-em">{s}{n < para.length - 1 ? ' ' : ''}</em>
              : <Fragment key={n}>{s}{n < para.length - 1 ? ' ' : ''}</Fragment>))}
          </p>
        ))}
      </div>
      <div className="dcd-kpis">
        {kpiTiles(data).map((t, i) => (
          <article key={t.key} className={`dcd-kpi${t.tone ? ` is-${t.tone}` : ''}`}>
            <header>
              <Icon svg={t.key === 'coverage' && t.tone === 'warn' ? TILE_ICONS.coverageWarn : TILE_ICONS[ICON_BY_TILE[i]]} />
              <span className="dcd-kpi-label">{t.label}</span>
            </header>
            <div className="dcd-kpi-value">
              {t.value}
              {t.aside && <span className="dcd-kpi-aside">{t.aside.label} <b>{t.aside.value}</b></span>}
            </div>
            {t.sub && <div className={`dcd-kpi-sub${t.subTone ? ` is-${t.subTone}` : ''}`}>{t.sub}</div>}
            {t.sub2 && <div className="dcd-kpi-sub">{t.sub2}</div>}
            {t.bar != null && (
              <div className="dcd-kpi-bar" role="img" aria-label={`${t.bar}%`}>
                <u style={{ width: `${Math.max(0, Math.min(100, t.bar))}%` }} />
                {t.target != null && <em style={{ left: `${Math.max(0, Math.min(100, t.target))}%` }} />}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

/** What a supervisor should look at first — the same fixed tests the PDF runs. */
function Attention({ data }) {
  const tiles = attentionTiles(data);
  if (!tiles.length) return null;
  return (
    <section aria-labelledby="dcd-attention">
      <h2 className="dcd-sec" id="dcd-attention">What needs attention</h2>
      <div className="dcd-att">
        {tiles.map((t) => (
          <article key={t.key} className={`dcd-att-tile is-${t.tone}`}>
            <b className="dcd-att-value">{t.value}</b>
            <div>
              <h3>{t.label}</h3>
              <p>{t.detail}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** The incidents beside the actions, each on its own scale. */
function WeekByWeek({ data }) {
  const weeks = useMemo(() => weekSpans(data.weekly, data.meta), [data]);
  if (!weeks.length) return null;
  return (
    <section aria-labelledby="dcd-weeks">
      <h2 className="dcd-sec" id="dcd-weeks">Week by week</h2>
      <div className="dcd-two dcd-two--charts">
        <div className="dcd-card">
          <h3>Incidents per week</h3>
          <div className="dcd-key">
            <span><i className="dcd-swatch" /> Dashcam alarms</span>
            <span><i className="dcd-swatch dcd-swatch--sys" /> System incidents</span>
          </div>
          <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: incidentsPerWeekSvg(weeks, { height: 250 }) }} />
        </div>
        <div className="dcd-card">
          <h3>Cases actioned per week</h3>
          <div className="dcd-sub">{actionedWords(data)}</div>
          <div className="dcd-chart" dangerouslySetInnerHTML={{ __html: actionedPerWeekSvg(weeks, { height: 250, width: 560 }) }} />
        </div>
      </div>
    </section>
  );
}

/** One card a fleet group: its caseload, what was answered, and how far short. */
function GroupCard({ group, children, chip, chipTone, share, colour }) {
  return (
    <article className={`dcd-gc${chipTone === 'bad' ? ' is-bad' : ''}`}>
      <header><Icon svg={groupIcon(group)} /><b>{group}</b></header>
      {children}
      <div className="dcd-gc-bar" role="img" aria-label={`${share ?? 0}%`}>
        <u style={{ width: `${Math.max(0, Math.min(100, share ?? 0))}%`, ...(colour ? { background: colour } : {}) }} />
      </div>
      <span className={`dcd-chip is-${chipTone}`}>{chip}</span>
    </article>
  );
}

const TARGET = 70;

/** Each fleet group's cases by source, shared and actioned (22 Dec 2026). */
function CaseBreakdown({ data }) {
  const table = caseBreakdown(data);
  if (!table) return null;
  return (
    <section aria-labelledby="dcd-breakdown">
      <h2 className="dcd-sec" id="dcd-breakdown">Case breakdown</h2>
      <div className="dcd-card">
        <div className="dcd-x">
          <table className="dcd-dt dcd-cb">
            <thead>
              <tr><th>Fleet group</th>{CASE_BREAKDOWN_COLUMNS.map((c) => <th key={c.key} className="r">{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((r) => (
                <tr key={r.group}>
                  <td className="who">{r.group}</td>
                  {CASE_BREAKDOWN_COLUMNS.map((c) => <td key={c.key} className="n">{num(r[c.key])}</td>)}
                </tr>
              ))}
              <tr className="is-total">
                <td className="who">Total</td>
                {CASE_BREAKDOWN_COLUMNS.map((c) => <td key={c.key} className="n">{num(table.total[c.key])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function FollowUp({ data }) {
  const groups = [...(data.groups ?? [])].sort((a, b) => (b.cases || 0) - (a.cases || 0)
    || (b.breaches || 0) - (a.breaches || 0) || a.group.localeCompare(b.group));
  if (!groups.length) return null;
  return (
    <section aria-labelledby="dcd-follow">
      <h2 className="dcd-sec" id="dcd-follow">Supervisor follow-up by fleet group</h2>
      <div className="dcd-cards">
        {groups.map((g) => (
          <GroupCard key={g.group} group={g.group} share={g.cases ? g.actionRate : 0}
                     chip={g.cases ? `${percent(g.actionRate)} actioned` : 'Clean'}
                     chipTone={g.cases ? (g.actionRate >= TARGET ? 'good' : 'bad') : 'good'}>
            <div className="dcd-gc-value">{num(g.cases)}<em>cases</em></div>
            {groupSharedWords(g) && <p>{groupSharedWords(g)}</p>}
            {g.cases
              ? <p><em className={g.acted ? '' : 'is-bad'}>{num(g.acted)} actioned</em> · {num(g.open)} with no feedback</p>
              : <p>No incidents this period</p>}
          </GroupCard>
        ))}
      </div>
    </section>
  );
}

/** The six kinds under their two families, as meters. */
function Family({ group, sys }) {
  const top = Math.max(1, ...group.rows.map((r) => r.count));
  const rows = [...group.rows].sort((a, b) => b.count - a.count);
  return (
    <div className={`dcd-card dcd-fam${sys ? ' is-sys' : ''}`}>
      <h3>{group.family}</h3>
      <table className="dcd-fam-t">
        <colgroup><col style={{ width: '34%' }} /><col /><col style={{ width: '16%' }} /><col style={{ width: '12%' }} /></colgroup>
        <thead><tr><th /><th /><th className="r">Incidents</th><th className="r">Vehicles</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const flag = r.count >= 100 && r.vehicles > 0 && r.vehicles <= 3;
            return (
              <tr key={r.type} className={flag ? 'is-on' : ''}>
                <td className="lab"><Icon svg={kindIcon(r.type, { flagged: flag })} /><b>{r.type}</b></td>
                <td><div className="dcd-meter"><u style={{ width: `${Math.round((r.count / top) * 100)}%` }} /></div></td>
                <td className="n">{num(r.count)}</td>
                <td className="v">{r.vehicles == null ? '—' : num(r.vehicles)}</td>
              </tr>
            );
          })}
          <tr className="is-total">
            <td>Total</td><td />
            <td className="sum" colSpan={2}>
              {num(group.subtotal.count)} on {group.subtotal.vehicles == null ? '—' : num(group.subtotal.vehicles)} vehicles
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PickedUp({ data }) {
  const kinds = kindTable(data);
  const any = kinds.groups.some((g) => g.subtotal.count);
  return (
    <section aria-labelledby="dcd-kinds">
      <h2 className="dcd-sec" id="dcd-kinds">What the cameras and trackers picked up</h2>
      {any ? (
        <>
          <div className="dcd-two">
            <Family group={kinds.groups[0]} />
            <Family group={kinds.groups[1]} sys />
          </div>
          <p className="dcd-all">All kinds: {num(kinds.total.count)} incidents on {num(kinds.total.vehicles)} vehicles</p>
        </>
      ) : <EmptyNote icon="ti-check" tone="good" title="Nothing detected in this period" />}
    </section>
  );
}

function Sources({ data }) {
  const shares = groupShares(data);
  if (!shares.length) return null;
  const anyKm = shares.some((g) => g.ratePer1000 != null);
  return (
    <section aria-labelledby="dcd-sources">
      <h2 className="dcd-sec" id="dcd-sources">Who reported, and where the incidents came from</h2>
      <div className="dcd-cards">
        {shares.map((g) => (
          <GroupCard key={g.group} group={g.group} share={g.share} colour={groupColour(g.group)}
                     chip={g.breaches ? `${g.share}% of all incidents` : 'None recorded'}
                     chipTone={g.breaches ? 'mut' : 'good'}>
            <div className="dcd-gc-value">{num(g.breaches)}<em>incidents</em></div>
            <p>{g.coverage ? `${num(g.coverage.reporting)} of ${num(g.coverage.active)} units reporting` : '—'}</p>
            {g.ratePer1000 != null && <p>{g.ratePer1000.toFixed(2)} per 1,000 km</p>}
          </GroupCard>
        ))}
      </div>
      {!anyKm && <p className="dcd-foot">Kilometres driven were not available this period, so incidents per 1,000 km can’t be shown.</p>}
    </section>
  );
}

function Who({ name }) {
  return (
    <span className="dcd-who">
      <span className="dcd-av" aria-hidden="true">{initials(name)}</span>
      {name}
    </span>
  );
}

/** Did the action work, beside the drivers with the most cases. */
function Drivers({ data }) {
  const { effect, meta } = data;
  const cohort = [...(effect?.drivers ?? [])].sort((a, b) => (b.since ?? 0) - (a.since ?? 0));
  const repeat = data.repeatOffenders ?? [];
  if (!cohort.length && !repeat.length) return null;
  const band = actionEffectWords(effect);
  const rows = repeatRows(repeat, effect);
  return (
    <section aria-labelledby="dcd-drivers">
      <h2 className="dcd-sec" id="dcd-drivers">The drivers behind the numbers</h2>
      <div className="dcd-two">
        {cohort.length > 0 && (
          <div className="dcd-card">
            <h3>Did the action work?</h3>
            <div className="dcd-sub">{cohortWindowWords(meta)}</div>
            <div className="dcd-x">
              <table className="dcd-dt">
                <thead><tr><th>Driver</th><th>Fleet group</th><th>Action</th><th>Date</th><th className="r">After</th></tr></thead>
                <tbody>
                  {cohort.map((r, i) => (
                    <tr key={`${r.driver}-${r.actedAt}`} className={i === 0 && r.since ? 'is-worst' : ''}>
                      <td className="who"><Who name={r.driver} /></td>
                      <td className="m">{r.group ?? '—'}</td>
                      <td className="m">{r.action}</td>
                      <td className="m">{dayShort(r.actedAt)}</td>
                      <td className={`after${r.since ? '' : ' is-ok'}`}>{num(r.since)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {band.length > 0 && (
              <div className="dcd-band">
                <b>{percent(effect.rate)}</b>
                <span>{['reoffended within 30 days.', ...band.slice(1)].join(' ')}</span>
              </div>
            )}
          </div>
        )}
        {rows.length > 0 && (
          <div className="dcd-card">
            <h3>Repeat offenders, last 30 days</h3>
            <div className="dcd-sub">
              {`The ${rows.length === 1 ? 'driver' : `${num(rows.length)} drivers`} with the most cases.`}
              {rows.some((r) => r.actioned) ? ' ACTIONED means a supervisor had already spoken to them.' : ''}
            </div>
            <div className="dcd-x">
              <table className="dcd-dt">
                <colgroup><col style={{ width: '40%' }} /><col style={{ width: '22%' }} /><col /><col style={{ width: '12%' }} /></colgroup>
                <thead><tr><th>Driver</th><th>Fleet group</th><th /><th className="r">Cases</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.driver}>
                      <td className="who"><Who name={r.driver} />{r.actioned && <span className="dcd-done">ACTIONED</span>}</td>
                      <td className="m">{r.group ?? '—'}</td>
                      <td><div className="dcd-meter is-bad"><u style={{ width: `${r.share}%` }} /></div></td>
                      <td className="n">{num(r.cases)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * What the figures cannot yet answer. The second tile is why the driver
 * sections are missing on a fleet whose units are only given a driver at the
 * gate, and it appears only there.
 */
function UnderReview({ data }) {
  const notes = thingsUnderReview(data.integrity);
  const noNames = !(data.repeatOffenders ?? []).length && !(data.effect?.drivers ?? []).length
    && (data.integrity?.casesWithoutDriver ?? 0) > 0;
  const tiles = notes.map((note) => ({
    key: 'noDriver', icon: REVIEW_ICONS.noDriver,
    title: `No driver names on ${num(data.integrity.casesWithoutDriver)} cases`,
    body: note.replace(/^[\d,]+ cases carry no driver name\.\s*/, ''),
  }));
  if (noNames) {
    tiles.push({
      key: 'repeat', icon: REVIEW_ICONS.repeat, title: 'Repeat offenders and after-action tracking',
      body: 'Because no case has a named driver, we can’t yet see who is reoffending or whether the '
        + `${num(data.kpis?.acted ?? 0)} follow-ups changed anyone’s driving in the 30 days after.`,
    });
  }
  if (!tiles.length) return null;
  return (
    <section aria-labelledby="dcd-review">
      <h2 className="dcd-sec" id="dcd-review">Things under review</h2>
      <div className="dcd-rev">
        {tiles.map((t) => (
          <article key={t.key}>
            <Icon svg={t.icon} />
            <div><b>{t.title}</b><p>{t.body}</p></div>
          </article>
        ))}
      </div>
    </section>
  );
}
