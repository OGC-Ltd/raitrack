// The prime movers an organisation gave us, by plate.
//
// A COPY of fleet-server's `PRIME_MOVER_LISTS` (modules/reports/vehicle-kind.ts),
// which is the source of truth: the server stamps the TAT and Fuel report's rows
// with it, and this file lets the browser put every OTHER report's units in the
// same groups without a round trip (operator, 14 Dec 2026: the Units filter on
// TAT and Fuel, in all the reports).
//
// ## Both files must be edited together
//
// There is no endpoint that serves this list, so a prime mover added on the
// server and not here (or the other way round) makes one report disagree with
// another about the same unit. `primeMovers.test.js` pins the count, so a copy
// that drifts in SIZE fails the suite; it cannot catch a swapped plate.
//
// Why a list and not the name: Sukari's 47 are the units the operator shared
// (30 Nov 2026, "prime mover reports should only include the units i shared").
// 15 SINO ZZ4257 units are not named "prime mover" and ARE on it; 7 units named
// so are NOT (KBT 892Z, KBU 789J, KBV 726C, KCB 806N, KCR 713F, KCW 863K,
// KCX 796S). Every other organisation goes by the name alone.

/** Plates with nothing between them, upper case: "kbu 715p" → KBU715P. */
export const plateKey = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const PRIME_MOVER_LISTS = {
  SUKARI: [
    'KBU715P', 'KBU723P', 'KCB805N', 'KCR710F', 'KCR714F', 'KCW861K', 'KCW862K', 'KCW864K',
    'KCW865K', 'KCX788S', 'KCX789S', 'KCX790S', 'KCX792S', 'KCX793S', 'KCX794S', 'KCX795S',
    'KCX797S', 'KCX798S', 'KCX799S', 'KCX801S', 'KCX802S', 'KCX803S', 'KDL182X', 'KDL201X',
    'KDL206X', 'KDL207X', 'KDL208X', 'KDL214X', 'KDL224X', 'KDL230X', 'KDL231X', 'KDL237X',
    'KDL240X', 'KDL241X', 'KDL244X', 'KDL248X', 'KDL249X', 'KDL705E', 'KDL706E', 'KDL708E',
    'KDL709E', 'KDL710E', 'KDL712E', 'KDL713E', 'KDL714E', 'KDL715E', 'KDL716E',
  ],
};

/** A road plate written in a unit's name ("Faw Prime Mover CA4181 KCX 788S" → KCX788S). */
const PLATE_IN_NAME = /\bK[A-Z]{2}\s*\d{3}\s*[A-Z]\b/i;
/** Named a prime mover, for the organisations with no list. */
const PRIME_MOVER = /prime[\s-]*mover/i;

/**
 * The organisation's prime mover test: its list by plate where it has one, the
 * name everywhere else. A unit WITH a registration is judged by that alone —
 * Sukari's trailers carry their prime mover's plate in their names
 * ("SUKARI-TRAILER 60m-ZH1581-KDL 244X") and are not prime movers. The plate in
 * the name only stands in for a missing registration.
 *
 * Mirrors fleet-server's `primeMoverTest`. Pure.
 */
export function primeMoverTest(orgCode) {
  const list = PRIME_MOVER_LISTS[String(orgCode ?? '').toUpperCase()];
  if (!list) return (v) => PRIME_MOVER.test(String(v?.name ?? ''));
  const keys = new Set(list.map(plateKey));
  return (v) => {
    const own = plateKey(v?.plate);
    if (own) return keys.has(own);
    return keys.has(plateKey(String(v?.name ?? '').match(PLATE_IN_NAME)?.[0]));
  };
}
