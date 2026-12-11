/**
 * "Keep me signed in", on this machine.
 *
 * Two properties carry the weight. An unticked box must STAY unticked on the
 * next visit — somebody at a shared terminal said no on purpose, and a form
 * that re-ticks itself overnight hands them the thirty-day session they
 * declined. And a storage that throws must cost the checkbox rather than the
 * screen, because this is read from a useState initialiser above every error
 * boundary: forgetting a tick is a far better failure than a blank sign-in page.
 *
 * `new-ui` runs vitest with `environment: 'node'`, so there is no real
 * localStorage here; each test installs the one it needs. That is a feature,
 * not a workaround — it is the only way to exercise the throwing storage the
 * try/catch exists for.
 */

import { describe, it, expect, afterEach } from "vitest";
import { readRemember, writeRemember, REMEMBER_DAYS } from "./rememberMe";

const KEY = "fleet.rememberMe";

/** A working storage, backed by a plain object the test can read. */
function fakeStore(seed = {}) {
  const map = { ...seed };
  return {
    map,
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); },
  };
}

/** The Safari-private-browsing case: present, and throws on every access. */
const hostileStore = {
  getItem() { throw new DOMException("denied"); },
  setItem() { throw new DOMException("denied"); },
};

const install = (store) => { globalThis.localStorage = store; };

afterEach(() => { delete globalThis.localStorage; });

describe("readRemember", () => {
  it("defaults to ticked on a machine that has never signed in", () => {
    // Every session before this checkbox existed lasted thirty days. Somebody
    // who opens the dashboard each morning on their own laptop must not be
    // newly signed out because an option they never saw defaulted to off.
    install(fakeStore());
    expect(readRemember()).toBe(true);
  });

  it("returns the choice that was saved, which is the point of the module", () => {
    install(fakeStore({ [KEY]: "0" }));
    expect(readRemember()).toBe(false);

    install(fakeStore({ [KEY]: "1" }));
    expect(readRemember()).toBe(true);
  });

  it("treats anything other than an explicit 0 as the default", () => {
    // A key holding something another scheme wrote — "false", JSON, a leftover
    // — lands on the default rather than on whichever branch a loose
    // comparison happened to take.
    for (const stored of ["false", '{"remember":false}', "no", ""]) {
      install(fakeStore({ [KEY]: stored }));
      expect(readRemember()).toBe(true);
    }
  });

  it("defaults to ticked rather than throwing when storage is denied", () => {
    install(hostileStore);
    expect(() => readRemember()).not.toThrow();
    expect(readRemember()).toBe(true);
  });

  it("survives there being no storage at all", () => {
    delete globalThis.localStorage;
    expect(readRemember()).toBe(true);
  });
});

describe("writeRemember", () => {
  it("records both answers in a form readRemember reads back", () => {
    const store = fakeStore();
    install(store);

    writeRemember(false);
    expect(readRemember()).toBe(false);

    writeRemember(true);
    expect(readRemember()).toBe(true);
  });

  it("writes only under its own key", () => {
    const store = fakeStore({ "ft-desktop-tab": "fleet" });
    install(store);
    writeRemember(false);
    // Never a cache entry, never somebody else's preference.
    expect(Object.keys(store.map).sort()).toEqual(["fleet.rememberMe", "ft-desktop-tab"]);
  });

  it("lets the sign-in go ahead when the choice cannot be saved", () => {
    install(hostileStore);
    expect(() => writeRemember(false)).not.toThrow();
  });
});

describe("the number on the form", () => {
  it("is 30 days, matching the server's refresh-token lifetime", () => {
    // The form says "for 30 days" out loud; REFRESH_TTL_S on the server is
    // what actually decides it. If one moves, this is the reminder that the
    // other has to.
    expect(REMEMBER_DAYS).toBe(30);
  });
});
