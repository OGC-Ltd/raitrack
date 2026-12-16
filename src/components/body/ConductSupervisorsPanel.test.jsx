/*
 * Users › IAM › Supervisors — the table of people (PeopleTable).
 *
 * The project runs vitest in node, not jsdom, so the panel's own effects never
 * run and nothing can be clicked here. The table is pure, so what it draws can
 * be pinned: which columns there are, which actions each group offers, and —
 * the point of the operator's last two changes — that nothing on this page
 * offers to retire anybody.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PeopleTable } from './ConductSupervisorsPanel';

const person = (name, over = {}) => ({ id: `id_${name}`, name, title: '', active: true, cases: 0, onList: true, ...over });
const draw = (props) => renderToStaticMarkup(
  <PeopleTable rows={[]} kind="listed" onEdit={() => {}} onAdopt={() => {}} onPutBack={() => {}} {...props} />,
);

describe('PeopleTable', () => {
  it('names the columns, with the cases column as Feedback received', () => {
    const html = draw({ rows: [person('Hance')] });
    expect(html).toContain('<th>Name</th>');
    expect(html).toContain('<th>What they do</th>');
    expect(html).toContain('Feedback received');
    expect(html).not.toContain('>Cases<');
  });

  it('draws a person, their title and how many cases name them', () => {
    const html = draw({ rows: [person('Hance', { title: 'Site manager', cases: 619 })] });
    expect(html).toContain('Hance');
    expect(html).toContain('Site manager');
    expect(html).toContain('619');
  });

  it('says so when no title has been recorded', () => {
    expect(draw({ rows: [person('Nathan')] })).toContain('Not recorded');
  });

  it('draws a dash rather than a nought for somebody nobody has named yet', () => {
    const html = draw({ rows: [person('New Person')] });
    expect(html).toContain('—');
    expect(html).not.toContain('>0<');
  });

  it('offers no way to retire anybody', () => {
    const html = draw({ rows: [person('Hance'), person('Michael')] });
    expect(html).not.toContain('Retire');
    expect(html).not.toContain('Delete');
    expect(html).toContain('Edit');
  });

  it('offers Put back only on somebody already retired', () => {
    expect(draw({ rows: [person('Hance')] })).not.toContain('Put back');
    expect(draw({ rows: [person('Gone', { active: false })], kind: 'retired' })).toContain('Put back');
  });

  it('offers a name used on cases one click onto the list, and no title column', () => {
    const html = draw({ kind: 'suggested', rows: [{ id: null, name: 'Osoobra', title: '', active: true, cases: 14, onList: false }] });
    expect(html).toContain('Add to list');
    expect(html).not.toContain('What they do');
    expect(html).not.toContain('Edit');
  });

  it('draws no heading for the people on the list: they are what the page is', () => {
    const html = draw({ rows: [person('Hance')] });
    expect(html).not.toContain('<h2');
    expect(html).not.toContain('On the list');
  });

  it('heads the other groups, with how many are in them', () => {
    const html = draw({ title: 'Retired', kind: 'retired', rows: [person('A', { active: false }), person('B', { active: false })] });
    expect(html).toContain('<h2 class="cs__h2">Retired');
    expect(html).toContain('>2</span>');
  });

  it('greys every action while something is being saved', () => {
    const html = draw({ rows: [person('Hance')], busy: true });
    expect(html).toContain('disabled=""');
  });

  it('draws an empty group as a table with no rows, not a crash', () => {
    const html = draw({ rows: [] });
    expect(html).toContain('<tbody></tbody>');
  });
});
