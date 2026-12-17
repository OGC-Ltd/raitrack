import { plateKey } from './fleetListFile';

const SOURCE_SHEET = 'Sheet1';
const MAX_WORKBOOK_ROWS = 100_000;
const MAX_EMPTY_ROW_RUN = 200;
const MIN_YEAR = 2015;
const MAX_YEAR = 2100;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

const text = (value) => {
  if (value == null) return '';
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if ('result' in value) return text(value.result);
    if ('text' in value) return String(value.text);
  }
  return String(value);
};

const headerKey = (value) => text(value).replace(/\s+/g, ' ').trim().toUpperCase();
const isUnit = (value) => typeof value === 'string' && /[A-Z]/i.test(value) && /\d/.test(value);

function validDay(year, month, day) {
  if (year < MIN_YEAR || year > MAX_YEAR) return { outOfRange: true };
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return { day: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
}

function parseDay(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return validDay(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(EXCEL_EPOCH + Math.floor(value) * 86_400_000);
    return validDay(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  const raw = text(value).trim();
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return validDay(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  return null;
}

function parseLitres(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  const raw = text(value).trim();
  const normalized = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replace(/,/g, '') : raw;
  if (!normalized || !/^\d+(\.\d+)?$/.test(normalized)) return null;
  const litres = Number(normalized);
  return Number.isFinite(litres) ? litres : null;
}

function nonEmpty(row) {
  return (row ?? []).some((value) => text(value).trim() !== '');
}

function headerAt(rows) {
  for (let i = 0; i < rows.length; i += 1) {
    const head = (rows[i] ?? []).map(headerKey);
    const date = head.indexOf('DATE');
    const plate = head.indexOf('REG NO');
    const litres = head.indexOf('LTRS LAST FUELLED');
    if (date >= 0 && plate >= 0 && litres >= 0) return { row: i, date, plate, litres };
  }
  return null;
}

function skippedSheet(name, reason, count = 0) {
  return { name, status: 'skipped', read: 0, skipped: count, reason };
}

function rowsAreMisaligned(rows, header) {
  let validRegistrations = 0;
  for (const row of rows.slice(header.row + 1)) {
    if (!nonEmpty(row)) continue;
    if (isUnit(row?.[header.plate])) validRegistrations += 1;
  }
  return validRegistrations === 0 && rows.slice(header.row + 1).some(nonEmpty);
}

/**
 * Parse the selected workbook sheet. Other sheets are reported but never summed:
 * the workbook's 2023 sheet overlaps the Sheet1 master.
 */
export function readFuelSheets(sheets) {
  const rows = [];
  const sheetReports = [];
  const skipped = { noDate: 0, outOfRange: 0, noLitres: 0, noUnit: 0, sheets: 0 };
  const inputs = sheets ?? [];
  const selected = inputs.find(({ name }) => String(name).toLowerCase() === SOURCE_SHEET.toLowerCase());

  for (const sheet of inputs) {
    const name = String(sheet?.name ?? '');
    const sourceRows = sheet?.rows ?? [];
    const header = headerAt(sourceRows);
    const dataRows = header
      ? sourceRows.slice(header.row + 1).filter(nonEmpty)
      : sourceRows.filter(nonEmpty);

    if (name.toLowerCase() !== SOURCE_SHEET.toLowerCase()) {
      const reason = !header
        ? 'No REG NO header'
        : rowsAreMisaligned(sourceRows, header)
          ? 'Rows do not align with the header columns'
          : `Not selected; ${SOURCE_SHEET} is the master sheet`;
      sheetReports.push(skippedSheet(name, reason, dataRows.length));
      skipped.sheets += 1;
      continue;
    }

    if (!header) {
      sheetReports.push(skippedSheet(name, 'Missing DATE, REG NO or LTRS LAST FUELLED header'));
      skipped.sheets += 1;
      continue;
    }

    if (rowsAreMisaligned(sourceRows, header)) {
      sheetReports.push(skippedSheet(name, 'Rows do not align with the header columns', dataRows.length));
      skipped.sheets += 1;
      continue;
    }

    let read = 0;
    let rejected = 0;
    for (const row of sourceRows.slice(header.row + 1)) {
      if (!nonEmpty(row)) continue;
      const dateValue = row?.[header.date];
      const plateValue = row?.[header.plate];
      const litresValue = row?.[header.litres];
      const parsedDay = parseDay(dateValue);

      if (!parsedDay?.day) {
        if (parsedDay?.outOfRange) skipped.outOfRange += 1;
        else skipped.noDate += 1;
      }
      const key = plateKey(plateValue);
      if (!isUnit(plateValue) || !key) skipped.noUnit += 1;
      const litres = parseLitres(litresValue);
      if (litres == null) skipped.noLitres += 1;

      if (!parsedDay?.day || !isUnit(plateValue) || !key || litres == null) {
        rejected += 1;
        continue;
      }

      rows.push({ day: parsedDay.day, plateKey: key, litres });
      read += 1;
    }

    sheetReports.push({ name, status: 'read', read, skipped: rejected });
  }

  if (!selected) {
    throw new Error(`The workbook must contain the ${SOURCE_SHEET} sheet.`);
  }

  return { rows, read: rows.length, skipped, sheets: sheetReports };
}

function cellValue(value) {
  if (value == null || value instanceof Date || typeof value !== 'object') return value;
  if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
  if ('result' in value) return cellValue(value.result);
  if ('text' in value) return String(value.text);
  return String(value);
}

function rowsFromWorksheet(worksheet) {
  const rows = [];
  let blankRun = 0;
  const end = Math.min(worksheet.rowCount, MAX_WORKBOOK_ROWS);
  for (let index = 1; index <= end; index += 1) {
    const cells = [];
    worksheet.getRow(index).eachCell((cell, column) => {
      cells[column - 1] = cell.isMerged && cell.master !== cell ? '' : cellValue(cell.value);
    });
    if (!nonEmpty(cells)) {
      blankRun += 1;
      if (blankRun >= MAX_EMPTY_ROW_RUN) break;
    } else {
      blankRun = 0;
    }
    rows.push(cells);
  }
  return rows;
}

/** Read an uploaded Excel workbook without walking its declared million-row blank tail. */
export async function readFuelWorkbook(file) {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(typeof file?.arrayBuffer === 'function' ? await file.arrayBuffer() : file);
  return readFuelSheets(workbook.worksheets.map((worksheet) => ({
    name: worksheet.name,
    rows: rowsFromWorksheet(worksheet),
  })));
}
