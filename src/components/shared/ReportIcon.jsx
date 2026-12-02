/**
 * The Reports page's marks, one per report (redrawn 2026-11-02). Each says
 * what its report reads rather than a stock glyph near it: a CPO tanker for
 * the movements sheet, the sun going down on a clipboard for End of shift, a
 * needle pinned past the dial for Overspeeding, a day's dial three parts used
 * for Utilization.
 *
 * One hand: a 24 grid, a 1.75 stroke with round ends, nothing filled but the
 * used part of the utilization dial. Inherits `currentColor` and sizes off the
 * text it sits in (1em), like the Tabler glyphs beside it, so a tab or an
 * EmptyNote disc sets its size and colour.
 */
const MARKS = {
  // Dormant assets: a tracker's signal, struck through.
  offline: (
    <>
      <path d="M5 9.5a10 10 0 0 1 14 0M7.6 12.4a6.2 6.2 0 0 1 8.8 0M10.2 15.2a2.4 2.4 0 0 1 3.6 0" />
      <circle cx="12" cy="18.2" r=".9" />
      <path d="M4 4l16 16" />
    </>
  ),
  // Geofences: a fenced area, and a pin inside it.
  geofences: (
    <>
      <path d="M3.5 7.5l5-3 7 2 5-2v12l-5 2-7-2-5 3z" strokeDasharray="2.2 1.8" />
      <path d="M12 15.5s-3-3-3-5.2a3 3 0 0 1 6 0c0 2.2-3 5.2-3 5.2z" />
      <circle cx="12" cy="10.3" r="1" />
    </>
  ),
  // TAT and fuel: a fuel drop, and a clock for the turnaround.
  tatFuel: (
    <>
      <path d="M8 3.5s-4.5 5-4.5 8.2a4.5 4.5 0 0 0 9 0C12.500 8.500 8 3.500 8 3.500z" />
      <circle cx="16.500" cy="16.500" r="4.500" />
      <path d="M16.500 14v2.500l1.700 1" />
    </>
  ),
  // Fuel Consumption Rate: a fuel drop, and a dial for the km/L against the target.
  fuelRate: (
    <>
      <path d="M8 3.5s-4.5 5-4.5 8.2a4.5 4.5 0 0 0 9 0C12.500 8.500 8 3.500 8 3.500z" />
      <path d="M12.500 19a4.500 4.500 0 0 1 9 0" />
      <path d="m17 19 2-2.200" />
    </>
  ),
  // Fuel Graphs: a fuel drop, and a level line that falls and is filled again.
  fuelGraphs: (
    <>
      <path d="M8 3.5s-4.5 5-4.5 8.2a4.5 4.5 0 0 0 9 0C12.500 8.500 8 3.500 8 3.500z" />
      <path d="M12.500 20.500h9" />
      <path d="M12.500 13.500l2.500 1.500 2 1v-4l2.500 1.500 2 1" />
    </>
  ),
  // Fuel filled: a fuel drop, and an arrow going into it.
  fuelFilled: (
    <>
      <path d="M8 3.5s-4.5 5-4.5 8.2a4.5 4.5 0 0 0 9 0C12.500 8.500 8 3.500 8 3.500z" />
      <path d="M17 12.500v8" />
      <path d="m14 17.500 3 3 3-3" />
    </>
  ),
  // Fuelling plan: a clipboard, and a fuel drop on it.
  fuellingPlan: (
    <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="2" />
      <path d="M9.5 4.5V3.500h5v1" />
      <path d="M12 9s-3 3.300-3 5.400a3 3 0 0 0 6 0C15 12.300 12 9 12 9z" />
    </>
  ),
  // Recovery: a road line leading to a location pin.
  recovery: (
    <>
      <path d="M3 17.5h3l2.2-5 3.2 3.2 2.4-6.2 2.1 3H21" />
      <path d="M17.5 7.5s-3-3-3-5.1a3 3 0 0 1 6 0c0 2.1-3 5.1-3 5.1z" />
      <circle cx="17.5" cy="2.4" r=".8" />
    </>
  ),
  // Tankers: the tanker, and a clock for its four hours.
  tankers: (
    <>
      <rect x="2.5" y="9" width="9.5" height="5.5" rx="2.75" />
      <path d="M12 14.5v-3.5h2.6a1 1 0 0 1 .9.6l1.2 2.9v2.5h-1.2" />
      <path d="M2.5 17h1.6M7.2 17h6.4" />
      <circle cx="5.6" cy="17.2" r="1.4" />
      <circle cx="14.8" cy="17.2" r="1.4" />
      <circle cx="18.5" cy="6.5" r="3.6" />
      <path d="M18.5 4.8v1.7l1.2.8" />
    </>
  ),
  // End of shift: a clipboard, and on it the sun setting on a line.
  shift: (
    <>
      <path d="M9 4.5H7a1.5 1.5 0 0 0-1.5 1.5v13.5A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 17 4.5h-2" />
      <rect x="9" y="3" width="6" height="3" rx="1" />
      <path d="M8 17.5h8" />
      <path d="M9.5 17.5a2.5 2.5 0 0 1 5 0" />
      <path d="M12 10.5v1.6M8 12.4l1 1M16 12.4l-1 1" />
    </>
  ),
  // Movements: a tanker, tank behind the cab, on the move.
  movements: (
    <>
      <rect x="2.5" y="7.5" width="11" height="6.5" rx="3.25" />
      <path d="M13.5 14V9.5h3.6a1 1 0 0 1 .9.6l1.9 4.4V17h-1.4" />
      <path d="M2.5 17h1.9M7.6 17h7.8" />
      <circle cx="6" cy="17.2" r="1.6" />
      <circle cx="17" cy="17.2" r="1.6" />
      <path d="M16 9.5v2.5h3" />
    </>
  ),
  // Driver conduct: the wheel, three spokes to the hub.
  behaviour: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2" />
      <path d="M3.6 10.8 10 11.6M20.4 10.8 14 11.6M12 14v6.5" />
    </>
  ),
  // Night driving: a road running off under a crescent moon.
  night: (
    <>
      <path d="M18.3 2.8a2.9 2.9 0 1 0 2.9 3.9 3.4 3.4 0 0 1-2.9-3.9Z" />
      <path d="M4 21 9.5 11M20 21 14.5 11" />
      <path d="M12 13.5v1.5M12 18v2.5" />
    </>
  ),
  // Speed Report: a dial, and the rows of a day's sheet under it.
  probeReport: (
    <>
      <path d="M12 3v7" />
      <path d="M9 3h6" />
      <path d="M12 21v-5" />
      <path d="M8 10h8v3a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z" />
      <path d="M4 4l16 16" />
    </>
  ),
  speedReport: (
    <>
      <path d="M5.5 13a6.5 6.5 0 0 1 13 0" />
      <path d="m12 13 4-3" />
      <circle cx="12" cy="13" r="1.1" />
      <path d="M4.5 17h15M4.5 20.500h15" />
    </>
  ),
  // Overspeeding: a dial, its needle pinned past the last mark.
  overspeed: (
    <>
      <path d="M4.2 17.5a8.5 8.5 0 1 1 15.6 0" />
      <path d="M12 6v1.5M6.3 8.4l1 1M17.7 8.4l-1 1M4.5 13h1.4" />
      <path d="m12 14.5 6.8-3.4" />
      <circle cx="12" cy="14.5" r="1.4" />
    </>
  ),
  // Vehicle utilization: the day as a dial, the used part filled.
  utilisation: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 12V3.5a8.5 8.5 0 1 1-8.5 8.5Z" fill="currentColor" fillOpacity=".22" stroke="none" />
      <path d="M12 3.5V12H3.5" />
    </>
  ),
  // Monthly report: a month's page, its four weeks as bars.
  monthly: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 9.5h17" />
      <path d="M7.5 17.5V16M10.5 17.5v-4M13.5 17.5V15M16.5 17.5v-5" />
    </>
  ),
  // Operations performance: two planned shifts, each run part way, and a fuel drop.
  opsperf: (
    <>
      <rect x="3" y="5" width="11.5" height="4" rx="1.2" />
      <path d="M4.8 7h6" />
      <rect x="3" y="13" width="11.5" height="4" rx="1.2" />
      <path d="M4.8 15h2.6" />
      <path d="M18.5 10.5s-2.9 3.2-2.9 5.3a2.9 2.9 0 0 0 5.8 0c0-2.1-2.9-5.3-2.9-5.3z" />
    </>
  ),
  // Machinery: an excavator, boom and bucket over its tracks.
  machinery: (
    <>
      <rect x="3" y="16" width="11" height="4" rx="2" />
      <path d="M5 16v-4h6l1.5 4" />
      <path d="M11 12l4.5-6 4 4" />
      <path d="M19.5 10v3.5l-2.5 1" />
    </>
  ),
};

export default function ReportIcon({ name, className = '' }) {
  const mark = MARKS[name];
  if (!mark) return null;
  return (
    <svg className={`report-icon ${className}`} width="1em" height="1em" viewBox="0 0 24 24"
         fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"
         aria-hidden="true" focusable="false">
      {mark}
    </svg>
  );
}
