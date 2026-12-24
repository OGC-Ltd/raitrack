/*
 * Fuel Metrics › Fuel Stock (operator, 24 Dec 2026): FactorySuite's fuel stock
 * for the organisation's factory, through fleet-server planner/fuel-stock.
 *
 * Version 2 (operator: "operational insights … when one looks at it it tells
 * all information clearly and straightforward"; design-briefs/
 * fuel-stock-preview-v2.html), top to bottom: what needs action, the stock
 * now, whether each tank's stock adds up, the deliveries, then the period's
 * transfers, differences and dips. Every figure is FactorySuite's value or a
 * plain count or sum of its rows (lib/fuelStock); the one rule of ours is a
 * tank not dipped for over 24 hours (operator: keep 24 hours).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../services/api';
import { fleetDay } from '../../lib/fleetReports';
import {
  FUEL_STOCK_MAX_DAYS, STALE_HOURS, balanceRows, daysOf, daysSince, dipPoints, dlong, dshort, filterRows, fmt, isEmpty,
  kfmt, lists, needsAction, niceMax, notDipped, nowLocal, sortRows, stockRows, sum, tanksIn, when, word,
} from '../../lib/fuelStock';
import EmptyNote from '../shared/EmptyNote';
import DateRangePicker from '../layout/DateRangePicker';
import './FuelStockView.css';

const DAY_MS = 86_400_000;

export async function loadFuelStock({ orgId, from, to }) {
  const q = new URLSearchParams({ from, to });
  const res = await apiFetch(`/api/v1/organisations/${orgId}/planner/fuel-stock?${q}`);
  return res.data ?? { factory: null, from, to };
}

const Na = () => <span className="fst-na">—</span>;
const num = (v, dp) => (v == null ? <Na /> : fmt(v, dp));
const signed = (v) => (v == null ? <Na /> : `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmt(Math.abs(v))}`);
const at = (s) => when(s) ?? <Na />;
const text = (s) => (s == null || s === '' ? <Na /> : s);
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

// ── 1. Needs action ─────────────────────────────────────────────────────────
function ActionCell({ n, tone, label, lines, onGo }) {
  const top = lines.slice(0, 2);
  return (
    <button type="button" className="fst-act__cell" onClick={n ? onGo : undefined} disabled={!n}>
      <span className={`fst-act__n${n ? ` fst-${tone}` : ' fst-act__n--none'}`}>{fmt(n)}</span>
      <span className="fst-act__l">{label}</span>
      <span className="fst-act__d">
        {n ? <>{top.map((x, i) => <span key={i}>{x}</span>)}{lines.length > 2 && <span>and {lines.length - 2} more</span>}</> : <span>None</span>}
      </span>
      {n > 0 && <span className="fst-act__go">Click to see <i className="ti ti-arrow-down" aria-hidden="true" /></span>}
    </button>
  );
}

function NeedsAction({ d, asOf, go }) {
  const a = needsAction(d, asOf);
  return (
    <section className="fst-card">
      <div className="fst-head"><h3 className="fst-title">Needs action</h3><span className="fst-hint">as of {when(asOf)}</span></div>
      <div className="fst-act">
        <ActionCell n={a.balanceOff.length} tone="crit" label="Stock does not add up" onGo={() => go('balance', 'balance')}
                    lines={a.balanceOff.map((r) => <>{r.tank}: <span className="fst-crit">{signed(r.variance)} L</span></>)} />
        <ActionCell n={a.openDifferences.length} tone="crit" label="Open differences" onGo={() => go('activity', 'differences', { tab: 'differences', status: 'OPEN' })}
                    lines={a.openDifferences.map((x) => <>{x.tank} · {word('diff', x.kind)} <span className="fst-crit">{signed(x.variance)} L</span></>)} />
        <ActionCell n={a.flaggedDeliveries.length} tone="crit" label={<>Flagged deliveries <span className="fst-mut">of {d.deliveries.length}</span></>} onGo={() => go('deliveries', 'deliveries')}
                    lines={a.flaggedDeliveries.map((x) => `${dshort(x.dropDate)} · ${fmt(x.litresReceived)} of ${fmt(x.litresOnNote)} L`)} />
        <ActionCell n={a.toVerify.length} tone="warn" label="Transfers to verify" onGo={() => go('activity', 'toVerify', { tab: 'transfers', status: 'PENDING' })}
                    lines={a.toVerify.map((x) => `${x.fromTank} → ${x.toTank} · ${fmt(x.litres)} L`)} />
        <ActionCell n={a.low.length} tone="warn" label={<>Low tanks <span className="fst-mut">of {d.tanks.length}</span></>} onGo={() => go('stock', 'low')}
                    lines={a.low.map((t) => `${t.tank} · ${fmt(Number(t.percent) || 0, 1)}%`)} />
        <ActionCell n={a.notDipped.length} tone="warn" label={`Not dipped in ${STALE_HOURS} h`} onGo={() => go('stock', 'notDipped')}
                    lines={a.notDipped.map((t) => `${t.tank} · ${t.lastDipAt ? `since ${dshort(t.lastDipAt)}` : 'never'}`)} />
      </div>
    </section>
  );
}

// ── 2. Stock now ────────────────────────────────────────────────────────────
/** The rows behind a Needs action count (operator, 24 Dec 2026: highlight the rows responsible). */
const MARKS = {
  balance: (r) => Boolean(r.flagged),
  differences: (r) => r.status === 'OPEN',
  deliveries: (r) => Boolean(r.flagged),
  toVerify: (r) => r.status === 'PENDING',
  low: (t) => Boolean(t.low),
};
const marker = (mark, asOf) => (row) => {
  if (!mark) return false;
  if (mark.kind === 'notDipped') return notDipped(row, asOf);
  return MARKS[mark.kind]?.(row) ?? false;
};
/** A marked row's key carries the click count, so clicking the same count again flashes it again. */
const rowKey = (mark, on, key) => (on ? `${key}-flash-${mark.n}` : key);
const rowClass = (on) => (on ? 'fst-row--flash' : undefined);

function StockNow({ d, asOf, mark }) {
  const marked = marker(mark?.section === 'stock' ? mark : null, asOf);
  const tanks = d.tanks.filter((t) => t.kind === 'TANK'), bowsers = d.tanks.filter((t) => t.kind === 'BOWSER');
  return (
    <section className="fst-card" id="fst-stock">
      <div className="fst-head"><h3 className="fst-title">Stock now</h3><span className="fst-hint">{plural(d.tanks.length, 'tank and bowser', 'tanks and bowsers')}</span></div>
      <div className="fst-totals">
        <div><div className="fst-totals__v">{fmt(sum(d.tanks, (t) => t.litres))}<small>L</small></div><div className="fst-totals__k">in stock, of {fmt(sum(d.tanks, (t) => t.capacityLitres))} L capacity</div></div>
        <div><div className="fst-totals__v">{fmt(sum(tanks, (t) => t.litres))}<small>L</small></div><div className="fst-totals__k">in {plural(tanks.length, 'tank')}</div></div>
        <div><div className="fst-totals__v">{fmt(sum(bowsers, (t) => t.litres))}<small>L</small></div><div className="fst-totals__k">in {plural(bowsers.length, 'bowser')}</div></div>
      </div>
      <div className="fst-scroll">
        <table className="fst-table fst-stack">
          <thead><tr>
            <th scope="col">Tank</th><th scope="col">Type</th><th scope="col" className="fst-r">In stock L</th><th scope="col" className="fst-r">Capacity L</th>
            <th scope="col" className="fst-r">Full</th><th scope="col">Last dip</th><th scope="col" className="fst-r">Open difference L</th><th scope="col">Fuelling now</th>
          </tr></thead>
          <tbody>
            {stockRows(d.tanks, asOf).map((t) => {
              const late = notDipped(t, asOf), pct = Number(t.percent) || 0;
              return (
                <tr key={rowKey(mark, marked(t), t.tankId ?? t.tank)} className={rowClass(marked(t))}>
                  <td className="fst-b fst-stack-head">{t.tank}</td>
                  <td data-label="Type">{word('kind', t.kind)}</td>
                  <td className="fst-r" data-label="In stock L">{num(t.litres)}</td>
                  <td className="fst-r" data-label="Capacity L">{num(t.capacityLitres)}</td>
                  <td className="fst-r" data-label="Full">
                    <span className="fst-lvl">
                      <span className="fst-lvl__track"><span className={`fst-lvl__fill${t.low ? ' fst-lvl__fill--low' : ''}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></span>
                      <span className={t.low ? 'fst-crit' : undefined}>{fmt(pct, 1)}%</span>
                    </span>
                  </td>
                  <td className={late ? 'fst-warn' : undefined} data-label="Last dip">{at(t.lastDipAt)}{late && t.lastDipAt ? ` · ${plural(daysSince(t.lastDipAt, asOf), 'day')} ago` : ''}</td>
                  <td className="fst-r" data-label="Open difference L">{t.openReconciliation ? <span className="fst-crit">{signed(t.openReconciliation.variance)}</span> : <Na />}</td>
                  <td data-label="Fuelling now">{t.fuelingNow ? 'Yes' : <Na />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ── 3. Does the stock add up? ───────────────────────────────────────────────
const BALANCE = [
  ['Opening dip L', 'openingDip', false], ['Deliveries L', 'dropsReceived', true], ['Transfers in L', 'transfersIn', true],
  ['Transfers out L', 'transfersOut', true], ['Drained in L', 'drainedIn', true], ['Marked dirty L', 'markedDirty', true],
  ['Issued L', 'fuelIssued', true], ['Calculated closing L', 'calculatedClosing', false], ['Closing dip L', 'closingDip', true],
];
function Balance({ d, mark }) {
  const marked = marker(mark?.section === 'balance' ? mark : null);
  const tolerance = Object.fromEntries(d.tanks.map((t) => [t.tank, t.tolerance]));
  const rows = balanceRows(d.days);
  return (
    <section className="fst-card" id="fst-balance">
      <div className="fst-head"><h3 className="fst-title">Does the stock add up?</h3><span className="fst-hint">{dlong(d.from)} – {dlong(d.to)}</span></div>
      <div className="fst-scroll">
        <table className="fst-table fst-stack">
          <thead><tr>
            <th scope="col">Tank</th>
            {BALANCE.map(([h]) => <th key={h} scope="col" className="fst-r">{h}</th>)}
            <th scope="col" className="fst-r">Variance L</th><th scope="col" className="fst-r">Tolerance L</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(mark, marked(r), r.tankId ?? r.tank)} className={rowClass(marked(r))}>
                <td className="fst-b fst-stack-head">{r.tank}</td>
                {BALANCE.map(([h, k]) => <td key={h} className="fst-r" data-label={h}>{num(r[k])}</td>)}
                <td className={`fst-r${r.flagged ? ' fst-crit' : ''}`} data-label="Variance L">{signed(r.variance)}</td>
                <td className="fst-r" data-label="Tolerance L">{num(tolerance[r.tank])}</td>
              </tr>
            ))}
            {rows.length > 1 && (
              <tr className="fst-sumrow">
                <td className="fst-stack-head">All tanks</td>
                {BALANCE.map(([h, k, add]) => <td key={h} className="fst-r" data-label={h}>{add && rows.some((r) => r[k] != null) ? fmt(sum(rows, (r) => r[k])) : ''}</td>)}
                <td /><td />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="fst-note">FactorySuite works out a closing figure only for a tank with an opening dip in the period.</div>
    </section>
  );
}

// ── 4. Deliveries ───────────────────────────────────────────────────────────
function Deliveries({ d, mark }) {
  const marked = marker(mark?.section === 'deliveries' ? mark : null);
  const rows = [...d.deliveries].sort((a, b) => String(b.dropDate).localeCompare(String(a.dropDate)));
  return (
    <section className="fst-card" id="fst-deliveries">
      <div className="fst-head">
        <h3 className="fst-title">Deliveries</h3>
        <span className="fst-hint">{fmt(sum(rows, (r) => r.litresReceived))} L received of {fmt(sum(rows, (r) => r.litresOnNote))} L on the notes · {plural(rows.length, 'delivery', 'deliveries')}</span>
      </div>
      {rows.length ? (
        <div className="fst-scroll">
          <table className="fst-table fst-stack">
            <thead><tr>
              <th scope="col">Date</th><th scope="col">Tank</th><th scope="col">Supplier</th><th scope="col">Delivery note</th>
              <th scope="col" className="fst-r">On note L</th><th scope="col" className="fst-r">Tanker gave L</th><th scope="col" className="fst-r">Received L</th><th scope="col">Flag</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={rowKey(mark, marked(r), r.id ?? i)} className={rowClass(marked(r))}>
                  <td data-label="Date">{at(r.dropDate)}</td><td className="fst-b fst-stack-head">{r.tank}</td>
                  <td data-label="Supplier">{text(r.supplier)}</td><td data-label="Delivery note">{text(r.deliveryNoteNumber)}</td>
                  <td className="fst-r" data-label="On note L">{num(r.litresOnNote)}</td><td className="fst-r" data-label="Tanker gave L">{num(r.tankerGiven)}</td>
                  <td className={`fst-r${r.flagged ? ' fst-crit' : ''}`} data-label="Received L">{num(r.litresReceived)}</td>
                  <td className="fst-wrap" data-label="Flag">{r.flagged ? <span className="fst-crit">{r.flagNotes || 'Flagged'}</span> : <Na />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="fst-empty">No deliveries in the period</div>}
    </section>
  );
}

// ── 5. Activity in the period ───────────────────────────────────────────────
const CH = { W: 980, H: 220, L: 44, R: 8, T: 10, B: 24 };
function DipLine({ from, to, tank, dips }) {
  const { W, H, L, R, T, B } = CH, w = W - L - R, h = H - T - B;
  const t0 = Date.parse(`${from}T00:00:00Z`), t1 = Date.parse(`${to}T23:59:59Z`);
  const pts = dipPoints(dips, tank.tank);
  const max = niceMax(tank.capacityLitres || Math.max(...pts.map((p) => p.litres), 1));
  const X = (t) => L + ((t - t0) / (t1 - t0)) * w, Y = (v) => T + h - (v / max) * h;
  const days = daysOf(from, to), step = Math.ceil(days.length / 10);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <svg className="fst-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${tank.tank} dip readings`}>
      <g className="fst-grid">{ticks.map((t) => <line key={t} x1={L} x2={W - R} y1={Y(t)} y2={Y(t)} />)}</g>
      <g className="fst-axis">
        {ticks.map((t) => <text key={t} x={L - 6} y={Y(t) + 3} textAnchor="end">{kfmt(t)}</text>)}
        {days.map((x, i) => (i % step === 0 ? <text key={x} x={X(Date.parse(`${x}T12:00:00Z`))} y={H - 6} textAnchor="middle">{dshort(x)}</text> : null))}
        <text x={4} y={T + 4}>L</text>
      </g>
      <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.litres).toFixed(1)}`).join('')} fill="none" stroke="var(--fst-c2)" strokeWidth="1.8" strokeLinejoin="round" />
      {pts.map((p) => (
        <circle key={`${p.t}-${p.litres}`} cx={X(p.t).toFixed(1)} cy={Y(p.litres).toFixed(1)} r="2.2" fill="var(--fst-c2)">
          <title>{`${when(p.at)}: ${fmt(p.litres)} L`}</title>
        </circle>
      ))}
    </svg>
  );
}

const TANK_CELL = (r) => <span className="fst-b">{r.tank}</span>;
const TABS = {
  transfers: { label: 'Transfers', rows: (d) => d.transfers, status: ['PENDING', 'VERIFIED', 'REJECTED'], cols: [
    { h: 'Recorded', v: (r) => r.transferredAt, f: (r) => at(r.transferredAt) },
    { h: 'From', v: (r) => r.fromTank, f: (r) => <span className="fst-b">{r.fromTank}</span> },
    { h: 'To', v: (r) => r.toTank, f: (r) => text(r.toTank) },
    { h: 'Litres L', r: 1, v: (r) => r.litres, f: (r) => num(r.litres) },
    { h: 'Status', v: (r) => r.status, f: (r) => <span className={r.status === 'PENDING' ? 'fst-warn' : r.status === 'REJECTED' ? 'fst-crit' : undefined}>{word('status', r.status)}</span> },
    { h: 'Recorded by', v: (r) => r.recordedBy, f: (r) => text(r.recordedBy) },
    { h: 'Verified by', v: (r) => r.verifiedBy, f: (r) => text(r.verifiedBy) },
    { h: 'Verified', v: (r) => r.verifiedAt, f: (r) => at(r.verifiedAt) },
  ] },
  differences: { label: 'Differences', rows: (d) => d.differences, status: ['OPEN', 'CLOSED'], cols: [
    { h: 'Dip', v: (r) => r.dipAt, f: (r) => at(r.dipAt) },
    { h: 'Tank', v: (r) => r.tank, f: TANK_CELL },
    { h: 'Check', v: (r) => r.kind, f: (r) => word('diff', r.kind) },
    { h: 'Dip L', r: 1, v: (r) => r.dipLitres, f: (r) => num(r.dipLitres) },
    { h: 'Expected L', r: 1, v: (r) => r.expectedLitres, f: (r) => num(r.expectedLitres) },
    { h: 'Variance L', r: 1, v: (r) => r.variance, f: (r) => <span className={r.status === 'OPEN' ? 'fst-crit' : undefined}>{signed(r.variance)}</span> },
    { h: 'Tolerance L', r: 1, v: (r) => r.toleranceLitres, f: (r) => num(r.toleranceLitres) },
    { h: 'Status', v: (r) => r.status, f: (r) => <span className={r.status === 'OPEN' ? 'fst-crit' : undefined}>{word('status', r.status)}</span> },
    { h: 'Reason', wrap: 1, v: (r) => r.reason, f: (r) => text(r.reason) },
    { h: 'Closed by', v: (r) => r.closedBy, f: (r) => text(r.closedBy) },
  ] },
  dips: { label: 'Dips', rows: (d) => d.dips, cols: [
    { h: 'Read', v: (r) => r.readAt, f: (r) => at(r.readAt) },
    { h: 'Tank', v: (r) => r.tank, f: TANK_CELL },
    { h: 'Litres L', r: 1, v: (r) => r.litres, f: (r) => num(r.litres) },
    { h: 'Meter reading', r: 1, v: (r) => r.meterReading, f: (r) => num(r.meterReading) },
    { h: 'Taken by', v: (r) => r.takenBy, f: (r) => text(r.takenBy) },
  ] },
};

function Activity({ d, view, setView, mark }) {
  const marked = marker(mark?.section === 'activity' && mark.tab === view.tab ? mark : null);
  const [sort, setSort] = useState({});
  const { tab, tank, status } = view;
  const t = TABS[tab], all = t.rows(d);
  const tanks = tanksIn(all);
  const statuses = t.status ? t.status.filter((s) => all.some((r) => r.status === s)) : null;
  const s = sort[tab];
  let rows = filterRows(all, tank, status);
  // Unsorted: the first status (open, pending) first, then the newest
  rows = s ? sortRows(rows, t.cols[s.i].v, s.dir)
    : [...rows].sort((a, b) => (t.status ? Number(b.status === t.status[0]) - Number(a.status === t.status[0]) : 0) || String(t.cols[0].v(b) ?? '').localeCompare(String(t.cols[0].v(a) ?? '')));
  const toggle = (i) => setSort((m) => ({ ...m, [tab]: m[tab]?.i === i ? { i, dir: -m[tab].dir } : { i, dir: 1 } }));
  const count = (k) => (k === 'transfers' ? d.transfers.filter((x) => x.status === 'PENDING').length : k === 'differences' ? d.differences.filter((x) => x.status === 'OPEN').length : 0);
  const withDips = d.tanks.filter((x) => d.dips.some((p) => p.tank === x.tank));
  const chartTank = tab === 'dips' ? (d.tanks.find((x) => x.tank === tank) ?? withDips.find((x) => x.kind === 'TANK') ?? withDips[0]) : null;
  return (
    <section className="fst-card" id="fst-activity">
      <div className="fst-head"><h3 className="fst-title">Activity in the period</h3></div>
      <div className="fst-tbl-bar">
        <div className="fst-seg" role="tablist" aria-label="Activity">
          {Object.entries(TABS).map(([k, v]) => (
            <button key={k} type="button" role="tab" aria-selected={k === tab} className={k === tab ? 'fst-seg--on' : undefined}
                    onClick={() => setView({ tab: k, tank: '', status: '' })}>
              {v.label}{count(k) > 0 && <b>{count(k)}</b>}
            </button>
          ))}
        </div>
        <span className="fst-spacer" />
        <label className="fst-filter">Tank
          <select className="fst-select" value={tank} onChange={(e) => setView({ ...view, tank: e.target.value })}>
            <option value="">All</option>
            {tanks.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        {statuses && (
          <label className="fst-filter">Status
            <select className="fst-select" value={status} onChange={(e) => setView({ ...view, status: e.target.value })}>
              <option value="">All</option>
              {statuses.map((x) => <option key={x} value={x}>{word('status', x)}</option>)}
            </select>
          </label>
        )}
        <span className="fst-hint">{rows.length.toLocaleString('en-GB')} rows</span>
      </div>
      {chartTank && (
        <div className="fst-chartbox">
          <div className="fst-hint">{chartTank.tank}: dip readings, litres</div>
          <DipLine from={d.from} to={d.to} tank={chartTank} dips={d.dips} />
        </div>
      )}
      <div className="fst-scroll fst-scroll--tall">
        {rows.length ? (
          <table className="fst-table fst-stack">
            <thead>
              <tr>
                {t.cols.map((c, i) => (
                  <th key={c.h} scope="col" className={c.r ? 'fst-r' : undefined} aria-sort={s?.i === i ? (s.dir > 0 ? 'ascending' : 'descending') : undefined}>
                    <button type="button" className="fst-th" onClick={() => toggle(i)}>
                      {c.h}<span className={`fst-sc${s?.i === i ? (s.dir > 0 ? ' fst-sc--asc' : ' fst-sc--desc') : ''}`} />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={rowKey(mark, marked(r), r.id ?? n)} className={rowClass(marked(r))}>
                  {t.cols.map((c, i) => <td key={c.h} data-label={c.h} className={[c.r && 'fst-r', c.wrap && 'fst-wrap', i === 0 && 'fst-stack-head'].filter(Boolean).join(' ') || undefined}>{c.f(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="fst-empty">No rows</div>}
      </div>
    </section>
  );
}

/** The page under the date picker, for one read (`d`: the six lists with `from` and `to`). */
export function FuelStockBody({ d, asOf }) {
  const [view, setView] = useState({ tab: 'transfers', tank: '', status: '' });
  const [mark, setMark] = useState(null);
  const go = (section, kind, activity) => {
    if (activity) setView({ tab: activity.tab, tank: '', status: activity.status ?? '' });
    setMark((m) => ({ section, kind, tab: activity?.tab, n: (m?.n ?? 0) + 1 }));
    // After the activity tab has changed, so the section lands where it will be
    requestAnimationFrame(() => document.getElementById(`fst-${section}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  return (
    <>
      <NeedsAction d={d} asOf={asOf} go={go} />
      <StockNow d={d} asOf={asOf} mark={mark} />
      <Balance d={d} mark={mark} />
      <Deliveries d={d} mark={mark} />
      <Activity d={d} view={view} setView={(v) => { setMark(null); setView(v); }} mark={mark} />
    </>
  );
}

export default function FuelStockView({ orgId }) {
  const today = fleetDay(Date.now());
  const [range, setRange] = useState(() => ({ from: fleetDay(Date.now() - 29 * DAY_MS), to: today }));
  const [run, setRun] = useState({ status: 'idle' });
  const runId = useRef(0);

  const load = async () => {
    if (!orgId) return;
    const id = ++runId.current;
    setRun({ status: 'loading' });
    try {
      const data = await loadFuelStock({ orgId, from: range.from, to: range.to });
      if (id === runId.current) setRun({ status: 'done', data, asOf: nowLocal() });
    } catch (err) {
      if (id === runId.current) setRun({ status: 'error', message: err?.message ?? String(err) });
    }
  };
  useEffect(() => { load(); }, [orgId, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const data = run.status === 'done' ? run.data : null;
  const d = useMemo(() => (data?.factory ? { ...lists(data), from: data.from, to: data.to } : null), [data]);

  return (
    <div className="fst-root">
      <div className="fst-bar">
        <DateRangePicker from={range.from} to={range.to} today={today} maxDays={FUEL_STOCK_MAX_DAYS} spans={[]} label="Days"
                        onChange={(from, to) => setRange({ from, to: to ?? from })} />
        {d && <span className="fst-hint">From FactorySuite, read {when(run.asOf)}</span>}
      </div>
      {run.status === 'loading' && <EmptyNote icon="ti-loader-2" tone="busy" title="Reading the Fuel Stock">Reading the tanks, dips, deliveries and transfers from FactorySuite…</EmptyNote>}
      {run.status === 'error' && <EmptyNote icon="ti-alert-triangle" tone="error" title="The Fuel Stock Could Not Be Read" action={{ label: 'Try again', onClick: load }}>{run.message}</EmptyNote>}
      {data && !data.factory && <EmptyNote icon="ti-gas-station" title="No Fuel Stock">FactorySuite keeps no fuel stock for this organisation.</EmptyNote>}
      {d && isEmpty(d) && <EmptyNote icon="ti-gas-station" title="No Fuel Stock">No fuel stock recorded between {dlong(d.from)} and {dlong(d.to)}.</EmptyNote>}
      {d && !isEmpty(d) && <FuelStockBody d={d} asOf={run.asOf} />}
    </div>
  );
}
