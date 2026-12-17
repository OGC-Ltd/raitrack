/**
 * The Driver Conduct dashboard's shell.
 *
 * The project runs its tests in `node`, not jsdom (vite.config.js), so effects
 * do not run here and this pins what static markup can honestly prove: the
 * page's loading and failure states, and that it never shows a figure it has
 * not been given. Every number and every sentence on the page is worked out
 * in lib/conductDashboard, which is tested on its own.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../context/FleetLiveContext', () => ({
  useFleetLiveShared: () => ({ orgId: 'org_1' }),
}));
vi.mock('../../context/AppContext', () => ({
  useCompanies: () => ({ activeCompany: { id: 'sukari', name: 'Sukari Industries' }, companies: [], allCompanies: [] }),
}));
vi.mock('../../api/conductDashboard', () => ({
  getConductDashboard: vi.fn(() => new Promise(() => {})),
}));

const { default: DriverConductDashboard, ConductReport } = await import('./DriverConductDashboard');
const { SAMPLE } = await import('../../lib/conductDashboardFixture');
const draw = () => renderToStaticMarkup(<DriverConductDashboard />);

describe('the Driver Conduct dashboard before its figures arrive', () => {
  it('names itself and offers the three periods', () => {
    const html = draw();
    expect(html).toContain('Supervisor Action report');
    expect(html).toContain('7 days');
    expect(html).toContain('14 days');
    expect(html).toContain('30 days');
  });

  it('says it is reading, and shows no figure it does not have', () => {
    const html = draw();
    expect(html).toContain('Making the Report');
    // A zero here would be a lie: nothing has been read yet.
    expect(html).not.toContain('Fleet coverage');
    expect(html).not.toContain('Dashcam alarms');
    expect(html).not.toContain('Repeat offenders');
  });

  it('does not print a reporting period it was never told', () => {
    // "Reporting period" is also the period buttons' aria-label, so this
    // checks for the dates themselves, which only appear once meta arrives.
    expect(draw()).not.toContain('dcd-dates');
  });
});

/*
 * The report's own sections, drawn from a payload. The page must say the same
 * things as the PDF: the two are built from one set of helpers, and this is
 * what proves the screen actually draws them.
 */
describe('the report, drawn from a payload', () => {
  const html = renderToStaticMarkup(<ConductReport data={SAMPLE} />);

  it('carries the sample\'s sections, in the sample\'s order', () => {
    const order = [
      'Summary for directors', 'What needs attention', 'Week by week',
      'Supervisor follow-up by fleet group', 'What the cameras and trackers picked up',
      'Who reported, and where the incidents came from', 'The drivers behind the numbers',
      'Things under review',
    ];
    const at = order.map((h) => html.indexOf(h));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('drops the sections the sample does not have', () => {
    for (const gone of ['Trends', 'Supervisor performance', 'Incidents breakdown',
      'Incidents and actions per week', 'Driver conduct following action',
      'Repeat offenders in the last 30 days', 'Feedback provided by']) {
      expect(html).not.toContain(gone);
    }
  });

  it('splits the week chart in two, as the PDF does', () => {
    expect(html).toContain('Incidents per week');
    expect(html).toContain('Cases actioned per week');
    expect(html.match(/class="cdc-bar"/g)).toHaveLength(8);
    expect(html.match(/class="cdc-bar cdc-bar--sys"/g)).toHaveLength(8);
    expect(html.match(/class="cdc-bar cdc-bar--done"/g)).toHaveLength(8);
  });

  it('shows the figures and the follow-up the fixture holds', () => {
    expect(html).toContain('1,833');          // incidents
    expect(html).toContain('A case is one vehicle&#x27;s incidents on a single day');
    expect(html).toContain('30% of cases. Target is 70%.');
    expect(html).toContain('20% actioned');   // Tractors, worst group
    expect(html).toContain('All kinds: 1,833 incidents on 109 vehicles');
    expect(html).toContain('44% of all incidents');
  });

  it('draws the drivers spread, with the mark carrying between the two cards', () => {
    expect(html).toContain('Did the action work?');
    expect(html).toContain('Repeat offenders, last 30 days');
    expect(html).toContain('Peter Otieno');
    expect(html).toContain('Jane Achieng Doe');
    expect(html).toContain('dcd-band');
  });

  it('emphasises only the sentence that names the target', () => {
    const em = html.match(/<em class="dcd-em">([^<]*)<\/em>/g) ?? [];
    expect(em.length).toBeGreaterThan(0);
    for (const s of em) expect(s).toMatch(/target/i);
  });
});
