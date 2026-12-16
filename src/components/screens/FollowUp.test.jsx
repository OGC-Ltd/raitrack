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
  it('offers the names, what they do and how many cases they are on', () => {
    const html = draw();
    expect(html).toContain('<select');
    expect(html).toContain('Hance — Site manager · 619 cases');
    expect(html).toContain('Michael — 31 cases');
  });

  it('offers "Not recorded" and "Someone else…"', () => {
    const html = draw();
    expect(html).toContain('Not recorded');
    expect(html).toContain('Someone else');
  });

  it('opens on "Not recorded" for a case with no name', () => {
    expect(draw()).toContain('<option value="" selected="">Not recorded</option>');
  });

  it('opens with the name the case already holds chosen', () => {
    expect(draw({ kase: { feedbackBy: 'Michael' } }))
      .toContain('<option value="Michael" selected="">Michael — 31 cases</option>');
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

  it('does not open the name box until "Someone else…" is chosen', () => {
    expect(draw()).not.toContain('Their name');
  });

  it('leaves the rest of the form alone', () => {
    const html = draw();
    expect(html).toContain('Record action');
    expect(html).toContain('Action taken');
    expect(html).toContain('Save action');
  });
});
