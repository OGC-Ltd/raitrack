/**
 * The sidebar's two parent groups (operator, 11 Dec 2026, decluttering the
 * menu): "we have a tab for Analytics where the current analysis will go
 * inside it as Analytics dashboard, Reports will also go in the same. And
 * Metrics and Logbook. We should also have another page for Operations, where
 * Weighbridges, Workshop, Gate log and Maintenance should go in there."
 *
 * ## Presentation only
 *
 * A group is NOT a page. Every destination keeps the tab key it already had,
 * so App's panels, its KEPT_TABS freeze (a report must survive a tab change)
 * and every deep link elsewhere are untouched. This file only decides how the
 * sidebar arranges rows.
 *
 * ## The two rules the operator set for permissions
 *
 * "Respect existing permissions — nobody gains or loses access." So:
 *
 *   - a group whose children this account cannot open is NOT DRAWN. An empty
 *     parent is a door onto nothing.
 *   - a group with exactly ONE visible child is replaced BY that child. A
 *     parent you must open to find a single item is a click bought for
 *     nothing, and it also hides the item's own name behind a category.
 *
 * Both rules fall out of the filtering below rather than being special-cased
 * at the call site, so no caller can forget them.
 *
 * Work Plan and Planner sit under Operations by assumption, not instruction —
 * both are day-to-day scheduling rather than analysis. Say the word and they
 * move; they are one line each.
 */

/**
 * A child may rename itself inside its group: "Analytics" as a top-level item
 * is the dashboard, but inside a group CALLED Analytics it has to be
 * "Dashboard" or the row repeats its parent.
 */
export const NAV_GROUPS = [
  {
    key: 'g:analytics',
    label: 'Analytics',
    icon: 'chart-bar',
    children: [
      { key: 'analytics', label: 'Dashboard' },
      { key: 'reports' },
      { key: 'driverConduct' },
      { key: 'fuelReport' },
      { key: 'usageReview' },
    ],
  },
  {
    key: 'g:operations',
    label: 'Operations',
    icon: 'building-factory-2',
    children: [
      { key: 'weighbridges' },
      { key: 'workshop' },
      { key: 'gateLog' },
      { key: 'maintenance' },
      { key: 'plans' },
      { key: 'planner' },
    ],
  },
];

/** Every tab key that belongs to some group. */
export const GROUPED_KEYS = new Set(
  NAV_GROUPS.flatMap((g) => g.children.map((c) => c.key)),
);

/**
 * Arrange permitted nav items into rows: plain items and groups.
 *
 * @param items  The NAV_ITEMS this account may open, in their own order,
 *               already carrying any per-organisation label.
 * @returns Array of { type: 'item', item } | { type: 'group', key, label, icon, items }
 *
 * A group takes the position of its FIRST permitted child, so the menu keeps
 * the order NAV_ITEMS states rather than pushing every group to the end.
 */
export function buildNavRows(items, groups = NAV_GROUPS) {
  const byKey = new Map(items.map((i) => [i.key, i]));
  const placed = new Set();
  const rows = [];

  for (const item of items) {
    if (placed.has(item.key)) continue;

    const group = groups.find((g) => g.children.some((c) => c.key === item.key));
    if (!group) {
      rows.push({ type: 'item', item });
      placed.add(item.key);
      continue;
    }

    // Every child of this group that the account may open, in the group's
    // own order (not NAV_ITEMS'), so the operator's listing is what shows.
    const children = group.children
      .map((c) => {
        const found = byKey.get(c.key);
        return found ? { ...found, label: c.label ?? found.label } : null;
      })
      .filter(Boolean);

    for (const c of children) placed.add(c.key);

    if (children.length === 0) continue;            // nothing to open: no door
    if (children.length === 1) {
      // One child: show the item itself, under its OWN name rather than the
      // group's renaming (a lone "Dashboard" with no Analytics around it
      // would be nameless).
      const only = byKey.get(children[0].key);
      rows.push({ type: 'item', item: only });
      continue;
    }
    rows.push({ type: 'group', key: group.key, label: group.label, icon: group.icon, items: children });
  }

  return rows;
}

/** Which group, if any, holds this tab — so the sidebar can open it. */
export function groupOf(tabKey, groups = NAV_GROUPS) {
  return groups.find((g) => g.children.some((c) => c.key === tabKey))?.key ?? null;
}

/**
 * Which group a click should leave open — the accordion rule (operator, 11
 * Dec 2026: "when i open one, the other one closes, they should not open
 * both").
 *
 * Kept here, beside the groups themselves, because it is the rule and not the
 * rendering: with both groups open the menu is as long as the flat list it
 * replaced, which is the whole point of grouping undone.
 *
 * @param shown   the group open now (a key, or null for none)
 * @param clicked the group whose row was clicked
 * @returns the group to show, or null for none
 */
export function toggleGroup(shown, clicked) {
  return shown === clicked ? null : clicked;
}
