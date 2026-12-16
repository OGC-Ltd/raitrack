/*
 * IAM › Supervisors: the decisions the page makes about its own list, kept
 * here so they can be tested. The project runs vitest in node, not jsdom, so
 * nothing in the panel itself can be driven — anything worth proving lives in
 * this file.
 */

/** The longest a name may be (fleet-server conduct-supervisors NAME_MAX). */
export const NAME_MAX = 160;

/** A name as the server will store it: ends trimmed, inner spaces collapsed. */
export const tidyName = (raw) => String(raw ?? '').replace(/\s+/g, ' ').trim();

/**
 * The two halves of the list: those an admin has added, and the names found
 * on cases that nobody has added. The second is what makes the list fill
 * itself — 23 names were already in use when this page was built, and nobody
 * should have to retype them.
 */
export function splitPeople(people) {
  const all = people ?? [];
  return {
    listed: all.filter((p) => p.onList),
    suggested: all.filter((p) => !p.onList),
  };
}

/** Those still offered in the dialog, and those retired. */
export function splitActive(listed) {
  return {
    active: (listed ?? []).filter((p) => p.active),
    retired: (listed ?? []).filter((p) => !p.active),
  };
}

/**
 * Why a name cannot be saved, in words for the page, or null when it can.
 * `ignoreId` is the person being renamed, who does not clash with themselves.
 */
export function nameProblem(raw, people, ignoreId = null) {
  const name = tidyName(raw);
  if (!name) return 'Type a name';
  if (name.length > NAME_MAX) return `A name may be at most ${NAME_MAX} characters`;
  const clash = (people ?? []).find((p) => p.onList && p.id !== ignoreId && tidyName(p.name).toLowerCase() === name.toLowerCase());
  if (clash) return `${clash.name} is already on this list`;
  return null;
}
