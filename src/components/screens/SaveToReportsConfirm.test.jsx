import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SaveToReportsConfirm from './SaveToReportsConfirm';

const html = (props) => renderToStaticMarkup(h(SaveToReportsConfirm, { onCancel: () => {}, onSave: () => {}, ...props }));

describe('Save to reports confirm', () => {
  it('names the month and says who can download it, as a labelled alert dialog', () => {
    const out = html({ periodLabel: 'November 2026' });
    expect(out).toContain('role="alertdialog"');
    expect(out).toContain('aria-labelledby="mr2-file"');
    expect(out).toContain('id="mr2-file">Save the November 2026 report as it stands?');
    expect(out).toContain('Anyone here can download it from Saved reports, and it is not changed afterwards.');
    expect(out).not.toContain('correction');
    expect(out).not.toContain('adds another');
  });

  it('says when the corrections go with it and when the month already has saved reports', () => {
    const one = html({ periodLabel: 'November 2026', corrections: 1, alreadySaved: 1 });
    expect(one).toContain('It includes your 1 correction.');
    expect(one).toContain('November 2026 already has 1 saved report; this adds another.');
    const many = html({ periodLabel: 'November 2026', corrections: 3, alreadySaved: 2 });
    expect(many).toContain('your 3 corrections.');
    expect(many).toContain('2 saved reports;');
  });

  it('keeps Not yet and Save to reports, in that order, without a month to name', () => {
    const out = html({});
    expect(out).toContain('Save the report as it stands?');
    expect(out.indexOf('Not yet')).toBeLessThan(out.indexOf('>Save to reports<'));
  });
});
