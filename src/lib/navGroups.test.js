import { describe, it, expect } from 'vitest';
import { buildNavRows, groupOf, toggleGroup, NAV_GROUPS, GROUPED_KEYS } from './navGroups';

const item = (key, label = key) => ({ key, label, icon: 'x' });

/* The full set a System Administrator sees, in NAV_ITEMS order. */
const ALL = [
  item('fleet', 'Live Map'), item('alerts', 'Alerts'), item('drivers', 'Drivers'),
  item('analytics', 'Analytics'), item('reports', 'Reports'), item('maintenance', 'Maintenance'),
  item('plans', 'Work Plan'), item('workshop', 'Workshop'), item('fuel', 'Fuel'),
  item('gateLog', 'Gate log'), item('weighbridges', 'Weighbridges'), item('planner', 'Planner'),
  item('fuelReport', 'Fuel Metrics'), item('usageReview', 'Logbook'),
];

const kinds = (rows) => rows.map((r) => (r.type === 'group' ? `[${r.label}]` : r.item.label));

describe('sidebar nav groups', () => {
  it('puts the operator\'s four pages inside Analytics, with the dashboard renamed', () => {
    const rows = buildNavRows(ALL);
    const g = rows.find((r) => r.type === 'group' && r.label === 'Analytics');
    expect(g.items.map((i) => i.label)).toEqual(['Dashboard', 'Reports', 'Fuel Metrics', 'Logbook']);
    // The tab key is untouched — only the row's wording changes.
    expect(g.items[0].key).toBe('analytics');
  });

  it('puts the operator\'s four pages inside Operations', () => {
    const g = buildNavRows(ALL).find((r) => r.type === 'group' && r.label === 'Operations');
    const labels = g.items.map((i) => i.label);
    for (const want of ['Weighbridges', 'Workshop', 'Gate log', 'Maintenance']) {
      expect(labels).toContain(want);
    }
  });

  it('leaves Live Map, Alerts, Drivers and Fuel at the top level', () => {
    const top = buildNavRows(ALL).filter((r) => r.type === 'item').map((r) => r.item.label);
    expect(top).toEqual(['Live Map', 'Alerts', 'Drivers', 'Fuel']);
  });

  it('shortens the menu: fourteen rows become six', () => {
    expect(ALL).toHaveLength(14);
    expect(buildNavRows(ALL)).toHaveLength(6);
  });

  it('keeps each group where its first child stood, not at the end', () => {
    expect(kinds(buildNavRows(ALL)))
      .toEqual(['Live Map', 'Alerts', 'Drivers', '[Analytics]', '[Operations]', 'Fuel']);
  });

  /* The operator's rule: respect the permissions that exist, so nobody gains
     or loses access. These two are how that shows in the menu. */
  it('does not draw a group this account can open nothing in', () => {
    const rows = buildNavRows([item('fleet', 'Live Map'), item('alerts', 'Alerts')]);
    expect(kinds(rows)).toEqual(['Live Map', 'Alerts']);
    expect(rows.some((r) => r.type === 'group')).toBe(false);
  });

  it('replaces a one-child group with the page itself, under its own name', () => {
    // A technician with Maintenance alone: no Operations parent to open.
    const rows = buildNavRows([item('fleet', 'Live Map'), item('maintenance', 'Maintenance')]);
    expect(kinds(rows)).toEqual(['Live Map', 'Maintenance']);
  });

  it('names the lone child properly even when the group would rename it', () => {
    // Analytics alone must read "Analytics", not the in-group "Dashboard".
    const rows = buildNavRows([item('analytics', 'Analytics')]);
    expect(kinds(rows)).toEqual(['Analytics']);
  });

  it('groups once two children are visible', () => {
    const rows = buildNavRows([item('maintenance', 'Maintenance'), item('workshop', 'Workshop')]);
    expect(rows).toHaveLength(1);
    expect(rows[0].type).toBe('group');
    expect(rows[0].items.map((i) => i.label)).toEqual(['Workshop', 'Maintenance']);
  });

  it('never lists one page twice', () => {
    const seen = buildNavRows(ALL).flatMap((r) => (r.type === 'group' ? r.items.map((i) => i.key) : [r.item.key]));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.sort()).toEqual(ALL.map((i) => i.key).sort());
  });

  it('says which group holds a tab, for opening the menu on it', () => {
    expect(groupOf('weighbridges')).toBe('g:operations');
    expect(groupOf('usageReview')).toBe('g:analytics');
    expect(groupOf('fleet')).toBe(null);
  });

  it('keeps group keys clear of tab keys, so neither can match the other', () => {
    for (const g of NAV_GROUPS) expect(GROUPED_KEYS.has(g.key)).toBe(false);
  });

  /* The accordion: one open at a time. */
  it('opens the clicked group and closes whatever was open', () => {
    expect(toggleGroup(null, 'g:analytics')).toBe('g:analytics');
    expect(toggleGroup('g:operations', 'g:analytics')).toBe('g:analytics');
    expect(toggleGroup('g:analytics', 'g:operations')).toBe('g:operations');
  });

  it('shuts the open group when its own row is clicked again', () => {
    expect(toggleGroup('g:analytics', 'g:analytics')).toBe(null);
  });

  it('never leaves two groups open', () => {
    let shown = null;
    for (const click of ['g:analytics', 'g:operations', 'g:operations', 'g:analytics']) {
      shown = toggleGroup(shown, click);
      expect(shown === null || typeof shown === 'string').toBe(true);
    }
  });
});
