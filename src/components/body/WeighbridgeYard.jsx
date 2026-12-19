// The cane yards, midnight by midnight (operator, 18 Dec 2026: "keep track
// that at every midnight what is the yard opening balance, which is the total
// tonnes on the yard").
//
// A side panel from the filter bar's Yard button. For each centre with a
// counted opening: every day of the period with its opening at 00:00, the
// deliveries in, the transfers out to the Factory (at the centre's weight) and
// the closing at 24:00, which is the next day's opening. Somebody with the
// right to amend weighbridge records can count an opening (a recount replaces
// what the roll said from that day on) or take a counted one away.
//
// The roll is the server's (fleet-server weighment.yard); nothing is added up
// here.
import { useState } from "react";
import DetailSidebar, { DetailSidebarSection } from "../shared/DetailSidebar";
import { tonnesExact, setYardOpening, deleteYardOpening } from "../../api/weighments";
import { Floored } from "../shared/BelowZero";
import { isFactoryName } from "../../lib/weighbridgeBoard";
import "./WeighbridgeYard.css";

const dayWords = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" });
const dayOf = (key) => dayWords.format(Date.parse(`${key}T00:00:00Z`));

/** One centre's days, newest first. */
function CentreDays({ centre, canEdit, onRemove, busy }) {
  const days = [...(centre.days ?? [])].reverse();
  return (
    <DetailSidebarSection title={centre.name}>
      {days.length === 0 ? (
        <p className="wby-none">No yard before its first counted opening ({dayOf(centre.since?.day)}).</p>
      ) : (
        <div className="wby-scroll">
          <table className="wby-table">
            <thead>
              <tr><th>Day</th><th>Opening</th><th>Deliveries</th><th>Transfers</th><th>Closing</th></tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day}>
                  <td>
                    {dayOf(d.day)}
                    {d.counted && <span className="wby-counted" title="Counted, not rolled forward">counted</span>}
                    {d.counted && canEdit && (
                      <button type="button" className="wby-undo" disabled={busy}
                              onClick={() => onRemove(centre.code, d.day)}
                              aria-label={`Remove the counted opening for ${centre.name} on ${dayOf(d.day)}`}>
                        Remove
                      </button>
                    )}
                  </td>
                  <td><Floored kg={d.openingKg} fmt={tonnesExact} /></td>
                  <td>+{tonnesExact(d.deliveries.netKg)}</td>
                  <td>−{tonnesExact(d.transfers.netKg)}</td>
                  <td><b><Floored kg={d.closingKg} fmt={tonnesExact} /></b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DetailSidebarSection>
  );
}

/**
 * @param {{ orgId: string, yard: object|null, error: string|null, centres: {code:number,name:string}[],
 *           today: string, canEdit: boolean, onChanged: () => void, onClose: () => void }} p
 */
export default function WeighbridgeYard({ orgId, yard, error, centres, today, canEdit, onChanged, onClose }) {
  const yards = centres.filter((c) => !isFactoryName(c.name));
  const [centre, setCentre] = useState(() => yards[0]?.code ?? "");
  const [day, setDay] = useState(today);
  const [tonnesIn, setTonnesIn] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const run = async (fn) => {
    setBusy(true); setProblem(null);
    try { await fn(); onChanged(); } catch (e) { setProblem(e?.message ?? "That did not save"); } finally { setBusy(false); }
  };
  const save = (e) => {
    e.preventDefault();
    const t = Number(tonnesIn);
    if (!centre || !day || tonnesIn === "" || !Number.isFinite(t) || t < 0) { setProblem("Pick a centre and a day, and give the tonnes on the yard"); return; }
    run(async () => { await setYardOpening({ orgId, centre: Number(centre), day, tonnes: t }); setTonnesIn(""); });
  };
  const remove = (code, d) => run(() => deleteYardOpening({ orgId, centre: code, day: d }));

  return (
    <DetailSidebar title="Cane yards" label="Cane yards at each midnight" onClose={onClose} itemKey="yard" wide>
      <p className="wby-lead">
        The cane on each centre&rsquo;s yard at midnight: the opening, plus the deliveries,
        less the transfers to the Factory, is the closing and the next day&rsquo;s opening.
      </p>
      {error && <p className="wby-problem" role="alert">{error}</p>}
      {!error && !yard && <p className="wby-none" role="status">Loading the yards…</p>}
      {yard && yard.centres.length === 0 && <p className="wby-none">No centre has a counted opening yet.</p>}
      {yard?.centres.map((c) => (
        <CentreDays key={c.code} centre={c} canEdit={canEdit} onRemove={remove} busy={busy} />
      ))}

      {canEdit && (
        <DetailSidebarSection title="Count an opening">
          <form className="wby-form" onSubmit={save}>
            <label><span>Centre</span>
              <select value={centre} onChange={(e) => setCentre(e.target.value)}>
                {yards.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            <label><span>At 00:00 on</span>
              <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
            </label>
            <label><span>Tonnes on the yard</span>
              <input type="number" inputMode="decimal" min="0" step="0.01" value={tonnesIn}
                     onChange={(e) => setTonnesIn(e.target.value)} placeholder="19" />
            </label>
            <button type="submit" className="wby-save" disabled={busy}>{busy ? "Saving…" : "Save opening"}</button>
            {problem && <p className="wby-problem" role="alert">{problem}</p>}
            <p className="wby-hint">A recount replaces the yard from that day on; the days before it stay as they were.</p>
          </form>
        </DetailSidebarSection>
      )}
    </DetailSidebar>
  );
}
