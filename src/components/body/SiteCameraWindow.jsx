// The camera watching one place on a site plan — a gate, a weighbridge, a fuel
// pump — as a window over the map.
//
// ## Where the picture comes from
//
// A UniFi Protect console standing at the factory. fleet-server
// (modules/site-camera) holds the pairing from this plan's feature NAME to a
// camera id, reads Protect's register for the camera's state, and proxies the
// still. The console's API key never reaches this browser, and could not be
// used from here anyway: the console sits on the factory LAN.
//
// ## Video, and why it needs no API key
//
// Protect serves each camera on an RTSP(S) URL whose path is a STATIC token --
// proven by production/yolo-aquamist, which has run against these very cameras
// with the token in its source. So a relay holding that token carries the
// picture whether or not the server can speak to the console: the Integration
// API buys the register, the online state and the stills, not the picture.
//
// The relay (go2rtc) re-serves it as fragmented MP4, which a plain <video>
// plays with no SDK and no negotiation. Lower latency is available over WebRTC
// but needs a player and a signalling path out of the factory; this is the
// form that works first. With no relay configured the server returns
// streamUrl: null and this falls back to a still, and says which it is showing
// -- never a black rectangle, which reads as a broken camera.
//
// Measured on the Sukari main gate, for whoever sizes the relay: `medium` is
// 1280x720 at 30 fps and 2.14 Mbps with a 2 s keyframe interval, so the first
// picture lands in about a second.
//
// Stills are asked for on open and on a press, NEVER on a timer: every one
// crosses the tunnel and then our own server, and a 6-tile wall left polling
// is how a factory uplink gets eaten by a map nobody is watching.

import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useFleetLiveShared } from "../../context/FleetLiveContext";
import { useFloatingWindow } from "../../hooks/useFloatingWindow";
import { getSiteCamera, getSiteCameraStill } from "../../api/siteCameras";
import { spokenSiteName } from "../../lib/spokenName";
import "./SiteCameraWindow.css";

/** What to say for each answer that is not a picture. */
const EMPTY = {
  no_camera:      "No camera on this place",
  offline:        "Camera offline",
  not_configured: "Site cameras not set up",
  unavailable:    "Camera console not answering",
};

function Stage({ children }) {
  return <div className="scam__stage">{children}</div>;
}

function Empty({ head, note }) {
  return (
    <Stage>
      <div className="scam__empty">
        <span className="scam__empty-icon" aria-hidden="true">◎</span>
        <p className="scam__empty-head">{head}</p>
        {note && <p className="scam__empty-note">{note}</p>}
      </div>
    </Stage>
  );
}

/**
 * The still itself.
 *
 * The object URL is revoked when it is replaced and when the window closes —
 * a blob left behind holds its bytes for the life of the tab, and a gate
 * refreshed twenty times would hold twenty frames.
 */
function Still({ orgId, site, featureName, nonce }) {
  const [state, setState] = useState({ url: null, status: "loading", at: null });
  const urlRef = useRef(null);

  useEffect(() => {
    let dropped = false;
    setState((s) => ({ ...s, status: "loading" }));
    getSiteCameraStill({ orgId, site, featureName })
      .then(({ url, retry }) => {
        if (dropped) { if (url) URL.revokeObjectURL(url); return; }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setState({ url, status: retry ? "retry" : "ready", at: url ? new Date() : null });
      })
      .catch(() => { if (!dropped) setState({ url: null, status: "error", at: null }); });
    return () => { dropped = true; };
  }, [orgId, site, featureName, nonce]);

  // Separate from the fetch effect on purpose: that one re-runs on every
  // refresh and must not revoke the URL it is about to show.
  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  if (state.status === "loading" && !state.url) return <Empty head="Asking for a picture" />;
  if (state.status === "retry") {
    return <Empty head="No picture just now"
                  note="The camera is busy or starting up. Press ↻ to ask again." />;
  }
  if (state.status === "error" && !state.url) {
    return <Empty head="The picture did not arrive" note="Press ↻ to try again." />;
  }
  return (
    <Stage>
      <img className="scam__still" src={state.url} alt={`Still from the camera at ${featureName}`} />
      {state.at && (
        <p className="scam__taken">
          Still, taken {state.at.toLocaleTimeString()}
          {state.status === "loading" ? " · asking for a newer one" : ""}
        </p>
      )}
    </Stage>
  );
}

/**
 * Live video from the relay.
 *
 * `muted` because a tile that starts talking is a tile nobody opens twice, and
 * because browsers refuse to autoplay anything else. `playsInline` so a phone
 * does not take the window full screen on its own. The relay is the only thing
 * that holds the Protect credential and the stream's token, so nothing secret
 * is in this URL.
 *
 * A stream that never arrives says so rather than sitting black: `onError` is
 * the browser giving up on the source, which with a relay at the far end of a
 * factory link is a thing that will happen.
 */
function Live({ streamUrl, featureName, onFallback }) {
  const [failed, setFailed] = useState(false);

  // A new URL deserves a fresh attempt; without this, one failure sticks for
  // as long as the window is open.
  useEffect(() => { setFailed(false); }, [streamUrl]);

  if (failed) {
    return (
      <Empty head="The live picture did not arrive"
             note={onFallback
               ? "Press ↻ to try again, or use the still."
               : "Press ↻ to try again."} />
    );
  }
  return (
    <Stage>
      <video
        className="scam__video"
        src={streamUrl}
        autoPlay
        muted
        playsInline
        controls
        aria-label={`Live camera at ${featureName}`}
        onError={() => setFailed(true)}
      />
      <p className="scam__taken">Live</p>
    </Stage>
  );
}

export default function SiteCameraWindow({ site, featureName, onClose }) {
  const { ref, onPointerDown } = useFloatingWindow({
    id: "site-camera",
    dock: "bottom-right",
  });
  const { orgId } = useFleetLiveShared();
  /** Bumped by ↻: the state is read again and a new still is asked for. */
  const [nonce, setNonce] = useState(0);

  const q = useQuery({
    queryKey: ["site-camera", orgId, site, featureName, nonce],
    queryFn: () => getSiteCamera({ orgId, site, featureName }),
    enabled: orgId != null && !!site && !!featureName,
    // Whether a camera is connected is only worth showing if it is now.
    staleTime: 0,
    gcTime: 0,
    retry: (n, err) => n < 1 && !(err?.status >= 400 && err?.status < 500),
    refetchOnWindowFocus: false,
  });
  const cam = q.data;

  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  let body;
  if (q.isPending) {
    body = <Empty head="Looking for a camera here" />;
  } else if (q.isError) {
    // A 404 is a server without the site-camera route yet, which is a
    // different thing from a console that will not answer.
    body = q.error?.status === 404
      ? <Empty head={EMPTY.not_configured} note="This server does not offer site cameras yet." />
      : <Empty head={EMPTY.unavailable} note="Try again in a minute." />;
  } else if (cam?.state === "live" && cam.streamUrl) {
    // Video first: it is the live thing, and it does not cross this server.
    body = <Live streamUrl={cam.streamUrl} featureName={featureName}
                 onFallback={cam.hasSnapshot} />;
  } else if (cam?.state === "live") {
    // Paired and connected, but no relay: a still is the honest picture.
    body = <Still orgId={orgId} site={site} featureName={featureName} nonce={nonce} />;
  } else {
    body = <Empty head={EMPTY[cam?.state] ?? EMPTY.unavailable} note={cam?.message} />;
  }

  const label = spokenSiteName(featureName);
  return (
    <div ref={ref} className={`scam${cam?.state === "live" ? " scam--live" : ""}`}>
      <div className="scam__bar" onPointerDown={onPointerDown} title="Hold and drag to move">
        <span className="scam__grip" aria-hidden="true">⠿</span>
        <span className="scam__where">{label} · camera</span>
        {cam?.cameraName && <span className="scam__cam" title="The camera's name in Protect">{cam.cameraName}</span>}
        <button type="button" className="vt-action" onClick={refresh}
          aria-label="Ask for a new picture" title="New picture">↻</button>
        <button type="button" className="vt-action" onClick={onClose}
          aria-label="Close camera" title="Close">✕</button>
      </div>
      {body}
    </div>
  );
}
