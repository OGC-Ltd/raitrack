/**
 * Battery Disconnection, a Maintenance tab of its own (operator, 25 Dec 2026:
 * "i want them to have their own tab here and not under wialon").
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }));
vi.mock('../../context/AppContext', () => ({ useAppActions: () => ({}) }));
vi.mock('../../hooks/useWindowTelemetry', () => ({ useWindowTelemetry: () => ({ pings: [], loading: false, error: null }) }));

const { WIALON_VIEW_KINDS, BATTERY_VIEW_KINDS, FAULT_VIEWS } = await import('./SensorPanel');
const kinds = (s) => s.split(',');

describe('Battery Disconnection tab', () => {
  it('asks for battery disconnections only', () => {
    expect(kinds(BATTERY_VIEW_KINDS)).toEqual(['power_cut']);
    expect(FAULT_VIEWS.battery.kinds).toBe(BATTERY_VIEW_KINDS);
  });

  it('takes them out of Wialon, which keeps its other four', () => {
    expect(kinds(WIALON_VIEW_KINDS)).not.toContain('power_cut');
    expect(kinds(WIALON_VIEW_KINDS)).toEqual(['fuel_probe_status', 'fuel_probe_battery', 'gnss_fault', 'fuel_probe_fault']);
    expect(FAULT_VIEWS.wialon.kinds).toBe(WIALON_VIEW_KINDS);
  });

  it('words its report and files as its own', () => {
    expect(FAULT_VIEWS.battery.reportTitle).toBe('Maintenance: Battery Disconnection');
    expect(FAULT_VIEWS.battery.slug).toBe('battery-disconnection');
    expect(FAULT_VIEWS.wialon.reportTitle).toBe('Maintenance: Wialon');
  });
});
