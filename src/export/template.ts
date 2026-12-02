import ExcelJS from 'exceljs';
import type { DmedRow, TemplateConfig } from '@/engine/types';
import { DMED_FIELD_LABELS, getDmedFieldValue, isMonetaryField } from './defaultTemplate';

/** Write DMED rows into an ExcelJS workbook, preserving existing template layout/styles when given. */
export async function exportDmedXlsx(
  rows: DmedRow[],
  config: TemplateConfig,
  templateBuffer?: ArrayBuffer,
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  let ws: ExcelJS.Worksheet | undefined;

  if (templateBuffer) {
    await wb.xlsx.load(templateBuffer);
    ws = (config.sheetName ? wb.getWorksheet(config.sheetName) : undefined) ?? wb.worksheets[0];
    if (!ws) {
      throw new Error('Planilha-modelo sem abas.');
    }
  } else {
    ws = wb.addWorksheet(config.sheetName || 'Dmed');
    const headerRow = ws.getRow(config.headerRow);
    for (const mapping of config.mappings) {
      const cell = headerRow.getCell(mapping.columnLetter);
      cell.value = mapping.headerLabel ?? DMED_FIELD_LABELS[mapping.field];
      cell.font = { bold: true };
    }
  }

  // Always fill in-place with ws.getRow (never ws.addRow) so pre-formatted blank rows stay intact.
  for (let i = 0; i < rows.length; i++) {
    const dmedRow = rows[i];
    const row = ws.getRow(config.dataStartRow + i);

    for (const mapping of config.mappings) {
      const cell = row.getCell(mapping.columnLetter);
      const val = getDmedFieldValue(dmedRow, mapping.field);

      if (val === undefined) {
        cell.value = null;
      } else if (isMonetaryField(mapping.field)) {
        cell.value = (val as number) / 100;
        if (!cell.numFmt) {
          cell.numFmt = '#,##0.00';
        }
      } else {
        cell.value = String(val);
      }
    }
  }

  return new Uint8Array(await wb.xlsx.writeBuffer());
}
