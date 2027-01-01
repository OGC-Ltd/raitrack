import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { createLineSaver, RETRY_MS } from './lineSaver';

const settle = () => vi.advanceTimersByTimeAsync(0);
describe('saving lines as they are filled in', () => {
  let states; let saved; let answer; let send; let saver;
  beforeEach(() => {
    vi.useFakeTimers();
    saved = []; answer = [];
    send = vi.fn(() => new Promise((ok, no) => answer.push({ ok, no })));
    saver = createLineSaver({ send, onSaved: (id, l) => saved.push([id, l]), onChange: (s) => { states = s; } });
  });
  afterEach(() => vi.useRealTimers());

  it('saves each line at once, on its own', async () => {
    saver.save('a', { actual: 1 }); saver.save('b', { actual: 2 });
    expect(send.mock.calls).toEqual([['a', { actual: 1 }], ['b', { actual: 2 }]]);
    answer[1].ok('B'); await settle();
    expect(saved).toEqual([['b', 'B']]);
    expect(saver.unsaved()).toBe(true);
    answer[0].ok('A'); await settle();
    expect(states).toEqual({});
    expect(saver.unsaved()).toBe(false);
  });
  it('holds a second change to a line until the first is in, and shows only the last answer', async () => {
    saver.save('a', { actual: 1 }); saver.save('a', { actual: 2 }); saver.save('a', { start: '07:00', end: '16:00' });
    expect(send).toHaveBeenCalledTimes(1);
    answer[0].ok('old'); await settle();
    expect(send.mock.calls[1]).toEqual(['a', { actual: 2, start: '07:00', end: '16:00' }]);
    answer[1].ok('new'); await settle();
    expect(saved).toEqual([['a', 'new']]);
  });
  it('keeps what did not get through and tries again, even after the page is left', async () => {
    saver.save('a', { actual: 1 });
    answer[0].no(new Error('Failed to fetch')); await settle();
    expect(states.a).toMatchObject({ state: 'waiting', body: { actual: 1 } });
    saver.close();
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(send.mock.calls[1]).toEqual(['a', { actual: 1 }]);
  });
  it('does not send again what the server refuses, and says why', async () => {
    saver.save('a', { actual: 1 });
    answer[0].no(Object.assign(new Error('Daily output is for the Offgrid group only'), { status: 403 })); await settle();
    expect(states.a).toMatchObject({ state: 'refused', message: 'Daily output is for the Offgrid group only' });
    await vi.advanceTimersByTimeAsync(RETRY_MS * 3);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
