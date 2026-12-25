/**
 * Fuel Audit hidden for now (operator, 25 Dec 2026: "temporarily remove this
 * page of fuel audit"): no way in, and nobody left on an empty Maintenance.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../hooks/usePermissions', () => ({ usePermissions: () => ({ can: () => true }) }));

const { SHOW_FUEL_AUDIT } = await import('./openFuelAudit');
const { NAV_ITEMS } = await import('../components/layout/SidePanel');

describe('Fuel Audit, hidden', () => {
  it('is switched off', () => {
    expect(SHOW_FUEL_AUDIT).toBe(false);
  });
  it('opens Maintenance only with sensor:read, so fuel_audit:read alone meets no empty page', () => {
    expect(NAV_ITEMS.find((n) => n.key === 'maintenance').permission).toBe('sensor:read');
  });
});
