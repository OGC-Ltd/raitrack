/**
 * Whether this browser should be kept signed in, and for how long that lasts.
 *
 * The server owns the behaviour. Ticked, it writes the refresh cookie with a
 * thirty-day expiry and the session survives the browser closing; left
 * unticked, it writes a session cookie with no expiry at all and the sign-in
 * ends with the window. All this module holds is the LAST CHOICE MADE on this
 * machine, so the box comes back the way it was left.
 *
 * That matters most for the person who unticks it. Somebody signing in at a
 * weighbridge terminal or a shared office machine deliberately says "do not
 * keep me", and a form that silently re-ticks itself the next morning hands
 * them a thirty-day session they thought they had declined. A default that
 * only holds until the next visit is not a default, it is a nag.
 *
 * DEFAULT TICKED, for a first sign-in on a machine with nothing stored. Every
 * session before this feature existed lasted thirty days, so ticked is what
 * the dashboard has always done, and the operator who opens it every morning
 * on their own laptop should not find themselves newly signed out because an
 * option they never saw appeared and defaulted to off.
 *
 * Stored, not inferred: there is no way to ask a browser whether a cookie it
 * holds has an expiry, and the refresh cookie is httpOnly, so page scripts
 * cannot see it at all.
 */

const KEY = "fleet.rememberMe";

/** How long a ticked box keeps the session. Copy for the form, not a rule —
 *  the lifetime itself is REFRESH_TTL_S on the server. */
export const REMEMBER_DAYS = 30;

/**
 * The choice this browser last made, defaulting to true.
 *
 * Reads are wrapped because storage access THROWS where storage is
 * unavailable (Safari private browsing, some enterprise policies) and this is
 * called from a useState initialiser — an exception here would replace the
 * sign-in screen with a blank page, which is a far worse failure than
 * forgetting a checkbox.
 */
export function readRemember() {
  try {
    const saved = localStorage.getItem(KEY);
    // Only an explicit "0" turns it off. An absent key, and anything written
    // by a build that stored something else here, mean the default.
    return saved !== "0";
  } catch {
    return true;
  }
}

/** Save the choice, ignoring a storage that refuses to hold it. */
export function writeRemember(remember) {
  try {
    localStorage.setItem(KEY, remember ? "1" : "0");
  } catch {
    /* storage unavailable or full — sign-in works, the box just won't stick */
  }
}
