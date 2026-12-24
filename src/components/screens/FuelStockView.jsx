/*
 * Fuel Metrics › Fuel Stock (operator, 24 Dec 2026): FactorySuite's fuel stock
 * for the organisation's factory, through fleet-server planner/fuel-stock. The
 * preview's layout (Rai/design-briefs/fuel-stock-preview.html), as a first
 * version: four cards, the tanks now, dips and deliveries charts, and the
 * period's rows in a table. Every figure is FactorySuite's or a sum or count
 * of its rows (lib/fuelStock).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../services/api';
import { fleetDay } from '../../lib/fleetReports';
import {
  FUEL_STOCK_MAX_DAYS, byDay, cards, closedReasons, daysOf, dipPoints, dlong, dshort, filterRows, fmt, isEmpty,
  kfmt, lists, niceMax, sortRows, sum, tanksIn, when, word,
} from '../../lib/fuelStock';
import EmptyNote from '../shared/EmptyNote';
import DateRangePicker from '../layout/DateRangePicker';
import './FuelStockView.css';

const PAL = ['var(--fst-c1)', 'var(--fst-c2)', 'var(--fst-c3)', 'var(--fst-c4)', 'var(--fst-c5)', 'var(--fst-c6)', 'var(--fst-c7)', 'var(--fst-c8)'];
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

// ── charts ──────────────────────────────────────────────────────────────────
function Spark({ values, color }) {
  const W = 300, H = 110, n = values.length || 1, max = Math.max(...values, 1), gap = 2, bw = (W - gap * (n - 1)) / n;
  return (
    <svg className="fst-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {values.map((v, i) => (v ? <rect key={i} x={i * (bw + gap)} y={H - (v / max) * H} width={bw} height={(v / max) * H} fill={color} /> : null))}
    </svg>
  );
}

const CH = { W: 680, H: 260, L: 44, R: 8, T: 10, B: 24 };
function Axes({ max, days, x, unit }) {
  const { W, H, L, R, T, B } = CH, h = H - T - B, step = Math.ceil(days.length / 8);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const y = (v) => T + h - (v / max) * h;
  return (
    <>
      <g className="fst-grid">{ticks.map((t) => <line key={t} x1={L} x2={W - R} y1={y(t)} y2={y(t)} />)}</g>
      <g className="fst-axis">
        {ticks.map((t) => <text key={t} x={L - 6} y={y(t) + 3} textAnchor="end">{kfmt(t)}</text>)}
        {days.map((d, i) => (i % step === 0 ? <text key={d} x={x(d, i)} y={H - 6} textAnchor="middle">{dshort(d)}</text> : null))}
        <text x={4} y={T + 4}>{unit}</text>
      </g>
    </>
  );
}

function Bars({ days, values, color, unit }) {
  const { W, H, L, R, T, B } = CH, w = W - L - R, h = H - T - B;
  const max = niceMax(Math.max(...values, 1)), bw = w / (days.length || 1);
  return (
    <svg className="fst-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${unit} a day`}>
      <Axes max={max} days={days} unit={unit} x={(d, i) => L + i * bw + bw / 2} />
      {values.map((v, i) => (v ? (
        <rect key={days[i]} x={L + i * bw + bw * 0.15} y={T + h - (v / max) * h} width={bw * 0.7} height={(v / max) * h} fill={color} rx="1.5">
          <title>{`${dshort(days[i])}: ${fmt(v)} ${unit}`}</title>
        </rect>
      ) : null))}
    </svg>
  );
}

function DipLine({ from, to, tank, dips }) {
  const { W, H, L, R, T, B } = CH, w = W - L - R, h = H - T - B;
  const t0 = Date.parse(`${from}T00:00:00Z`), t1 = Date.parse(`${to}T23:59:59Z`);
  const pts = dipPoints(dips, tank.tank);
  const max = niceMax(tank.capacityLitres || Math.max(...pts.map((p) => p.litres), 1));
  const X = (t) => L + ((t - t0) / (t1 - t0)) * w, Y = (v) => T + h - (v / max) * h;
  const days = daysOf(from, to);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.litres).toFixed(1)}`).join('');
  return (
    <svg className="fst-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${tank.tank} dip readings`}>
      <Axes max={max} days={days} unit="L" x={(d) => X(Date.parse(`${d}T12:00:00Z`))} />
      {tank.capacityLitres ? (
        <>
          <line x1={L} x2={W - R} y1={Y(tank.capacityLitres)} y2={Y(tank.capacityLitres)} className="fst-cap" />
          <text x={W - R} y={Y(tank.capacityLitres) - 4} textAnchor="end" className="fst-cap__l">capacity {fmt(tank.capacityLitres)}</text>
        </>
      ) : null}
      <path d={path} fill="none" stroke="var(--fst-c2)" strokeWidth="1.8" strokeLinejoin="round" />
      {pts.map((p) => (
        <circle key={`${p.t}-${p.litres}`} cx={X(p.t).toFixed(1)} cy={Y(p.litres).toFixed(1)} r="2" fill="var(--fst-c2)">
          <title>{`${when(p.at)}: ${fmt(p.litres)} L`}</title>
        </circle>
      ))}
    </svg>
  );
}

function Donut({ parts, centre, caption }) {
  const total = sum(parts, (p) => p.count) || 1, R = 60, r = 42, C = 75;
  let a = -Math.PI / 2;
  const pt = (rad, ang) => `${(C + rad * Math.cos(ang)).toFixed(2)},${(C + rad * Math.sin(ang)).toFixed(2)}`;
  const arcs = parts.map((p) => {
    const a2 = a + (p.count / total) * Math.PI * 2, large = a2 - a > Math.PI ? 1 : 0;
    const d = parts.length === 1
      ? `M${C},${C - R}A${R},${R} 0 1 1 ${C - 0.01},${C - R}L${C - 0.01},${C - r}A${r},${r} 0 1 0 ${C},${C - r}Z`
      : `M${pt(R, a)}A${R},${R} 0 ${large} 1 ${pt(R, a2)}L${pt(r, a2)}A${r},${r} 0 ${large} 0 ${pt(r, a)}Z`;
    a = a2;
    return <path key={p.label} d={d} fill={p.color}><title>{`${p.label}: ${p.count}`}</title></path>;
  });
  return (
    <div className="fst-donut">
      <svg viewBox="0 0 150 150" role="img" aria-label={`${centre} ${caption.toLowerCase()}`}>
        {arcs}
        <text x="75" y="76" textAnchor="middle" className="fst-donut__n">{centre}</text>
        <text x="75" y="92" textAnchor="middle" className="fst-donut__c">{caption}</text>
      </svg>
      <div className="fst-legend">
        {parts.map((p) => <span key={p.label}><i style={{ background: p.color }} />{p.label}<b>{p.count}</b></span>)}
      </div>
    </div>
  );
}

// ── sections ────────────────────────────────────────────────────────────────
function Cards({ d }) {
  const c = cards(d);
  return (
    <div className="fst-row fst-row--4">
      <div className="fst-card">
        <div className="fst-card__head"><span className="fst-card__title">Stock on hand</span><span className="fst-card__hint">{d.tanks.length} tanks and bowsers</span></div>
        <div className="fst-sum"><div className="fst-sum__big">{fmt(c.onHand)}<small>L</small></div><div className="fst-sum__cap">of {fmt(c.capacity)} L capacity</div></div>
        <div className="fst-tiles">
          <div className="fst-tile"><div className="fst-label">Tanks</div><div className="fst-tile__v">{fmt(c.inTanks)}<small>L</small></div></div>
          <div className="fst-tile"><div className="fst-label">Bowsers</div><div className="fst-tile__v">{fmt(c.inBowsers)}<small>L</small></div></div>
        </div>
        <div className="fst-foot">Last dip {at(c.lastDip)}.</div>
      </div>
      <div className="fst-card">
        <div className="fst-label">Deliveries received</div>
        <div className="fst-value">{fmt(c.received)}<small>L</small></div>
        <div className="fst-sub">{c.deliveries} deliveries · {c.flagged} flagged</div>
        <Spark values={c.receivedByDay} color="var(--fst-c1)" />
      </div>
      <div className="fst-card">
        <div className="fst-label">Transfers between tanks</div>
        <div className="fst-value">{fmt(c.moved)}<small>L</small></div>
        <div className="fst-sub">{c.transfers} transfers · {c.pending} to verify</div>
        <Spark values={c.movedByDay} color="var(--fst-c3)" />
      </div>
      <div className="fst-card">
        <div className="fst-label">Stock differences</div>
        <div className="fst-value">{c.differences}</div>
        <div className="fst-sub">{c.open} open · {c.closed} closed</div>
        <Spark values={c.differencesByDay} color="var(--fst-c4)" />
      </div>
    </div>
  );
}

function Attention({ title, rows, line, tone }) {
  return (
    <div className="fst-att">
      <div className="fst-att__h">{title}<b className={rows.length ? `fst-${tone}` : undefined}>{rows.length}</b></div>
      {rows.slice(0, 4).map((r, i) => <div className="fst-att__row" key={i}>{line(r)}</div>)}
      {rows.length > 4 && <div className="fst-att__more">and {rows.length - 4} more below</div>}
    </div>
  );
}

function TanksNow({ d }) {
  const lowN = d.tanks.filter((t) => t.low).length;
  const parts = closedReasons(d.differences).map((p, i) => ({ ...p, color: PAL[i % PAL.length] }));
  const closed = sum(parts, (p) => p.count);
  const group = (kind, label) => {
    const rows = d.tanks.filter((t) => t.kind === kind);
    if (!rows.length) return null;
    return (
      <>
        <div className="fst-lvl-group">{label}</div>
        {rows.map((t) => (
          <div className="fst-lvl" key={t.tank}>
            <div className="fst-lvl__name" title={t.tank}>{t.tank}</div>
            <div className="fst-lvl__track"><div className={`fst-lvl__fill${t.low ? ' fst-lvl__fill--low' : ''}`} style={{ width: `${Math.min(100, Math.max(0, Number(t.percent) || 0))}%` }} /></div>
            <div className="fst-lvl__l">{fmt(t.litres)} / {fmt(t.capacityLitres)} L</div>
            <div className={`fst-lvl__p${t.low ? ' fst-crit' : ''}`}>{fmt(Number(t.percent) || 0, 1)}%</div>
          </div>
        ))}
      </>
    );
  };
  return (
    <div className="fst-section">
      <div className="fst-section__head"><span className="fst-card__title">Tanks now</span><span className="fst-card__hint">{dlong(d.to)}</span></div>
      <div className="fst-panels">
        <div className="fst-panel">
          <div className="fst-panel__head"><span className="fst-panel__title">Tank levels</span><span className="fst-card__hint">{lowN} low</span></div>
          {group('TANK', 'Tanks')}{group('BOWSER', 'Bowsers')}
        </div>
        <div className="fst-panel">
          <div className="fst-panel__head"><span className="fst-panel__title">Closed differences by reason</span></div>
          {closed ? <Donut parts={parts} centre={closed} caption="CLOSED" /> : <div className="fst-empty">None</div>}
        </div>
        <div className="fst-panel">
          <div className="fst-panel__head"><span className="fst-panel__title">Needs attention</span></div>
          <Attention title="Open differences" tone="crit" rows={d.differences.filter((x) => x.status === 'OPEN')}
                     line={(x) => <><span>{x.tank} · {word('diff', x.kind)}</span><span className="fst-crit">{signed(x.variance)} L</span></>} />
          <Attention title="Transfers to verify" tone="warn" rows={d.transfers.filter((x) => x.status === 'PENDING')}
                     line={(x) => <><span>{x.fromTank} → {x.toTank}</span><span>{fmt(x.litres)} L</span></>} />
          <Attention title="Flagged deliveries" tone="crit" rows={d.deliveries.filter((x) => x.flagged)}
                     line={(x) => <><span>{dshort(x.dropDate)} · {x.tank}</span><span className="fst-crit">{fmt(x.litresReceived)} of {fmt(x.litresOnNote)} L</span></>} />
        </div>
      </div>
    </div>
  );
}

function Charts({ d }) {
  const days = daysOf(d.from, d.to);
  const withDips = d.tanks.filter((t) => d.dips.some((x) => x.tank === t.tank));
  const [pick, setPick] = useState(null);
  const tankName = withDips.some((t) => t.tank === pick) ? pick : (withDips.find((t) => t.kind === 'TANK') ?? withDips[0])?.tank;
  const tank = d.tanks.find((t) => t.tank === tankName);
  const received = byDay(days, d.deliveries, (r) => r.dropDate, (r) => r.litresReceived);
  return (
    <div className="fst-row fst-row--2">
      <div className="fst-card">
        <div className="fst-card__head">
          <span className="fst-card__title">Dip readings</span>
          {withDips.length > 0 && (
            <select className="fst-select" value={tankName} aria-label="Tank" onChange={(e) => setPick(e.target.value)}>
              {withDips.map((t) => <option key={t.tank} value={t.tank}>{t.tank}</option>)}
            </select>
          )}
        </div>
        {tank ? <DipLine from={d.from} to={d.to} tank={tank} dips={d.dips} /> : <div className="fst-empty">No dips</div>}
      </div>
      <div className="fst-card">
        <div className="fst-card__head"><span className="fst-card__title">Deliveries per day</span><span className="fst-card__hint">{fmt(sum(d.deliveries, (r) => r.litresReceived))} L · {d.deliveries.length} deliveries</span></div>
        <Bars days={days} values={received} color="var(--fst-c4)" unit="L" />
      </div>
    </div>
  );
}

const TANK_CELL = (r) => <span className="fst-b">{r.tank}</span>;
const TABS = {
  days: { label: 'Period balance', rows: (d) => d.days, cols: [
    { h: 'Tank', v: (r) => r.tank, f: TANK_CELL },
    { h: 'Type', v: (r) => r.kind, f: (r) => word('kind', r.kind) },
    { h: 'Fuel', v: (r) => r.fuelType, f: (r) => word('fuel', r.fuelType) },
    { h: 'Opening dip L', r: 1, v: (r) => r.openingDip, f: (r) => num(r.openingDip) },
    { h: 'Deliveries L', r: 1, v: (r) => r.dropsReceived, f: (r) => num(r.dropsReceived) },
    { h: 'Transfers in L', r: 1, v: (r) => r.transfersIn, f: (r) => num(r.transfersIn) },
    { h: 'Transfers out L', r: 1, v: (r) => r.transfersOut, f: (r) => num(r.transfersOut) },
    { h: 'Drained in L', r: 1, v: (r) => r.drainedIn, f: (r) => num(r.drainedIn) },
    { h: 'Marked dirty L', r: 1, v: (r) => r.markedDirty, f: (r) => num(r.markedDirty) },
    { h: 'Issued L', r: 1, v: (r) => r.fuelIssued, f: (r) => num(r.fuelIssued) },
    { h: 'Calculated closing L', r: 1, v: (r) => r.calculatedClosing, f: (r) => num(r.calculatedClosing) },
    { h: 'Closing dip L', r: 1, v: (r) => r.closingDip, f: (r) => num(r.closingDip) },
    { h: 'Variance L', r: 1, v: (r) => r.variance, f: (r) => <span className={r.flagged ? 'fst-crit' : undefined}>{signed(r.variance)}</span> },
  ] },
  deliveries: { label: 'Deliveries', rows: (d) => d.deliveries, cols: [
    { h: 'Date', v: (r) => r.dropDate, f: (r) => at(r.dropDate) },
    { h: 'Tank', v: (r) => r.tank, f: TANK_CELL },
    { h: 'Supplier', v: (r) => r.supplier, f: (r) => text(r.supplier) },
    { h: 'Delivery note', v: (r) => r.deliveryNoteNumber, f: (r) => text(r.deliveryNoteNumber) },
    { h: 'On note L', r: 1, v: (r) => r.litresOnNote, f: (r) => num(r.litresOnNote) },
    { h: 'Tanker gave L', r: 1, v: (r) => r.tankerGiven, f: (r) => num(r.tankerGiven) },
    { h: 'Received L', r: 1, v: (r) => r.litresReceived, f: (r) => <span className={r.flagged ? 'fst-crit' : undefined}>{num(r.litresReceived)}</span> },
    { h: 'Flag', wrap: 1, v: (r) => r.flagNotes, f: (r) => (r.flagged ? <span className="fst-crit">{r.flagNotes}</span> : <Na />) },
  ] },
  transfers: { label: 'Transfers', rows: (d) => d.transfers, status: ['PENDING', 'VERIFIED', 'REJECTED'], cols: [
    { h: 'Recorded', v: (r) => r.transferredAt, f: (r) => at(r.transferredAt) },
    { h: 'From', v: (r) => r.fromTank, f: (r) => <span className="fst-b">{r.fromTank}</span> },
    { h: 'To', v: (r) => r.toTank, f: (r) => text(r.toTank) },
    { h: 'Litres L', r: 1, v: (r) => r.litres, f: (r) => num(r.litres) },
    { h: 'Status', v: (r) => r.status, f: (r) => <span className={r.status === 'PENDING' ? 'fst-warn' : r.status === 'REJECTED' ? 'fst-crit' : undefined}>{word('status', r.status)}</span> },
    { h: 'Recorded by', v: (r) => r.recordedBy, f: (r) => text(r.recordedBy) },
    { h: 'Verified by', v: (r) => r.verifiedBy, f: (r) => text(r.verifiedBy) },
    { h: 'Verified', v: (r) => r.verifiedAt, f: (r) => at(r.verifiedAt) },
    { h: 'Note', wrap: 1, v: (r) => r.rejectReason ?? r.checkNote, f: (r) => text(r.rejectReason ?? r.checkNote) },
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
    { h: 'Note', wrap: 1, v: (r) => r.note, f: (r) => text(r.note) },
    { h: 'Closed by', v: (r) => r.closedBy, f: (r) => text(r.closedBy) },
    { h: 'Closed', v: (r) => r.closedAt, f: (r) => at(r.closedAt) },
  ] },
  dips: { label: 'Dips', rows: (d) => d.dips, cols: [
    { h: 'Read', v: (r) => r.readAt, f: (r) => at(r.readAt) },
    { h: 'Tank', v: (r) => r.tank, f: TANK_CELL },
    { h: 'Litres L', r: 1, v: (r) => r.litres, f: (r) => num(r.litres) },
    { h: 'Meter reading', r: 1, v: (r) => r.meterReading, f: (r) => num(r.meterReading) },
    { h: 'Taken by', v: (r) => r.takenBy, f: (r) => text(r.takenBy) },
  ] },
};

function Detail({ d }) {
  const [tab, setTab] = useState('days');
  const [tank, setTank] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState({});
  const t = TABS[tab], all = t.rows(d);
  const tanks = tanksIn(all);
  const statuses = t.status ? t.status.filter((s) => all.some((r) => r.status === s)) : null;
  let rows = filterRows(all, tank, status);
  const s = sort[tab];
  if (s) rows = sortRows(rows, t.cols[s.i].v, s.dir);
  const pickTab = (k) => { setTab(k); setTank(''); setStatus(''); };
  const toggle = (i) => setSort((m) => ({ ...m, [tab]: m[tab]?.i === i ? { i, dir: -m[tab].dir } : { i, dir: 1 } }));
  return (
    <div className="fst-card">
      <div className="fst-tbl-bar">
        <div className="fst-seg" role="tablist" aria-label="Rows">
          {Object.entries(TABS).map(([k, v]) => (
            <button key={k} type="button" role="tab" aria-selected={k === tab} className={k === tab ? 'fst-seg--on' : undefined} onClick={() => pickTab(k)}>{v.label}</button>
          ))}
        </div>
        <span className="fst-spacer" />
        <label className="fst-filter">Tank
          <select className="fst-select" value={tank} onChange={(e) => setTank(e.target.value)}>
            <option value="">All</option>
            {tanks.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        {statuses && (
          <label className="fst-filter">Status
            <select className="fst-select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All</option>
              {statuses.map((x) => <option key={x} value={x}>{word('status', x)}</option>)}
            </select>
          </label>
        )}
        <span className="fst-card__hint">{rows.length.toLocaleString('en-GB')} rows</span>
      </div>
      <div className="fst-scroll">
        {rows.length ? (
          <table className="fst-table">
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
                <tr key={r.id ?? n}>
                  {t.cols.map((c) => <td key={c.h} className={[c.r && 'fst-r', c.wrap && 'fst-wrap'].filter(Boolean).join(' ') || undefined}>{c.f(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="fst-empty">No rows</div>}
      </div>
    </div>
  );
}

/** The page under the date picker, for one read (`d`: the six lists with `from` and `to`). */
export function FuelStockBody({ d }) {
  return (
    <>
      <Cards d={d} />
      <TanksNow d={d} />
      <Charts d={d} />
      <Detail d={d} />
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
      if (id === runId.current) setRun({ status: 'done', data });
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
      </div>
      {run.status === 'loading' && <EmptyNote icon="ti-loader-2" tone="busy" title="Reading the Fuel Stock">Reading the tanks, dips, deliveries and transfers from FactorySuite…</EmptyNote>}
      {run.status === 'error' && <EmptyNote icon="ti-alert-triangle" tone="error" title="The Fuel Stock Could Not Be Read" action={{ label: 'Try again', onClick: load }}>{run.message}</EmptyNote>}
      {data && !data.factory && <EmptyNote icon="ti-gas-station" title="No Fuel Stock">FactorySuite keeps no fuel stock for this organisation.</EmptyNote>}
      {d && isEmpty(d) && <EmptyNote icon="ti-gas-station" title="No Fuel Stock">No fuel stock recorded between {dlong(d.from)} and {dlong(d.to)}.</EmptyNote>}
      {d && !isEmpty(d) && <FuelStockBody d={d} />}
    </div>
  );
}
