// Sharing a driver conduct case on WhatsApp (operator, 21 Dec 2026).
//
// A pending case with a no-seatbelt or on-phone incident is shared first: the
// Follow-up column shows the WhatsApp icon, which opens the message to send and
// a "Mark as shared" button. Once marked, the case shows "Feedback pending",
// which opens the Record action form as before. A case with harsh driving only
// shows nothing: those go out in the emailed report, not on WhatsApp (operator,
// 21 Dec 2026). It is still pending in every report until an action is saved.
//
// Sharing changes no report figure: the server keeps it apart from status and
// action (sharedAt), and a shared case stays pending until an action is saved.
//
// Pure: no React, no fetching.

/** The policy breaches a message counts: no seatbelt and on phone, nothing else for now. */
export const breachesOf = (c) => (c?.seatbelt ?? 0) + (c?.phone ?? 0);

/**
 * Where a case stands on the Follow-up column:
 *   'none'      no case
 *   'done'      an action is recorded
 *   'share'     pending, with breaches to share, not shared yet: the WhatsApp icon
 *   'feedback'  pending and shared: Feedback pending
 *   'email'     pending, harsh driving only: nothing shown, it goes by email report
 */
export function shareState(c) {
  if (!c) return 'none';
  if (c.status === 'done') return 'done';
  if (breachesOf(c) === 0) return 'email';
  return c.sharedAt == null ? 'share' : 'feedback';
}

/** The words each state shows. */
export const SHARE_WORDS = { none: 'No case', done: 'Action taken', share: 'Share', feedback: 'Feedback pending', email: '' };

const fmtDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', hour12: false });

/** "21/12/2026 at 09:14hrs", Nairobi time; '' with no moment. */
export function dateWords(ms) {
  if (!Number.isFinite(ms)) return '';
  return `${fmtDate.format(ms)} at ${fmtTime.format(ms)}hrs`;
}

const s = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The Alert line: who, how many breaches, and where they came from.
 * "John Otieno has recorded 3 policy breaches as of now, with 1 from no seatbelt and 2 from on phone."
 * With no driver: "This unit has recorded …". A kind at 0 is left out
 * (operator, 21 Dec 2026): "… 2 policy breaches as of now, with 2 from no seatbelt."
 */
export function alertWords(c) {
  const who = String(c?.driver ?? '').trim() || 'This unit';
  const belt = c?.seatbelt ?? 0;
  const phone = c?.phone ?? 0;
  const parts = [belt && `${belt} from no seatbelt`, phone && `${phone} from on phone`].filter(Boolean);
  return `${who} has recorded ${s(belt + phone, 'policy breach', 'policy breaches')} as of now`
    + (parts.length ? `, with ${parts.join(' and ')}.` : '.');
}

/**
 * The message, as WhatsApp formats it (*bold* labels). The operator can edit it
 * before sending; Operator is left blank for them to fill in.
 * @param c        the case (plate, driver, seatbelt, phone)
 * @param o.lastAt when the last dashcam incident of the case happened (ms), or null
 * @param o.location where the vehicle is now, or ''
 * @param o.online whether it is online now (true / false / null unknown)
 */
export function shareMessage(c, { lastAt = null, location = '', online = null } = {}) {
  return [
    '*Report:* Policy Violations',
    `*Date:* ${dateWords(lastAt)}`,
    `*Plate No:* ${c?.plate ?? ''}`,
    `*Driver's Name:* ${String(c?.driver ?? '').trim()}`,
    `*Location:* ${location ?? ''}`,
    `*Status:* ${online == null ? '' : online ? 'Online' : 'Offline'}`,
    `*Alert:* ${alertWords(c)}`,
    '*Operator:* ',
  ].join('\n');
}

/** The link that opens WhatsApp with the message ready to send. */
export const whatsAppUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
