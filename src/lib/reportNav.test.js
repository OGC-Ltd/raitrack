import { describe, it, expect } from 'vitest';
import { REPORT_NODES, reportKeysFor, firstReport, hasRecoveryTab, hasTripBreakdownTab, MOVEMENTS_TAB_GROUPS, groupMovementsTabs, groupOfTab, isSoloGroup } from './reportNav';

describe('the reports menu', () => {
  it('lists the reports A–Z by name', () => {
    const labels = REPORT_NODES.map((n) => n.label);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
    expect(labels[0]).toBe('Driver conduct');
  });

  it('still opens on Shift, where the grants allow it', () => {
    expect(firstReport(reportKeysFor(() => true))).toBe('shift');
    expect(firstReport(reportKeysFor((g) => g !== 'weighbridge:read'))).toBe(reportKeysFor(() => false)[0]);
  });

  it('shows Recovery under Movements only for the four configured organisations and telemetry readers', () => {
    for (const org of ['SUKARI', 'WESTSUGAR', 'KABRAS', 'NZOIA']) {
      expect(hasRecoveryTab(() => true, org)).toBe(true);
    }
    expect(hasRecoveryTab(() => true, 'MENENGAI')).toBe(false);
    expect(hasRecoveryTab((permission) => permission !== 'telemetry:read', 'SUKARI')).toBe(false);
  });

  it('shows Trip breakdown under Movements › Trips for every organisation, to telemetry readers', () => {
    expect(hasTripBreakdownTab(() => true)).toBe(true);
    expect(hasTripBreakdownTab((permission) => permission !== 'telemetry:read')).toBe(false);
    expect(MOVEMENTS_TAB_GROUPS.find((g) => g.key === 'trips').tabs.at(-1)).toBe('tripBreakdown');
  });
});

describe('Movements tab headings', () => {
  const all = ['hourly', 'tankers', 'deliveries', 'geofences', 'geofences2', 'tatFuel', 'recovery', 'tripBreakdown', 'speed', 'probes', 'dormant', 'alarmDist', 'unauthorizedPassengers', 'fuelConsumption', 'fuelGraphs', 'fuelFilled', 'fuellingPlan', 'machinery', 'shiftHours', 'fleetRegister'];
  const tabsOf = (keys) => keys.map((key) => ({ key, label: key }));
  const flat = (groups) => groups.flatMap((g) => g.tabs.map((t) => t.key));

  it('puts every tab under exactly one heading', () => {
    const named = MOVEMENTS_TAB_GROUPS.flatMap((g) => g.tabs);
    expect([...named].sort()).toEqual([...all].sort());
    expect(new Set(named).size).toBe(named.length);
  });

  it("gives Sukari's eleven tabs four headings and loses none", () => {
    const sukari = ['hourly', 'geofences', 'tatFuel', 'recovery', 'speed', 'probes', 'dormant', 'alarmDist', 'unauthorizedPassengers', 'fuelConsumption', 'fuelGraphs'];
    const groups = groupMovementsTabs(tabsOf(sukari));
    expect(groups.map((g) => g.key)).toEqual(['trips', 'fuel', 'safety', 'sites']);
    expect(flat(groups).sort()).toEqual([...sukari].sort());
  });

  it('leaves out a heading with no tabs, and keeps a tab no heading names', () => {
    const groups = groupMovementsTabs(tabsOf(['hourly', 'fuelConsumption', 'fuelGraphs', 'unauthorizedPassengers', 'newOne']));
    expect(groups.map((g) => g.key)).toEqual(['trips', 'fuel', 'safety']);
    expect(groups[0].tabs.map((t) => t.key)).toEqual(['hourly', 'newOne']);
  });

  it('gives Deliveries a heading of its own, and only that heading acts as its tab', () => {
    const menengai = [{ key: 'hourly', label: 'Movements' }, { key: 'tankers', label: 'Tankers' }, { key: 'deliveries', label: 'Deliveries' },
      { key: 'dormant', label: 'Dormant Assets' }, { key: 'fuelConsumption', label: 'Fuel Consumption Rate' }];
    const groups = groupMovementsTabs(menengai);
    expect(groups.map((g) => g.key)).toEqual(['trips', 'deliveries', 'fuel', 'sites']);
    expect(groups.find((g) => g.key === 'trips').tabs.map((t) => t.key)).toEqual(['hourly', 'tankers']);
    expect(groups.filter(isSoloGroup).map((g) => g.key)).toEqual(['deliveries']);
  });

  it('finds the heading a tab sits under', () => {
    const groups = groupMovementsTabs(tabsOf(all));
    expect(groupOfTab(groups, 'shiftHours')).toBe('sites');
    expect(groupOfTab(groups, 'probes')).toBe('fuel');
    expect(groupOfTab(groups, 'nope')).toBe('trips');
  });
});
