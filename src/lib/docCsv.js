// Any report document (the sheet a PDF is drawn from: title, details, blocks)
// as a CSV (operator, 4 Nov 2026: "I need to have the option to download all
// reports in CSV as well — this cuts across all organisations and reports").
// The CSV holds what the PDF holds, top to bottom: the details, each section's
// heading, its figures as label/value lines, its tables with their headings,
// and notes; a blank line between sections. Excel opens it as one sheet.
//
// Pure: returns { head, body } for utils/tableExport downloadTableCsv.

const text = (c) => String(c?.text ?? c ?? '');

function tableLines(t) {
  return [t.head.map(String), ...t.rows.map((row) => row.map(text))];
}

export function docCsv(doc) {
  const body = [];
  for (const m of doc?.meta ?? []) body.push([m.label, m.value]);
  if (doc?.date) body.push(['Date', doc.date]);
  if (doc?.reportNo) body.push(['Report no.', doc.reportNo]);
  for (const b of doc?.blocks ?? []) {
    switch (b.kind) {
      case 'h2': case 'bar': body.push([]); body.push([b.aside ? `${b.title} (${b.aside})` : b.title]); break;
      case 'h3': body.push([b.aside ? `${b.title} (${b.aside})` : b.title]); break;
      case 'figures': for (const i of b.items ?? []) body.push([i.label, i.value]); break;
      case 'table': body.push(...tableLines(b)); break;
      case 'pair':
        for (const h of b.halves ?? []) {
          body.push([h.aside ? `${h.title} (${h.aside})` : h.title]);
          if (h.body?.kind === 'table') body.push(...tableLines(h.body)); else if (h.body?.text) body.push([h.body.text]);
        }
        break;
      case 'none': case 'note': if (b.text?.trim()) body.push([b.text]); break;
      case 'handover': {
        const lines = (b.lines ?? []).filter((l) => l?.trim());
        if (lines.length) { body.push([]); body.push(['Handover']); for (const l of lines) body.push([l]); }
        break;
      }
      default: break;
    }
  }
  // `doc` rides along for the Excel file (utils/xlsxExport), which lays the sections out as the PDF has them
  return { head: [doc?.title ?? 'Report'], body, doc };
}

/**
 * The same document for Excel, but broken at its bars into one TAB each
 * (operator, 15 Dec 2026: "i would prefer the breaks to be in tabs and not long
 * list" — a month of Movements was 31 days stacked down one sheet). A `bar` block
 * is what the PDF draws a full-width band for: a day, or a day's vehicle type.
 *
 * The CSV keeps the one flat sheet, since a CSV has no tabs; `sheets` is read only
 * by the Excel writer (utils/xlsxExport buildWorkbook), which lays each one out as
 * the PDF has it. A document with no bars, or only one, is left exactly as it was.
 *
 * Pure. Tab names are not trimmed or de-duplicated here — xlsxExport's tabNamer
 * does both, and knows what Excel forbids.
 */
export function docTabs(doc) {
  const flat = docCsv(doc);
  const blocks = doc?.blocks ?? [];
  const at = blocks.map((b, i) => (b?.kind === 'bar' ? i : -1)).filter((i) => i >= 0);
  if (at.length < 2) return flat;
  // Anything above the first bar (the overview of the whole run) opens the first tab
  const cuts = at.map((start, n) => blocks.slice(n === 0 ? 0 : start, at[n + 1] ?? blocks.length));
  const parts = cuts.map((part) => {
    const bar = part.find((b) => b?.kind === 'bar');
    return { name: tabName(bar), doc: { ...doc, blocks: part } };
  });
  return { ...flat, doc: parts[0].doc, sheetName: parts[0].name, sheets: parts.slice(1) };
}

/** "Plant · 14 Nov 2026 (00:00hrs – 00:00hrs)" → "Plant 14 Nov 2026": the band's own words, without its aside. */
function tabName(bar) {
  return String(bar?.title ?? 'Sheet').replace(/\s*·\s*/g, ' ').trim() || 'Sheet';
}

/** A filename slug from the document's name: "End of Shift Report Sukari 2026-11-04" → "end-of-shift-report-sukari-2026-11-04". */
export const docSlug = (doc) => String(doc?.docName ?? doc?.filename ?? doc?.title ?? 'report')
  .replace(/\.pdf$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
