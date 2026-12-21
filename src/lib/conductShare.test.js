import { describe, it, expect } from 'vitest';
import { shareState, shareMessage, alertWords, dateWords, whatsAppUrl, breachesOf, loggedShareKeys, withLoggedShare } from './conductShare';

describe('a case an operator logged counts as shared', () => {
  // 21 Dec 2026, 10:00 Nairobi
  const at = Date.parse('2026-12-21T07:00:00Z');
  const kase = (over) => ({ id: 'KCU770H|2026-12-21', unitKey: 'KCU770H', plate: 'KCU 770H', day: '2026-12-21', status: 'pending', seatbelt: 2, phone: 0, sharedAt: null, ...over });
  const vehicles = [{ vehicleId: 'v1', id: 'KCU 770H', name: 'KCU 770H' }];

  it('the same plate on the same day: Feedback pending, dashcam alarms or not', () => {
    const keys = loggedShareKeys([{ kind: 'phone', at, plate: 'KCU 770H', vehicleId: 'v1' }], vehicles);
    const [c] = withLoggedShare([kase()], keys);
    expect(c.loggedShare).toBe(true);
    expect(shareState(c)).toBe('feedback');
  });

  it('matches through the vehicle when the plate was typed differently', () => {
    const keys = loggedShareKeys([{ kind: 'seatbelt', at, plate: 'kcu-770h', vehicleId: 'v1' }], vehicles);
    expect(shareState(withLoggedShare([kase()], keys)[0])).toBe('feedback');
  });

  it('a camera-covered entry shares a case with no seatbelt or phone count', () => {
    const keys = loggedShareKeys([{ kind: 'covered', at, plate: 'KCU 770H' }], vehicles);
    expect(shareState(withLoggedShare([kase({ seatbelt: 0, covered: 1 })], keys)[0])).toBe('feedback');
  });

  it('another day, another plate, or Other: no change', () => {
    const keys = loggedShareKeys([
      { kind: 'phone', at: at - 86_400_000, plate: 'KCU 770H' },
      { kind: 'phone', at, plate: 'KDC 099U' },
      { kind: 'other', other: 'passenger', at, plate: 'KCU 770H' },
    ], vehicles);
    const [c] = withLoggedShare([kase()], keys);
    expect(c.loggedShare).toBeUndefined();
    expect(shareState(c)).toBe('share');
  });

  it('a case with a response stays Action taken', () => {
    const keys = loggedShareKeys([{ kind: 'phone', at, plate: 'KCU 770H' }], vehicles);
    expect(shareState(withLoggedShare([kase({ status: 'done', action: 'Driver called' })], keys)[0])).toBe('done');
  });

  it('with nothing logged, the list is returned as it is', () => {
    const list = [kase()];
    expect(withLoggedShare(list, loggedShareKeys([], vehicles))).toBe(list);
  });
});

const kase = (over = {}) => ({
  id: 'KCS596A|2026-12-20', plate: 'KCS 596A', driver: 'JULIUS OGADA OGOLLA', status: 'pending',
  accel: 0, brake: 0, corner: 0, seatbelt: 0, phone: 2, covered: 0, sharedAt: null, ...over,
});

describe('where a case stands on the Follow-up column', () => {
  it('no case, action taken, share first, then feedback pending', () => {
    expect(shareState(null)).toBe('none');
    expect(shareState(kase({ status: 'done', action: 'Driver called' }))).toBe('done');
    expect(shareState(kase())).toBe('share');
    expect(shareState(kase({ sharedAt: Date.now() }))).toBe('feedback');
  });

  it('harsh driving only shows nothing: it goes out in the emailed report', () => {
    expect(shareState(kase({ phone: 0, brake: 68 }))).toBe('email');
    expect(shareState(kase({ phone: 0, corner: 13, accel: 2 }))).toBe('email');
    // An action recorded on one still shows
    expect(shareState(kase({ phone: 0, brake: 68, status: 'done' }))).toBe('done');
  });

  it('counts only no seatbelt and on phone as breaches', () => {
    expect(breachesOf(kase({ seatbelt: 1, phone: 2, covered: 4, brake: 9 }))).toBe(3);
  });
});

describe('the WhatsApp message', () => {
  // 20 Dec 2026 17:09 Nairobi
  const at = Date.parse('2026-12-20T17:09:00+03:00');

  it('reads as the operator set it out, Operator left blank', () => {
    const text = shareMessage(kase({ seatbelt: 1 }), { lastAt: at, location: 'Awendo, Migori', online: true });
    expect(text).toBe([
      '*Report:* Policy Violations',
      '*Date:* 20/12/2026 at 17:09hrs',
      '*Plate No:* KCS 596A',
      "*Driver's Name:* JULIUS OGADA OGOLLA",
      '*Location:* Awendo, Migori',
      '*Status:* Online',
      '*Alert:* JULIUS OGADA OGOLLA has recorded 3 policy breaches as of now, with 1 from no seatbelt and 2 from on phone.',
      '*Operator:* ',
    ].join('\n'));
  });

  it('with no driver says "This unit"', () => {
    expect(alertWords(kase({ driver: '', phone: 1 }))).toBe('This unit has recorded 1 policy breach as of now, with 1 from on phone.');
  });

  it('leaves out a kind at 0', () => {
    expect(alertWords(kase({ driver: '', seatbelt: 2, phone: 0 }))).toBe('This unit has recorded 2 policy breaches as of now, with 2 from no seatbelt.');
    expect(alertWords(kase({ driver: '', seatbelt: 0, phone: 0 }))).toBe('This unit has recorded 0 policy breaches as of now.');
  });

  it('leaves what is not known blank rather than guessing', () => {
    const text = shareMessage(kase({ driver: '' }), { lastAt: null, location: '', online: null });
    expect(text).toContain('*Date:* \n');
    expect(text).toContain("*Driver's Name:* \n");
    expect(text).toContain('*Status:* \n');
    expect(shareMessage(kase(), { online: false })).toContain('*Status:* Offline');
    expect(dateWords(NaN)).toBe('');
  });

  it('goes to WhatsApp encoded, new lines and all', () => {
    expect(whatsAppUrl('*A:* b\nc')).toBe('https://wa.me/?text=*A%3A*%20b%0Ac');
  });
});
