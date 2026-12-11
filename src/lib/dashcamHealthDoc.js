// Reports › Movements › Dashcam Health: every fitted camera, working or not
// (fleet-server reports/dashcam-health `cameras`), as the screen, the files
// and the PDF carry it. Pure: no React, no network.

import { reportNumber, CONTACT_LINE } from './reportLetterhead';

/** Each state in words; the first three are working cameras. */
export const STATE = {
  ONLINE:   { word: 'Online now',   working: true,  badge: 'ok'   },
  WORKING:  { word: 'Working',      working: true,  badge: 'ok'   },
  QUIET:    { word: 'Nothing sent', working: true,  badge: 'warn' },
  NOT_SEEN: { word: 'Not working',  working: false, badge: 'crit' },
};

/** The filter: what each choice keeps. */
export const SHOW = [
  { key: 'all',     label: 'All',          keep: () => true },
  { key: 'working', label: 'Working',      keep: (c) => c.working },
  { key: 'faulty',  label: 'Not working',  keep: (c) => !c.working },
  { key: 'quiet',   label: 'Nothing sent', keep: (c) => c.state === 'QUIET' },
];

/** The rows the filter and the search leave. */
export function camerasShown(cameras, show, find) {
  const keep = SHOW.find((s) => s.key === show)?.keep ?? (() => true);
  const needle = String(find ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (cameras ?? []).filter((c) => keep(c)
    && (!needle || [c.plate, c.name].some((f) => String(f ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').includes(needle))));
}

/**
 * A plate in one form: capitals, single spaces, and a Kenyan plate's letters
 * apart from its numbers ("kdl710e", "KDL-710E", "Kdl  710e" all read
 * "KDL 710E"). Other shapes ("DG 21", "MUFINDI: FT 13") keep their own
 * spacing, in capitals.
 */
export function plateWords(plate) {
  const s = String(plate ?? '').toUpperCase().replace(/[\s_-]+/g, ' ').trim();
  const kenyan = s.replace(/\s/g, '').match(/^(K[A-Z]{2,3})(\d{3}[A-Z]?)$/);
  return kenyan ? `${kenyan[1]} ${kenyan[2]}` : s;
}

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export const HEAD = ['Plate', 'Cameras', 'Connected now', 'Last alarm', 'Days since alarm', 'Days driven (7 d)', 'Status'];

/** The cameras as the file's rows. */
export function cameraRows(list) {
  return list.map((c) => [
    plateWords(c.plate),
    c.channels,
    c.onlineNow ? 'Yes' : 'No',
    c.lastAlarmAt ? day(c.lastAlarmAt) : 'None on record',
    c.daysSinceAlarm ?? '',
    c.daysDriven ?? 0,
    STATE[c.state]?.word ?? c.state,
  ]);
}

/** The figures, counted from the same cameras. */
export function cameraFigures(list) {
  const n = (f) => list.filter(f).length;
  return {
    fitted:    list.length,
    working:   n((c) => c.working),
    faulty:    n((c) => !c.working),
    online:    n((c) => c.state === 'ONLINE'),
    alarmed:   n((c) => c.state === 'WORKING'),
    quiet:     n((c) => c.state === 'QUIET'),
    neverSent: n((c) => !c.working && c.lastAlarmAt == null),
    over30:    n((c) => !c.working && c.daysSinceAlarm != null && c.daysSinceAlarm > 30),
  };
}

/** The report document (lib/docHtml) for the PDF and its preview. */
export function healthDoc({ list, company, orgCode, showing, seenDays, now = Date.now() }) {
  const f = cameraFigures(list);
  return {
    title: 'Dashcam health',
    reportNo: reportNumber('DCH', orgCode, now),
    date: new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
    meta: [
      { label: 'Fleet', value: company },
      { label: 'Showing', value: showing },
      { label: 'Working', value: `Connected now, or an alarm within the last ${seenDays} days` },
      { label: 'Not working', value: `Not connected and no alarm for ${seenDays} days or more` },
    ],
    blocks: [
      {
        kind: 'figures',
        items: [
          { label: 'Cameras', value: String(f.fitted) },
          { label: 'Working', value: String(f.working) },
          { label: 'Not working', value: String(f.faulty), flag: f.faulty > 0 },
          { label: 'Nothing sent', value: String(f.quiet) },
        ],
      },
      list.length
        ? {
          kind: 'table',
          head: HEAD,
          cols: [{}, { w: 18, align: 'right' }, { w: 26 }, { w: 28 }, { w: 28, align: 'right' }, { w: 28, align: 'right' }, { w: 26 }],
          rows: cameraRows(list).map((r) => r.map((text, k) => ({
            text: String(text),
            bold: k === 0,
            tone: k === 6 && text === 'Not working' ? 'flag' : k === 3 && text === 'None on record' ? 'mut' : undefined,
          }))),
        }
        : { kind: 'none', text: 'No camera matches what was on screen.' },
    ],
    footer: CONTACT_LINE,
  };
}
