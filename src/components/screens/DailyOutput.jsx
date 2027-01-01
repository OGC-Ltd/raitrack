/*
 * Reports › Daily Output (user, 1 Jan 2027): each unit on a day's approved work plans with what the system already knows,
 * where the Offgrid group types what it produced. Every figure saves as the person leaves the box (lib/lineSaver). A
 * working time typed here measures the hours, distance and fuel again over that time; the work plan is not changed. Past
 * days show what was uploaded from Excel. The units are listed by fuel probe and burn rate, or by department. Fuel used is
 * the tank's; beside it is what the burn rate expects (lib/dailyOutput expectedFuel). Generate report
 * makes the Planned vs actual work PDF for the days and hours picked, of all units or the sections and department chosen.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getDailyOutput, saveDailyOutput } from '../../api/outputLog';
import { letterheadLogos, makeFittedPdf } from '../../api/letterheadPdf';
import { usePdfPreview } from '../../hooks/usePdfPreview';
import { addDays } from '../../lib/dayRange';
import { burnRate, dayUnits, departments, groupName, machinesIn, plannedVsActual, PROBE_GROUPS, probeGroups, readAmount, readClock, reportChoices, withSaved } from '../../lib/dailyOutput';
import { createLineSaver } from '../../lib/lineSaver';
import { periodWords, plannedVsActualHtml, reportFileName } from '../../lib/plannedVsActualDoc';
import { unitMessage } from '../../lib/unitMessage';
import DateRangePicker from '../layout/DateRangePicker';
import PdfPreview from '../shared/PdfPreview';
import './DailyOutput.css';

const MAX_DAYS = 31;
const REREAD_MS = 60_000;
const todayEat = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const num = (x, d = 1) => x.toLocaleString('en-GB', { maximumFractionDigits: d });
/** "−18", "+2.5", "0" */
const signed = (x, d) => { const s = num(Math.abs(x), d); return s === '0' ? s : `${x < 0 ? '−' : '+'}${s}`; };
const words = (s) => String(s ?? '').toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
const dayTitle = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const WHY = {
  'no-plan': () => 'No approved work plan for this unit on this day', twice: () => 'Entered more than once for the same plan',
  unit: (h) => `Unit differs from the plan (${h.plan.unit})`, high: (h) => `Far above the plan (${num(h.plan.quantity, 2)} ${h.plan.unit})`,
};

export default function DailyOutput({ orgId }) {
  const today = todayEat();
  const [day, setDay] = useState(today);
  const [dept, setDept] = useState(null);
  const [find, setFind] = useState('');
  const [show, setShow] = useState('all');
  const [group, setGroup] = useState('probe');
  const [states, setStates] = useState({});
  const client = useQueryClient();
  const keyOf = useCallback((d) => ['daily-output', orgId, d], [orgId]);

  const savedHere = useRef(new Map());
  const readDay = useCallback(async (d, opts) => {
    const askedAt = Date.now();
    return withSaved(await getDailyOutput({ orgId, from: d, to: d, ...opts }), savedHere.current, askedAt);
  }, [orgId]);
  // Today's fuel comes from FactorySuite, which can take ten seconds or more: the units show first and can be filled in
  const first = useQuery({
    queryKey: [...keyOf(day), 'ready'], enabled: Boolean(orgId), staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const got = await readDay(day, { ready: true, signal });
      // a past day is whole already: no second read
      if (got.complete) client.setQueryData(keyOf(day), got);
      return got;
    },
  });
  const read = useQuery({
    queryKey: keyOf(day), queryFn: ({ signal }) => readDay(day, { signal }),
    enabled: Boolean(orgId) && first.isFetched, staleTime: 30_000,
    // someone else may be filling in the same day
    refetchInterval: REREAD_MS,
  });

  const saver = useMemo(() => createLineSaver({
    send: (id, body) => saveDailyOutput(orgId, id, body),
    onSaved: (id, line) => {
      const put = (had) => had && { ...had, lines: had.lines.map((l) => (l.lineId === id ? { ...l, ...line } : l)) };
      // a read still out may have left before this save: withSaved puts the save over it when it lands
      savedHere.current.set(id, { at: Date.now(), line });
      client.setQueryData(keyOf(line.day), put);
      client.setQueryData([...keyOf(line.day), 'ready'], put);
    },
    onChange: setStates,
  }), [orgId, client, keyOf]);
  useEffect(() => {
    saver.open();
    const leave = (e) => { if (saver.unsaved()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', leave);
    window.addEventListener('online', saver.retry);
    return () => { window.removeEventListener('beforeunload', leave); window.removeEventListener('online', saver.retry); saver.close(); };
  }, [saver]);

  const report = useRef(null);
  const preview = usePdfPreview(async () => {
    if (saver.unsaved()) throw new Error('Some figures are not saved yet. Generate the report once they are.');
    const { from, to, groups, department } = report.current;
    const data = await getDailyOutput({ orgId, from: from.slice(0, 10), to: to.slice(0, 10), spans: true });
    const r = plannedVsActual(data, { from, to, groups, department });
    if (!r) throw new Error(groups || department ? 'No output has been filled in for these units in this period.' : 'No output has been filled in for this period.');
    return makeFittedPdf(plannedVsActualHtml(r, letterheadLogos()), { filename: reportFileName(r) });
  });
  const data = read.data ?? first.data ?? null;
  const figures = read.data || !data ? null : read.isError ? 'failed' : 'reading';
  const generate = (asked) => { report.current = asked; preview.open(); };

  return (
    <>
      <DailyOutputView
        day={day} today={today} onDay={(d) => { setDay(d); setDept(null); }} data={data} figures={figures} error={read.error && !data ? read.error.message : null} onRetry={() => read.refetch()}
        states={states} onSave={saver.save} onSaveAgain={saver.retry}
        dept={dept} onDept={setDept} find={find} onFind={setFind} show={show} onShow={setShow} group={group} onGroup={setGroup}
        report={<ReportButton key={day} orgId={orgId} day={day} data={data} today={today} onGenerate={generate} />}
      />
      {preview.state && (
        <PdfPreview state={preview.state} title="Planned vs actual work" caption={report.current && periodWords(report.current)}
                    onRetry={preview.retry} onClose={preview.close} />
      )}
    </>
  );
}

/** The period: days on the calendar, the hours under it. A shift is in the report when it starts inside them. */
function ReportButton({ orgId, day, data, today, onGenerate }) {
  const [days, setDays] = useState([day, day]);
  const [times, setTimes] = useState(['00:00', '23:59']);
  const [groups, setGroups] = useState(PROBE_GROUPS.map((g) => g.key));
  const [department, setDepartment] = useState(null);
  const clocks = times.map(readClock);
  const from = `${days[0]}T${clocks[0]}`; const to = `${days[1]}T${clocks[1]}`;
  const bad = clocks.includes(null) ? 'Enter the time as HH:MM' : from >= to ? 'The end must be after the start' : !groups.length ? 'Choose at least one group of units' : null;
  const whole = groups.length === PROBE_GROUPS.length;
  return (
    <div className="dop-gen">
      <DateRangePicker from={days[0]} to={days[1]} today={today} maxDays={MAX_DAYS} align="right" label="Report period" text="Generate report" spans={[7, MAX_DAYS]}
                       onChange={(f, t) => setDays([f, t])}>
        {({ close }) => (
          <div className="dop-gen__foot">
            <p className="dop-gen__label">Shifts starting</p>
            <div className="dop-gen__times">
              {['From', 'To'].map((name, i) => (
                <label key={name}>{name} {i ? days[1].slice(8) : days[0].slice(8)}/{i ? days[1].slice(5, 7) : days[0].slice(5, 7)}
                  <input value={times[i]} inputMode="numeric" maxLength={5} aria-invalid={clocks[i] == null}
                         onChange={(e) => setTimes((t) => t.map((x, n) => (n === i ? e.target.value : x)))}
                         onBlur={() => clocks[i] && setTimes((t) => t.map((x, n) => (n === i ? clocks[i] : x)))} />
                </label>
              ))}
            </div>
            <ReportUnits orgId={orgId} data={days[0] === day && days[1] === day ? data : null} days={days} from={from} to={to}
                         groups={groups} onGroups={setGroups} department={department} onDepartment={setDepartment} />
            {bad && <p className="dop-bad" role="alert">{bad}</p>}
            <button type="button" className="dop-go" disabled={Boolean(bad)} onClick={() => { close(); onGenerate({ from, to, groups: whole ? null : groups, department }); }}>Generate</button>
          </div>
        )}
      </DateRangePicker>
    </div>
  );
}

/** Which units the report is of. The counts are of the units on the plans of the period picked. */
function ReportUnits({ orgId, data, days, from, to, groups, onGroups, department, onDepartment }) {
  const other = useQuery({
    queryKey: ['daily-output', orgId, ...days, 'choices'], enabled: !data && Boolean(orgId), staleTime: 300_000,
    queryFn: ({ signal }) => getDailyOutput({ orgId, from: days[0], to: days[1], ready: true, signal }),
  });
  const { depts, counts } = useMemo(() => reportChoices(data ?? other.data, { from, to }), [data, other.data, from, to]);
  const names = department && !depts.includes(department) ? [department, ...depts] : depts;
  return (
    <>
      <p className="dop-gen__label">Units to include</p>
      {PROBE_GROUPS.map((g) => (
        <label key={g.key} className={`dop-gen__pick${counts && !counts[g.key] ? ' none' : ''}`}>
          <input type="checkbox" checked={groups.includes(g.key)} onChange={(e) => onGroups((had) => (e.target.checked ? [...had, g.key] : had.filter((k) => k !== g.key)))} />
          {groupName(g)}<b>{counts ? counts[g.key] : ''}</b>
        </label>
      ))}
      <label className="dop-gen__dept">Department
        <select value={department ?? ''} onChange={(e) => onDepartment(e.target.value || null)}>
          <option value="">All departments</option>
          {names.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </label>
    </>
  );
}

/** What is shown for each state of the day. */
export function DailyOutputView({ day, today, onDay, data, figures = null, error = null, onRetry, states = {}, onSave, onSaveAgain, dept = null, onDept, find = '', onFind, show = 'all', onShow, group = 'probe', onGroup, report = null }) {
  const { units, held } = useMemo(() => dayUnits(data), [data]);
  const depts = useMemo(() => departments(units), [units]);
  const word = find.trim().toLowerCase().replace(/[\s-]+/g, '');
  const seen = units.filter((u) => (!dept || u.dept === dept) && (show === 'all' || (show === 'filled') === (u.actual != null))
    && (!word || [u.name, u.operator].some((s) => String(s ?? '').toLowerCase().replace(/[\s-]+/g, '').includes(word))));
  const narrowed = Boolean(dept || word) || show !== 'all';
  const sections = group === 'probe'
    ? probeGroups(seen).filter((g) => g.units.length || !narrowed).map((g) => ({ key: g.key, title: [g.probe, g.rate].filter(Boolean).join(' · '), units: g.units, count: g.units.length ? `${machinesIn(g.units)} ${machinesIn(g.units) === 1 ? 'unit' : 'units'}` : 'None on this day' }))
    : [...new Set(seen.map((u) => u.dept))].map((d) => ({ key: d, title: d, units: seen.filter((u) => u.dept === d) }));
  const body = useRef(null);
  // Enter goes down the outputs, as in a spreadsheet; leaving the box is what saves it
  const next = (input) => {
    const boxes = [...(body.current?.querySelectorAll('[data-output]') ?? [])];
    const to = boxes[boxes.indexOf(input) + 1];
    if (to) { to.focus(); to.select(); } else input.blur();
  };
  const all = Object.values(states);
  const saved = all.some((s) => s.state === 'refused') ? ['bad', 'ti-alert-triangle', 'Not saved'] : all.some((s) => s.state === 'waiting') ? ['bad', 'ti-wifi-off', 'Not saved, trying again']
    : all.length ? ['', 'ti-loader-2', 'Saving…'] : units.some((u) => u.savedAt) ? ['ok', 'ti-circle-check', 'Saved'] : null;
  return (
    <div className="dop">
      <header className="dop-top">
        <div><h1>Daily Output</h1><p>Units on the approved work plans</p></div>
        <div className="dop-day">
          <button type="button" aria-label="Previous day" onClick={() => onDay(addDays(day, -1))}><i className="ti ti-chevron-left" aria-hidden="true" /></button>
          <DateRangePicker from={day} to={day} today={today} maxDays={1} align="right" label="Day" text={dayTitle(day)} onChange={onDay} />
          <button type="button" aria-label="Next day" disabled={day >= today} onClick={() => onDay(addDays(day, 1))}><i className="ti ti-chevron-right" aria-hidden="true" /></button>
        </div>
        {report}
      </header>

      {error ? (
        <div className="dop-empty" role="alert"><p>The day could not be read: {error}</p><button type="button" className="dop-go" onClick={onRetry}>Try again</button></div>
      ) : !data ? (
        <div className="dop-empty" role="status"><p>Reading the work plans…</p></div>
      ) : !units.length ? (
        <div className="dop-empty"><p>No approved work plans for {dayTitle(day)}.</p></div>
      ) : (
        <>
          <div className="dop-depts" role="group" aria-label="Department">
            {[{ name: null, all: units.length, filled: units.filter((u) => u.actual != null).length }, ...depts].map((d) => (
              <button type="button" key={d.name ?? 'all'} className={d.name === dept ? 'on' : ''} aria-pressed={d.name === dept} onClick={() => onDept(d.name)}>
                {d.name ?? 'All departments'}<b>{d.filled} <small>of {d.all}</small></b><i><u style={{ width: `${(100 * d.filled) / d.all}%` }} /></i>
              </button>
            ))}
          </div>
          <div className="dop-bar">
            <label className="dop-find"><i className="ti ti-search" aria-hidden="true" /><input type="search" placeholder="Search unit or operator" aria-label="Search unit or operator" value={find} onChange={(e) => onFind(e.target.value)} /></label>
            <div className="dop-seg" role="group" aria-label="Show">
              {[['all', 'All'], ['blank', 'Not filled in'], ['filled', 'Filled in']].map(([k, t]) => <button type="button" key={k} className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => onShow(k)}>{t}</button>)}
            </div>
            <span className="dop-by">Group by</span>
            <div className="dop-seg" role="group" aria-label="Group by">
              {[['department', 'Department'], ['probe', 'Fuel probe']].map(([k, t]) => <button type="button" key={k} className={group === k ? 'on' : ''} aria-pressed={group === k} onClick={() => onGroup(k)}>{t}</button>)}
            </div>
            {figures && <span className="dop-figs" role="status">{figures === 'reading' ? 'Reading hours, distance and fuel…' : <>Hours, distance and fuel could not be read <button type="button" onClick={onRetry}>Try again</button></>}</span>}
            {saved && <span className={`dop-saved ${saved[0]}`} role="status"><i className={`ti ${saved[1]}`} aria-hidden="true" /> {saved[2]}{saved[0] === 'bad' && <button type="button" onClick={onSaveAgain}>Try now</button>}</span>}
          </div>
          <div className="dop-scroll">
            <table className="dop-table">
              <thead><tr><th className="l">Unit</th><th className="l">Operator</th><th className="l">Working time</th><th>Burn rate</th><th>Engine hours</th><th>Distance (km)</th><th>Fuel issued (L)</th><th>Fuel used (L)</th><th>Expected (L)</th><th>Difference (L)</th><th>Planned output</th><th>Actual output</th><th className="l">Result</th></tr></thead>
              <tbody ref={body}>
                {seen.length ? sections.flatMap((g) => [
                  <tr className="dop-g" key={`g:${g.key}`}><td className="l" colSpan={13}>{g.title}{g.count && <small>{g.count}</small>}</td></tr>,
                  ...g.units.map((u) => <UnitRow key={u.lineId} u={u} sub={group === 'probe' ? u.dept : u.activity} reading={figures === 'reading'} save={states[u.lineId]} onSave={onSave} onNext={next} />),
                ]) : <tr><td className="l dop-none" colSpan={13}>No unit matches.</td></tr>}
              </tbody>
            </table>
          </div>
          {held.length > 0 && (
            <section className="dop-held" aria-label="Excel entries not placed">
              <h2>Excel entries not placed ({held.length})</h2>
              <p>These are not counted. Type the correct figure against the unit above.</p>
              <ul>{held.map((h, i) => <li key={`${h.row}|${i}`}><b>{h.machine}</b><span>{num(h.actual, 2)} {h.unit ?? ''}</span><span>{WHY[h.why](h)}{h.row ? `, row ${h.row}` : ''}</span></li>)}</ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

const RESULT = { met: ['met', 'Met plan'], short: ['short', 'Below plan'], none: ['none', 'No output'], 'no-plan': ['plain', 'No planned output'] };

function UnitRow({ u, sub, reading, save, onSave, onNext }) {
  // what was typed and is not saved yet stands over what was read
  const pending = { ...(save?.sent ?? {}), ...(save?.body ?? {}) };
  const start = pending.start !== undefined ? pending.start ?? u.planStart : u.start;
  const end = pending.end !== undefined ? pending.end ?? u.planEnd : u.end;
  const measuring = pending.start !== undefined && save?.state === 'saving';
  const changed = start !== u.planStart || end !== u.planEnd;
  const fig = (x, d, sign) => (measuring || (reading && x == null) ? <span className="dop-mut">…</span> : x == null ? <span className="dop-mut">–</span> : <span className={u.changed ? 'dop-new' : ''}>{sign ? signed(x, d) : num(x, d)}</span>);
  const [cls, label] = RESULT[u.state] ?? [];
  const off = u.planned != null && u.actual != null ? Math.round(Math.abs(u.actual - u.planned) * 100) / 100 : 0;
  const who = u.source === 'excel' ? 'From the Excel log' : u.savedBy ? `Saved by ${u.savedBy}, ${new Date(u.savedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : undefined;
  return (
    <tr>
      <td className="l dop-unit"><b>{u.name}<CopyButton u={u} off={measuring || Boolean(save?.body || save?.sent) || (reading && u.hours == null)} /></b><span title={u.activity ?? undefined}>{sub ?? ''}</span></td>
      <td className="l dop-op"><b title={words(u.operator) || undefined}>{words(u.operator) || <span className="dop-mut">–</span>}</b>{u.supervisor && <span title={`Supervisor: ${words(u.supervisor)}`}>Supervisor: {words(u.supervisor)}</span>}</td>
      <td className="l">
        {u.planStart && <div className="dop-was">Planned {u.planStart}–{u.planEnd}{changed && <button type="button" onClick={() => onSave(u.lineId, { start: null, end: null })}>Reset</button>}</div>}
        <TimeBoxes key={`${start}|${end}`} start={start} end={end} changed={changed} name={u.name} onSave={(s, e) => onSave(u.lineId, { start: s, end: e })} />
      </td>
      <td>{burnRate(u) ?? <span className="dop-mut">{u.rate !== undefined ? 'Not set' : reading ? '…' : '–'}</span>}</td>
      <td>{fig(u.hours)}</td><td>{fig(u.km, 0)}</td><td>{fig(u.issuedL)}</td><td>{fig(u.usedL)}</td><td title={u.expectedWhy ?? undefined}>{fig(u.expectedL)}</td><td>{fig(u.fuelGap, 1, true)}</td>
      <td>{u.planned == null ? <span className="dop-mut">–</span> : `${num(u.planned, 2)} ${u.unit ?? ''}`}</td>
      <td title={who}><AmountBox value={pending.actual !== undefined ? pending.actual : u.actual} unit={u.unit} name={u.name} onSave={(actual) => onSave(u.lineId, { actual })} onNext={onNext} /></td>
      <td className="l">
        {save?.state === 'refused' ? <span className="dop-bad" role="alert">Not saved: {save.message}</span> : save?.state === 'waiting' ? <span className="dop-bad">Not saved yet</span>
          : u.actual == null ? <span className="dop-mut">Not filled in</span> : (
            <div className={`dop-res ${cls}`}><i /><span>{label}{off > 0 && <small>{num(off, 2)} {off === 1 && u.unit === 'trips' ? 'trip' : u.unit} {u.state === 'met' ? 'over' : 'short'}</small>}
              {u.high && <small className="dop-warn">Over 5 times the plan: left out of the reports until confirmed</small>}</span></div>
          )}
      </td>
    </tr>
  );
}

/** Copies the unit's details as the WhatsApp message; off while its figures are read or saved, so none go out half filled. */
function CopyButton({ u, off }) {
  const [done, setDone] = useState(null);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(null), 2000);
    return () => clearTimeout(t);
  }, [done]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(unitMessage(u)); setDone('ok'); } catch { setDone('bad'); }
  };
  const title = done === 'ok' ? 'Copied' : done === 'bad' ? 'Could not copy, try again' : 'Copy for WhatsApp';
  return (
    <button type="button" className={`dop-copy ${done ?? ''}`} disabled={off} title={title} aria-label={`${title}: ${u.name}`} onClick={copy}>
      <i className={`ti ${done === 'ok' ? 'ti-check' : done === 'bad' ? 'ti-alert-circle' : 'ti-copy'}`} aria-hidden="true" />{done === 'ok' && <em role="status">Copied</em>}
    </button>
  );
}

/** A figure, saved when the person leaves the box; 0 is no output, empty is not filled in. */
function AmountBox({ value, unit, name, onSave, onNext }) {
  const [text, setText] = useState(null);   // while typing
  const shown = value == null ? '' : String(value);
  const bad = text != null && readAmount(text) === undefined;
  const leave = () => {
    if (text == null || bad) return;
    const v = readAmount(text);
    setText(null);
    if (v !== (value ?? null)) onSave(v);
  };
  return (
    <span className={`dop-box${bad ? ' bad' : ''}`}>
      <input data-output inputMode="decimal" aria-label={`Actual output, ${name}`} aria-invalid={bad} title={bad ? 'Enter a number' : undefined} value={text ?? shown}
             onChange={(e) => setText(e.target.value)} onBlur={leave}
             onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onNext(e.currentTarget); } else if (e.key === 'Escape') setText(null); }} />
      <em>{unit ?? ''}</em>
    </span>
  );
}

/** The two times, saved together once both are times and the person has left them. The same time twice is 24 hours. */
function TimeBoxes({ start, end, changed, name, onSave }) {
  const [text, setText] = useState([start ?? '', end ?? '']);
  const t = text.map(readClock);
  const root = useRef(null);
  const leave = (e) => {
    setText((x) => x.map((v) => readClock(v) ?? v));
    // from one of the two boxes to the other: not finished yet
    if (root.current?.contains(e.relatedTarget)) return;
    if (t.includes(null) || (t[0] === start && t[1] === end)) return;
    onSave(t[0], t[1]);
  };
  return (
    <div className={`dop-time${changed ? ' ch' : ''}`} ref={root} onBlur={leave}>
      {[0, 1].map((i) => [
        i === 1 && <span key="to">to</span>,
        <input key={i} inputMode="numeric" maxLength={5} aria-label={`${i ? 'End' : 'Start'}, ${name}`} aria-invalid={text[i] !== '' && t[i] == null}
               title={text[i] !== '' && t[i] == null ? 'Enter the time as HH:MM' : undefined} value={text[i]}
               onChange={(e) => setText((x) => x.map((v, n) => (n === i ? e.target.value : v)))}
               onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') setText([start ?? '', end ?? '']); }} />,
      ])}
    </div>
  );
}
