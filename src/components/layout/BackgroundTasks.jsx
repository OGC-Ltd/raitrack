/**
 * The header's note of work going on out of sight (lib/backgroundTasks): a report still reading on
 * a tab the user left, with how far it has got, then "ready" until they go back to it. A click
 * goes back. Work on the screen in view is not shown; a finished one is cleared once seen.
 */

import { useEffect } from 'react';
import { useAppActions, useAppFields } from '../../context/AppContext';
import { chooseReport, useCurrentReport } from '../../lib/reportNav';
import { taskClear, useBackgroundTasks } from '../../lib/backgroundTasks';
import './BackgroundTasks.css';

const pctOf = (t) => (t.total > 0 ? Math.min(99, Math.floor((t.done / t.total) * 100)) : null);

export default function BackgroundTasks() {
  const tasks = useBackgroundTasks();
  const { desktopActiveTab } = useAppFields('desktopActiveTab');
  const { setDesktopActiveTab } = useAppActions();
  const report = useCurrentReport();
  const inView = (t) => t.tab === desktopActiveTab && (!t.report || t.report === report);

  // Finished and now in view: seen, so it goes
  useEffect(() => {
    tasks.filter((t) => t.state !== 'running' && inView(t)).forEach((t) => taskClear(t.id));
  }, [tasks, desktopActiveTab, report]); // eslint-disable-line react-hooks/exhaustive-deps

  const away = tasks.filter((t) => !inView(t));
  if (!away.length) return null;
  const open = (t) => {
    if (t.report) chooseReport(t.report);
    setDesktopActiveTab(t.tab);
  };
  return (
    <div className="bgt" role="status" aria-live="polite">
      {away.slice(-2).map((t) => {
        const pct = pctOf(t);
        const words = t.state === 'ready' ? 'ready' : t.state === 'failed' ? 'stopped' : pct != null ? `${pct}%` : 'running';
        return (
          <button key={t.id} type="button" className={`bgt__chip bgt__chip--${t.state}`} onClick={() => open(t)}
                  title={t.state === 'running' ? `${t.label}: still running. Open it` : `${t.label}: ${words}. Open it`}>
            <i className={`ti ${t.state === 'ready' ? 'ti-circle-check' : t.state === 'failed' ? 'ti-alert-circle' : 'ti-loader-2 bgt__spin'}`} aria-hidden="true" />
            <span className="bgt__label">{t.label}</span>
            <span className="bgt__state">{words}</span>
            {t.state === 'running' && pct != null && <span className="bgt__bar" style={{ '--bgt-pct': `${pct}%` }} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
