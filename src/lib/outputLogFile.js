/**
 * The daily output log's Excel workbook, read in the browser: every tab that is the log (lib/opsOutput readOutputLog
 * knows it by its headings), so a tab per month is read as well as one growing tab.
 */

import { readOutputLog } from './opsOutput';

/** As fleet-server planner.schema OUTPUT_LOG_MAX. */
export const MAX_OUTPUT_ENTRIES = 4000;
const MAX_ROWS = 50_000;

/** A cell as a person sees it: a formula's result, a link's or a rich text's words. */
function cellValue(v) {
  if (v == null || typeof v !== 'object' || v instanceof Date) return v ?? null;
  if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
  if ('result' in v) return cellValue(v.result);
  if ('text' in v) return cellValue(v.text);
  return null;
}

/** `{ entries, blank, undated, sheets }` from `[{ name, rows }]`; null when no tab is the log. */
export function readOutputSheets(tabs) {
  const out = { entries: [], blank: 0, undated: 0, sheets: [] };
  for (const { name, rows } of tabs) {
    const log = readOutputLog(rows);
    if (!log) continue;
    out.sheets.push(name);
    out.blank += log.blank;
    out.undated += log.undated;
    for (const e of log.entries) out.entries.push({ ...e, sheet: name });
  }
  return out.sheets.length ? out : null;
}

export async function readOutputWorkbook(file) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(typeof file?.arrayBuffer === 'function' ? await file.arrayBuffer() : file);
  return readOutputSheets(wb.worksheets.map((ws) => {
    const rows = [];
    ws.eachRow((r, n) => {
      if (n > MAX_ROWS) return;
      const cells = [];
      r.eachCell((c, i) => { cells[i - 1] = cellValue(c.value); });
      rows[n - 1] = cells;
    });
    return { name: ws.name, rows };
  }));
}
