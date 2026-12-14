// The cameras on a site plan's gates, weighbridges and fuel pumps
// (fleet-server modules/site-camera). Reading is on `map:layers`: if you may
// switch the plan on and see a gate drawn, you may see what watches it.
//
// A plan's pairings are asked for ONCE, when the layer draws — the card has to
// know which pins have a camera before any of them is pressed, and the console
// sits on a factory LAN behind a tunnel, so one read per plan is the budget.
//
// Stills come through fleet-server rather than straight from the console: the
// console's API key must not reach a browser, and the browser cannot route to
// a factory LAN anyway. That makes the snapshot the one part of this path
// carrying picture bytes through our server, which is why it is asked for on
// open and on a press, and never on a timer.

import { apiFetch, apiFetchBlob } from "../services/api";

const base = (orgId, site) =>
  `/api/v1/organisations/${orgId}/site-plans/${encodeURIComponent(site)}/cameras`;

/** Every pairing on one plan: `{ site, configured, cameras, message }`. */
export async function getSitePlanCameras({ orgId, site }) {
  const res = await apiFetch(base(orgId, site));
  return res.data ?? { site, configured: false, cameras: [], message: null };
}

/**
 * One feature's camera right now: its first camera's state at the top level,
 * and every camera it has in `cameras` (tile order) where the server knows of
 * several.
 */
export async function getSiteCamera({ orgId, site, featureName }) {
  const res = await apiFetch(`${base(orgId, site)}/${encodeURIComponent(featureName)}`);
  return res.data ?? null;
}

/**
 * A still, as an object URL the caller must revoke.
 *
 * The server answers 503 when the camera has no frame to give right now — it
 * is booting, or busy — which is an ordinary state and not a fault of ours, so
 * it comes back as `{ url: null, retry: true }` rather than throwing.
 */
export async function getSiteCameraStill({ orgId, site, featureName, label }) {
  // `label` picks one of a place's several cameras; without it, its first.
  const which = label ? `?label=${encodeURIComponent(label)}` : "";
  try {
    const { blob } = await apiFetchBlob(
      `${base(orgId, site)}/${encodeURIComponent(featureName)}/snapshot${which}`,
    );
    return { url: URL.createObjectURL(blob), retry: false };
  } catch (err) {
    if (err?.status === 503) return { url: null, retry: true };
    throw err;
  }
}

/** Pair a camera with a feature (needs `organisation:update`). */
export async function pairSiteCamera({ orgId, site, featureName, cameraId, cameraName }) {
  const res = await apiFetch(`${base(orgId, site)}/${encodeURIComponent(featureName)}`, {
    method: "PUT",
    body: JSON.stringify({ cameraId, cameraName }),
  });
  return res.data ?? null;
}

/** Forget a pairing (needs `organisation:update`). */
export async function unpairSiteCamera({ orgId, site, featureName }) {
  await apiFetch(`${base(orgId, site)}/${encodeURIComponent(featureName)}`, { method: "DELETE" });
}
