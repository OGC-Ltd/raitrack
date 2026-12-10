/* Hallmark · redesign 2026-12-10 · component: every report's stats strip
 * theme: in-project tokens, preserved (DriversScreen.css .dr-tones / .dr-strip,
 *   DriverConduct.css .rpt-conduct-stats, as ConductStrip draws them)
 * states: idle (dashes) · loading (Reading…) · done · zero rows in a list
 *   (no colour) · one-day series (a figure, no chart)
 *
 * Driver conduct's cards for every report (operator, 10 Dec 2026: "every page
 * in the reports the stats cards to match that of driver conduct"). One frame,
 * cells split by hairlines, four kinds of cell:
 *
 *   lead    the report's headline figure, a caption, facts under a rule, and a
 *           mix bar with its key at the foot (ConductStrip's Incidents)
 *   trend   a figure over the days with its chart (TrendStat); a period of one
 *           day has nothing to chart, so it draws as a figure
 *   list    a figure, then rows by name with a count each, coloured only when
 *           not zero (ConductStrip's Vehicles)
 *   figure  a figure, its unit and a caption, with facts under it if given
 *
 * Every figure is the report's own: the cells are built beside the report's
 * rows, so they follow its search and filters.
 */
import TrendStat from './TrendStat';

const fmt = (n) => (n == null ? '-' : typeof n === 'number' ? n.toLocaleString('en-GB') : n);

/**
 * label: what the strip covers, for screen readers. status: the run's.
 * cells: the cells when the report is done, else null. empty: the cells'
 * titles, for the idle and loading strip.
 */
export default function ReportStrip({ label, status, cells, empty, aside }) {
  const n = cells?.length ?? empty?.length ?? 4;
  const cls = `dr-strip rpt-conduct-strip rst-strip rst-strip--${Math.min(Math.max(n, 2), 5)}`;
  return (
    <div className="rpt-conduct-stats dr-tones rst-band">
      {cells ? (
        <section className={cls} aria-label={label}>
          {cells.map((c) => <Cell key={c.title} {...c} />)}
        </section>
      ) : (
        <section className={cls} aria-label={label} aria-busy={status === 'loading'}>
          {(empty ?? []).map((t) => (
            <div key={t} className="dr-cell">
              <div className="dr-statchart__head"><span className="dr-statchart__label">{t}</span></div>
              <div className="dr-cell__empty">{status === 'loading' ? 'Reading…' : '-'}</div>
            </div>
          ))}
        </section>
      )}
      {aside}
    </div>
  );
}

function Cell(c) {
  if (c.kind === 'lead') return <LeadCell {...c} />;
  if (c.kind === 'list') return <ListCell {...c} />;
  if (c.kind === 'trend' && (c.series?.length ?? 0) > 1) {
    return <TrendStat upIsBad={false} what={c.title.toLowerCase()} {...c} />;
  }
  return <FigureCell {...c} />;
}

/** The headline: figure and caption, facts under a rule, the mix at the foot. */
function LeadCell({ title, figure, caption, facts, mix }) {
  return (
    <div className="dr-cell dr-fleet">
      <div className="dr-statchart__head"><span className="dr-statchart__label">{title}</span></div>
      <div className="dr-summary__lead">
        <span className="dr-summary__figure">{fmt(figure)}</span>
        {caption && <span className="dr-summary__caption">{caption}</span>}
      </div>
      {facts?.length > 0 && <Facts facts={facts} />}
      {mix && <Mix {...mix} />}
    </div>
  );
}

function Facts({ facts }) {
  return (
    <dl className={`dr-fleet__facts rst-facts--${Math.min(facts.length, 4)}`}>
      {facts.map((f) => (
        <div key={f.label} className={`dr-fleet__fact${f.tone ? ` rst-fact--${f.tone}` : ''}`}>
          <dt title={f.label}>{f.label}</dt>
          <dd>{fmt(f.value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** parts: [{ label, n, tone: good | fair | low | new | done }], drawn left to right. */
function Mix({ label, parts, unit = ['unit', 'units'] }) {
  const total = parts.reduce((t, p) => t + p.n, 0);
  return (
    <div className="dr-fleet__mix">
      <span className="dr-fleet__mixlabel">{label}</span>
      <span className="dr-fleet__bar" role="img"
            aria-label={total ? parts.map((p) => `${p.n} ${p.label.toLowerCase()}`).join(', ') : 'Nothing to show'}>
        {parts.map((p) => p.n > 0 && (
          <span key={p.label} className={`dr-fleet__seg dr-fleet__seg--${p.tone}`} style={{ flexGrow: p.n }}
                title={`${p.label}: ${fmt(p.n)} ${p.n === 1 ? unit[0] : unit[1]}`} />
        ))}
      </span>
      <ul className="dr-fleet__legend">
        {parts.map((p) => (
          <li key={p.label} className={`dr-fleet__key dr-fleet__key--${p.tone}`}>
            <span className="dr-fleet__swatch" aria-hidden="true" />{p.label}<b>{fmt(p.n)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** rows: [{ name, note?, n, tone?: crit | warn | ok }]; colour only where n is not zero. */
function ListCell({ title, figure, caption, rows, clear }) {
  return (
    <div className="dr-cell dr-summary">
      <div className="dr-statchart__head">
        <span className="dr-statchart__label">{title}</span>
        {clear && <span className="dr-summary__clean">{clear}</span>}
      </div>
      <div className="dr-summary__lead">
        <span className="dr-summary__figure">{fmt(figure)}</span>
        {caption && <span className="dr-summary__caption">{caption}</span>}
      </div>
      <div className="dr-summary__incidents">
        {rows.length ? rows.map((r) => (
          <div key={r.name} className={`dr-summary__incident${r.n && r.tone ? ` rst-row--${r.tone}` : ''}`}>
            <span className="dr-summary__dot" aria-hidden="true" />
            <span className="dr-summary__name">
              {r.name}
              {r.note && <span className="dr-summary__who"> · {r.note}</span>}
            </span>
            <span className="dr-summary__count">{fmt(r.n)}</span>
          </div>
        )) : <div className="rst-none">Nothing to list</div>}
      </div>
    </div>
  );
}

/** A figure, its unit and caption; facts under it if given. */
function FigureCell({ title, figure, value, unit, caption, sub, facts, tone }) {
  return (
    <div className={`dr-cell rst-figure${tone ? ` rst-figure--${tone}` : ''}`}>
      <div className="dr-statchart__head"><span className="dr-statchart__label">{title}</span></div>
      <div className="dr-statchart__value">
        {fmt(figure ?? value)}
        {unit && <span className="dr-statchart__unit"> {unit}</span>}
      </div>
      {(caption ?? sub) && <div className="dr-statchart__sub">{caption ?? sub}</div>}
      {facts?.length > 0 && <Facts facts={facts} />}
    </div>
  );
}

/**
 * The days from..to, each with the keys at 0, and a way to add a row's count
 * to its day: the series a trend cell charts.
 */
export function daySeries(from, to, keys) {
  const out = [];
  if (!from) return out;
  const end = new Date(`${to ?? from}T00:00:00Z`);
  for (let d = new Date(`${from}T00:00:00Z`); d <= end && out.length < 400; d.setUTCDate(d.getUTCDate() + 1)) {
    out.push(Object.fromEntries([['day', d.toISOString().slice(0, 10)], ...keys.map((k) => [k, 0])]));
  }
  return out;
}

/** "last 3d vs previous 3d" or "one day", then what the figures cover. */
export function trendWords(series, scope) {
  const half = Math.max(1, Math.floor(series.length / 2));
  return series.length > 1 ? `last ${half}d vs previous ${half}d${scope ? `, ${scope}` : ''}` : `one day${scope ? `, ${scope}` : ''}`;
}

/**
 * The top n of rows by a count, as list-cell rows: largest first, or smallest
 * with asc. show writes the count (a rate, litres); keep picks the rows.
 */
export function topRows(rows, { name, n, note, tone, show, asc = false, keep = (v) => v > 0, top = 6 }) {
  return rows.map((r) => ({ r, v: n(r) }))
    .filter(({ v }) => v != null && keep(v))
    .sort((a, b) => (asc ? a.v - b.v : b.v - a.v) || String(name(a.r)).localeCompare(String(name(b.r))))
    .slice(0, top)
    .map(({ r, v }) => ({ name: name(r), n: show ? show(v, r) : v, note: note?.(r), tone: typeof tone === 'function' ? tone(r) : tone }));
}
