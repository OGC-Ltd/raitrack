/**
 * Which named places on a site plan have a camera, asked for once per
 * organisation and plan.
 *
 * The answer is kept in a plain object (FleetMap holds it in a ref) keyed
 * `${orgId}:${planId}`, and the click on a pin reads it to decide between the
 * place's info card and its camera window.
 *
 * The claim is a TOKEN, not a flag on the effect run. The old version dropped
 * the answer whenever the effect that asked for it re-ran before it came back
 * — and it re-runs on every change to which plans are on, which happens on
 * load (the stored preference is read in) — while leaving the key claimed, so
 * it was never asked again. Every pin then read "no camera", and pressing the
 * Sukari main gate opened its info card instead of its camera.
 *
 * Now the answer is kept as long as the claim it was asked under is still the
 * one in the store. Nothing replaces a claim but its own answer, so a re-run
 * no longer loses it; `forget` is how a caller drops one on purpose.
 */
export function requestSiteCams(store, key, fetchCams) {
  if (store[key] !== undefined) return null;          // asked already, or in flight
  const claim = new Set();
  store[key] = claim;
  return new Promise((ok) => ok(fetchCams()))
    .then((r) => {
      if (store[key] !== claim) return;               // forgotten meanwhile
      store[key] = new Set((r?.cameras ?? []).map((c) => c.featureName).filter(Boolean));
    })
    // A server without the route yet, or a console that will not answer,
    // leaves the set empty on purpose: every pin keeps the card it has always
    // opened, and nothing on the map reads as broken.
    .catch(() => {});
}

/** Does this place on this plan have a camera paired with it? */
export function hasSiteCam(store, key, featureName) {
  return Boolean(featureName) && Boolean(store[key]?.has(featureName));
}

/**
 * The weighbridges are not on any site plan — the Weighbridges layer draws
 * them from the ticket feed — so their cameras are paired under a site of their
 * own, one feature per SCALE. Bridge numbers are global across an org's
 * centres (Sukari: 1 and 2 at the factory, 3 Opapo, 4 and 8 Oyani, 5 Nyaondo),
 * so the number alone names the scale. A scale nothing numbers (Kabras' two,
 * placed from the traffic) goes by its label instead: "West scale", "East scale".
 */
export const BRIDGE_CAM_SITE = "weighbridges";

/** The feature a scale's cameras are paired under, or null for a scale with no name at all. */
export function bridgeCamFeature(bridge) {
  if (bridge?.bridgeNo != null) return `Weighbridge ${bridge.bridgeNo}`;
  return bridge?.label || null;
}
