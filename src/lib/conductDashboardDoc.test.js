import { describe, it, expect } from 'vitest';
import { conductDashboardHtml } from './conductDashboardDoc';
import { SAMPLE } from './conductDashboardFixture';

const logos = { rai: 'rai.png', ogc: 'ogc.png' };
const now = Date.UTC(2026, 11, 15, 5, 0);

describe('the Driver Conduct dashboard PDF', () => {
  const doc = conductDashboardHtml(SAMPLE, { logos, now });

  it('is named for the fleet and the period, landscape on the letterhead', () => {
    expect(doc.filename).toBe('driver-conduct-sukari-industries-2026-12-08-to-2026-12-14.pdf');
    expect(doc.reportNo).toMatch(/^DCD-SUKARIIN-20261215-/);
    expect(doc.html).toContain('size: A4 landscape');
    expect(doc.html).toContain('DRIVER CONDUCT REPORT DASHBOARD');
  });

  it('carries the page\'s sections in the page\'s order', () => {
    const order = ['Summary for directors', 'Trends', 'Supervisor performance', 'Cases by fleet group and status',
      'Action quality', 'Flagged cases', 'Driver conduct following action', 'Drivers actioned more than three times',
      'Feedback provided by', 'Repeat offenders in the last 30 days', 'Coverage and incidents', 'Things under review'];
    const at = order.map((h) => doc.html.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('prints the same figures and charts as the screen', () => {
    expect(doc.html).toContain('1,833 driver conduct incidents were recorded on 109 vehicles');
    expect(doc.html).toContain('<h3>Incidents by kind</h3>');
    expect(doc.html).toContain('<td class="">No seatbelt</td><td class="r">250</td><td class="r">33</td>');
    expect(doc.html).toContain('<b>All kinds</b></td><td class="r"><b>1,833</b></td><td class="r"><b>109</b>');
    // The explanatory notes are left off the paper (operator, 15 Dec 2026)
    for (const note of ['Harsh cornering is counted', 'Lower is better', 'On time = first action', 'darker means more', 'Actioned = cases']) {
      expect(doc.html).not.toContain(note);
    }
    expect(doc.html).not.toMatch(/breach/i);
    expect(doc.html).toContain('<span class="cd-rate is-bad">Red</span>');
    expect(doc.html).toContain('<span class="cd-av">PO</span>Peter Otieno');
    expect(doc.html.match(/class="cdc-bar"/g)).toHaveLength(8);
    expect(doc.html).toContain('Median time to first action');
    expect(doc.html).toContain('<span class="cd-tag">No action, no reason given</span>');
  });

  it('prints every flagged case and repeat offender on the whole list', () => {
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const big = {
      ...SAMPLE,
      quality: { ...SAMPLE.quality, flagged: 30, events: many(30, (i) => ({ ...SAMPLE.quality.events[0], plate: `KZZ ${100 + i}A` })) },
      repeatOffenders: many(25, (i) => ({ ...SAMPLE.repeatOffenders[0], driver: `Driver Number${i}` })),
    };
    const short = conductDashboardHtml(big, { logos, now });
    const whole = conductDashboardHtml(big, { logos, now, full: true });
    const rows = (html, re) => (html.match(re) ?? []).length;
    expect(rows(short.html, /KZZ 1\d\dA/g)).toBe(8);
    expect(rows(whole.html, /KZZ 1\d\dA/g)).toBe(30);
    expect(rows(short.html, /Driver Number\d+/g)).toBe(10);
    expect(rows(whole.html, /Driver Number\d+/g)).toBe(25);
    expect(short.html).toContain('The whole list PDF has them all.');
    expect(whole.html).not.toContain('The whole list PDF has them all.');
    expect(whole.filename).toBe('driver-conduct-sukari-industries-2026-12-08-to-2026-12-14-whole-list.pdf');
  });

  it('escapes what the records hold', () => {
    const odd = conductDashboardHtml({ ...SAMPLE, repeatOffenders: [{ ...SAMPLE.repeatOffenders[0], driver: '<b>x</b>' }] }, { logos, now });
    expect(odd.html).not.toContain('<b>x</b>');
    expect(odd.html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
