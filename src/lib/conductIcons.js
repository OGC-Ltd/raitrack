// The Supervisor Action report's colours and icons, taken from the 17 December
// 2026 sample itself (operator: "the color coding and icons should be exactly
// like what i shared"). Every value below was read out of that PDF's own
// content streams, not matched by eye.
//
// Inline SVG rather than a font or a sprite, because the report is printed from
// a single self-contained HTML string (lib/letterhead prints it headless) — a
// web font or an <img> would have to be fetched, and a missing icon is a blank
// box on a customer's report.
//
// Each icon is two-tone, as the sample draws them: the glyph stroked in its
// strong colour over a pale wash of the same hue. Pure strings: nothing here
// reads the DOM.

/** The sample's palette. */
export const C = {
  /** Headings, labels and every big figure. */
  ink: '#1b2a3d',
  /** Section headings and the rules under them. */
  navy: '#1f3a5f',
  /** Secondary text: units, counts beside a figure, footnotes. */
  mut: '#5b6878',
  /** Dashcam alarms, wherever they are drawn. */
  blue: '#2f5d9a',
  blueSoft: '#cfe0f5',
  /** System incidents. */
  orange: '#c2600f',
  /** Cases actioned. */
  green: '#1d7a5a',
  greenSoft: '#d8efdc',
  greenText: '#3c8d4f',
  /** Behind target, and the solid tile on the attention band. */
  red: '#b3261e',
  redSoft: '#fdecea',
  /** Worth a look, but not a failure. */
  amber: '#b26b00',
  amberSoft: '#fff4e0',
  /** The row the attention band is pointing at. */
  flagText: '#c48f00',
  flagEdge: '#e0a800',
  flagSoft: '#fff3c4',
  /** Chart grid, meter tracks, card edges. */
  grid: '#e3e7ec',
  track: '#eceff3',
  edge: '#e6e9ee',
  rule: '#eef1f4',
  line: '#e2e6eb',
  /** Fleet groups the sample gives a colour of their own. */
  grey: '#6b7686',
  greySoft: '#e2e6eb',
  purple: '#7a5bb5',
  purpleSoft: '#e7def7',
};

const svg = (d, strong, pale) =>
  '<svg class="cd-i" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ' +
  `fill="${pale}" stroke="${strong}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

/**
 * The fleet groups, each in the colour the sample gives it: trucks blue,
 * tractors green, plant yellow, saloons purple, anything else grey.
 */
const GROUP_PAINT = {
  Trucks: [C.blue, C.blueSoft],
  Tractors: [C.greenText, C.greenSoft],
  Plant: [C.flagText, C.flagSoft],
  Saloons: [C.purple, C.purpleSoft],
  Other: [C.grey, C.greySoft],
};
const GROUP_PATH = {
  Trucks: '<path d="M2.5 16.5V7.5h9v9z"/><path d="M11.5 10.5h4.2l3.8 3.4v2.6h-8z"/>' +
    '<circle cx="7" cy="18" r="1.7"/><circle cx="16.5" cy="18" r="1.7"/>',
  Tractors: '<circle cx="7.5" cy="15.5" r="4"/><circle cx="17.5" cy="17" r="2.6"/>' +
    '<path d="M4.5 10.5h5l1.5-4h4.5v7.5"/>',
  Plant: '<path d="M3 19.5h18"/><path d="M4.5 18.5v-4.5h7.5v4.5z"/><path d="M9.5 14V8.5h3l4.5 3.6"/>' +
    '<path d="M17 12.1l3-2.6"/>',
  Saloons: '<path d="M3.5 16.5v-3l2.4-4.6h11l2.6 4.6v3z"/><path d="M5.5 13h13"/>' +
    '<circle cx="7.5" cy="17" r="1.5"/><circle cx="16" cy="17" r="1.5"/>',
  Other: '<path d="M2.5 16V9.5h8.5V16z"/><path d="M11 12.5h4.6l3.4 2.3V16h-8z"/>' +
    '<circle cx="6" cy="17.5" r="1.5"/><circle cx="15.5" cy="17.5" r="1.5"/>',
};
export const groupIcon = (group) => {
  const [strong, pale] = GROUP_PAINT[group] ?? GROUP_PAINT.Other;
  return svg(GROUP_PATH[group] ?? GROUP_PATH.Other, strong, pale);
};
/** The group's own colour, for the bar and the figure beside its icon. */
export const groupColour = (group) => (GROUP_PAINT[group] ?? GROUP_PAINT.Other)[0];

const KIND_PATH = {
  'No seatbelt': '<circle cx="12" cy="5" r="2.1"/><path d="M12 7.1V13"/><path d="M8.2 20l3.8-7 3.8 7"/>' +
    '<path d="M7.8 10.6l8.4 2.8"/>',
  'On phone': '<rect x="8.2" y="3" width="7.6" height="18" rx="1.7"/><path d="M11 18.3h2"/>',
  'Camera covered': '<path d="M3.2 8.6h9.6v6.8H3.2z"/><path d="M12.8 12l5-3.1v6.2z"/><path d="M4 20L20 4"/>',
  'Harsh acceleration': '<path d="M4 17c3-7 7-10 16-11"/><path d="M14.2 6.4l5.8-.4-.9 5.8"/>',
  'Harsh braking': '<circle cx="12" cy="12" r="8.4"/><circle cx="12" cy="12" r="3.8"/>',
  'Harsh cornering': '<path d="M6.5 20v-9a5 5 0 0 1 5-5h6.5"/><path d="M15 3.2L18.4 6 15 8.8"/>',
};
/**
 * A kind in its family's colour — dashcam blue, system orange — or amber where
 * it is the one the attention band is pointing at.
 */
export const kindIcon = (type, { flagged = false } = {}) => {
  if (!KIND_PATH[type]) return '';
  const dashcam = ['No seatbelt', 'On phone', 'Camera covered'].includes(type);
  if (flagged) return svg(KIND_PATH[type], C.flagText, C.flagSoft);
  return dashcam ? svg(KIND_PATH[type], C.blue, C.blueSoft) : svg(KIND_PATH[type], C.orange, '#f7e3d2');
};

/** The five figures on the card row, in the sample's colours. */
export const TILE_ICONS = {
  cases: svg('<path d="M6.2 3h7.6l4 4v14H6.2z"/><path d="M13.8 3v4h4"/><path d="M9 12.5h6M9 16h6"/>', C.ink, '#eef1f4'),
  acted: svg('<circle cx="12" cy="12" r="8.4"/><path d="M8.4 12.3l2.5 2.4 4.7-5"/>', C.red, C.redSoft),
  dashcam: svg(KIND_PATH['Camera covered'], C.blue, C.blueSoft),
  system: svg('<path d="M4 16.5a8 8 0 0 1 16 0"/><path d="M12 16.5l4.2-4.7"/>', C.orange, '#f7e3d2'),
  coverage: svg('<path d="M4 20v-8.5M9.5 20V6M15 20v-6.5M20.5 20V8.5"/>', C.ink, '#eef1f4'),
  /** The same bars in amber, for a fleet where most units sent nothing. */
  coverageWarn: svg('<path d="M4 20v-8.5M9.5 20V6M15 20v-6.5M20.5 20V8.5"/>', C.amber, C.amberSoft),
};

/** The two notes under "Things under review". */
export const REVIEW_ICONS = {
  noDriver: svg('<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M17 7l5 5M22 7l-5 5"/>', C.ink, '#eef1f4'),
  repeat: svg('<circle cx="10" cy="8" r="3"/><path d="M4.5 19a5.5 5.5 0 0 1 11 0"/><path d="M18 4v5h-5"/><path d="M18 9a5 5 0 0 0-5-4"/>', C.ink, '#eef1f4'),
};
