// A made Driver Conduct dashboard answer, in the endpoint's shape, for tests
// only (lib/conductDashboard.test, lib/conductDashboardDoc.test). Names are
// invented; the shape follows fleet-server ConductDashboard.

// Thirteen whole days, 2–14 December: the trend line stays inside the dashcam's 14 days
const days = Array.from({ length: 13 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 11, 2 + i));
  // The three series the charts draw: the two incident families and the cases
  // somebody came back on. `breaches` stays as their sum, as the server sends it.
  const dashcam = 6 + ((i * 3) % 7);
  const system = 34 + ((i * 7) % 23) - dashcam + 6;
  return {
    day: d.toISOString().slice(0, 10),
    dashcam, system, actioned: i % 4,
    breaches: dashcam + system,
    average: i < 6 ? null : 50,
  };
});

export const SAMPLE = {
  meta: {
    from: '2026-12-08T00:00:00.000Z', to: '2026-12-14T16:00:00.000Z', days: 7, builtAt: '2026-12-15T05:00:00.000Z', organisation: { id: 'org_1', name: 'Sukari Industries' },
    dashcamFrom: null, cornerCounted: false, dashcams: true,
  },
  coverage: { activeUnits: 644, reportingUnits: 198, reportingUnitsPrev: 208, percent: 31, byGroup: {} },
  kpis: { breaches: 1833, breachesPrev: 2192, vehicles: 109, logged: 2, cases: 120, acted: 36, dismissed: 10, stillOpen: 74, overdue: 61, repeatOffenders: 9, km: 81234, ratePer1000: 22.56, actionRate: 30 },
  // The Driver conduct report's six kinds, in its order
  breachesByType: [
    { type: 'Harsh acceleration', count: 1100, vehicles: 80 },
    { type: 'Harsh braking', count: 400, vehicles: 45 },
    { type: 'Harsh cornering', count: 0, vehicles: 0 },
    { type: 'No seatbelt', count: 250, vehicles: 33 },
    { type: 'On phone', count: 17, vehicles: 12 },
    { type: 'Camera covered', count: 66, vehicles: 4 },
  ],
  // The two families the cards count. The vehicle counts come from the server
  // and are not the sum of the kinds: one truck with a seatbelt alarm and a
  // phone alarm is two rows and one vehicle.
  breachFamilies: [
    { family: 'Dashcam alarms', count: 333, vehicles: 38 },
    { family: 'System incidents', count: 1500, vehicles: 95 },
  ],
  groups: [
    { group: 'Tractors', breaches: 800, cases: 50, acted: 10, dismissed: 2, overdue: 30, actionRate: 20, km: 20000, ratePer1000: 40, coverage: { active: 200, reporting: 70 }, onTime: 6, onTimeRate: 12, medianHours: 40.5, open: 38, closedOnTime: 6, closedLate: 6, openWithin: 8 },
    { group: 'Trucks', breaches: 500, cases: 40, acted: 30, dismissed: 1, overdue: 5, actionRate: 75, km: 30000, ratePer1000: 16.67, coverage: { active: 150, reporting: 60 }, onTime: 28, onTimeRate: 70, medianHours: 12.2, open: 9, closedOnTime: 28, closedLate: 3, openWithin: 4 },
    { group: 'Light vehicles', breaches: 20, cases: 10, acted: 10, dismissed: 0, overdue: 0, actionRate: 100, km: 10000, ratePer1000: 2, coverage: null, onTime: 10, onTimeRate: 100, medianHours: 3.1, open: 0, closedOnTime: 10, closedLate: 0, openWithin: 0 },
  ],
  handling: { targetHours: 24, overdueHours: 48, medianFirstActionHours: 17.1, onTime: 44, onTimeRate: 37 },
  weekly: [
    { weekStart: '2026-10-26', reported: 76, actioned: 0, dashcam: 120, system: 240, medianHours: 765.6 },
    { weekStart: '2026-11-02', reported: 223, actioned: 8, dashcam: 180, system: 360, medianHours: 5.4 },
    { weekStart: '2026-11-09', reported: 276, actioned: 22, dashcam: 210, system: 420, medianHours: 18.6 },
    { weekStart: '2026-11-16', reported: 250, actioned: 69, dashcam: 190, system: 380, medianHours: 19.1 },
    { weekStart: '2026-11-23', reported: 247, actioned: 105, dashcam: 185, system: 370, medianHours: 15.3 },
    { weekStart: '2026-11-30', reported: 231, actioned: 110, dashcam: 175, system: 350, medianHours: 11.9 },
    { weekStart: '2026-12-07', reported: 243, actioned: 120, dashcam: 182, system: 364, medianHours: 19.6 },
    { weekStart: '2026-12-14', reported: 3, actioned: 23, dashcam: 12, system: 24, medianHours: 5.1 },
  ],
  quality: {
    cases: 120, flagged: 9,
    byGroup: [{ group: 'Tractors', blank: 2, vague: 1, closedNoAction: 0, noReason: 4, flagged: 7, cases: 50, share: 14 }, { group: 'Trucks', blank: 1, vague: 0, closedNoAction: 1, noReason: 0, flagged: 2, cases: 40, share: 5 }],
    events: [
      { openedAt: '2026-12-13T06:00:00.000Z', plate: 'KTCC 090D', group: 'Tractors', driver: 'Peter Otieno', status: 'done', action: 'No action needed', issue: 'No action, no reason given' },
      { openedAt: '2026-12-12T06:00:00.000Z', plate: 'KCX 186V', group: 'Trucks', driver: '', status: 'done', action: null, issue: 'Closed with no action' },
    ],
  },
  feedback: [{ name: 'Osoobra', cases: 10, mostRecent: '2026-12-06T09:00:00.000Z' }, { name: 'Safety Trainer', cases: 4, mostRecent: '2026-11-13T09:00:00.000Z' }],
  daily: days,
  trend: [
    { from: '2026-11-17T00:00:00.000Z', to: '2026-11-23T21:00:00.000Z', cases: 150, dashcam: 150, system: 420, actioned: 30 },
    { from: '2026-11-24T00:00:00.000Z', to: '2026-11-30T21:00:00.000Z', cases: 140, dashcam: 140, system: 390, actioned: 40 },
    { from: '2026-12-01T00:00:00.000Z', to: '2026-12-07T21:00:00.000Z', cases: 130, dashcam: 130, system: 365, actioned: 45 },
    { from: '2026-12-08T00:00:00.000Z', to: '2026-12-14T21:00:00.000Z', cases: 120, dashcam: 120, system: 340, actioned: 36 },
  ],
  actionsByType: [{ action: 'Supervisor informed', count: 30 }, { action: 'Verbal warning', count: 6 }],
  effect: {
    cohort: 7, reoffended: 7, rate: 100, medianDays: 3,
    byAction: [{ action: 'Supervisor informed', drivers: 6, again: 6, rate: 100 }],
    control: { drivers: 40, again: 22, rate: 55 },
    drivers: [{ driver: 'Jane Achieng Doe', group: 'Trucks', action: 'Verbal warning', actedAt: '2026-11-12T08:00:00.000Z', since: 11, daysTo: 2 }],
    repeatedlyActioned: [{ driver: 'Peter Otieno', group: 'Tractors', actions: 5, measures: ['Supervisor informed (4)', 'Driver called (1)'] }],
  },
  repeatOffenders: [{ driver: 'Peter Otieno', group: 'Tractors', cases: 12, acted: 3, dismissed: 2, open: 7, measures: [], lastAction: 'Supervisor informed', mostRecent: '2026-12-12T07:00:00.000Z' }],
  integrity: { casesWithoutDriver: 40, casesOnOtherFleets: 0, untypedAlarms: 0 },
};
