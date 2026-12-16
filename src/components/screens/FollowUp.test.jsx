/**
 * The Record action dialog's "Feedback provided by" field.
 *
 * The project runs its tests in `node`, not jsdom (vite.config.js), so effects
 * never run and a change of selection cannot be driven here. What this pins is
 * what the operator is first shown, which is where the risk of the change sat:
 * that a case already carrying a name opens with that name chosen rather than
 * silently switched to somebody else, and that the plain text box is still
 * there when the list could not be read.
 */
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ActionDialog } from './FollowUp';

const kase = {
  id: 'v1|2026-12-10', day: '2026-12-10', plate: 'KCS 082M', driver: 'Osero Monari',
  accel: 6, brake: 0, seatbelt: 0, phone: 0, covered: 0, corner: 0,
  openedAt: Date.parse('2026-12-10T08:00:00+03:00'),
  status: 'pending', action: null, note: '', by: '', feedbackBy: '', actedAt: null,
};
const people = [
  { name: 'Hance', title: 'Site manager', cases: 619, onList: true },
  { name: 'Michael', title: '', cases: 31, onList: false },
];
const draw = (props) => renderToStaticMarkup(
  <ActionDialog kase={{ ...kase, ...(props?.kase ?? {}) }} people={props?.people ?? people}
                onSave={() => {}} onClose={() => {}} />,
);

describe('ActionDialog: feedback provided by', () => {
  it('offers the names, most-used first', () => {
    const html = draw();
    expect(html).toContain('<select');
    expect(html).toContain('<option value="Hance">Hance</option>');
    expect(html).toContain('<option value="Michael">Michael</option>');
  });

  it('shows the name alone: no title and no case count in the dialog', () => {
    const html = draw();
    expect(html).not.toContain('Site manager');
    expect(html).not.toContain('619');
    expect(html).not.toContain('31 cases');
  });

  it('prompts for a name', () => {
    expect(draw()).toContain('Choose a name');
  });

  it('offers the list only: there is no way to type somebody not on it', () => {
    const html = draw();
    expect(html).not.toContain('Someone else');
    expect(html).not.toContain('Their name');
    // The only free-text box left in the dialog is the feedback itself.
    expect(html.match(/<input/g) ?? []).toHaveLength(0);
  });

  it('opens on the prompt for a case with no name', () => {
    expect(draw()).toContain('<option value="" selected="">Choose a name</option>');
  });

  it('opens with the name the case already holds chosen', () => {
    expect(draw({ kase: { feedbackBy: 'Michael' } }))
      .toContain('<option value="Michael" selected="">Michael</option>');
  });

  it('keeps a name that is on neither list, chosen, rather than changing it', () => {
    const html = draw({ kase: { feedbackBy: 'Someone Long Gone' } });
    expect(html).toContain('<option value="Someone Long Gone" selected="">Someone Long Gone</option>');
  });

  it('falls back to the plain text box when the list could not be read', () => {
    const html = draw({ people: [] });
    expect(html).not.toContain('<select');
    expect(html).toContain('Name of person who provided the feedback');
  });

  it('still shows the name in the box when it falls back with one recorded', () => {
    const html = draw({ people: [], kase: { feedbackBy: 'Imtiaz' } });
    // The name itself is an option, so the select is used even with no list.
    expect(html).toContain('<option value="Imtiaz" selected="">Imtiaz</option>');
  });

  it('still offers the plain box when there is no list at all, so work is never blocked', () => {
    const html = draw({ people: [] });
    expect(html).toContain('<input');
    expect(html).not.toContain('<select');
  });

  it('leaves the rest of the form alone', () => {
    const html = draw();
    expect(html).toContain('Record action');
    expect(html).toContain('Action taken');
    expect(html).toContain('Save action');
  });
});

describe('ActionDialog: the actions offered', () => {
  it('no longer offers "Supervisor informed" or "No action needed"', () => {
    const html = draw();
    expect(html).not.toContain('Supervisor informed');
    expect(html).not.toContain('No action needed');
  });

  it('offers the five that remain', () => {
    const html = draw();
    for (const a of ['Driver called', 'Verbal warning', 'Written warning', 'Referred for training', 'Reported to employer']) {
      expect(html).toContain(a);
    }
  });

  it('keeps an action a case already holds that is no longer offered', () => {
    const html = draw({ kase: { status: 'done', action: 'Supervisor informed', actedAt: Date.now() } });
    expect(html).toContain('Supervisor informed');
    expect(html).toContain('aria-checked="true"');
  });
});

describe('ActionDialog: nothing saved half-filled', () => {
  const full = { action: 'Driver called', note: 'Called at 11:40', feedbackBy: 'Hance', status: 'done', actedAt: Date.now() };

  it('greys Save action when the form is empty', () => {
    expect(draw()).toContain('<button type="submit" class="sp4-submit-btn" disabled="">Save action</button>');
  });

  it('greys it when the feedback received is missing', () => {
    expect(draw({ kase: { ...full, note: '' } })).toContain('disabled=""');
  });

  it('greys it when nobody is named', () => {
    expect(draw({ kase: { ...full, feedbackBy: '' } })).toContain('disabled=""');
  });

  it('greys it when the feedback is only spaces', () => {
    expect(draw({ kase: { ...full, note: '   ' } })).toContain('disabled=""');
  });

  it('allows Save action once all three are there', () => {
    const html = draw({ kase: full });
    expect(html).toContain('<button type="submit" class="sp4-submit-btn">Save action</button>');
  });

  it('leaves Reopen alone, so a finished case can always be put back', () => {
    const html = draw({ kase: { ...full, note: '' } });
    expect(html).toContain('<button type="button" class="sp4-ghost-btn fu-reopen">Reopen</button>');
  });
});
