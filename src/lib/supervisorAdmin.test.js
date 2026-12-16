/*
 * IAM › Supervisors: the decisions the page makes about its own list
 * (lib/supervisorAdmin). The panel itself cannot be driven here — the project
 * runs vitest in node, not jsdom — so everything worth proving lives here.
 */
import { describe, it, expect } from 'vitest';
import { NAME_MAX, nameProblem, splitActive, splitPeople, tidyName } from './supervisorAdmin';

const person = (name, over = {}) => ({ id: `id_${name}`, name, title: '', active: true, cases: 0, onList: true, ...over });

describe('tidyName', () => {
  it('trims the ends and collapses the spaces inside', () => {
    expect(tidyName('  Mr   Hance ')).toBe('Mr Hance');
  });

  it('turns a name of nothing but spaces into nothing', () => {
    expect(tidyName('   ')).toBe('');
    expect(tidyName(null)).toBe('');
    expect(tidyName(undefined)).toBe('');
  });
});

describe('splitPeople', () => {
  it('separates those on the list from names only used on cases', () => {
    const out = splitPeople([person('Hance'), person('Osoobra', { id: null, onList: false, cases: 14 })]);
    expect(out.listed.map((p) => p.name)).toEqual(['Hance']);
    expect(out.suggested.map((p) => p.name)).toEqual(['Osoobra']);
  });

  it('copes with nothing at all', () => {
    expect(splitPeople(null)).toEqual({ listed: [], suggested: [] });
  });
});

describe('splitActive', () => {
  it('separates those still offered from those retired', () => {
    const out = splitActive([person('Hance'), person('Gone', { active: false })]);
    expect(out.active.map((p) => p.name)).toEqual(['Hance']);
    expect(out.retired.map((p) => p.name)).toEqual(['Gone']);
  });
});

describe('nameProblem', () => {
  const people = [person('Hance'), person('Michael', { id: 'id_m' })];

  it('asks for a name when there is none', () => {
    expect(nameProblem('', people)).toBe('Type a name');
    expect(nameProblem('   ', people)).toBe('Type a name');
  });

  it('refuses a name already on the list, whatever the case or spacing', () => {
    expect(nameProblem('Hance', people)).toBe('Hance is already on this list');
    expect(nameProblem('  hance  ', people)).toBe('Hance is already on this list');
  });

  it('lets a person keep their own name while being renamed', () => {
    expect(nameProblem('Michael', people, 'id_m')).toBe(null);
  });

  it('still refuses somebody else\'s name while renaming', () => {
    expect(nameProblem('Hance', people, 'id_m')).toBe('Hance is already on this list');
  });

  it('does not treat a name only used on cases as a clash: adopting it is the point', () => {
    const used = [person('Osoobra', { id: null, onList: false, cases: 14 })];
    expect(nameProblem('Osoobra', used)).toBe(null);
  });

  it('refuses a name longer than the case column holds', () => {
    expect(nameProblem('a'.repeat(NAME_MAX + 1), people)).toBe(`A name may be at most ${NAME_MAX} characters`);
    expect(nameProblem('a'.repeat(NAME_MAX), people)).toBe(null);
  });

  it('allows a new name on an empty list', () => {
    expect(nameProblem('Someone New', [])).toBe(null);
  });
});
