import { describe, it, expect } from 'vitest';
import { unitMessage } from './unitMessage';

const LATER = Date.parse('2027-01-02T12:00:00Z');
const unit = (o = {}) => ({ name: 'MTR 12', day: '2026-12-31', operator: 'ANDASON KASONGE KANYAMANZA - TRACTOR OPERATOR', supervisor: 'nelson gwalama', dept: 'Land Dev', location: 'Zone 4', activity: 'Road Works - Furrow Opening',
  start: '06:00', end: '06:00', planStart: '06:00', planEnd: '06:00', shiftHours: 24, changed: false, planned: 14, actual: 2, unit: 'ha', plannedFuelL: 144, fullTank: false, tankL: 84, usedL: 40.3, rate: 6, basis: 'HOUR', hours: 6 + 43 / 60, km: 20, expectedWhy: null, ...o });
const alert = (o, now = LATER) => unitMessage(unit(o), now).split('*Alert*: ')[1];

describe('the WhatsApp message of a unit', () => {
  it('is laid out as the ones Offgrid sends', () => {
    expect(unitMessage(unit(), LATER)).toBe(`*Plate No*: MUFINDI MTR 12
*Date*: 31/12/2026
*Operator's Name*: Andason Kasonge Kanyamanza
*Supervisor Name*: Nelson Gwalama
*Department*: Land Dev
*Shift*: 06:00–06:00
*Expected output*: 14 ha
*Planned Fuel*: 144 L
*Fuel in Tank*: 84 L
*Fuel Consumed*: 40.3 L
*Burn Rate*: 6 L/h
*Engine hrs*: 6Hrs 43min
*Alert*: The unit was scheduled to operate for a 24-hour shift at Zone 4, undertaking Road Works - Furrow Opening, with an expected output of 14 hectares. Engine-on records indicate 6 hours and 43 minutes of operation, representing a shortfall of 17 hours and 17 minutes against the scheduled shift. The unit achieved an output of 2 hectares against the expected 14 hectares, resulting in a shortfall of 12 hectares and achieving only 14.29% of the target. Management is requested to explain the reduced operating hours and output.`);
  });
  it('asks for no explanation where the plan was met, or while the shift runs', () => {
    expect(alert({ actual: 14 })).toMatch(/meeting the target\.$/);
    expect(alert({ actual: 21 })).toMatch(/exceeding it by 7 hectares and achieving 150% of the target\.$/);
    const running = alert({}, Date.parse('2026-12-31T20:00:00Z'));
    expect(running).toContain('6 hours and 43 minutes of operation so far. The shift ends at 06:00.');
    expect(running).not.toMatch(/Management|scheduled shift\./);
  });
  it('says what is missing and does not question hours that cannot be relied on', () => {
    expect(alert({ actual: null })).toMatch(/The actual output has not been recorded\.$/);
    expect(alert({ actual: 0, unit: 'trips', planned: 1 })).toContain('recorded no output against the expected 1 trip.');
    expect(alert({ actual: 0 })).toMatch(/explain the reduced operating hours and lack of output\.$/);
    expect(alert({ actual: 0, hours: null })).toMatch(/explain the lack of output\.$/);
    expect(alert({ hours: null })).toMatch(/Engine hours are not available.*explain the reduced output\.$/);
    expect(alert({ hours: 30, expectedWhy: 'Engine hours above the shift' })).toMatch(/30 hours, are above the scheduled shift and need confirmation.*explain the reduced output\.$/);
    expect(alert({ hours: 0, km: 102.8, expectedWhy: 'Engine hours not counted' })).toContain('although the unit covered 103 km');
    expect(alert({ hours: 0 })).toContain('show no operation, representing a shortfall of 24 hours');
    const t = unitMessage(unit({ operator: null, tankL: null, usedL: null, rate: null, fullTank: true, planned: null, changed: true, start: '07:00', end: '16:00' }), LATER);
    for (const s of ["*Operator's Name*: Not given", '*Fuel in Tank*: No tank reading', '*Fuel Consumed*: No tank reading', '*Burn Rate*: Not set', '*Planned Fuel*: Full tank', '*Expected output*: Not given', '07:00–16:00 (planned 06:00–06:00)']) expect(t).toContain(s);
    expect(t).not.toMatch(/null|undefined|NaN/);
  });
});
