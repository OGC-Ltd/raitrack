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

const { default: DriverConductDashboard } = await import('./DriverConductDashboard');
const draw = () => renderToStaticMarkup(<DriverConductDashboard />);

describe('the Driver Conduct dashboard before its figures arrive', () => {
  it('names itself and offers the three periods', () => {
    const html = draw();
    expect(html).toContain('Driver Conduct report dashboard');
    expect(html).toContain('7 days');
    expect(html).toContain('14 days');
    expect(html).toContain('30 days');
  });

  it('says it is reading, and shows no figure it does not have', () => {
    const html = draw();
    expect(html).toContain('Making the Report');
    // A zero here would be a lie: nothing has been read yet.
    expect(html).not.toContain('Incidents recorded');
    expect(html).not.toContain('Fleet coverage');
    expect(html).not.toContain('Repeat offenders');
  });

  it('does not print a reporting period it was never told', () => {
    // "Reporting period" is also the period buttons' aria-label, so this
    // checks for the dates themselves, which only appear once meta arrives.
    expect(draw()).not.toContain('dcd-dates');
  });
});
