import { formatCsvMoney } from '@/engine/br';
import type { DmedRow, TemplateConfig } from '@/engine/types';
import { DMED_FIELD_LABELS, getDmedFieldValue, isMonetaryField } from './defaultTemplate';

function columnLetterToIndex(letter: string): number {
  const upper = letter.trim().toUpperCase();
  let result = 0;
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

function escapeCsvCell(value: string): string {
  if (/[;\r\n"]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Generate a semicolon-separated UTF-8 BOM CSV with Brazilian decimal commas. */
export function exportDmedCsv(rows: DmedRow[], config: TemplateConfig): string {
  const sortedMappings = [...config.mappings].sort(
    (a, b) => columnLetterToIndex(a.columnLetter) - columnLetterToIndex(b.columnLetter),
  );

  const headerLine = sortedMappings
    .map((m) => escapeCsvCell(m.headerLabel ?? DMED_FIELD_LABELS[m.field]))
    .join(';');

  const dataLines = rows.map((row) =>
    sortedMappings
      .map((m) => {
        const val = getDmedFieldValue(row, m.field);
        if (val === undefined) return '';
        const text = isMonetaryField(m.field) ? formatCsvMoney(val as number) : String(val);
        return escapeCsvCell(text);
      })
      .join(';'),
  );

  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}
