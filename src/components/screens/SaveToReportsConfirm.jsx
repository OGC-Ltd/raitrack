import './SaveToReportsConfirm.css';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * Asked before the Monthly report's PDF goes to Saved reports (S3, api/reportFiles).
 *
 * Saving is not dangerous, so this is a calm panel under the toolbar's Save to reports
 * button rather than the amber strip the delete and discard confirms keep (operator,
 * 1 Dec 2026: "too alarming; calm and clear"). It says what is saved, that anyone here
 * can download it and that it is not changed afterwards, and whether the month already
 * has saved reports, since a save never replaces one. Escape is the same as Not yet.
 */
export default function SaveToReportsConfirm({ periodLabel, corrections = 0, alreadySaved = 0, onCancel, onSave }) {
  const which = periodLabel ? `the ${periodLabel} report` : 'the report';
  return (
    <div className="stc" role="alertdialog" aria-labelledby="mr2-file" aria-describedby="mr2-file-what"
         onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); onCancel(); } }}>
      <i className="ti ti-cloud-upload stc__icon" aria-hidden="true" />
      <div className="stc__body">
        <p className="stc__title" id="mr2-file">Save {which} as it stands?</p>
        <ul className="stc__facts" id="mr2-file-what">
          <li>Anyone here can download it from Saved reports, and it is not changed afterwards.</li>
          {corrections > 0 && <li>It includes your {plural(corrections, 'correction')}.</li>}
          {alreadySaved > 0 && (
            <li>{periodLabel ?? 'This month'} already has {plural(alreadySaved, 'saved report')}; this adds another.</li>
          )}
        </ul>
      </div>
      <div className="stc__actions">
        <button type="button" className="sp4-ghost-btn stc__btn" onClick={onCancel} autoFocus>Not yet</button>
        <button type="button" className="sp4-submit-btn stc__btn" onClick={onSave}>Save to reports</button>
      </div>
    </div>
  );
}
