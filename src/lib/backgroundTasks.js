/**
 * Work running on a screen that is not showing (operator, 1 Dec 2026: a report keeps going when
 * another tab is opened). A screen says what it is doing here; the header shows it while the
 * screen is out of sight, with how far it has got, says when it is ready, and takes the user back
 * to it. Plain module state with a subscription, like lib/reportNav: no Redux, nothing kept.
 *
 * A task: { id, label, state: 'running' | 'ready' | 'failed', done, total, tab, report, at }.
 *   tab     the app tab it lives on ("reports")
 *   report  the report on that tab, for lib/reportNav chooseReport, or null
 */

import { useSyncExternalStore } from 'react';

let tasks = [];
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Every task, oldest first. */
export const backgroundTasks = () => tasks;

/** A task started or moved on: `patch` over what it had (state stays 'running' unless given). */
export function taskUpdate(id, patch) {
  const had = tasks.find((t) => t.id === id);
  const next = { state: 'running', done: 0, total: 0, at: Date.now(), ...had, ...patch, id };
  if (had && Object.keys(next).every((k) => k === 'at' || next[k] === had[k])) return;
  tasks = had ? tasks.map((t) => (t.id === id ? next : t)) : [...tasks, next];
  emit();
}

/** A task finished: 'ready' (shown until seen), 'failed', or gone (null: stopped, or seen). */
export function taskEnd(id, state = 'ready') {
  if (!tasks.some((t) => t.id === id)) return;
  tasks = state ? tasks.map((t) => (t.id === id ? { ...t, state, at: Date.now() } : t)) : tasks.filter((t) => t.id !== id);
  emit();
}

/** Gone from the list (the user came back to it, or closed it). */
export const taskClear = (id) => taskEnd(id, null);

/** Still running? A kept screen with one is never let go to make room. */
export const isBusy = (id) => tasks.some((t) => t.id === id && t.state === 'running');

export function useBackgroundTasks() {
  return useSyncExternalStore(subscribe, backgroundTasks);
}

/** For tests. */
export function resetBackgroundTasks() { tasks = []; emit(); }
