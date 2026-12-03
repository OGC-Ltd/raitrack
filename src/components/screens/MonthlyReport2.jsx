/*
 * Reports › Monthly report 2: the same month's figures as the Monthly report, laid out as the
 * design the operator brought on 3 December 2026 (A4 portrait, sentences and a key takeaway on
 * every page, a week-by-week last page). It IS the Monthly report screen — same loaders, same
 * endpoints, same drafts and corrections — asked for the other document (lib/execReport2Doc).
 *
 * It sits beside the live report rather than replacing it, while the layout is being tried out.
 */

import MonthlyReport from './MonthlyReport';

export default function MonthlyReport2(props) {
  return <MonthlyReport {...props} variant="v2" />;
}
