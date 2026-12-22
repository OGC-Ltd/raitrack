import { describe, expect, it } from 'vitest';
import {
  startingPicks, dayPeriod, mergeVisits, averageInside, clockWords, durationWords, dayWords, visitCells, sectionsOf, sectionWords, exportTables, pdfSpec, NO_VISITS,
} from './geofenceDayReport';
import { geofenceRows, placesIn } from './geofenceReport';

const DAY = '2026-12-21';
const FROM = Date.parse('2026-12-20T21:00:00Z');       // 21 Dec 00:00 Nairobi
const TO = FROM + 86_400_000;
const at = (hhmm) => FROM + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))) * 60_000;
const ctx = { from: FROM, to: TO };
const LATER = TO + 86_400_000;                          // "now", the day well past

describe('the picker’s first pick', () => {
  const names = ['Amuka', 'Head Office', 'Khalaba', 'Magut', 'Yard'];
  it('ticks the three weighbridges to start', () => {
    expect(startingPicks(names)).toEqual(['Amuka', 'Khalaba', 'Magut']);
  });
  it('keeps the last pick where its geofences are still there', () => {
    expect(startingPicks(names, ['Yard', 'Gone'])).toEqual(['Yard']);
    expect(startingPicks(names, ['Gone'])).toEqual(['Amuka', 'Khalaba', 'Magut']);
  });
  it('ticks every geofence where none of the three is drawn', () => {
    expect(startingPicks(['Depot', 'Yard'])).toBeNull();
  });
});

describe('the day and its words', () => {
  it('runs midnight to midnight, Nairobi time, to now while it runs', () => {
    expect(dayPeriod(DAY, LATER)).toEqual({ from: FROM, to: TO });
    expect(dayPeriod(DAY, at('10:00'))).toEqual({ from: FROM, to: null });
  });
  it('writes times, the day’s end as 24:00', () => {
    expect(clockWords(at('07:59'), FROM)).toBe('07:59');
    expect(clockWords(TO, FROM)).toBe('24:00');
  });
  it('writes durations as 2h 29m', () => {
    expect(durationWords(40_000)).toBe('40s');
    expect(durationWords(25 * 60_000)).toBe('25m');
    expect(durationWords((2 * 60 + 29) * 60_000)).toBe('2h 29m');
    expect(durationWords((10 * 60 + 5) * 60_000)).toBe('10h 05m');
  });
  it('names the day', () => {
    expect(dayWords(DAY)).toBe('Monday 21 December 2026');
  });
});

describe('visits by geofence', () => {
  const rows = [
    { vehicle: 'KCY 596T', vehicleId: 'b', place: 'Amuka', in: at('09:00'), out: at('11:29'), open: false },
    { vehicle: 'KBZ 100A', vehicleId: 'a', place: 'Amuka', in: FROM, out: at('06:10'), open: false },
    { vehicle: 'KBZ 100A', vehicleId: 'a', place: 'Amuka', in: at('22:00'), out: TO, open: true },
    { vehicle: 'KBZ 100A', vehicleId: 'a', place: 'Magut', in: at('07:00'), out: at('07:43'), open: false },
  ];
  const sections = sectionsOf(rows, ['Amuka', 'Khalaba', 'Magut'], ctx);

  it('lists each geofence picked, its visits by time in, one with none kept', () => {
    expect(sections.map((s) => [s.place, s.rows.length, s.units])).toEqual([['Amuka', 3, 2], ['Khalaba', 0, 0], ['Magut', 1, 1]]);
    expect(sections[0].rows.map((r) => r.vehicle)).toEqual(['KBZ 100A', 'KCY 596T', 'KBZ 100A']);
    // The average leaves out the visit inside at midnight and the one still inside at the day's end
    expect(sectionWords(sections[0])).toBe('3 visits · 2 units · Average time inside 2h 29m');
    expect(sectionWords(sections[2])).toBe('1 visit · 1 unit · Average time inside 43m');
  });
  it('reads 00:00 in at midnight and 24:00 out at the day’s end; Still inside while the day runs', () => {
    expect(visitCells(sections[0].rows[0], ctx, LATER)).toEqual(['KBZ 100A', '00:00', '06:10', '6h 10m']);
    expect(visitCells(sections[0].rows[2], ctx, LATER)).toEqual(['KBZ 100A', '22:00', '24:00', '2h 00m']);
    const today = { from: FROM, to: at('23:00') };
    expect(visitCells({ ...sections[0].rows[2], out: at('23:00') }, today, at('23:00'))[2]).toBe('Still inside');
  });
  it('exports one CSV table and an Excel sheet a geofence', () => {
    const t = exportTables(sections, ctx, DAY, LATER);
    expect(t.head).toEqual(['Geofence', 'Unit', 'Time in', 'Time out', 'Duration']);
    expect(t.body).toHaveLength(4);
    expect(t.body[3]).toEqual(['Magut', 'KBZ 100A', '07:00', '07:43', '43m']);
    expect(t.sheets.map((s) => s.name)).toEqual(['Amuka', 'Khalaba', 'Magut']);
    expect(t.sheets[1].body).toEqual([[NO_VISITS, '', '', '']]);
  });
  it('draws a PDF section a geofence, the last as the main table', () => {
    const p = pdfSpec(sections, ctx, DAY, LATER);
    expect(p.before.map((b) => [b.title, b.small, b.body.length])).toEqual([['Amuka', '3 visits · 2 units · Average time inside 2h 29m', 3], ['Khalaba', NO_VISITS, 0]]);
    expect(p.sectionTitle).toBe('Magut · 1 visit · 1 unit · Average time inside 43m');
    expect(p.body).toEqual([['KBZ 100A', '07:00', '07:43', '43m']]);
    expect(p.filterNote).toBe('Monday 21 December 2026');
  });
});

describe('returns joined, short visits left out (KTCB 686Z at Amuka)', () => {
  const v = (a, b, open = false, id = 'k') => ({ vehicle: 'KTCB 686Z', vehicleId: id, place: 'Amuka', in: at(a), out: b === 'end' ? TO : at(b), open });
  it('joins a return within 10 minutes to the visit before it', () => {
    expect(mergeVisits([v('11:04', '11:23'), v('11:33', '11:34'), v('11:38', '11:39'), v('11:44', 'end', true)]))
      .toEqual([{ ...v('11:04', 'end', true) }]);
    expect(mergeVisits([v('08:00', '08:30'), v('08:41', '09:00')])).toHaveLength(2);     // 11 minutes away: two visits
  });
  it('leaves out visits under 10 minutes, after joining', () => {
    const [s] = sectionsOf([v('08:23', '08:23'), v('08:32', '08:33', false, 'x'), v('09:00', '09:09', false, 'y'), v('09:30', '09:40', false, 'z')], ['Amuka'], ctx);
    expect(s.rows.map((r) => r.vehicleId)).toEqual(['z']);
    expect(sectionWords(s)).toBe('1 visit · 1 unit · Average time inside 10m');
  });
  it('gives no average where no visit was completed within the day', () => {
    const [s] = sectionsOf([{ ...v('00:00', '06:00'), in: FROM }, v('22:00', 'end', true)], ['Amuka'], ctx);
    expect(s.average).toBeNull();
    expect(sectionWords(s)).toBe('2 visits · 1 unit · Average time inside -');
    expect(averageInside([], ctx)).toBeNull();
  });
});

describe('from the units’ positions', () => {
  const square = (name, lng, lat) => ({
    type: 'Feature', properties: { name },
    geometry: { type: 'Polygon', coordinates: [[[lng, lat], [lng + 0.01, lat], [lng + 0.01, lat + 0.01], [lng, lat + 0.01], [lng, lat]]] },
  });
  const zones = { features: [square('Amuka', 34.5, 0.3), square('Magut', 34.7, 0.3)] };
  it('a visit begun before midnight starts at 00:00', () => {
    const pings = [
      { t: FROM - 3600_000, lat: 0.305, lng: 34.505 },
      { t: at('01:30'), lat: 0.305, lng: 34.505 },
      { t: at('02:15'), lat: 0.2, lng: 34.6 },
    ];
    const rows = geofenceRows([{ vehicleId: 'a', name: 'KBZ 100A' }], () => pings, placesIn(zones, ['Amuka', 'Magut']), ctx);
    const [amuka, magut] = sectionsOf(rows, ['Amuka', 'Magut'], ctx);
    expect(visitCells(amuka.rows[0], ctx, LATER)).toEqual(['KBZ 100A', '00:00', '02:15', '2h 15m']);
    expect(magut.rows).toEqual([]);
  });
});
