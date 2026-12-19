// The Weighbridges page's figures (operator, 3 Nov 2026: "fix the
// weighbridges ui"): the day across every bridge, then a card per bridge.
//
// The day reads as one sentence of numbers: what was weighed in, how much of
// it was transfers (truck icon) against deliveries (tractor icon), and the
// heaviest and lightest tickets, each a button that opens its ticket. Each
// bridge card is also the bridge picker for the ticket grid, carrying its own
// tonnage and its own transfers and deliveries, so nothing has to be read twice.
//
// A search for a unit or a driver narrows every figure here to what it
// matched (operator, 25 Nov 2026); picking a bridge never does.
//
// A CENTRE's card heads with its BALANCE — the deliveries less the transfers
// (18 Dec 2026; it was tractors less trucks) — and carries no In/Out tag (operator, 17 Dec 2026). The total it
// replaced added the two sides together, so a centre taking in 77.5 t and
// shipping 29.3 t read the same 106.7 t as one doing the opposite. The Factory
// card is unchanged: everything arrives there, and its total is the intake.
//
// Every figure comes from the server (weighments.service) or the range merge
// (lib/weighbridgeWindow). Nothing here is computed beyond a share for a bar.

import { tonnes, tonnesTotal, tonnesExact } from "../../api/weighments";
import { Floored } from "../shared/BelowZero";
import { centreBalanceKg, isFactoryName } from "../../lib/weighbridgeBoard";
import "./WeighbridgeTotals.css";

const plural = (n, one) => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

/** Trucks against tractors as one bar; empty when nothing weighed yet. */
function MixBar({ trucks, tractors, size = "lg" }) {
  const total = (trucks?.netKg ?? 0) + (tractors?.netKg ?? 0);
  const share = total > 0 ? (trucks.netKg / total) * 100 : 0;
  return (
    <div className={`wbt-bar wbt-bar--${size}`} aria-hidden="true">
      {total > 0 && <span className="wbt-bar__truck" style={{ width: `${share}%` }} />}
      {total > 0 && <span className="wbt-bar__tractor" style={{ width: `${100 - share}%` }} />}
    </div>
  );
}

/** Heaviest or Lightest: the weight, the plate and the bridge; a click opens the ticket. */
function TicketFigure({ label, kg, ticket, onOpen }) {
  const can = Boolean(ticket?.row);
  return (
    <button type="button" className="wbt-tick" disabled={!can} onClick={() => can && onOpen(ticket.row)}
            title={can ? `Token ${ticket.token}. Open the ticket.` : undefined}>
      <span className="wbt-tick__l">{label}</span>
      <span className="wbt-tick__n">{kg != null ? tonnes(kg) : "-"}</span>
      <span className="wbt-tick__who">{ticket ? `${ticket.vehicleNo} · ${ticket.centerName}` : "No ticket yet"}</span>
      {can && <i className="ti ti-chevron-right wbt-tick__go" aria-hidden="true" />}
    </button>
  );
}

/**
 * @param {{
 *   stats: object|undefined, centres: object[], loading: boolean,
 *   periodLabel: string, search?: string,
 *   showBridges: boolean, centre: number|null, onPickCentre: (code: number) => void,
 *   onOpenTicket: (row: object) => void,
 * }} p
 */
export default function WeighbridgeTotals({ stats, centres, loading, showBridges, centre, onPickCentre, onOpenTicket, yard = null }) {
  const ready = Boolean(stats);
  /* The headline is the cane on every yard together once openings are
     counted (operator, 18 Dec 2026): the centres' yards added up at the end
     of the period, with no line beneath. Without a counted
     opening it stays the tonnage weighed in. */
  const yards = yard && yard.size > 0 ? [...yard.values()] : null;
  /* Summed from the real figures: a yard below zero shows as 0 on its card,
     but only on screen (operator, 19 Dec 2026). */
  const yardTotal = yards && { closingKg: yards.reduce((s, y) => s + y.closingKg, 0) };
  /* With a counted opening, every bridge card prints its tonnage to the yard's
     own precision (tonnesExact) instead of the day's rounder total — so the
     top Transfers/Deliveries figures must match that precision too, or they
     will not look like the sum of the cards beneath them (operator, 18 Dec 2026). */
  const exactFigures = Boolean(yards);
  return (
    <section className="wbt" aria-label="Weighbridge totals">
      <div className="wbt-day" data-tour="page-kpis">
        {yardTotal ? (
          <div className="wbt-total">
            {/* Titled so the figure reads as the yards' balance, not the day's intake (operator, 18 Dec 2026) */}
            <span className="wbt-total__title">All yards balance</span>
            <span className="wbt-total__n"><Floored kg={yardTotal.closingKg} fmt={tonnesExact} /></span>
          </div>
        ) : (
          <div className="wbt-total">
            <span className="wbt-total__n">{ready ? tonnesTotal(stats.totalNetKg) : "·"}</span>
            {/* No line under the figure (operator, 18 Dec 2026: "get rid of these text") */}
          </div>
        )}

        <div className="wbt-mix">
          {/* Transfers where the trucks were, deliveries where the tractors
              were (operator, 18 Dec 2026): a truck delivers to a centre as
              well as carrying cane on to the Factory, so the kind of unit
              said nothing about which way the cane went. */}
          <MixBar trucks={stats?.transfers} tractors={stats?.deliveries} />
          <dl className="wbt-mix__keys">
            <div className="wbt-key wbt-key--truck">
              <dt><i className="ti ti-truck" aria-hidden="true" />Transfers from all yards</dt>
              <dd><b>{ready && stats.transfers ? (exactFigures ? tonnesExact : tonnesTotal)(stats.transfers.netKg) : "·"}</b>
                {ready && stats.transfers && <span>{plural(stats.transfers.tickets, "ticket")}</span>}</dd>
            </div>
            <div className="wbt-key wbt-key--tractor">
              <dt><i className="ti ti-tractor" aria-hidden="true" />Deliveries from all yards</dt>
              <dd><b>{ready && stats.deliveries ? (exactFigures ? tonnesExact : tonnesTotal)(stats.deliveries.netKg) : "·"}</b>
                {ready && stats.deliveries && <span>{plural(stats.deliveries.tickets, "ticket")}</span>}</dd>
            </div>
          </dl>
        </div>

        <div className="wbt-ticks">
          <TicketFigure label="Heaviest load" kg={stats?.heaviestNetKg} ticket={stats?.heaviest} onOpen={onOpenTicket} />
          <TicketFigure label="Lightest load" kg={stats?.lightestNetKg} ticket={stats?.lightest} onOpen={onOpenTicket} />
        </div>
      </div>

      {showBridges && (
        <div className="wbt-bridges" data-tour="page-tabs" role="group" aria-label="Bridge shown in the tickets">
          {centres.map((c) => {
            const on = centre === c.code;
            // Cane comes IN at the factory and goes OUT from the centres (operator, 3 Nov 2026)
            const dir = isFactoryName(c.name) ? "in" : "out";
            /* A centre heads with its BALANCE — deliveries in less transfers out,
               the cane still standing there — and drops the Out tag, which
               only repeated what the two figures under it already say
               (operator, 17 Dec 2026). The Factory is unchanged: everything
               there comes in, and its total is the day's intake. */
            const balance = dir === "in" ? null : centreBalanceKg(c);
            /* With a counted opening, a centre heads with its YARD instead: the
               cane standing there when the period ends, the opening it started
               from beneath (operator, 18 Dec 2026). */
            const y = dir === "out" ? yard?.get(c.code) : null;
            return (
              <button key={c.code} type="button" aria-pressed={on}
                      className={`wbt-bridge${on ? " wbt-bridge--on" : ""}`} onClick={() => onPickCentre(c.code)}>
                <span className="wbt-bridge__head">
                  <span className="wbt-bridge__id">
                    <span className="wbt-bridge__name">{c.name}</span>
                    {dir === "in" && <span className="wbt-bridge__dir wbt-bridge__dir--in">In</span>}
                  </span>
                  <span className="wbt-bridge__count">{plural(c.count, "ticket")}</span>
                </span>
                {/* The word on the left, the figure on the right (operator, 17 Dec 2026).
                    The Factory carries no total of its own (operator, 18 Dec 2026:
                    "on factory remove the aggregate value"): its transfers and
                    deliveries beneath say it. */}
                {dir === "out" && (
                  <span className="wbt-bridge__n wbt-bridge__n--bal">
                    <small className="wbt-bridge__cap">{y ? "Yard" : "Balance"}</small>
                    <span>
                      {y ? <Floored kg={y.closingKg} fmt={tonnesExact} /> : (balance != null ? <Floored kg={balance} fmt={tonnesTotal} /> : "-")}
                    </span>
                  </span>
                )}
                {c.transfers && (
                  <>
                    {/* The truck is the transfers (out from a centre, received
                        at the Factory at its own weight), the tractor the
                        deliveries (operator, 18 Dec 2026) */}
                    <MixBar trucks={c.transfers} tractors={c.deliveries} size="sm" />
                    <span className="wbt-bridge__split">
                      <span className="wbt-key--truck" title={`Transfers, ${plural(c.transfers.tickets, "ticket")}`}>
                        <i className="ti ti-truck" aria-hidden="true" /><span className="wbt-sr">Transfers </span>{(y ? tonnesExact : tonnesTotal)(c.transfers.netKg)}</span>
                      <span className="wbt-key--tractor" title={`Deliveries, ${plural(c.deliveries.tickets, "ticket")}`}>
                        <i className="ti ti-tractor" aria-hidden="true" /><span className="wbt-sr">Deliveries </span>{(y ? tonnesExact : tonnesTotal)(c.deliveries.netKg)}</span>
                    </span>
                    {y && <span className="wbt-bridge__note">Opened <Floored kg={y.openingKg} fmt={tonnesExact} />, {y.closingKg >= y.openingKg && "+"}<Floored kg={y.closingKg - y.openingKg} fmt={tonnesExact} /> in the period</span>}
                    {/* The Factory's intake as one figure, then its two sources
                        (operator, 18 Dec 2026, replacing the transfer/received
                        reconciliation line). Transfers come from the outstation
                        centres; deliveries are cane brought straight in, not
                        through a centre. */}
                    {dir === "in" && (
                      <span className="wbt-bridge__note wbt-bridge__note--lines">
                        <span>Total cane received: <b>{tonnesExact(c.transfers.netKg + c.deliveries.netKg)}</b></span>
                        <span>From outstation yards: <b>{tonnesTotal(c.transfers.netKg)}</b></span>
                        <span>Direct from fields: <b>{tonnesTotal(c.deliveries.netKg)}</b></span>
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
          {centres.length === 0 && loading && <span className="wbt-bridges__hint">Loading bridges…</span>}
        </div>
      )}
    </section>
  );
}
