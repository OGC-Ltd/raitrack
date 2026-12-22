import { describe, it, expect } from 'vitest';
import { conductDashboardHtml } from './conductDashboardDoc';
import { SAMPLE } from './conductDashboardFixture';

const logos = { rai: 'rai.png', ogc: 'ogc.png' };
const now = Date.UTC(2026, 11, 15, 5, 0);

describe('the Supervisor Action report PDF', () => {
  const doc = conductDashboardHtml(SAMPLE, { logos, now });

  it('is named for the fleet and the period, landscape on the letterhead', () => {
    expect(doc.filename).toBe('supervisor-action-sukari-industries-2026-12-08-to-2026-12-14.pdf');
    expect(doc.reportNo).toMatch(/^DCD-SUKARIIN-20261215-/);
    expect(doc.html).toContain('size: A4 landscape');
    expect(doc.html).toContain('SUPERVISOR ACTION REPORT');
  });

  // The order of the 17 December 2026 sample, which is the report's shape:
  // three spreads, each with its own job.
  it('carries the sample\'s sections in the sample\'s order', () => {
    const order = [
      'Summary for directors', 'What needs attention',
      'Week by week', 'Case breakdown', 'Supervisor follow-up by fleet group',
      'What the cameras and trackers picked up', 'Who reported, and where the incidents came from',
      'Things under review',
    ];
    const at = order.map((h) => doc.html.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('splits the week chart in two, so 36 actions are not a line of pixels under 1,833 incidents', () => {
    expect(doc.html).toContain('<h3>Incidents per week</h3>');
    expect(doc.html).toContain('<h3>Cases actioned per week</h3>');
    // The old single three-series chart is gone.
    expect(doc.html).not.toContain('Incidents and actions per week');
    // Eight weeks: two incident bars each, and one actioned bar each on its own axis.
    expect(doc.html.match(/class="cdc-bar"/g)).toHaveLength(8);
    expect(doc.html.match(/class="cdc-bar cdc-bar--sys"/g)).toHaveLength(8);
    expect(doc.html.match(/class="cdc-bar cdc-bar--done"/g)).toHaveLength(8);
    expect(doc.html).toContain('Wk 1');
    expect(doc.html).toContain('Wk 8');
  });

  // The sample marks the bars the period only partly covers, so a short bar is
  // not read as a quiet week.
  it('marks the part weeks at each end of the period', () => {
    expect(doc.html).toMatch(/class="cdc-tick cdc-part"[^>]*>\d days</);
  });

  it('draws the attention band from the fixed tests, not from a hand-picked observation', () => {
    expect(doc.html).toContain('What needs attention');
    // The fixture has no group with cases and no action at all, a camera
    // covered 66 times on 4 vehicles (under the threshold), and 40 cases with
    // no driver: only the last fires.
    expect(doc.html).toContain('Cases with no driver name');
    expect(doc.html).not.toContain('cases with no action');
    expect(doc.html).not.toContain('That looks deliberate');
  });

  it('shows each fleet group\'s follow-up and its share of the incidents', () => {
    expect(doc.html).toContain('>Tractors</b>');
    expect(doc.html).toContain('20% actioned');
    expect(doc.html).toContain('10 actioned</em> \u00b7 38 with no feedback');
    // Share of all incidents: Tractors is 800 of 1,833.
    expect(doc.html).toContain('44% of all incidents');
    expect(doc.html).toContain('units reporting');
    // Km is available in the fixture, so the no-km note stays off.
    expect(doc.html).not.toContain('Kilometres driven were not available');
  });

  it('prints the two families as meters, with the vehicle counts the server sends', () => {
    expect(doc.html).toContain('>Dashcam alarms</h3>');
    expect(doc.html).toContain('>System incidents</h3>');
    expect(doc.html).toContain('>No seatbelt</b>');
    // Family totals come from breachFamilies, never from adding the rows.
    expect(doc.html).toContain('333 on 38 vehicles');
    expect(doc.html).toContain('1,500 on 95 vehicles');
    expect(doc.html).toContain('All kinds: 1,833 incidents on 109 vehicles');
  });

  it('prints the same figures as the screen, and keeps the old notes off the paper', () => {
    expect(doc.html).toContain('1,833 driver conduct incidents were recorded on 109 vehicles');
    for (const note of ['Harsh cornering is counted', 'Lower is better', 'On time = first action', 'darker means more', 'Actioned = cases']) {
      expect(doc.html).not.toContain(note);
    }
    expect(doc.html).not.toMatch(/breach/i);
    expect(doc.html).not.toContain('cd-rate');
    expect(doc.html).not.toContain('>Rating<');
    // The sections cut on 15 and 16 December stay cut.
    for (const gone of ['Median time to first action', 'Candidates for escalation', 'Flagged cases',
      'Action quality', 'Cases by fleet group and status', 'Incidents and actions per day', 'Feedback provided by']) {
      expect(doc.html).not.toContain(gone);
    }
  });

  it('emphasises the sentence that measures follow-up against the target, and nothing else', () => {
    const em = doc.html.match(/<span class="cd-em">([^<]*)<\/span>/g) ?? [];
    expect(em.length).toBeGreaterThan(0);
    for (const s of em) expect(s).toMatch(/target/i);
  });

  // The sample gives the two driver tables a spread of their own, side by
  // side, with the ACTIONED mark carrying between them.
  it('prints the drivers spread when the cases carry names', () => {
    expect(doc.html).toContain('The drivers behind the numbers');
    expect(doc.html).toContain('<h3>Did the action work?</h3>');
    expect(doc.html).toContain('<h3>Repeat offenders, last 30 days</h3>');
    expect(doc.html).toContain('<span class="cd-av">PO</span>Peter Otieno');
    // Peter Otieno is not in the cohort, so he carries no mark; Jane is.
    expect(doc.html).toContain('<span class="cd-av">JA</span>Jane Achieng Doe');
    // The band under the cohort gives the rate large, with the words beside it.
    expect(doc.html).toContain('<div class="cd-band"><u>100%</u>');
    expect(doc.html).toContain('reoffended within 30 days.');
    // ... and then does not explain the sections away.
    expect(doc.html).not.toContain('Repeat offenders and after-action tracking');
    // The old plain tables are gone.
    expect(doc.html).not.toContain('Repeat offenders in the last 30 days');
    expect(doc.html).not.toContain('Driver conduct following action');
  });

  // West Kenya's case: every unit is assigned a driver at the gate, so no case
  // carries a name and neither driver section can be built. The sample puts
  // the explanation under "Things under review" in their place.
  it('explains the driver sections away when no case carries a name', () => {
    const noNames = conductDashboardHtml({
      ...SAMPLE, repeatOffenders: [], effect: { ...SAMPLE.effect, drivers: [] },
      integrity: { ...SAMPLE.integrity, casesWithoutDriver: 481 },
    }, { logos, now });
    expect(noNames.html).not.toContain('Repeat offenders in the last 30 days');
    expect(noNames.html).not.toContain('Driver conduct following action');
    expect(noNames.html).toContain('Repeat offenders and after-action tracking');
    expect(noNames.html).toContain('No driver names on 481 cases');
  });

  it('says so when kilometres are missing, as the sample does', () => {
    const noKm = conductDashboardHtml({
      ...SAMPLE, groups: SAMPLE.groups.map((g) => ({ ...g, km: null, ratePer1000: null })),
    }, { logos, now });
    expect(noKm.html).toContain('Kilometres driven were not available this period');
  });

  it('prints every repeat offender on the whole list, and no flagged case on either', () => {
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const big = {
      ...SAMPLE,
      quality: { ...SAMPLE.quality, flagged: 30, events: many(30, (i) => ({ ...SAMPLE.quality.events[0], plate: `KZZ ${100 + i}A` })) },
      repeatOffenders: many(25, (i) => ({ ...SAMPLE.repeatOffenders[0], driver: `Driver Number${i}` })),
    };
    const short = conductDashboardHtml(big, { logos, now });
    const whole = conductDashboardHtml(big, { logos, now, full: true });
    const rows = (html, re) => (html.match(re) ?? []).length;
    expect(rows(short.html, /KZZ 1\d\dA/g)).toBe(0);
    expect(rows(whole.html, /KZZ 1\d\dA/g)).toBe(0);
    expect(rows(short.html, /Driver Number\d+/g)).toBe(10);
    expect(rows(whole.html, /Driver Number\d+/g)).toBe(25);
    expect(whole.filename).toBe('supervisor-action-sukari-industries-2026-12-08-to-2026-12-14-whole-list.pdf');
  });

  it('escapes what the records hold', () => {
    const odd = conductDashboardHtml({ ...SAMPLE, repeatOffenders: [{ ...SAMPLE.repeatOffenders[0], driver: '<b>x</b>' }] }, { logos, now });
    expect(odd.html).not.toContain('<b>x</b>');
    expect(odd.html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

describe('the Case breakdown table in the PDF (22 Dec 2026)', () => {
  const groups = [
    { group: 'Plant', cases: 4, breaches: 9, systemOnlyCases: 1, dashcamCases: 3, shared: 0, acted: 0 },
    { group: 'Trucks', cases: 297, breaches: 900, systemOnlyCases: 160, dashcamCases: 137, shared: 42, acted: 19 },
  ];
  const { html } = conductDashboardHtml({ ...SAMPLE, groups }, { logos, now });
  const table = html.slice(html.indexOf('<h2>Case breakdown</h2>'), html.indexOf('Supervisor follow-up by fleet group'));

  it('has the agreed columns, biggest caseload first, and a total', () => {
    expect(table).toContain('<th>Fleet group</th><th class="r">Cases</th><th class="r">System generated</th>' +
      '<th class="r">Dashcam</th><th class="r">WhatsApp reported</th><th class="r">Action taken</th>');
    expect(table.indexOf('Trucks')).toBeLessThan(table.indexOf('Plant'));
    expect(table).toContain('<tr><td class="who">Trucks</td><td class="n">297</td><td class="n">160</td><td class="n">137</td><td class="n">42</td><td class="n">19</td></tr>');
    expect(table).toContain('<tr class="total"><td class="who">Total</td><td class="n">301</td><td class="n">161</td><td class="n">140</td><td class="n">42</td><td class="n">19</td></tr>');
  });
});

describe('Week by week and the Case breakdown on one page (22 Dec 2026)', () => {
  it('deals the charts and the table as one block', () => {
    const { html } = conductDashboardHtml(SAMPLE, { logos, now });
    const flow = html.slice(html.indexOf('id="flow"'));
    const start = flow.indexOf('<div class="cd-keep"><h2>Week by week</h2>');
    expect(start).toBeGreaterThan(0);
    const block = flow.slice(start, flow.indexOf('Supervisor follow-up by fleet group'));
    expect(block).toContain('Incidents per week');
    expect(block).toContain('<h2>Case breakdown</h2>');
  });

  it('deals the table on its own for a fleet with more groups than fit under the charts', () => {
    const groups = Array.from({ length: 10 }, (_, i) => ({ group: `G${i}`, cases: 10 - i, systemOnlyCases: 1, dashcamCases: 9 - i, shared: 0, acted: 0 }));
    const { html } = conductDashboardHtml({ ...SAMPLE, groups }, { logos, now });
    const flow = html.slice(html.indexOf('id="flow"'));
    const start = flow.indexOf('<div class="cd-keep"><h2>Week by week</h2>');
    const block = flow.slice(start, flow.indexOf('<h2>Case breakdown</h2>'));
    expect(block.endsWith('</div>\n')).toBe(true);
    expect(flow).toContain('<h2>Case breakdown</h2>');
  });
});

describe('no card for a group with nothing in it (22 Dec 2026)', () => {
  it('leaves a group with no cases off the follow-up cards, and one with no incidents off Who reported', () => {
    const groups = [
      { group: 'Trucks', cases: 5, breaches: 40, acted: 1, open: 4, actionRate: 20, coverage: { active: 10, reporting: 8 } },
      { group: 'Saloons', cases: 0, breaches: 0, acted: 0, open: 0, actionRate: null, coverage: { active: 3, reporting: 0 } },
    ];
    const { html } = conductDashboardHtml({ ...SAMPLE, groups }, { logos, now });
    const flow = html.slice(html.indexOf('id="flow"'));
    const follow = flow.slice(flow.indexOf('<h2>Supervisor follow-up by fleet group</h2>'), flow.indexOf('What the cameras and trackers picked up'));
    expect(follow).toContain('Trucks');
    expect(follow).not.toContain('Saloons');
    const sources = flow.slice(flow.indexOf('Who reported, and where the incidents came from'));
    expect(sources).toContain('Trucks');
    expect(sources).not.toContain('Saloons');
  });
});
