import { describe, it, expect } from 'vitest';
import {
  behaviourRows, behaviourDayRows, vehicleCount, overspeedRows, nightRows, utilisationRows, sections, summariseWindows,
  nightWindows, shiftPeriod, hourColumns, presetRange, peakFix, daysCovering, fromLocalInput, toLocalInput, fleetDay, minutesWords, periodWords,
} from './fleetReports';
import { scopeUnits, groupsFor, unitKey, vehicleKeys } from './fleetGroups';

const at = (s) => Date.parse(`${s}+03:00`);

const vehicles = [
  { id: 'VS - Menengai - KCS 082M', vehicleId: 'v1', regPlate: 'KCS 082M' },
  { id: 'CPO - KCN 901F', vehicleId: 'v2' },
  { id: 'CPO - KCN 901F-CAMERA', vehicleId: 'v3' },
  { id: 'RAIMDF - FL 01', vehicleId: 'v4' },
  { id: 'OTHER - KAA 111A', vehicleId: 'v5' },
];
const groups = [
  { name: 'Van Sales', units: [['KCS 082M', 'Hino'], ['KDE 999X', 'Hino']] },
  { name: 'Tankers', units: [['KCN 901F', 'Tanker', 0]] },
  { name: 'RAI MDF Equipment', units: [['FL 01', 'Forklift']] },
];

describe('groups', () => {
  it('reports only the listed units, under their group', () => {
    const { units, missing } = scopeUnits(vehicles, groups);
    expect(units.map((u) => [u.plate, u.group])).toEqual([['KCS 082M', 'Van Sales'], ['KCN 901F', 'Tankers'], ['FL 01', 'RAI MDF Equipment']]);
    expect(missing).toEqual([{ plate: 'KDE 999X', group: 'Van Sales' }]);
  });

  it('keeps a truck with two trackers as one unit', () => {
    const { units } = scopeUnits(vehicles, groups, 'Tankers');
    expect(units).toHaveLength(1);
    expect(units[0].vehicles.map((v) => v.vehicleId)).toEqual(['v2', 'v3']);
  });

  it('without a list, every unit is reported, one group', () => {
    const { units } = scopeUnits(vehicles, null);
    expect(units.map((u) => u.plate)).toEqual(['KCS 082M', 'KCN 901F', 'RAIMDF - FL 01', 'KAA 111A']);
    expect(units[1].vehicles).toHaveLength(2);
  });

  it('Menengai has its list; others do not', () => {
    expect(groupsFor('MENENGAI').map((g) => g.name)).toEqual(
      ['Tankers', 'Finished Goods', 'Van Sales', 'Light Vehicles', 'Equipment', 'Farm Equipment', 'RAI MDF FG', 'RAI MDF Equipment']);
    expect(groupsFor('SUKARI')).toBeNull();
    expect(unitKey('kcs 082m')).toBe('KCS082M');
    expect(vehicleKeys({ id: 'RAIMDF - FL 01' }).has('FL01')).toBe(true);
  });
});

describe('fleet time', () => {
  it('presets', () => {
    const now = at('2026-11-01T13:00:00');
    expect(presetRange('yesterday', now)).toEqual({ from: at('2026-10-31T00:00:00'), to: at('2026-11-01T00:00:00') });
    expect(presetRange('lastNight', now)).toEqual({ from: at('2026-10-31T12:00:00'), to: at('2026-11-01T12:00:00') });
    // Seven whole days, ending at today's midnight
    expect(presetRange('lastWeek', now)).toEqual({ from: at('2026-10-25T00:00:00'), to: at('2026-11-01T00:00:00') });
  });

  it('night windows cut the period to 22:00–04:00, across midnight', () => {
    const w = nightWindows(at('2026-10-31T12:00:00'), at('2026-11-01T12:00:00'));
    expect(w).toEqual([[at('2026-10-31T22:00:00'), at('2026-11-01T04:00:00')]]);
    const two = nightWindows(at('2026-10-30T00:00:00'), at('2026-11-01T00:00:00'));
    expect(two).toEqual([
      [at('2026-10-30T00:00:00'), at('2026-10-30T04:00:00')],
      [at('2026-10-30T22:00:00'), at('2026-10-31T04:00:00')],
      [at('2026-10-31T22:00:00'), at('2026-11-01T00:00:00')],
    ]);
  });

  it('hour columns follow the period, or the whole day for longer ones', () => {
    expect(hourColumns(at('2026-11-01T06:00:00'), at('2026-11-01T09:30:00'))).toEqual([6, 7, 8, 9]);
    expect(hourColumns(at('2026-10-30T00:00:00'), at('2026-11-01T00:00:00'))).toHaveLength(24);
  });

  it('days, inputs', () => {
    expect(daysCovering(at('2026-10-31T19:00:00'), at('2026-11-01T05:00:00'))).toEqual(['2026-10-31', '2026-11-01']);
    expect(fromLocalInput(toLocalInput(at('2026-11-01T05:00:00')))).toBe(at('2026-11-01T05:00:00'));
    expect(fleetDay(at('2026-11-01T00:30:00'))).toBe('2026-11-01');
    expect(minutesWords(125)).toBe('2 h 05 min');
  });
});

describe('driver conduct', () => {
  const day = { from: at('2026-11-01T00:00:00'), to: at('2026-11-02T00:00:00') };
  const ev = (vehicleId, ts, alertType = 'HARSH_ACCELERATION') => ({ vehicleId, alertType, ts: new Date(at(ts)).toISOString() });
  const alarm = (vehicleId, ts, code) => ({ vehicleId, code, occurredMs: at(ts) });
  const withDrivers = vehicles.map((v) => (v.vehicleId === 'v1' ? { ...v, driver: 'Osero Monari' } : v));
  const { units } = scopeUnits(withDrivers, groups);

  it('counts the four kinds per vehicle, with its driver', () => {
    const rows = behaviourRows(units, [
      ev('v1', '2026-11-01T06:10:00'), ev('v1', '2026-11-01T06:50:00'), ev('v1', '2026-11-01T08:00:00', 'HARSH_BRAKING'),
      ev('v5', '2026-11-01T07:00:00'),                  // not on the list
      ev('v1', '2026-10-31T23:00:00'),                  // outside the period
    ], [
      alarm('v1', '2026-11-01T09:00:00', 125), alarm('v1', '2026-11-01T09:30:00', 51),   // no seatbelt
      alarm('v1', '2026-11-01T10:00:00', 116),                                            // on phone
      alarm('v1', '2026-11-01T10:05:00', 999),                                            // another alarm: not counted
    ], day);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accel: 2, brake: 1, seatbelt: 2, phone: 1, total: 6, driver: 'Osero Monari', dashcam: true, suspect: false });
  });

  it('counts harsh cornering from the Movements events, in the total', async () => {
    const { cornerAsHarsh } = await import('./fleetReports');
    const turns = cornerAsHarsh([
      { kind: 'cornering', vehicleId: 'v1', plate: 'KCS 082M', at: at('2026-11-01T07:15:00') },
      { kind: 'cornering', vehicleId: 'v1', plate: 'KCS 082M', at: at('2026-11-01T07:40:00') },
      { kind: 'braking', vehicleId: 'v1', at: at('2026-11-01T07:41:00') },               // not a turn: read from the feed
    ]);
    expect(turns.map((e) => e.alertType)).toEqual(['HARSH_CORNERING', 'HARSH_CORNERING']);
    const rows = behaviourRows(units, [ev('v1', '2026-11-01T06:10:00'), ...turns], [], day);
    expect(rows[0]).toMatchObject({ accel: 1, corner: 2, total: 3 });
  });

  it('finds when the cameras stopped sending seatbelt alarms, and nothing where they did not', async () => {
    const { seatbeltStop } = await import('./fleetReports');
    const to = at('2026-12-01T00:00:00');
    const belts = Array.from({ length: 20 }, (_, i) => alarm('v1', `2026-11-${String(i % 18 + 1).padStart(2, '0')}T20:00:00`, 125));
    const phone = alarm('v1', '2026-11-25T09:00:00', 116);
    expect(seatbeltStop([...belts, phone], to)).toBe(at('2026-11-18T20:00:00'));
    expect(seatbeltStop(belts, to)).toBeNull();                                                  // no alarm of any kind after: the cameras were off
    expect(seatbeltStop([...belts, phone, alarm('v1', '2026-11-28T09:00:00', 125)], to)).toBeNull();
    expect(seatbeltStop([...belts.slice(0, 5), phone], to)).toBeNull();                          // too few to tell
  });

  it('finds the days no seatbelt alarm came, also where they came back before the end', async () => {
    const { seatbeltGap } = await import('./fleetReports');
    const to = at('2026-12-01T00:00:00');
    const belts = Array.from({ length: 40 }, (_, i) => alarm('v1', `2026-11-${String(i % 18 + 1).padStart(2, '0')}T20:00:00`, 125));
    const phone = alarm('v1', '2026-11-25T09:00:00', 116);
    const back = alarm('v1', '2026-11-30T21:13:00', 125);
    expect(seatbeltGap([...belts, phone], to)).toEqual({ from: at('2026-11-18T20:00:00'), to: null });
    expect(seatbeltGap([...belts, phone, back], to)).toEqual({ from: at('2026-11-18T20:00:00'), to: at('2026-11-30T21:13:00') });
    expect(seatbeltGap([...belts, back], to)).toBeNull();                                        // nothing at all in between: the cameras were off
    expect(seatbeltGap([...belts.slice(0, 5), phone, back], to)).toBeNull();                     // too few to tell
    expect(seatbeltGap([...belts, alarm('v1', '2026-11-20T09:00:00', 116), alarm('v1', '2026-11-22T09:00:00', 125)], at('2026-11-23T00:00:00'))).toBeNull();
    // a fleet with an alarm a day is often quiet for a week
    const few = Array.from({ length: 22 }, (_, i) => alarm('v1', `2026-11-${String(i + 1).padStart(2, '0')}T20:00:00`, 125));
    expect(seatbeltGap([...few, phone, alarm('v1', '2026-11-29T20:00:00', 125)], to)).toBeNull();
  });

  it('counts no seatbelt by day as its own figure, inside the dashcam count', () => {
    // The monthly report follows this one breach week by week (3 Dec 2026), so it is counted apart
    const two = { from: at('2026-11-01T00:00:00'), to: at('2026-11-03T00:00:00') };
    const rows = behaviourRows(units, [], [
      alarm('v1', '2026-11-01T09:00:00', 125),   // no seatbelt
      alarm('v1', '2026-11-01T10:00:00', 51),    // no seatbelt again
      alarm('v1', '2026-11-02T09:00:00', 116),   // on the phone: dashcam, not belt
    ], two);
    const v1 = rows.find((r) => r.unit.plate === 'KCS 082M');
    expect(v1).toMatchObject({ seatbelt: 2, phone: 1 });
    expect(v1.days).toEqual({ '2026-11-01': { harsh: 0, dashcam: 2, belt: 2, phone: 0 }, '2026-11-02': { harsh: 0, dashcam: 1, belt: 0, phone: 1 } });
    // belt is a part of dashcam, never added to it
    for (const d of Object.values(v1.days)) expect(d.belt).toBeLessThanOrEqual(d.dashcam);
  });

  it('counts each fleet day, adding up to the row (the stats cards’ trends, 25 Nov 2026)', () => {
    const two = { from: at('2026-11-01T00:00:00'), to: at('2026-11-03T00:00:00') };
    const rows = behaviourRows(units, [
      ev('v1', '2026-11-01T06:10:00'), ev('v1', '2026-11-02T00:30:00', 'HARSH_BRAKING'),
      // one truck through two units: the day counts follow the unit the row takes
      ev('v2', '2026-11-01T07:00:00'), ev('v3', '2026-11-01T07:00:00'), ev('v3', '2026-11-02T07:30:00'),
    ], [alarm('v1', '2026-11-02T09:00:00', 116), alarm('v2', '2026-11-02T09:00:00', 116)], two);
    const v1 = rows.find((r) => r.unit.plate === 'KCS 082M');
    // `belt` is no-seatbelt alone, part of `dashcam` and never added to it (alarm 116 is a phone
    // alarm, so it counts in dashcam and not in belt)
    expect(v1.days).toEqual({ '2026-11-01': { harsh: 1, dashcam: 0, belt: 0, phone: 0 }, '2026-11-02': { harsh: 1, dashcam: 1, belt: 0, phone: 1 } });
    const truck = rows.find((r) => r.unit.plate === 'KCN 901F');
    // v2's phone alarm counts though the list says no dashcam, in its days too (2 Jan 2027)
    expect(truck).toMatchObject({ accel: 2, phone: 1, total: 3 });
    expect(truck.days).toEqual({ '2026-11-01': { harsh: 1, dashcam: 0, belt: 0, phone: 0 }, '2026-11-02': { harsh: 1, dashcam: 1, belt: 0, phone: 1 } });
    for (const r of rows) {
      const days = Object.values(r.days).reduce((t, d) => t + d.harsh + d.dashcam, 0);
      expect(days).toBe(r.total);
    }
  });

  it('a truck reporting through two units is counted once', () => {
    const rows = behaviourRows(units, [ev('v2', '2026-11-01T07:00:00'), ev('v3', '2026-11-01T07:00:00'), ev('v3', '2026-11-01T07:30:00')], [], day);
    expect(rows.map((r) => [r.unit.plate, r.accel])).toEqual([['KCN 901F', 2]]);
  });

  it('a vehicle listed without a dashcam, and sending no alarms, has no seatbelt or phone count', () => {
    const [r] = behaviourRows(units, [ev('v2', '2026-11-01T07:00:00')], [], day);
    expect(r).toMatchObject({ dashcam: false, total: 1 });
    const none = behaviourRows(units, [ev('v1', '2026-11-01T07:00:00')], [alarm('v1', '2026-11-01T08:00:00', 116)], { ...day, dashcams: false });
    expect(none[0]).toMatchObject({ dashcam: false, total: 1 });
  });

  it('counts the camera alarms of a vehicle the list says has no dashcam (KCN 912F, 1 Jan 2027)', () => {
    const alarms = [alarm('v2', '2026-11-01T08:00:00', 125), alarm('v2', '2026-11-01T09:00:00', 123)];
    const [r] = behaviourRows(units, [], alarms, day);
    expect(r).toMatchObject({ dashcam: true, seatbelt: 1, covered: 1, phone: 0, total: 2 });
    expect(Object.values(r.days)).toEqual([{ harsh: 0, dashcam: 2, belt: 1, phone: 0 }]);
    // An operator's entry of the same incident is still that alarm, not a second one
    const [both] = behaviourRows(units, [], alarms, { ...day, logged: [{ id: 'x', kind: 'seatbelt', at: at('2026-11-01T08:02:00'), vehicleId: 'v2' }] });
    expect(both).toMatchObject({ seatbelt: 1, total: 2, logged: 0 });
  });

  it('flags a count no driver could make', () => {
    const many = Array.from({ length: 150 }, (_, i) => ev('v1', `2026-11-01T10:${String(i % 60).padStart(2, '0')}:00`));
    const [r] = behaviourRows(units, many, [], day);
    expect(r.suspect).toBe(true);
  });
  it('counts covered cameras from the dashcam', () => {
    const [r] = behaviourRows(units, [], [alarm('v1', '2026-11-01T09:00:00', 123), alarm('v1', '2026-11-01T09:10:00', 3)], day);
    expect(r).toMatchObject({ covered: 2, total: 2 });
  });

  it('adds what operators logged, once when the camera caught it too', () => {
    const log = (kind, ts, plate = 'KCS 082M') => ({ id: `${kind}${ts}`, kind, at: at(ts), plate, vehicleId: null });
    const rows = behaviourRows(units, [], [alarm('v1', '2026-11-01T14:55:00', 116)], { ...day, logged: [
      log('phone', '2026-11-01T14:56:00'),   // the same incident as the 14:55 alarm
      log('phone', '2026-11-01T16:00:00'),   // a second one, no alarm
      log('covered', '2026-11-01T12:00:00'),
      log('other', '2026-11-01T12:30:00'),   // listed, not counted
      log('phone', '2026-10-30T12:00:00'),   // outside the period
    ] });
    expect(rows[0]).toMatchObject({ phone: 2, covered: 1, logged: 2, total: 3 });
    expect(rows.logged.map((e) => [e.kind, e.matched, e.counted])).toEqual([
      ['covered', false, true], ['other', false, false], ['phone', true, false], ['phone', false, true]]);
  });

  it('an operator entry counts even on a vehicle with no dashcam', () => {
    const [r] = behaviourRows(units, [], [], { ...day, logged: [{ id: 'x', kind: 'seatbelt', at: at('2026-11-01T10:00:00'), vehicleId: 'v2' }] });
    expect(r).toMatchObject({ dashcam: false, seatbelt: 1, total: 1 });
  });

  it('knows when the last no-seatbelt or on-phone incident happened, for a WhatsApp share', () => {
    const [r] = behaviourRows(units, [ev('v1', '2026-11-01T15:00:00')], [
      alarm('v1', '2026-11-01T09:00:00', 125), alarm('v1', '2026-11-01T11:30:00', 116),
      alarm('v1', '2026-11-01T12:00:00', 999),   // not a breach kind
    ], day);
    expect(r.lastBreachAt).toBe(at('2026-11-01T11:30:00'));
    const [harshOnly] = behaviourRows(units, [ev('v1', '2026-11-01T15:00:00')], [], day);
    expect(harshOnly.lastBreachAt).toBeNull();
  });

  it('a row per vehicle per day, adding up to the period, with the case id as its key', () => {
    const two = { from: at('2026-11-01T00:00:00'), to: at('2026-11-03T00:00:00') };
    const harsh = [ev('v1', '2026-11-01T06:10:00'), ev('v1', '2026-11-02T07:00:00'), ev('v1', '2026-11-02T08:00:00', 'HARSH_BRAKING')];
    const alarms = [alarm('v1', '2026-11-02T09:00:00', 116)];
    const rows = behaviourDayRows(units, harsh, alarms, two);
    expect(rows.map((r) => [r.day, r.accel, r.brake, r.phone])).toEqual([['2026-11-01', 1, 0, 0], ['2026-11-02', 1, 1, 1]]);
    expect(rows.map((r) => r.key)).toEqual([`${rows[0].unit.key}|2026-11-01`, `${rows[0].unit.key}|2026-11-02`]);
    const whole = behaviourRows(units, harsh, alarms, two);
    expect(rows.reduce((t, r) => t + r.total, 0)).toBe(whole.reduce((t, r) => t + r.total, 0));
    expect(vehicleCount(rows)).toBe(1);
  });
});

describe('overspeeding over 5 seconds', () => {
  const { units } = scopeUnits(vehicles, groups);
  it('counts only unbroken overspeeds longer than 5 seconds, with their distance', () => {
    const rows = overspeedRows(units, new Map([
      ['v1', [
        { durationSec: 301, distanceM: 7_500, peakKmh: 92, limitKmh: 80, driverName: 'Osero' },
        { durationSec: 5, distanceM: 120, peakKmh: 99, limitKmh: 80 },       // exactly 5 s: out
        { durationSec: 600, distanceM: 15_000, peakKmh: 88, limitKmh: 80 },
      ]],
      ['v4', [{ durationSec: 4, distanceM: 70, peakKmh: 70, limitKmh: 60 }]],
    ]));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ count: 2, seconds: 901, km: 22.5, peakKmh: 92, driver: 'Osero' });
  });

  it('keeps the top overspeed, and finds the reading it peaked on', () => {
    const [row] = overspeedRows(units, new Map([['v1', [
      { durationSec: 60, peakKmh: 88, limitKmh: 80, startedAt: '2026-11-01T07:00:00Z', endedAt: '2026-11-01T07:01:00Z' },
      { durationSec: 90, peakKmh: 97, limitKmh: 80, startedAt: '2026-11-01T09:00:00Z', endedAt: '2026-11-01T09:01:30Z', peakLat: -0.3, peakLng: 36.02 },
    ]]]));
    expect(row.peak).toMatchObject({ vehicleId: 'v1', peakKmh: 97, startedAt: Date.parse('2026-11-01T09:00:00Z'), lat: -0.3, lng: 36.02 });
    const t0 = row.peak.startedAt;
    const pings = [
      { t: t0 - 30_000, speedKmh: 120, lat: -0.3, lng: 36 },       // before the overspeed: not it
      { t: t0 + 15_000, speedKmh: 92, lat: -0.3, lng: 36.01 },
      { t: t0 + 30_000, speedKmh: 97, lat: -0.3, lng: 36.03 },
      { t: t0 + 45_000, speedKmh: 97, lat: -0.3, lng: 36.02 },     // as fast, and where the peak was recorded
      { t: t0 + 60_000, speedKmh: null, lat: -0.3, lng: 36.04 },
    ];
    expect(peakFix(pings, row.peak)).toEqual({ at: t0 + 45_000, kmh: 97 });
    expect(peakFix([], row.peak)).toBeNull();
    expect(peakFix(pings, null)).toBeNull();
  });
});

describe('distance inside windows', () => {
  // A unit moving east at about 60 km/h, a reading a minute.
  const pings = (from, n) => Array.from({ length: n }, (_, i) => ({ t: from + i * 60_000, lat: -0.3, lng: 36 + i * 0.009, speedKmh: 60, engineOn: true }));
  it('counts only what falls inside each window', () => {
    const p = pings(at('2026-10-31T18:00:00'), 180); // 18:00 → 21:00
    const all = summariseWindows(p, [[at('2026-10-31T18:00:00'), at('2026-10-31T21:00:00')]]);
    const night = summariseWindows(p, [[at('2026-10-31T19:00:00'), at('2026-10-31T21:00:00')]]);
    expect(all.km).toBeGreaterThan(170);
    expect(night.km / all.km).toBeGreaterThan(0.64);
    expect(night.km / all.km).toBeLessThan(0.69);
  });

  it('keeps the first and last moving reading, and the nights it moved in', () => {
    // Parked 22:00–22:29, moving 22:30–23:09, parked again to 23:30
    const night1 = [
      ...pings(at('2026-10-31T22:00:00'), 30).map((p) => ({ ...p, speedKmh: 0 })),
      ...pings(at('2026-10-31T22:30:00'), 40),
      ...pings(at('2026-10-31T23:10:00'), 20).map((p) => ({ ...p, speedKmh: 0 })),
    ];
    const one = [[at('2026-10-31T22:00:00'), at('2026-11-01T04:00:00')]];
    const s = summariseWindows(night1, one);
    expect([s.firstMovingAt, s.latestMovingAt]).toEqual([at('2026-10-31T22:30:00'), at('2026-10-31T23:09:00')]);
    expect([s.nights, s.movingNights]).toEqual([1, 1]);

    // A second night with movement, and a third with one lone fast reading (not movement)
    const night2 = pings(at('2026-11-02T01:00:00'), 10);
    const lone = [{ t: at('2026-11-03T02:00:00'), lat: -0.3, lng: 36, speedKmh: 80 }];
    const three = [one[0], [at('2026-11-01T22:00:00'), at('2026-11-02T04:00:00')], [at('2026-11-02T22:00:00'), at('2026-11-03T04:00:00')]];
    const m = summariseWindows([...night1, ...night2, ...lone], three);
    expect([m.firstMovingAt, m.latestMovingAt]).toEqual([at('2026-10-31T22:30:00'), at('2026-11-02T01:09:00')]);
    expect([m.nights, m.movingNights]).toEqual([3, 2]);

    const still = summariseWindows(night1.map((p) => ({ ...p, speedKmh: 0 })), one);
    expect([still.firstMovingAt, still.latestMovingAt, still.movingNights]).toEqual([null, null, 0]);
  });

  it('night lists movers only; utilisation lists everyone, idle units included', () => {
    const { units } = scopeUnits(vehicles, groups);
    const per = new Map([['v1', { km: 120, movingMin: 140, engineOnMin: 160, idleMin: 20, readings: 300 }],
                         ['v2', { km: 0.1, readings: 50 }], ['v3', { km: 0, readings: 0 }]]);
    expect(nightRows(units, per).map((r) => r.unit.plate)).toEqual(['KCS 082M']);
    const u = utilisationRows(units, per);
    expect(u.map((r) => [r.unit.plate, r.km, r.noData])).toEqual([['FL 01', 0, true], ['KCN 901F', 0.1, false], ['KCS 082M', 120, false]]);   // A–Z by plate
    const s = sections(u, groups.map((g) => g.name), (r) => r.km);
    expect(s.map((x) => [x.name, x.rows.length, x.total])).toEqual([['Van Sales', 1, 120], ['Tankers', 1, 0.1], ['RAI MDF Equipment', 1, 0]]);
  });
});

describe('fuel in the utilisation report', () => {
  const run = (from, n, startL, perMinL) => Array.from({ length: n }, (_, i) => ({
    t: from + i * 60_000, lat: -0.3, lng: 36 + i * 0.009, speedKmh: 60, engineOn: true, fuelLevelMl: (startL - i * perMinL) * 1000,
  }));
  it('adds up the fuel used and says when there is no sensor', () => {
    const p = run(at('2026-10-31T08:00:00'), 120, 300, 0.5); // ~60 L over 2 hours
    const s = summariseWindows(p, [[at('2026-10-31T00:00:00'), at('2026-11-01T00:00:00')]]);
    expect(s.fuelSensor).toBe(true);
    expect(s.fuelSeen).toBe(true);
    expect(s.usedL).toBeGreaterThan(55); // the ends are medians of five readings, so a little under 59.5
    expect(s.usedL).toBeLessThan(60);
    const none = summariseWindows(p.map((x) => ({ ...x, fuelLevelMl: undefined })), [[at('2026-10-31T00:00:00'), at('2026-11-01T00:00:00')]]);
    expect(none.fuelSensor).toBe(false);
  });
});

describe('period words', () => {
  it('names the day once when the period is one day', () => {
    expect(periodWords(at('2026-10-31T12:00:00'), at('2026-10-31T13:00:00'))).toBe('31 Oct 2026, 12:00hrs – 13:00hrs');
    expect(periodWords(at('2026-10-31T00:00:00'), at('2026-11-01T00:00:00'))).toBe('31 Oct 2026, 00:00hrs – 24:00hrs');
  });
  it('names both days when it spans two', () => {
    expect(periodWords(at('2026-10-31T19:00:00'), at('2026-11-01T05:00:00'))).toBe('31 Oct 2026, 19:00hrs – 1 Nov 2026, 05:00hrs');
  });
});

describe('a night picked', () => {
  const NOW = at('2026-11-04T10:00:00');
  const night = { fromDay: '2026-11-02', toDay: '2026-11-02', start: 19.5, end: 7.5 };
  it('is what the report then says it covers', () => {
    const { from, to } = shiftPeriod(night, NOW);
    expect(periodWords(from, to)).toBe('2 Nov 2026, 19:30hrs – 3 Nov 2026, 07:30hrs');
  });
  it('reads the same night as the windows it counts', () => {
    const { from, to } = shiftPeriod(night, NOW);
    expect(nightWindows(from, to, { start: 19.5, end: 7.5 })).toEqual([[from, to]]);
  });
  it('takes each day of a range as a night that starts on it', () => {
    const d = { ...night, toDay: '2026-11-03' };
    const { from, to } = shiftPeriod(d, NOW);
    expect(periodWords(from, to)).toBe('2 Nov 2026, 19:30hrs – 4 Nov 2026, 07:30hrs');
    expect(nightWindows(from, to, { start: 19.5, end: 7.5 })).toEqual([
      [at('2026-11-02T19:30:00'), at('2026-11-03T07:30:00')],
      [at('2026-11-03T19:30:00'), at('2026-11-04T07:30:00')],
    ]);
  });
  it('stops at now on a night still running', () => {
    const later = at('2026-11-02T22:00:00');
    expect(shiftPeriod(night, later)).toEqual({ from: at('2026-11-02T19:30:00'), to: later, live: true });
  });
});
