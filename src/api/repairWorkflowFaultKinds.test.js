import { describe, it, expect } from 'vitest';
import { categoriesForFaultKinds, routeOfAll } from './repairWorkflow';

// Maintenance › Wialon flags a unit with the faults its row names ticked
// (operator, 22 Dec 2026: "battery to Tracker").
describe('the faults ticked for a unit flagged from Wialon', () => {
  it('reads the Sensor column\'s parts off the fault kinds', () => {
    expect(categoriesForFaultKinds('fuel_probe_status')).toEqual(['fuel_probe']);
    expect(categoriesForFaultKinds('gnss_fault')).toEqual(['gps']);
    expect(categoriesForFaultKinds('power_cut')).toEqual(['tracker']);
    expect(categoriesForFaultKinds('fuel_probe_fault,fuel_probe_battery,gnss_fault')).toEqual(['fuel_probe', 'gps']);
  });

  it('gives nothing for a kind it does not know, and for none', () => {
    expect(categoriesForFaultKinds('something_new')).toEqual([]);
    expect(categoriesForFaultKinds(null)).toEqual([]);
  });

  it('sends what it ticks to ControlTech, as a telematics fault from System does', () => {
    expect(routeOfAll(categoriesForFaultKinds('power_cut,gnss_fault,fuel_probe_status'), 'workshop')).toBe('controltech');
  });
});
