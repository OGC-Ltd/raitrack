import { describe, it, expect } from 'vitest';
import { conductDashboardHtml } from './conductDashboardDoc';
import { SAMPLE } from './conductDashboardFixture';

const logos = { rai: 'rai.png', ogc: 'ogc.png' };
const now = Date.UTC(2026, 11, 15, 5, 0);

describe('the Driver Conduct dashboard PDF', () => {
  const doc = conductDashboardHtml(SAMPLE, { logos, now });

  it('is named for the fleet and the period, landscape on the letterhead', () => {
    expect(doc.filename).toBe('supervisor-action-sukari-industries-2026-12-08-to-2026-12-14.pdf');
    expect(doc.reportNo).toMatch(/^DCD-SUKARIIN-20261215-/);
    expect(doc.html).toContain('size: A4 landscape');
    expect(doc.html).toContain('SUPERVISOR ACTION REPORT');
  });

  it('carries the page\'s sections in the page\'s order', () => {
    const order = ['Summary for directors', 'Trends', 'Supervisor performance',
      'Driver conduct following action',
      // "Feedback provided by" came off on 16 Dec 2026.
      'Repeat offenders in the last 30 days', 'Coverage and incidents', 'Things under review'];
    const at = order.map((h) => doc.html.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('has no median time chart, taken off on 15 December 2026', () => {
    expect(doc.html).not.toContain('Median time to first action, by week reported');
    // Its target line is its own; the line and dot classes are shared with "Incidents
    // each day" and must stay in the stylesheet
    expect(doc.html).not.toContain('<line class="cdc-target"');
    // Trends keeps the weekly bars, across the page
    expect(doc.html).toContain('Incidents and actions per week');
  });

  it('has no escalation candidates card, taken off on 15 December 2026', () => {
    expect(doc.html).not.toContain('Drivers actioned more than three times');
    expect(doc.html).not.toContain('Candidates for escalation');
    // The fixture has one, so this fails the moment the card comes back by accident
    expect(doc.html).not.toContain('Supervisor informed (4)');
    // Repeat offenders is a different table and stays
    expect(doc.html).toContain('Repeat offenders in the last 30 days');
  });

  it('prints the same figures and charts as the screen', () => {
    expect(doc.html).toContain('1,833 driver conduct incidents were recorded on 109 vehicles');
    expect(doc.html).toContain('<h3>Incidents breakdown</h3>');
    expect(doc.html).toContain('<td class="">No seatbelt</td><td class="r">250</td><td class="r">33</td>');
    expect(doc.html).toContain('<b>All kinds</b></td><td class="r"><b>1,833</b></td><td class="r"><b>109</b>');
    // The explanatory notes are left off the paper (operator, 15 Dec 2026)
    for (const note of ['Harsh cornering is counted', 'Lower is better', 'On time = first action', 'darker means more', 'Actioned = cases']) {
      expect(doc.html).not.toContain(note);
    }
    expect(doc.html).not.toMatch(/breach/i);
    // The Rating column came off the Supervisor performance table on 16 Dec 2026.
    expect(doc.html).not.toContain('cd-rate');
    expect(doc.html).not.toContain('>Rating<');
    expect(doc.html).toContain('<span class="cd-av">PO</span>Peter Otieno');
    // One dashcam bar per week, with a system and an actioned bar beside it.
    // The daily chart came off on 16 Dec 2026, so the weekly one is all of it.
    expect(doc.html.match(/class="cdc-bar"/g)).toHaveLength(8);
    expect(doc.html.match(/class="cdc-bar cdc-bar--sys"/g)).toHaveLength(8);
    expect(doc.html.match(/class="cdc-bar cdc-bar--done"/g)).toHaveLength(8);
    expect(doc.html).not.toContain('Incidents and actions per day');
    // The median tile went on 15 Dec 2026; its chart had gone earlier the same day.
    expect(doc.html).not.toContain('Median time to first action');
    // Flagged cases, Action quality and the status table they sat with all
    // came off on 15 Dec 2026, along with the two columns below.
    expect(doc.html).not.toContain('Flagged cases');
    expect(doc.html).not.toContain('Action quality');
    expect(doc.html).not.toContain('cd-tag');
    expect(doc.html).not.toContain('Cases by fleet group and status');
    expect(doc.html).not.toContain('Last action taken');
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
    // The flagged cases are gone from both, whole list included.
    expect(rows(short.html, /KZZ 1\d\dA/g)).toBe(0);
    expect(rows(whole.html, /KZZ 1\d\dA/g)).toBe(0);
    expect(rows(short.html, /Driver Number\d+/g)).toBe(10);
    expect(rows(whole.html, /Driver Number\d+/g)).toBe(25);
    expect(short.html).toContain('The whole list PDF has them all.');
    expect(whole.html).not.toContain('The whole list PDF has them all.');
    expect(whole.filename).toBe('supervisor-action-sukari-industries-2026-12-08-to-2026-12-14-whole-list.pdf');
  });

  it('escapes what the records hold', () => {
    const odd = conductDashboardHtml({ ...SAMPLE, repeatOffenders: [{ ...SAMPLE.repeatOffenders[0], driver: '<b>x</b>' }] }, { logos, now });
    expect(odd.html).not.toContain('<b>x</b>');
    expect(odd.html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
