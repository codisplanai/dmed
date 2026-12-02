import * as XLSX from 'xlsx';
import { normalizeAsciiUpper } from '@/engine/br';
import type { ColumnMapping, DmedField } from '@/engine/types';

export interface DetectedColumn {
  letter: string;
  label: string;
}

export interface DetectedTemplate {
  sheetNames: string[];
  sheetName: string;
  headerRow: number;
  dataStartRow: number;
  columns: DetectedColumn[];
  suggestedMappings: ColumnMapping[];
}

const HEADER_KEYWORDS = ['NFS', 'NOTA', 'CPF', 'NOME', 'VALOR', 'NASC', 'DEP'] as const;
const MAX_HEADER_SCAN_ROWS = 20;

/** Convert a 0-based column index to Excel A1 column letters (A..ZZZ). */
function columnIndexToLetter(index: number): string {
  let n = index;
  let letter = '';
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function decodeCsvText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

function detectCsvDelimiter(text: string): ';' | ',' | undefined {
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(0, 5);

  let semicolons = 0;
  let commas = 0;
  for (const line of lines) {
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ';') semicolons++;
        else if (ch === ',') commas++;
      }
    }
  }

  if (semicolons > commas) return ';';
  if (commas > semicolons) return ',';
  return undefined;
}

function readWorkbook(buffer: ArrayBuffer, fileType: 'xlsx' | 'csv'): XLSX.WorkBook {
  if (fileType === 'csv') {
    const text = decodeCsvText(buffer);
    const delimiter = detectCsvDelimiter(text);
    return XLSX.read(text, {
      type: 'string',
      ...(delimiter ? { FS: delimiter } : {}),
    });
  }
  return XLSX.read(buffer, { type: 'array' });
}

function readRowColumns(
  ws: XLSX.WorkSheet,
  rowOneBased: number,
  maxColZeroBased: number,
): DetectedColumn[] {
  const cols: DetectedColumn[] = [];
  const r = rowOneBased - 1;
  for (let c = 0; c <= maxColZeroBased; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
    const raw = cell?.v != null ? String(cell.v) : (cell?.w ?? '');
    const label = raw.trim();
    if (label.length > 0) {
      cols.push({ letter: columnIndexToLetter(c), label });
    }
  }
  return cols;
}

function findHeaderRow(ws: XLSX.WorkSheet, range: XLSX.Range): number {
  const maxScan = Math.min(MAX_HEADER_SCAN_ROWS, range.e.r + 1);
  let firstNonEmptyRow: number | undefined;

  for (let rowNum = 1; rowNum <= maxScan; rowNum++) {
    const cols = readRowColumns(ws, rowNum, range.e.c);
    if (cols.length === 0) continue;
    if (firstNonEmptyRow === undefined) {
      firstNonEmptyRow = rowNum;
    }

    let matchCount = 0;
    for (const col of cols) {
      const norm = normalizeAsciiUpper(col.label);
      if (HEADER_KEYWORDS.some((kw) => norm.includes(kw))) {
        matchCount++;
      }
    }
    if (matchCount >= 3) {
      return rowNum;
    }
  }

  return firstNonEmptyRow ?? 1;
}

function matchExplicitField(norm: string): DmedField | undefined {
  if ((norm.includes('NFS') || norm.includes('NOTA')) && !norm.includes('VALOR')) return 'nota';
  if (norm.includes('NASC') || norm.includes('D/N')) return 'nasc_dependente';
  if (norm.includes('CPF') && norm.includes('DEP')) return 'cpf_dependente';
  if (norm.includes('CPF') && norm.includes('TIT')) return 'cpf_titular';
  if (norm.includes('NOME') && norm.includes('DEP')) return 'nome_dependente';
  if (norm.includes('NOME') && norm.includes('TIT')) return 'nome_titular';
  if (norm.includes('VALOR') && norm.includes('DEP')) return 'valor_dependente';
  if (norm.includes('VALOR') && norm.includes('TIT')) return 'valor_titular';
  return undefined;
}

function suggestMappings(columns: DetectedColumn[]): ColumnMapping[] {
  const mappedByCol = new Map<string, ColumnMapping>();
  const usedFields = new Set<DmedField>();

  const tryAssign = (col: DetectedColumn, field: DmedField | undefined) => {
    if (!field || mappedByCol.has(col.letter) || usedFields.has(field)) return;
    usedFields.add(field);
    mappedByCol.set(col.letter, {
      field,
      columnLetter: col.letter,
      headerLabel: col.label,
    });
  };

  // Pass 1: explicit labels (including qualified TITULAR / DEP columns)
  for (const col of columns) {
    tryAssign(col, matchExplicitField(normalizeAsciiUpper(col.label)));
  }

  // Pass 2: generic labels (e.g. dual VALOR -> valor_titular then valor_dependente)
  for (const col of columns) {
    if (mappedByCol.has(col.letter)) continue;
    const norm = normalizeAsciiUpper(col.label);
    if (norm.includes('CPF') && !norm.includes('DEP')) {
      tryAssign(col, 'cpf_titular');
    } else if (norm.includes('NOME') && !norm.includes('DEP')) {
      tryAssign(col, 'nome_titular');
    } else if (norm.includes('VALOR')) {
      const target: DmedField | undefined = !usedFields.has('valor_titular')
        ? 'valor_titular'
        : !usedFields.has('valor_dependente')
          ? 'valor_dependente'
          : undefined;
      tryAssign(col, target);
    }
  }

  return columns
    .map((col) => mappedByCol.get(col.letter))
    .filter((m): m is ColumnMapping => m !== undefined);
}

/** Read an .xlsx or .csv template buffer with SheetJS and suggest header row + column mappings. */
export function detectTemplateHeaders(
  buffer: ArrayBuffer,
  fileType: 'xlsx' | 'csv',
  preferredSheet?: string,
  preferredHeaderRow?: number,
): DetectedTemplate {
  const wb = readWorkbook(buffer, fileType);
  const sheetNames = wb.SheetNames;
  if (sheetNames.length === 0) {
    throw new Error('Planilha sem abas legíveis.');
  }

  const sheetName =
    preferredSheet && sheetNames.includes(preferredSheet) ? preferredSheet : sheetNames[0];
  const ws = wb.Sheets[sheetName];
  const ref = ws?.['!ref'];

  if (!ws || !ref) {
    const headerRow = preferredHeaderRow !== undefined && preferredHeaderRow >= 1 ? preferredHeaderRow : 1;
    return {
      sheetNames,
      sheetName,
      headerRow,
      dataStartRow: headerRow + 1,
      columns: [],
      suggestedMappings: [],
    };
  }

  const range = XLSX.utils.decode_range(ref);
  const headerRow =
    preferredHeaderRow !== undefined && preferredHeaderRow >= 1
      ? preferredHeaderRow
      : findHeaderRow(ws, range);
  const columns = readRowColumns(ws, headerRow, range.e.c);

  return {
    sheetNames,
    sheetName,
    headerRow,
    dataStartRow: headerRow + 1,
    columns,
    suggestedMappings: suggestMappings(columns),
  };
}
