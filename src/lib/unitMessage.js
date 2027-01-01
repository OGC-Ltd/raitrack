/**
 * One unit's shift as the message Offgrid sends on WhatsApp (user, 1 Jan 2027: a copy button for it, after their own
 * messages). `u` is a unit of dailyOutput dayUnits. WhatsApp shows *text* in bold. Only what the system knows is written:
 * a missing figure is said to be missing, and movement outside the work location is left for the sender to add.
 */

const ONE = { trips: 'trip', ha: 'hectare', m: 'metre', 'm³': 'cubic metre', 'm²': 'square metre', t: 'tonne', km: 'kilometre', L: 'litre', h: 'hour', pcs: 'piece' };
const n2 = (x) => x.toLocaleString('en-GB', { maximumFractionDigits: 2 });
const name = (s) => String(s ?? '').replace(/\s+-\s.*$/, '').trim().toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (c) => c.toUpperCase());
const amount = (x, unit) => `${n2(x)} ${ONE[unit] ? `${ONE[unit]}${x === 1 ? '' : 's'}` : unit ?? ''}`.trim();
const short = (x, unit) => `${n2(x)} ${unit === 'trips' && x === 1 ? 'trip' : unit ?? ''}`.trim();
const some = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "6 hours and 43 minutes" */
function time(h) {
  const m = Math.round(h * 60); const [a, b] = [Math.floor(m / 60), m % 60];
  return a && b ? `${some(a, 'hour')} and ${some(b, 'minute')}` : a ? some(a, 'hour') : some(b, 'minute');
}
const clock = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}Hrs ${m % 60}min`; };
const litres = (x) => `${x.toLocaleString('en-GB', { maximumFractionDigits: 1 })} L`;
/** When the shift ends, East Africa: an end at or before the start is the next day's. */
const endOf = (u) => Date.parse(`${u.day}T${u.end}:00+03:00`) + (u.end <= u.start ? 86_400_000 : 0);

function hoursSaid(u, running) {
  if (u.hours == null) return 'Engine hours are not available for this shift.';
  if (u.expectedWhy === 'Engine hours above the shift') return `The recorded engine hours, ${time(u.hours)}, are above the scheduled shift and need confirmation.`;
  if (u.expectedWhy === 'Engine hours not counted') return `Engine hours were not counted, although the unit covered ${n2(Math.round(u.km))} km.`;
  const ran = u.hours * 60 >= 0.5 ? `Engine-on records indicate ${time(u.hours)} of operation` : 'Engine-on records show no operation';
  if (running) return `${ran} so far. The shift ends at ${u.end}.`;
  const less = u.shiftHours - u.hours;
  return less * 60 >= 0.5 ? `${ran}, representing a shortfall of ${time(less)} against the scheduled shift.` : `${ran}.`;
}

function outputSaid(u) {
  if (u.actual == null) return 'The actual output has not been recorded.';
  if (u.planned == null) return `The unit achieved an output of ${amount(u.actual, u.unit)}. No planned output was given.`;
  const expected = amount(u.planned, u.unit);
  const gap = Math.round(Math.abs(u.planned - u.actual) * 100) / 100;
  if (!(u.actual > 0)) return `The unit recorded no output against the expected ${expected}.`;
  const share = `${n2((u.actual / u.planned) * 100)}% of the target`;
  const got = `The unit achieved an output of ${amount(u.actual, u.unit)} against the expected ${expected}`;
  if (!gap) return `${got}, meeting the target.`;
  return u.actual < u.planned ? `${got}, resulting in a shortfall of ${amount(gap, u.unit)} and achieving only ${share}.` : `${got}, exceeding it by ${amount(gap, u.unit)} and achieving ${share}.`;
}

export function unitMessage(u, now = Date.now()) {
  const timed = Boolean(u.start && u.end);
  const running = timed && now < endOf(u);
  const where = [u.location && `at ${u.location.trim()}`, u.activity && `undertaking ${u.activity.trim()}`].filter(Boolean).join(', ');
  const job = `The unit was scheduled to operate${u.shiftHours ? ` for a ${n2(u.shiftHours)}-hour shift` : ''}${where ? ` ${where}` : ''}${u.planned != null ? `, with an expected output of ${amount(u.planned, u.unit)}` : ''}.`;
  const below = !running && u.actual != null && u.planned != null && u.actual < u.planned;
  // the hours are questioned only where they can be relied on
  const few = u.hours != null && !/^Engine hours/.test(u.expectedWhy ?? '') && u.hours < u.shiftHours;
  const ask = below ? `Management is requested to explain the ${few ? 'reduced operating hours and ' : ''}${u.actual > 0 ? (few ? 'output' : 'reduced output') : 'lack of output'}.` : '';
  const perHour = /^hours?$/i.test(String(u.basis ?? '').trim());
  const rows = [
    ['Plate No', `MUFINDI ${u.name}`], ['Date', u.day.split('-').reverse().join('/')],
    ["Operator's Name", name(u.operator) || 'Not given'], ['Supervisor Name', name(u.supervisor) || 'Not given'], ['Department', u.dept],
    ['Shift', timed ? `${u.start}–${u.end}${u.changed ? ` (planned ${u.planStart}–${u.planEnd})` : ''}` : 'Not given'],
    ['Expected output', u.planned == null ? 'Not given' : short(u.planned, u.unit)],
    ['Planned Fuel', u.fullTank ? 'Full tank' : u.plannedFuelL == null ? 'Not given' : litres(u.plannedFuelL)],
    ['Fuel in Tank', u.tankL == null ? 'No tank reading' : litres(u.tankL)], ['Fuel Consumed', u.usedL == null ? 'No tank reading' : litres(u.usedL)],
    ['Burn Rate', u.rate > 0 ? `${n2(u.rate)} ${perHour ? 'L/h' : 'km/L'}` : 'Not set'], ['Engine hrs', u.hours == null ? 'Not available' : clock(u.hours)],
    ['Alert', [job, hoursSaid(u, running), outputSaid(u), ask].filter(Boolean).join(' ')],
  ];
  return rows.map(([k, v]) => `*${k}*: ${v}`).join('\n');
}
