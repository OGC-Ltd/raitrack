// The Weighbridges page's tickets narrowed to what the filter bar says: a time
// window, a search and a bridge.
//
// The server answers whole fleet days, every bridge. The page asks it for the
// days the window touches and narrows here, so picking a bridge, typing a
// search or moving a time changes the page at once, with no new request
// (operator, 18 Dec 2026: "when we do a filter by weighbridge it should be
// automatic"), and a window can start and end at any minute, as on Fuel
// metrics (operator, 18 Dec 2026).
//
// The figures are rebuilt from the tickets left in the window with the
// server's own rules (fleet-server modules/weighments/weighment.service.ts),
// so a whole-day window reads exactly as the server's day did:
//   - the search narrows the figures and the bridge cards;
//   - the bridge picked narrows only the grid, never the figures;
//   - a CANE_TRANSFER weighed again at the Factory is the Factory's cane in
//     too, at the Factory's weight, without being counted twice in the day;
//   - an OTHER_WEIGHMENT (sugar, molasses, diesel …) is listed with the
//     tickets and counted in none of the figures or yards (operator, 21 Dec
//     2026: "they should not affect sugar and yard balances").

/** A Kenyan tractor is registered KT… ("KTCC 870B"); any other plate is a truck. */
const TRACTOR_PLATE = /\bKT[A-Z]{2}\s?\d{3}[A-Z]\b/i;
export const isTractorTicket = (r) => TRACTOR_PLATE.test(r.vehicleNo ?? "") || TRACTOR_PLATE.test(r.vehiclePlate ?? "");

/** Token, plate or driver, the plate matched with or without its space. */
export function matchesSearch(r, q) {
  const needle = (q ?? "").trim().toUpperCase();
  if (!needle) return true;
  const plateNeedle = needle.replace(/[^A-Z0-9]/g, "");
  return String(r.token ?? "").includes(needle) ||
    (r.vehicleNo ?? "").toUpperCase().includes(needle) ||
    (plateNeedle.length > 0 && (r.vehiclePlate ?? "").includes(plateNeedle)) ||
    (r.driverName ?? "").toUpperCase().includes(needle);
}

const kind0 = () => ({ tickets: 0, netKg: 0 });
const blank = () => ({ count: 0, netKg: 0, trucks: kind0(), tractors: kind0(), fromCentres: { ...kind0(), sentKg: 0, pending: kind0() }, deliveries: kind0(), transfers: kind0() });

/** A centre sending cane on to the Factory; every other cane ticket is cane delivered to the bridge. */
export const isTransfer = (r) => r.category === "CANE_TRANSFER";

/** Anything weighed that is not cane: sugar, molasses, filter mud, diesel … */
export const isOtherWeighment = (r) => r?.category === "OTHER_WEIGHMENT";

/** Cane tickets only: what every figure, card, yard and cane view reads. */
export const caneOnly = (rows) => (rows ?? []).filter((r) => !isOtherWeighment(r));

/** What was weighed: the ticket's product, or Cane for a cane ticket (operator, 21 Dec 2026). */
export const productOf = (r) => (isOtherWeighment(r) ? r.productName || "Other" : "Cane");

/** The Type column's word for a ticket. */
export const typeOf = (r) => (isOtherWeighment(r) ? "Other" : isTransfer(r) ? "Transfer" : "Delivery");

/** The Type filter's choices (operator, 21 Dec 2026). */
export const TYPE_FILTERS = [
  { value: "all", label: "All types" },
  { value: "Delivery", label: "Delivery" },
  { value: "Transfer", label: "Transfer" },
  { value: "Other", label: "Other" },
];

/**
 * The Product filter's choices: the products on these tickets, most tickets
 * first, so the list never offers one with nothing behind it. A product picked
 * earlier stays offered while the period has none of it, so the box still
 * says what is filtering the table.
 */
export function productOptions(rows, picked = "all") {
  const count = new Map();
  for (const r of rows ?? []) { const p = productOf(r); count.set(p, (count.get(p) ?? 0) + 1); }
  if (picked !== "all" && !count.has(picked)) count.set(picked, 0);
  const products = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
  return [{ value: "all", label: "All products" }, ...products.map((p) => ({ value: p, label: titleCase(p) }))];
}

const titleCase = (s) => String(s).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

/** The tickets a Type and a Product leave showing; both "all" returns the same array. */
export function filterByKind(rows, type = "all", product = "all") {
  if (type === "all" && product === "all") return rows ?? [];
  return (rows ?? []).filter((r) => (type === "all" || typeOf(r) === type) && (product === "all" || productOf(r) === product));
}

/** The words a picked Type and Product add to a count line or a file, e.g. "other · sugar". */
export function kindWords(type = "all", product = "all") {
  return [type !== "all" ? type : "", product !== "all" ? titleCase(product) : ""].filter(Boolean).join(" · ");
}

/** The figure a click opens: the ticket itself travels with it. */
const statTicket = (r) => (r && r.netWeightKg != null
  ? { token: r.token, vehicleNo: r.vehicleNo, centerName: r.centerName, netWeightKg: r.netWeightKg, at: r.tokenAt, row: r }
  : null);

/**
 * @param data    the days' payload, every bridge, unsearched (useWeighments' merge)
 * @param window  { fromMs, toMs }: tickets with fromMs <= tokenAt < toMs
 * @param search  the search box
 * @param centre  a centre code, or null for every bridge
 */
export function narrowWeighments(data, { fromMs, toMs } = {}, search = "", centre = null) {
  if (!data) return null;
  const inWindow = (data.rows ?? []).filter((r) => {
    const t = Date.parse(r.tokenAt);
    return (fromMs == null || t >= fromMs) && (toMs == null || t < toMs);
  });
  const searchedAll = search ? inWindow.filter((r) => matchesSearch(r, search)) : inWindow;
  // The figures and the bridge cards are cane only; the grid lists both.
  const searched = caneOnly(searchedAll);

  let heaviest = null;
  let lightest = null;
  let totalNetKg = 0;
  const trucks = kind0();
  const tractors = kind0();
  // Deliveries and transfers (operator, 18 Dec 2026): what the bridges show in
  // place of trucks and tractors, since a truck can deliver as well as transfer.
  const deliveries = kind0();
  const transfers = kind0();
  // The day's deliveries are the centres' only, as its transfers are
  // (operator, 18 Dec 2026): cane delivered straight to the Factory stays in
  // the Factory's own card and the total weighed in.
  const factoryAt = new Set((data.centres ?? []).filter((c) => /FACTORY/i.test(c.name ?? "")).map((c) => c.code));
  const atFactory = (r) => factoryAt.has(r.centerCode) || /FACTORY/i.test(r.centerName ?? "");
  for (const r of searched) {
    const kind = isTractorTicket(r) ? tractors : trucks;
    const what = atFactory(r) ? null : isTransfer(r) ? transfers : deliveries;
    kind.tickets += 1;
    if (what) what.tickets += 1;
    const net = r.netWeightKg;
    if (net == null) continue;
    kind.netKg += net;
    if (what) what.netKg += net;
    totalNetKg += net;
    if (!heaviest || net > heaviest.netWeightKg) heaviest = r;
    if (net > 0 && (!lightest || net < lightest.netWeightKg)) lightest = r;
  }

  // Every bridge the organisation has, a quiet one included: the days'
  // payload already lists them, so they are the seeds.
  const counts = new Map();
  const names = new Map();
  for (const c of data.centres ?? []) { counts.set(c.code, blank()); names.set(c.code, c.name); }
  for (const r of searched) {
    const c = counts.get(r.centerCode) ?? blank();
    const kind = isTractorTicket(r) ? c.tractors : c.trucks;
    const what = isTransfer(r) ? c.transfers : c.deliveries;
    c.count += 1;
    kind.tickets += 1;
    what.tickets += 1;
    if (r.netWeightKg != null) { c.netKg += r.netWeightKg; kind.netKg += r.netWeightKg; what.netKg += r.netWeightKg; }
    counts.set(r.centerCode, c);
    if (!names.has(r.centerCode)) names.set(r.centerCode, r.centerName);
  }
  const factoryCode = [...names.entries()].find(([, n]) => /FACTORY/i.test(n ?? ""))?.[0];
  const factory = factoryCode != null ? counts.get(factoryCode) : undefined;
  if (factory) {
    for (const r of searched) {
      if (r.category !== "CANE_TRANSFER" || r.centerCode === factoryCode) continue;
      // A transfer not yet weighed at the Factory is still on the road
      if (r.factoryNetWeightKg == null) {
        factory.fromCentres.pending.tickets += 1;
        factory.fromCentres.pending.netKg += r.netWeightKg ?? 0;
        continue;
      }
      const kind = isTractorTicket(r) ? factory.tractors : factory.trucks;
      kind.tickets += 1;
      kind.netKg += r.factoryNetWeightKg;
      factory.netKg += r.factoryNetWeightKg;
      factory.fromCentres.tickets += 1;
      factory.fromCentres.netKg += r.factoryNetWeightKg;
      // What the centre's own scale weighed for the same load, so the Factory
      // card can set the transfer against what arrived (operator, 18 Dec 2026)
      factory.fromCentres.sentKg += r.netWeightKg ?? 0;
      // At the Factory a transfer is cane received, at the Factory's weight
      factory.transfers.tickets += 1;
      factory.transfers.netKg += r.factoryNetWeightKg;
    }
  }
  const centres = [...counts.entries()]
    .map(([code, c]) => ({ code, name: names.get(code) ?? `Centre ${code}`, ...c }))
    .sort((a, b) => a.code - b.code);

  const rows = centre != null ? searchedAll.filter((r) => r.centerCode === centre) : searchedAll;

  return {
    ...data,
    centres,
    stats: {
      weighments: searched.length,
      uniqueVehicles: new Set(searched.map((r) => r.vehiclePlate || r.vehicleNo)).size,
      heaviestNetKg: heaviest?.netWeightKg ?? null,
      heaviest: statTicket(heaviest),
      lightestNetKg: lightest?.netWeightKg ?? null,
      lightest: statTicket(lightest),
      totalNetKg,
      trucks,
      tractors,
      deliveries,
      transfers,
    },
    rows,
    matched: rows.length,
    total: inWindow.length,
  };
}

/**
 * Each centre's yard across the window (operator, 18 Dec 2026): what stood on
 * it when the window opened, and what stands on it when the window closes.
 *
 * The server gives the yard at each midnight (fleet-server weighment.yard). A
 * window that opens part-way through a day adds that day's tickets before the
 * From time to its midnight opening. The tickets are every ticket in the days
 * read, whatever the search or the bridge picked: the yard is the yard.
 *
 * @param yard   the server's { centres: [{ code, since, days: [{ day, openingKg, counted }] }] }
 * @param rows   every ticket of the days read, unsearched, every bridge
 * @returns Map code → { openingKg, closingKg, deliveriesKg, transfersKg, since, counted }
 */
export function yardAcrossWindow(yard, rows, { fromMs, toMs, fromDay }) {
  const out = new Map();
  if (!yard?.centres?.length || fromMs == null || !fromDay) return out;
  const midnight = Date.parse(`${fromDay}T00:00:00.000+03:00`);
  for (const c of yard.centres) {
    const d = c.days?.find((x) => x.day === fromDay);
    if (!d) continue;
    let before = 0;
    let deliveriesKg = 0;
    let transfersKg = 0;
    for (const r of rows ?? []) {
      if (r.centerCode !== c.code || r.netWeightKg == null || isOtherWeighment(r)) continue;
      const t = Date.parse(r.tokenAt);
      const signed = isTransfer(r) ? -r.netWeightKg : r.netWeightKg;
      if (t >= midnight && t < fromMs) before += signed;
      else if (t >= fromMs && (toMs == null || t < toMs)) {
        if (isTransfer(r)) transfersKg += r.netWeightKg; else deliveriesKg += r.netWeightKg;
      }
    }
    const openingKg = d.openingKg + before;
    out.set(c.code, {
      openingKg,
      closingKg: openingKg + deliveriesKg - transfersKg,
      deliveriesKg,
      transfersKg,
      since: c.since,
      counted: d.counted && before === 0,
    });
  }
  return out;
}
