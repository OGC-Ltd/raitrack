// The Dashcam row on a unit's Faults tab, from the server's dashcam-status
// (fleet-server modules/camera). Kept pure so the wording can be changed and
// tested without the panel.
//
// A dashcam is powered from the ignition, so a parked truck's camera is
// offline BY DESIGN — it is not a fault, and the row must not imply one
// (operator, 2026-12-07, after a flagged unit streamed live from both
// cameras). What matters is when VSS last SAW it, which the server gives us
// as lastOnlineAt. Same thinking as the Dashcam Health report, fleet-server
// #230.
//
//   connected now                        Reporting      ok
//   seen within SEEN_DAYS, off now       Reported       none   — just parked
//   not seen for longer than that        Not working    alert  — a real fault
//   nothing paired                       Not fitted     none   — an answer
//   VSS not set up / not answering       Unavailable    none

/** Not heard from for this long and it has genuinely stopped (fleet-server SEEN_DAYS). */
export const SEEN_DAYS = 7;

/** 5 December at 16:59, in Nairobi time. Dates come from the server as ISO. */
const DMY = new Intl.DateTimeFormat('en-KE', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  hour12: false, timeZone: 'Africa/Nairobi',
});

export function dashcamWhen(iso) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return DMY.format(ms).replace(',', '');
}

/** "3 cameras", "1 camera", null when none are known. */
export function cameraCount(channels) {
  const n = Array.isArray(channels) ? channels.length : 0;
  return n ? `${n} camera${n === 1 ? '' : 's'}` : null;
}

const join = (...parts) => parts.filter(Boolean).join(' · ') || null;

/**
 * @param {object|null} d the dashcam-status payload, or null while loading
 * @returns {{name: string, icon: string, state: string, tone: string, sub: string|null}}
 */
export function dashcamCheck(d) {
  // `last`: the dashcam sits at the foot of the checks whatever its state
  // (operator, 2026-12-07: "we should put the last row, not the second").
  // `note`: its VSS device id, opposite the name, instead of a line of its own.
  const base = {
    name: 'Dashcam', icon: 'ti-device-cctv', last: true,
    note: d?.fitted && d.deviceId ? `Device ${d.deviceId}` : null,
    noteTitle: d?.deviceName || null,
  };

  if (!d) return { ...base, state: 'Checking…', tone: 'none', sub: null };

  if (d.state === 'not_configured') {
    return { ...base, state: 'Not set up', tone: 'none', sub: 'No video service on this server' };
  }

  // Nothing paired in VSS: say so plainly, in grey. Not a fault.
  if (!d.fitted) {
    return {
      ...base, state: 'Not fitted', tone: 'none',
      sub: d.state === 'unavailable' ? 'Could not reach the video server' : 'No dashcam on this vehicle',
    };
  }

  const cams = cameraCount(d.channels);
  const alarm = dashcamWhen(d.lastAlarmAt);
  const lastAlarm = alarm ? `last alarm ${alarm}` : 'no alarms recorded';

  // Fitted, but VSS would not say how it is doing. We still know the last alarm.
  if (d.state === 'unavailable') {
    return { ...base, state: 'Unavailable', tone: 'none', sub: join(cams, lastAlarm, 'video server not answering') };
  }

  if (d.state === 'offline') {
    const seenMs = d.lastOnlineAt ? Date.parse(d.lastOnlineAt) : NaN;
    const days = Number.isFinite(seenMs) ? (Date.now() - seenMs) / 86_400_000 : null;
    const seen = dashcamWhen(d.lastOnlineAt);

    // Not heard from in over a week: the camera has stopped working.
    if (days == null || days > SEEN_DAYS) {
      return {
        ...base, state: 'Not working', tone: 'alert',
        sub: join(seen ? `last connected ${seen}` : 'never connected', cams, lastAlarm),
      };
    }
    // Seen recently, off right now: the truck is parked. Not a fault.
    return {
      ...base, state: 'Reported', tone: 'none',
      sub: join(`last connected ${seen}`, cams, lastAlarm),
    };
  }

  return { ...base, state: 'Reporting', tone: 'ok', sub: join(cams, lastAlarm) };
}
