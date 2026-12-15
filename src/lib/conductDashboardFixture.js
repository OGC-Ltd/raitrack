// A made Driver Conduct dashboard answer, in the endpoint's shape, for tests
// only (lib/conductDashboard.test, lib/conductDashboardDoc.test). Names are
// invented; the shape follows fleet-server ConductDashboard.

const days = Array.from({ length: 28 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 17 + i));
  return { day: d.toISOString().slice(0, 10), breaches: 40 + ((i * 7) % 23), average: i < 6 ? null : 50 };
});

export const SAMPLE = {
  meta: { from: '2026-12-08T00:00:00.000Z', to: '2026-12-14T16:00:00.000Z', days: 7, builtAt: '2026-12-15T05:00:00.000Z', organisation: { id: 'org_1', name: 'Sukari Industries' } },
  coverage: { activeUnits: 644, reportingUnits: 198, reportingUnitsPrev: 208, percent: 31, byGroup: {} },
  kpis: { breaches: 1833, breachesPrev: 2192, cases: 120, acted: 36, dismissed: 10, stillOpen: 74, overdue: 61, repeatOffenders: 9, km: 81234, ratePer1000: 22.56, actionRate: 30 },
  breachesByType: [{ type: 'Overspeeding', count: 900 }, { type: 'Harsh braking', count: 400 }],
  groups: [
    { group: 'Tractors', breaches: 800, cases: 50, acted: 10, dismissed: 2, overdue: 30, actionRate: 20, km: 20000, ratePer1000: 40, coverage: { active: 200, reporting: 70 } },
    { group: 'Trucks', breaches: 500, cases: 40, acted: 30, dismissed: 1, overdue: 5, actionRate: 75, km: 30000, ratePer1000: 16.67, coverage: { active: 150, reporting: 60 } },
    { group: 'Light vehicles', breaches: 20, cases: 10, acted: 10, dismissed: 0, overdue: 0, actionRate: 100, km: 10000, ratePer1000: 2, coverage: null },
  ],
  daily: days,
  trend: [
    { from: '2026-11-17T00:00:00.000Z', to: '2026-11-23T21:00:00.000Z', cases: 150, actioned: 30 },
    { from: '2026-11-24T00:00:00.000Z', to: '2026-11-30T21:00:00.000Z', cases: 140, actioned: 40 },
    { from: '2026-12-01T00:00:00.000Z', to: '2026-12-07T21:00:00.000Z', cases: 130, actioned: 45 },
    { from: '2026-12-08T00:00:00.000Z', to: '2026-12-14T21:00:00.000Z', cases: 120, actioned: 36 },
  ],
  actionsByType: [{ action: 'Supervisor informed', count: 30 }, { action: 'Verbal warning', count: 6 }],
  effect: {
    cohort: 7, reoffended: 7, rate: 100, medianDays: 3,
    byAction: [{ action: 'Supervisor informed', drivers: 6, again: 6, rate: 100 }],
    control: { drivers: 40, again: 22, rate: 55 },
    drivers: [{ driver: 'Jane Achieng Doe', group: 'Trucks', action: 'Verbal warning', actedAt: '2026-11-12T08:00:00.000Z', since: 11, daysTo: 2 }],
    repeatedlyActioned: [{ driver: 'Peter Otieno', group: 'Tractors', actions: 5, measures: ['Supervisor informed (4)', 'Driver called (1)'] }],
  },
  repeatOffenders: [{ driver: 'Peter Otieno', group: 'Tractors', cases: 12, acted: 3, dismissed: 2, open: 7, measures: [] }],
  integrity: { casesWithoutDriver: 40, casesOnOtherFleets: 0, deviceEvents: 0, duplicates: 0 },
};
