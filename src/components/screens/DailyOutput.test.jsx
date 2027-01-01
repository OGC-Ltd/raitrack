/** What the Daily Output page shows in each state. Tests run in node (no jsdom), so typing is not driven here. */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DailyOutputView } from './DailyOutput';
import ReportPicker from '../shared/ReportPicker';

const DAY = '2026-12-30';
const line = (lineId, machine, o = {}) => ({ lineId, day: DAY, machine, department: 'ROADS', activity: 'Hauling', operator: 'JOHN DOE', supervisor: 'MARY AMRI', planned: 4, unit: 'Trips', planStart: '06:00', planEnd: '18:00', start: '06:00', end: '18:00', hours: 5.5, km: 40, issuedL: 10, usedL: null, typed: false, actual: null, ...o });
const data = { lines: [line('a', 'MTR-10', { typed: true, actual: 3, savedBy: 'Ann', savedAt: `${DAY}T10:00:00Z` }), line('b', 'EX-01', { start: '07:00', changed: true }), line('c', 'FT-01', { typed: true, actual: 0 })],
  uploaded: [{ day: DAY, machine: 'MTR 99', actual: 2, unit: 'TRIPS', row: 12 }] };
const show = (o = {}) => renderToStaticMarkup(<DailyOutputView day={DAY} today="2027-01-01" data={data} onDay={() => {}} onSave={() => {}} {...o} />);
const text = (o) => show(o).replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

describe('the Daily Output page', () => {
  it('lists the units with what the system knows and how each stands', () => {
    const t = text({ group: 'department' });
    for (const w of ['All departments|2 |of 3', 'MTR 10|Hauling|John Doe|Supervisor: Mary Amri|Planned 06:00–18:00|', 'Below plan|1 trip short', 'No output|4 trips short', 'Not filled in', 'Planned 06:00–18:00|Reset', 'Saved', 'Excel entries not placed (1)', 'MTR 99|2 TRIPS|No approved work plan for this unit on this day, row 12']) expect(t).toContain(w);
    expect(show()).toContain('value="3"');
  });
  it('lists the units by fuel probe and burn rate, and says which section is empty', () => {
    const d = { lines: [line('a', 'MTR-10', { probe: true, rate: 6, basis: 'HOUR' }), line('b', 'T393CVU', { probe: false, rate: 7, basis: 'KM_PER_LITRE' }), line('c', 'DG-19', { probe: false, rate: null })], uploaded: [] };
    const t = text({ data: d });
    for (const w of ['With fuel probe · Burn rate set|1 unit|MTR 10|Roads', '|6 L/h|', 'With fuel probe · No burn rate|None on this day|Without fuel probe · Burn rate set|1 unit|T393CVU', '|7 km/L|', 'Without fuel probe · No burn rate|1 unit|DG 19', '|Not set|']) expect(t).toContain(w);
    expect(text({ data: d, find: 'dg' })).not.toContain('None on this day');
  });
  it('holds the fuel used against what the burn rate expects', () => {
    const d = { lines: [line('a', 'EX-12', { rate: 16, basis: 'HOUR', hours: 7, usedL: 94.8 }), line('b', 'EX-26', { rate: 14, basis: 'HOUR', hours: 20, shiftHours: 9, usedL: 15 })], uploaded: [] };
    expect(text({ data: d })).toContain('|94.8|112|−17.2|');
    expect(text({ data: d })).toContain('|15|–|–|');
    expect(show({ data: d })).toContain('title="Engine hours above the shift"');
  });
  it('has a copy button on each unit, off while its figures are read or saved', () => {
    const one = { lines: [line('a', 'MTR-10')], uploaded: [] };
    const button = (o) => show({ data: one, ...o }).match(/<button[^>]*dop-copy[^>]*>/)[0];
    expect(button()).toContain('title="Copy for WhatsApp"');
    expect(button()).not.toContain('disabled');
    expect(button({ states: { a: { state: 'waiting', body: { actual: 7 } } } })).toContain('disabled');
    expect(button({ data: { lines: [line('a', 'MTR-10', { hours: null })], uploaded: [] }, figures: 'reading' })).toContain('disabled');
  });
  it('lists by the probe alone while the burn rates are not read', () => {
    const t = text({ data: { lines: [line('a', 'MTR-10', { probe: true })], uploaded: [] }, figures: 'reading' });
    expect(t).toContain('|With fuel probe|1 unit|MTR 10');
    expect(t).not.toMatch(/No burn rate|Not set/);
  });
  it('takes a 24-hour shift, 06:00 to 06:00, as the plan has it', () => {
    expect(show({ data: { lines: [line('a', 'CTR-18', { planEnd: '06:00', end: '06:00' })], uploaded: [] } })).not.toMatch(/aria-invalid="true"|Reset/);
  });
  it('finds a unit or an operator, and shows what is left to fill in', () => {
    expect(text({ find: 'mtr10' })).not.toContain('EX 01');
    expect(text({ find: 'john' })).toContain('EX 01');
    expect(text({ show: 'blank' })).not.toContain('MTR 10|');
    expect(text({ find: 'zz' })).toContain('No unit matches.');
  });
  it('keeps what was typed on screen while it is not saved, and says so', () => {
    const waiting = { a: { state: 'waiting', body: { actual: 7 } } };
    expect(show({ states: waiting })).toContain('value="7"');
    expect(text({ states: waiting })).toContain('Not saved, trying again');
    expect(text({ states: { a: { state: 'refused', body: { actual: 7 }, message: 'No access' } } })).toContain('Not saved: No access');
  });
  it('can be filled in while today’s figures are still being read', () => {
    const d = { lines: [line('a', 'MTR-10', { hours: null, km: null, issuedL: null, typed: true, actual: 3 })], uploaded: [] };
    expect(text({ data: d, figures: 'reading' })).toContain('Reading hours, distance and fuel…');
    expect(text({ data: d, figures: 'reading' })).toContain('|…|…|…|…|…|…|4 trips');
    expect(show({ data: d, figures: 'reading' })).toContain('value="3"');
    expect(text({ data: d, figures: 'failed' })).toMatch(/could not be read \|Try again.*\|–\|–\|–\|–\|–\|–\|4 trips/);
    expect(text({ data: d })).not.toContain('…');
  });
  it('says when there is nothing to fill in, and when the day could not be read', () => {
    expect(text({ data: { lines: [], uploaded: [] } })).toContain('No approved work plans for Wednesday');
    expect(text({ data: null })).toContain('Reading the work plans');
    expect(text({ data: null, error: 'HTTP 500' })).toContain('The day could not be read: HTTP 500');
  });
});

describe('its tab beside the report type', () => {
  const options = [{ key: 'opsperf', label: 'Operations performance' }];
  const pick = (tab) => renderToStaticMarkup(<ReportPicker value="opsperf" options={options} onChange={() => {}} tab={tab} />);
  it('is there only for those who have it', () => {
    expect(pick(null)).not.toContain('Daily Output');
    expect(pick({ label: 'Daily Output', icon: 'ti-clipboard-check', on: true, onPick: () => {} })).toMatch(/aria-pressed="true"[^>]*>.*Daily Output/);
  });
});
