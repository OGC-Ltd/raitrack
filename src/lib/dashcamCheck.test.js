import { describe, it, expect } from 'vitest';
import { dashcamCheck, dashcamWhen, cameraCount } from './dashcamCheck';
import { bySeverity } from '../components/layout/FaultsParts';

// KDL 237X as the server reports it: offline since 5 Dec, 3 cameras,
// last alarm the collision wake-up that morning.
const FITTED = {
  fitted: true, state: 'offline', deviceId: '73225699', deviceName: 'SUKARI - KDL 237X',
  channels: [{ no: 1, name: 'INCAB' }, { no: 2, name: 'ROAD' }, { no: 3, name: 'DMS' }],
  accessMode: -1,
  lastOnlineAt: '2026-12-05T13:59:43.000Z',
  lastOfflineAt: '2026-12-05T14:44:27.000Z',
  lastAlarmAt: '2026-12-05T02:41:00.000Z',
  lastAlarmLabel: 'Wake-up: wake on Collision',
  message: null,
};

describe('dashcamWhen', () => {
  it('reads times in Nairobi, not the browser’s zone', () => {
    expect(dashcamWhen('2026-12-05T13:59:43.000Z')).toBe('5 Dec 16:59');
  });
  it('has nothing to say about a missing or broken time', () => {
    expect(dashcamWhen(null)).toBeNull();
    expect(dashcamWhen('not a date')).toBeNull();
  });
});

describe('cameraCount', () => {
  it('counts the cameras, singular and plural', () => {
    expect(cameraCount([1, 2, 3])).toBe('3 cameras');
    expect(cameraCount([1])).toBe('1 camera');
  });
  it('says nothing when there are none', () => {
    expect(cameraCount([])).toBeNull();
    expect(cameraCount(undefined)).toBeNull();
  });
});

describe('dashcamCheck — fitted', () => {
  it('shows a connected dashcam as reporting', () => {
    const c = dashcamCheck({ ...FITTED, state: 'live', accessMode: 5 });
    expect(c).toMatchObject({ name: 'Dashcam', state: 'Reporting', tone: 'ok' });
    expect(c.sub).toBe('3 cameras · last alarm 5 Dec 05:41');
  });

  // A dashcam runs off the ignition, so "offline now" is usually a parked
  // truck, not a fault. What matters is when VSS last saw it.
  it('calls a camera seen today but off now "Reported", not a fault', () => {
    const justNow = new Date(Date.now() - 2 * 3600_000).toISOString();
    const c = dashcamCheck({ ...FITTED, lastOnlineAt: justNow });
    expect(c).toMatchObject({ state: 'Reported', tone: 'none' });
    expect(c.sub).toContain('last connected');
  });

  it('still calls it "Reported" a few days on — trucks sit over a weekend', () => {
    const c = dashcamCheck({ ...FITTED, lastOnlineAt: new Date(Date.now() - 5 * 86_400_000).toISOString() });
    expect(c.state).toBe('Reported');
    expect(c.tone).toBe('none');
  });

  it('calls a camera unseen for over a week "Not working" — a real fault', () => {
    const c = dashcamCheck({ ...FITTED, lastOnlineAt: new Date(Date.now() - 40 * 86_400_000).toISOString() });
    expect(c).toMatchObject({ state: 'Not working', tone: 'alert' });
    expect(c.sub).toContain('last connected');
  });

  it('calls it "Not working" when VSS has never seen it connect', () => {
    const c = dashcamCheck({ ...FITTED, lastOnlineAt: null });
    expect(c).toMatchObject({ state: 'Not working', tone: 'alert' });
    expect(c.sub).toContain('never connected');
  });

  it('says plainly when a fitted dashcam has never sent an alarm', () => {
    const c = dashcamCheck({ ...FITTED, state: 'live', lastAlarmAt: null, lastAlarmLabel: null });
    expect(c.sub).toBe('3 cameras · no alarms recorded');
  });

  it('still reports the last alarm when the video server is silent', () => {
    const c = dashcamCheck({ ...FITTED, state: 'unavailable', accessMode: null });
    expect(c).toMatchObject({ state: 'Unavailable', tone: 'none' });
    expect(c.sub).toContain('last alarm 5 Dec 05:41');
    expect(c.sub).toContain('video server not answering');
  });
});

describe('dashcamCheck — not fitted', () => {
  const NONE = { fitted: false, state: 'no_camera', deviceId: null, channels: [], lastAlarmAt: null, message: null };

  it('says not fitted, in grey — it is an answer, not a fault', () => {
    expect(dashcamCheck(NONE)).toMatchObject({
      state: 'Not fitted', tone: 'none', sub: 'No dashcam on this vehicle',
    });
  });

  it('does not claim "not fitted" when the video server could not be reached', () => {
    const c = dashcamCheck({ ...NONE, state: 'unavailable' });
    expect(c.sub).toBe('Could not reach the video server');
  });

  it('says when the server has no video service at all', () => {
    const c = dashcamCheck({ ...NONE, state: 'not_configured' });
    expect(c).toMatchObject({ state: 'Not set up', tone: 'none' });
  });

  it('shows a waiting row while the tab is still loading', () => {
    expect(dashcamCheck(null)).toMatchObject({ state: 'Checking…', tone: 'none' });
  });
});

describe('the device id', () => {
  it('rides in the row, opposite the name, not on a line of its own', () => {
    const c = dashcamCheck(FITTED);
    expect(c.note).toBe('Device 73225699');
    expect(c.noteTitle).toBe('SUKARI - KDL 237X');
  });
  it('is absent when nothing is fitted', () => {
    expect(dashcamCheck({ fitted: false, state: 'no_camera', channels: [] }).note).toBeNull();
    expect(dashcamCheck(null).note).toBeNull();
  });
});

describe('where the row sits', () => {
  const row = (name, tone) => ({ name, tone });

  it('stays at the foot of the list even when it needs attention', () => {
    const items = [
      row('Fuel probe', 'warn'), row('GPS tracker', 'ok'),
      dashcamCheck(FITTED),                       // 'warn': would sort second
      row('Odometer', 'none'),
    ];
    expect(bySeverity(items).map(c => c.name)).toEqual(
      ['Fuel probe', 'GPS tracker', 'Odometer', 'Dashcam'],
    );
  });

  it('stays last when it is the worst thing on the unit', () => {
    const items = [dashcamCheck({ ...FITTED, state: 'unavailable' }), row('Fuel probe', 'alert'), row('Odometer', 'none')];
    expect(bySeverity(items).map(c => c.name).at(-1)).toBe('Dashcam');
  });

  it('leaves the other rows in severity order', () => {
    const items = [row('Odometer', 'none'), row('Fuel probe', 'alert'), dashcamCheck(FITTED), row('GPS tracker', 'ok')];
    expect(bySeverity(items).map(c => c.name)).toEqual(
      ['Fuel probe', 'GPS tracker', 'Odometer', 'Dashcam'],
    );
  });
});
