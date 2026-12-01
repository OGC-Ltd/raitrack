/**
 * A screen kept while another shows (operator, 1 Dec 2026: "assume that I am generating a report
 * and switch tab ... I should not suffer the consequences but rather have the ability for the task
 * to continue running and my data or progress not lost").
 *
 * Frozen, the screen stays mounted: its state, its running reads and its own effects carry on, but
 * React neither draws it nor spends time on it (the tree suspends and is hidden; react-freeze's way,
 * on React 18). Unfrozen, it shows again as it was, with whatever came in meanwhile.
 */

import { Fragment, Suspense, useRef } from 'react';

function Gate({ frozen, children }) {
  const hold = useRef(null);
  if (frozen) {
    if (!hold.current) {
      let release;
      const promise = new Promise((resolve) => { release = resolve; });
      hold.current = { promise, release };
    }
    throw hold.current.promise;
  }
  if (hold.current) {
    hold.current.release();
    hold.current = null;
  }
  return <Fragment>{children}</Fragment>;
}

export default function Freeze({ frozen, children }) {
  return (
    <Suspense fallback={null}>
      <Gate frozen={frozen}>{children}</Gate>
    </Suspense>
  );
}
