import { describe, it, expect, vi, afterEach } from 'vitest';
import { DOT_KEYS, PROBE_TEXT, countRows, trackerOverdue, filenameSlug, filterNote, filterRows, isFiltering, sortRows } from './unitStatusView';

const unit = (o = {}) => ({
  vehicleId: o.vehicleId ?? 'v1',
  name: o.name ?? 'Unit',
  registration: o.registration ?? null,
  trackerDot: o.trackerDot ?? 'online',
  trackerLastAt: o.trackerLastAt ?? null,
  dashcamFitted: o.dashcamFitted ?? true,
  vssDot: o.vssDot ?? 'online',
  vssLastOnlineAt: o.vssLastOnlineAt ?? null,
  vssDeviceId: o.vssDeviceId ?? '7700',
  probeFitted: o.probeFitted ?? true,
  probeDot: o.probeDot ?? 'online',
  probeLastAt: o.probeLastAt ?? null,
});

describe('filterRows', () => {
  it('finds a plate however it is spaced or cased', () => {
    const rows = [unit({ registration: 'KCV 071A' }), unit({ vehicleId: 'v2', registration: 'KBR 316T' })];
    expect(filterRows(rows, { query: 'kcv071a' })).toHaveLength(1);
    expect(filterRows(rows, { query: 'KCV071A' })[0].registration).toBe('KCV 071A');
  });

  it('searches the VSS device id too', () => {
    const rows = [unit({ vssDeviceId: '75132364' }), unit({ vehicleId: 'v2', vssDeviceId: '111' })];
    expect(filterRows(rows, { query: '75132364' })).toHaveLength(1);
  });

  it('separates fitted from not fitted', () => {
    const rows = [unit(), unit({ vehicleId: 'v2', dashcamFitted: false })];
    expect(filterRows(rows, { fitted: 'yes' })).toHaveLength(1);
    expect(filterRows(rows, { fitted: 'no' })).toHaveLength(1);
    expect(filterRows(rows, { fitted: 'all' })).toHaveLength(2);
  });

  // A unit with no camera has no camera state, so a camera filter must not
  // sweep it in just because the dot defaulted to something.
  it('never matches an unfitted unit on a camera filter', () => {
    const rows = [unit({ dashcamFitted: false, vssDot: 'never' })];
    expect(filterRows(rows, { dashcam: ['never'] })).toHaveLength(0);
  });

  it('filters the two systems independently', () => {
    const rows = [
      unit({ vehicleId: 'a', trackerDot: 'online', vssDot: 'stale' }),
      unit({ vehicleId: 'b', trackerDot: 'stale', vssDot: 'online' }),
    ];
    // The row the page exists to find: tracker fine, camera dead.
    const hit = filterRows(rows, { tracker: ['online'], dashcam: ['stale'] });
    expect(hit).toHaveLength(1);
    expect(hit[0].vehicleId).toBe('a');
  });

  // The operator's reason for checkboxes: one report of everything that has
  // been out a long time, whether a week or forever.
  it('keeps several states at once', () => {
    const rows = [
      unit({ vehicleId: 'a', vssDot: 'online' }),
      unit({ vehicleId: 'b', vssDot: 'stale' }),
      unit({ vehicleId: 'c', vssDot: 'never' }),
    ];
    const hit = filterRows(rows, { dashcam: ['stale', 'never'] });
    expect(hit.map((r) => r.vehicleId)).toEqual(['b', 'c']);
  });

  // Nothing ticked must mean everything, not nothing: an empty table because
  // the reader cleared the list would look like a fleet with no units.
  it('treats an empty list as every state', () => {
    const rows = [unit({ vssDot: 'online' }), unit({ vehicleId: 'v2', vssDot: 'never' })];
    expect(filterRows(rows, { dashcam: [], tracker: [] })).toHaveLength(2);
  });

  it('treats every state ticked as no filter at all', () => {
    const rows = [unit({ dashcamFitted: false }), unit({ vehicleId: 'v2' })];
    // Ticking all of them must not drop the unfitted unit, which has no camera state.
    expect(filterRows(rows, { dashcam: [...DOT_KEYS] })).toHaveLength(2);
  });

  it('keeps everything when nothing is filtered', () => {
    const rows = [unit(), unit({ vehicleId: 'v2', dashcamFitted: false })];
    expect(filterRows(rows, {})).toHaveLength(2);
    expect(filterRows(rows)).toHaveLength(2);
  });
});

describe('sortRows', () => {
  it('puts cameras in trouble first and unfitted units last', () => {
    const rows = [
      unit({ vehicleId: 'fine', vssDot: 'online' }),
      unit({ vehicleId: 'none', dashcamFitted: false }),
      unit({ vehicleId: 'never', vssDot: 'never' }),
      unit({ vehicleId: 'week', vssDot: 'stale' }),
    ];
    expect(sortRows(rows).map((r) => r.vehicleId)).toEqual(['never', 'week', 'fine', 'none']);
  });

  it('does not mutate what it is given', () => {
    const rows = [unit({ vehicleId: 'a', vssDot: 'online' }), unit({ vehicleId: 'b', vssDot: 'never' })];
    sortRows(rows);
    expect(rows.map((r) => r.vehicleId)).toEqual(['a', 'b']);
  });
});

describe('countRows', () => {
  it('counts each state off the rows it is handed', () => {
    const got = countRows([
      unit({ vehicleId: 'a', trackerDot: 'online', vssDot: 'online' }),
      unit({ vehicleId: 'b', trackerDot: 'quiet', vssDot: 'stale' }),
      unit({ vehicleId: 'c', dashcamFitted: false, trackerDot: 'online' }),
      unit({ vehicleId: 'd', trackerDot: 'stale', vssDot: 'never' }),
    ]);
    expect(got).toMatchObject({ units: 4, fitted: 3, notFitted: 1, trackerOnline: 2, vssOnline: 1, vssStale: 1, vssNever: 1 });
  });

  it('does not count a camera state for a unit with no camera', () => {
    expect(countRows([unit({ dashcamFitted: false, vssDot: 'online' })])).toMatchObject({ fitted: 0, vssOnline: 0 });
  });
});

describe('what a saved file says it is', () => {
  it('names the organisation alone when nothing is filtered', () => {
    expect(filterNote({}, 'Aquamist')).toBe('Aquamist');
  });

  it('spells out every filter in force', () => {
    const note = filterNote({ fitted: 'yes', dashcam: ['stale'], query: 'KCV' }, 'Aquamist');
    expect(note).toContain('Aquamist');
    expect(note).toContain('dashcam fitted');
    expect(note).toContain('offline over a week');
    expect(note).toContain('"KCV"');
  });

  it('names several states in the one note', () => {
    expect(filterNote({ dashcam: ['stale', 'never'] }, 'Aquamist'))
      .toContain('camera offline over a week or never connected');
  });

  it('names the filter in the filename so two exports differ', () => {
    expect(filenameSlug({}, 'AQUAMIST')).toBe('unit-status-aquamist');
    expect(filenameSlug({ fitted: 'no', tracker: ['online'] }, 'AQUAMIST'))
      .toBe('unit-status-aquamist-not-fitted-tracker-online');
    expect(filenameSlug({ dashcam: ['stale', 'never'] }, 'AQUAMIST'))
      .toBe('unit-status-aquamist-camera-stale-never');
  });
});

describe('isFiltering', () => {
  it('is false when nothing narrows the table', () => {
    expect(isFiltering({})).toBe(false);
    expect(isFiltering({ fitted: 'all', tracker: [], dashcam: [], query: '' })).toBe(false);
  });

  it('is false when every state is ticked, which narrows nothing', () => {
    expect(isFiltering({ dashcam: [...DOT_KEYS] })).toBe(false);
  });

  it('is true for each kind of filter', () => {
    expect(isFiltering({ query: 'KCV' })).toBe(true);
    expect(isFiltering({ fitted: 'no' })).toBe(true);
    expect(isFiltering({ tracker: ['online'] })).toBe(true);
    expect(isFiltering({ dashcam: ['stale', 'never'] })).toBe(true);
  });
});


/*
 * The fuel probe column (operator, 17 Dec 2026). KCC 386Z of Menengai is the
 * unit it was asked for: a probe fitted and calibrated in Wialon whose last
 * fuel level was 28 October, seven weeks before anybody noticed.
 */
describe('the fuel probe counts', () => {
  it('counts a probe that has said nothing for over a week as overdue', () => {
    const rows = [
      unit({ probeDot: 'online' }),
      unit({ vehicleId: 'v2', probeDot: 'stale', probeLastAt: '2026-10-28T19:12:20.000Z' }),
      unit({ vehicleId: 'v3', probeDot: 'never' }),
    ];
    const seen = countRows(rows);
    expect(seen.probeFitted).toBe(3);
    expect(seen.probeOnline).toBe(1);
    // Never reported and silent for weeks are the same fault to a fitter.
    expect(seen.probeStale).toBe(2);
  });

  it('does not count a unit with no probe as a broken one', () => {
    const seen = countRows([unit({ probeFitted: false, probeDot: 'unknown' })]);
    expect(seen.probeFitted).toBe(0);
    expect(seen.probeStale).toBe(0);
  });

  it('says what each state means without borrowing the camera’s words', () => {
    expect(PROBE_TEXT.stale).toBe('No reading over a week');
    expect(PROBE_TEXT.unknown).toBe('No probe fitted');
  });
});


/*
 * A tracker that is CONNECTED and has not sent a position for months (operator,
 * 17 Dec 2026: "how is the unit online yet its last message is jan 2026").
 * KCY 509U of West Kenya: SIM dialled in, GPS stuck since 13 January.
 */
describe('a tracker that is dark', () => {
  const now = Date.parse('2026-12-17T10:00:00Z');

  it('goes by the date, not the dot', () => {
    const dark = unit({ trackerDot: 'online', trackerLastAt: '2026-01-13T09:47:56.000Z' });
    expect(trackerOverdue(dark, now)).toBe(true);
    expect(trackerOverdue(unit({ trackerLastAt: '2026-12-17T06:57:49.000Z' }), now)).toBe(false);
  });

  it('treats a unit we have never heard from as overdue', () => {
    expect(trackerOverdue(unit({ trackerLastAt: null }), now)).toBe(true);
  });

  // countRows reads the clock itself: pinned to the same morning, or the
  // 17 Dec reading turns 7 days old on 24 Dec and counts as dark (it did).
  afterEach(() => vi.useRealTimers());

  it('counts them for the masthead, where the dot-driven count sees none', () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const seen = countRows([
      unit({ trackerDot: 'online', trackerLastAt: '2026-01-13T09:47:56.000Z' }),
      unit({ vehicleId: 'v2', trackerDot: 'online', trackerLastAt: null }),
      unit({ vehicleId: 'v3', trackerDot: 'online', trackerLastAt: '2026-12-17T06:57:49.000Z' }),
    ]);
    expect(seen.trackerOverdue).toBe(2);
    expect(seen.trackerOnline).toBe(3);
  });
});
