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
// A place may have several cameras (the Sukari main gate has four: the gate,
// its left and right sides, and the road heading in). The server lists them
// in `cameras`, in tile order, and they are drawn as the dashcam window draws
// a truck's channels: a 16:9 tile each, two across, any of them hidden from
// the strip above. Each live tile is its own stream from the relay, so a
// hidden tile is no element at all and costs nothing.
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

/** No first picture, or no new one, for this long reads as "no picture". */
const STALL_MS = 15_000;

/** What to say for each answer that is not a picture. */
const EMPTY = {
  no_camera:      "No camera on this place",
  offline:        "Camera offline",
  not_configured: "Site cameras not set up",
  unavailable:    "Camera console not answering",
};

const STATUS_TEXT = {
  connecting: "Connecting",
  live:       "Live",
  stopped:    "Stopped",
  stalled:    "No picture",
};

function Empty({ head, note }) {
  return (
    <div className="scam__stage">
      <div className="scam__empty">
        <span className="scam__empty-icon" aria-hidden="true">◎</span>
        <p className="scam__empty-head">{head}</p>
        {note && <p className="scam__empty-note">{note}</p>}
      </div>
    </div>
  );
}

/* Drawn, not glyphs or emoji: the tile tools must look the same on every system. */
function Icon({ name }) {
  return (
    <svg className="scam__tool-icon" viewBox="0 0 16 16" aria-hidden="true">
      {name === "stop" && <rect x="4" y="4" width="8" height="8" rx="1" />}
      {name === "play" && <path d="M5 3.5v9l7.5-4.5z" />}
      {name === "full" && (
        <path className="scam__tool-line" d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
      )}
    </svg>
  );
}

/** Full screen on the tile, so the caption and tools go with the picture. */
function useFullscreen() {
  const tileRef = useRef(null);
  const toggle = () => {
    const el = tileRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el.requestFullscreen?.();
  };
  return [tileRef, toggle];
}

/** The overlaid label, as on a dashcam tile: where, and what state it is in. */
function Caption({ status, name, children }) {
  return (
    <figcaption className="scam__caption">
      <span className={`scam__dot scam__dot--${status}`} aria-hidden="true" />
      {name}
      <span className="scam__status">{children}</span>
    </figcaption>
  );
}

/**
 * The still itself.
 *
 * The object URL is revoked when it is replaced and when the window closes —
 * a blob left behind holds its bytes for the life of the tab, and a gate
 * refreshed twenty times would hold twenty frames.
 */
function Still({ orgId, site, featureName, cameraLabel, name, nonce }) {
  const [state, setState] = useState({ url: null, status: "loading", at: null });
  const urlRef = useRef(null);
  const [tileRef, fullscreen] = useFullscreen();

  useEffect(() => {
    let dropped = false;
    setState((s) => ({ ...s, status: "loading" }));
    getSiteCameraStill({ orgId, site, featureName, label: cameraLabel })
      .then(({ url, retry }) => {
        if (dropped) { if (url) URL.revokeObjectURL(url); return; }
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setState({ url, status: retry ? "retry" : "ready", at: url ? new Date() : null });
      })
      .catch(() => { if (!dropped) setState({ url: null, status: "error", at: null }); });
    return () => { dropped = true; };
  }, [orgId, site, featureName, cameraLabel, nonce]);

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
  // When the still was fetched, not when the camera took it: the console does
  // not tell us, and a confident wrong timestamp on evidence is worse than a
  // modest true one.
  return (
    <figure ref={tileRef} className="scam__feed">
      <img className="scam__media" src={state.url} alt={`Still from the camera ${name}`} />
      <Caption status={state.status === "loading" ? "connecting" : "still"} name={name}>
        {state.status === "loading"
          ? "Asking for a newer still"
          : state.at && `Still, taken ${state.at.toLocaleTimeString()}`}
      </Caption>
      <div className="scam__tools">
        <button type="button" className="scam__tool" onClick={fullscreen}
          aria-label={`Full screen ${name}`} title="Full screen"><Icon name="full" /></button>
      </div>
    </figure>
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
 * factory link is a thing that will happen. One that opens and then stops
 * moving is judged by the clock, as the dashcam tiles are, after STALL_MS.
 */
function Live({ streamUrl, name, canStill }) {
  const [failed, setFailed] = useState(false);
  const [running, setRunning] = useState(true);
  const [status, setStatus] = useState("connecting");
  const lastFrameRef = useRef(Date.now());
  const [tileRef, fullscreen] = useFullscreen();

  useEffect(() => {
    if (!running) { setStatus("stopped"); return undefined; }
    setStatus("connecting");
    lastFrameRef.current = Date.now();
    const watch = setInterval(() => {
      if (Date.now() - lastFrameRef.current > STALL_MS) setStatus("stalled");
    }, 2000);
    return () => clearInterval(watch);
  }, [running, streamUrl]);

  if (failed) {
    return (
      <Empty head="The live picture did not arrive"
             note={canStill
               ? "Press ↻ to try again, or switch to Still."
               : "Press ↻ to try again."} />
    );
  }

  const onFrame = () => { lastFrameRef.current = Date.now(); setStatus("live"); };
  return (
    <figure ref={tileRef} className={`scam__feed scam__feed--${status}`}>
      {/* Stopped is no element at all: a paused live stream is a stale frame
          that looks current, and Play should dial the relay afresh. */}
      {running && (
        <video
          className="scam__media"
          src={streamUrl}
          autoPlay
          muted
          playsInline
          aria-label={`Live camera ${name}`}
          // autoPlay alone left the Sukari gate paused on its first frame:
          // React sets `muted` as a property, never the attribute, so the
          // autoplay check can see an unmuted video. Start it ourselves once
          // there is a frame; a refusal leaves the Play tool to do it.
          onCanPlay={(e) => { if (e.currentTarget.paused) e.currentTarget.play().catch(() => {}); }}
          onPlaying={onFrame}
          onTimeUpdate={onFrame}
          onWaiting={() => setStatus("connecting")}
          onError={() => setFailed(true)}
        />
      )}
      {status !== "live" && (
        <div className="scam__feed-note">
          {status === "connecting" && "Connecting to the camera"}
          {status === "stopped" && "Stopped"}
          {status === "stalled" && "No picture from this camera"}
        </div>
      )}
      <Caption status={status} name={name}>{STATUS_TEXT[status]}</Caption>
      <div className="scam__tools">
        <button type="button" className="scam__tool" onClick={() => setRunning((r) => !r)}
          aria-label={running ? `Stop ${name}` : `Play ${name}`} title={running ? "Stop" : "Play"}>
          <Icon name={running ? "stop" : "play"} />
        </button>
        <button type="button" className="scam__tool" onClick={fullscreen}
          aria-label={`Full screen ${name}`} title="Full screen"><Icon name="full" /></button>
      </div>
    </figure>
  );
}

/**
 * One camera's tile in a window of several: live if it can be, a still if it
 * cannot, and otherwise the camera's own state in words -- one camera of four
 * being offline is a tile that says so, not a window that fails.
 */
function Tile({ orgId, site, featureName, cam, name, mode, nonce }) {
  const live = cam.state === "live";
  const both = live && !!cam.streamUrl && !!cam.hasSnapshot;
  if (live && cam.streamUrl && !(both && mode === "still")) {
    return <Live key={nonce} streamUrl={cam.streamUrl} name={name} canStill={both} />;
  }
  if (live && cam.hasSnapshot) {
    return <Still orgId={orgId} site={site} featureName={featureName}
                  cameraLabel={cam.label} name={name} nonce={nonce} />;
  }
  return <Empty head={`${name}: ${EMPTY[cam.state] ?? EMPTY.unavailable}`} note={cam.message} />;
}

export default function SiteCameraWindow({ site, featureName, onClose }) {
  const { ref, onPointerDown } = useFloatingWindow({
    id: "site-camera",
    dock: "bottom-right",
  });
  const { orgId } = useFleetLiveShared();
  /** Bumped by ↻: the state is read again, the relay is dialled again and a new still is asked for. */
  const [nonce, setNonce] = useState(0);
  /** "live" or "still", when the camera offers both. */
  const [mode, setMode] = useState("live");
  /** Labels of the cameras taken off the grid from the strip, as the dashcam's channels are. */
  const [hidden, setHidden] = useState(() => new Set());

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

  const label = spokenSiteName(featureName);
  /** Several cameras on this place; null for one, which keeps the single-feed window. */
  const many = cam?.cameras?.length > 1 ? cam.cameras : null;
  const live = many ? many.some((c) => c.state === "live") : cam?.state === "live";
  const hasStream = many ? many.some((c) => c.state === "live" && c.streamUrl)
                         : live && !!cam.streamUrl;
  const both = many
    ? many.some((c) => c.state === "live" && c.streamUrl && c.hasSnapshot)
    : hasStream && !!cam.hasSnapshot;
  /** A tile's name: the camera's label, or the place's for its first and only-named one. */
  const tileName = (c) => c.label || label;
  const toggle = (l) => setHidden((h) => {
    const next = new Set(h);
    if (next.has(l)) next.delete(l); else next.add(l);
    return next;
  });

  let body;
  if (q.isPending) {
    body = <Empty head="Looking for a camera here" />;
  } else if (q.isError) {
    // A 404 is a server without the site-camera route yet, which is a
    // different thing from a console that will not answer.
    body = q.error?.status === 404
      ? <Empty head={EMPTY.not_configured} note="This server does not offer site cameras yet." />
      : <Empty head={EMPTY.unavailable} note="Try again in a minute." />;
  } else if (many) {
    const shown = many.filter((c) => !hidden.has(c.label));
    body = shown.length === 0 ? (
      <Empty head="Every camera is hidden" note="Choose one above to show it." />
    ) : (
      <div className={`scam__grid${shown.length > 1 ? " scam__grid--two" : ""}`}>
        {shown.map((c) => (
          <Tile key={c.label} orgId={orgId} site={site} featureName={featureName}
                cam={c} name={tileName(c)} mode={mode} nonce={nonce} />
        ))}
      </div>
    );
  } else if (hasStream && !(both && mode === "still")) {
    // Video first: it is the live thing, and it does not cross this server.
    // Keyed by the nonce so ↻ redials a stream that failed or stalled.
    body = <Live key={nonce} streamUrl={cam.streamUrl} name={label} canStill={both} />;
  } else if (live) {
    // Paired and connected, but no relay (or Still was chosen): a still is the honest picture.
    body = <Still orgId={orgId} site={site} featureName={featureName} name={label} nonce={nonce} />;
  } else {
    body = <Empty head={EMPTY[cam?.state] ?? EMPTY.unavailable} note={cam?.message} />;
  }

  return (
    <div ref={ref} className={`scam${live ? " scam--live" : ""}${many ? " scam--many" : ""}`}>
      <div className="scam__bar" onPointerDown={onPointerDown} title="Hold and drag to move">
        <span className="scam__grip" aria-hidden="true">⠿</span>
        <span className="scam__where">{label} · camera</span>
        <button type="button" className="vt-action" onClick={refresh}
          aria-label="Ask for a new picture" title="New picture">↻</button>
        <button type="button" className="vt-action" onClick={onClose}
          aria-label="Close camera" title="Close">✕</button>
      </div>
      {cam && (both || many || cam.cameraName) && (
        <div className="scam__controls">
          {many && (
            <div className="scam__seg" role="group" aria-label="Cameras">
              {many.map((c) => (
                <button key={c.label} type="button" className="scam__seg-btn"
                  aria-pressed={!hidden.has(c.label)} onClick={() => toggle(c.label)}
                  title={hidden.has(c.label) ? "Show this camera" : "Hide this camera"}>
                  {tileName(c)}
                </button>
              ))}
            </div>
          )}
          {both && (
            <div className="scam__seg" role="group" aria-label="Picture">
              <button type="button" className="scam__seg-btn" aria-pressed={mode === "live"}
                onClick={() => setMode("live")} title="Live video from the relay">Live</button>
              <button type="button" className="scam__seg-btn" aria-pressed={mode === "still"}
                onClick={() => setMode("still")} title="One still, asked for now">Still</button>
            </div>
          )}
          {!many && cam.cameraName && (
            <span className="scam__cam" title="The camera's name in Protect">{cam.cameraName}</span>
          )}
        </div>
      )}
      {body}
    </div>
  );
}
