// Filed reports (fleet-server modules/reports/report-files): a finished report's PDF kept in S3
// under ndoo/reports/ for the organisation (operator, 1 Dec 2026: "ensure we can save the report in
// an s3 bucket"). The PDF is the one the page draws; the server keeps it as sent. A filed report
// is a record: it is not saved over or deleted from the page.

import { apiFetch } from '../services/api';

const base = (orgId) => `/api/v1/organisations/${orgId}/report-files`;

/** The most a filed PDF may weigh (the server refuses more). */
export const MAX_REPORT_FILE_BYTES = 20 * 1024 * 1024;

/** The organisation's filed copies of a report, newest first: [{ id, period, title, fileName, fileSize, savedBy, createdAt }]. */
export async function listReportFiles({ orgId, kind, period, signal }) {
  const q = new URLSearchParams({ kind, ...(period ? { period } : {}) });
  return (await apiFetch(`${base(orgId)}?${q}`, { signal })).data ?? [];
}

/** File a report's PDF (a Blob). Answers with the filed report as listed. */
export async function fileReport({ orgId, kind, period, title, fileName, draftId, blob }) {
  if (blob.size > MAX_REPORT_FILE_BYTES) throw new Error(`The PDF is over ${MAX_REPORT_FILE_BYTES / 1024 / 1024} MB`);
  const q = new URLSearchParams({ kind, period, title: title ?? '', fileName, ...(draftId ? { draftId } : {}) });
  const res = await apiFetch(`${base(orgId)}?${q}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'application/pdf' } });
  return res.data;
}

/** A link (minutes long) that downloads a filed report: { fileName, url, expiresIn }. */
export async function reportFileLink({ orgId, id }) {
  return (await apiFetch(`${base(orgId)}/${encodeURIComponent(id)}/download`)).data;
}
