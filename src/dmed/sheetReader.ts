import ExcelJS from 'exceljs';
import { digitsOnly, normalizeAsciiUpper, parseBrDate, parseBrMoneyCents } from '@/engine/br';
import type { DmedField, TemplateConfig } from '@/engine/types';
import { DMED_FIELD_LABELS } from '@/export/defaultTemplate';
import type { DmedIssue, SheetEntry, SheetReadResult } from './types';

type CellText = string | number | Date | undefined;

/** Reduce an ExcelJS cell value (formula, rich text, hyperlink, date...) to a plain value. */
function plainCellValue(value: ExcelJS.CellValue): CellText {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value;
  if (typeof value === 'object') {
    if ('result' in value) return plainCellValue((value as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
    if ('richText' in value) {
      return (value as ExcelJS.CellRichTextValue).richText.map((r) => r.text).join('');
    }
    if ('text' in value) return String((value as ExcelJS.CellHyperlinkValue).text);
    if ('error' in value) return undefined;
  }
  return String(value);
}

function asText(value: CellText): string {
  if (value === undefined) return '';
  if (value instanceof Date) return '';
  return String(value).trim();
}

/**
 * CPF may come as text ("123.456.789-09") or as a number that lost its leading zeros
 * (1234567809). Numbers are left-padded to 11 digits; text keeps its digits as typed.
 */
export function readCpf(value: CellText): string {
  if (value === undefined || value instanceof Date) return '';
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) return String(value);
    const d = String(value);
    return d.length <= 11 ? d.padStart(11, '0') : d;
  }
  return digitsOnly(value);
}

/** Money as a number (reais) or Brazilian text ("1.270,50", "R$ 80,00"); returns cents. */
export function readMoneyCents(value: CellText): number | undefined | 'invalido' {
  if (value === undefined || value instanceof Date) return undefined;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'invalido';
    return Math.round(value * 100);
  }
  const text = value.trim();
  if (!text) return undefined;
  const negative = /^-/.test(text);
  const cents = parseBrMoneyCents(text.replace(/^-\s*/, ''));
  if (cents === undefined) {
    // Plain dot-decimal text such as "80.5" typed in a text cell.
    if (/^-?\d+\.\d{1,2}$/.test(text)) return Math.round(Number(text) * 100);
    return 'invalido';
  }
  return negative ? -cents : cents;
}

/** Excel serial date (1900 system) to DD/MM/AAAA. */
function serialToBrDate(serial: number): string | undefined {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return undefined;
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}

/** Date as an Excel date cell, a serial number or text DD/MM/AAAA; returns DD/MM/AAAA. */
export function readBrDate(value: CellText, refYear?: number): string | undefined | 'invalido' {
  if (value === undefined) return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return 'invalido';
    // ExcelJS returns dates at UTC midnight.
    return `${String(value.getUTCDate()).padStart(2, '0')}/${String(value.getUTCMonth() + 1).padStart(2, '0')}/${value.getUTCFullYear()}`;
  }
  if (typeof value === 'number') return serialToBrDate(value) ?? 'invalido';
  const text = value.trim();
  if (!text) return undefined;
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return parseBrDate(`${iso[3]}/${iso[2]}/${iso[1]}`) ?? 'invalido';
  return parseBrDate(text, refYear) ?? 'invalido';
}

function cleanName(value: CellText): string {
  return asText(value).replace(/\s+/g, ' ');
}

/** Read the corrected Dmed spreadsheet (.xlsx) back using the same column mapping the app exported with. */
export async function readCorrectedSheet(
  buffer: ArrayBuffer,
  config: TemplateConfig,
  anoCalendario?: number,
): Promise<SheetReadResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    throw new Error('Não foi possível ler a planilha. Envie o arquivo .xlsx salvo pelo Excel ou LibreOffice.');
  }
  const ws = (config.sheetName ? wb.getWorksheet(config.sheetName) : undefined) ?? wb.worksheets[0];
  if (!ws) throw new Error('A planilha não tem abas.');

  const issues: DmedIssue[] = [];
  const col = new Map<DmedField, string>();
  for (const m of config.mappings) col.set(m.field, m.columnLetter);

  for (const required of ['cpf_titular', 'nome_titular', 'valor_titular'] as const) {
    if (!col.has(required)) {
      throw new Error(`O modelo escolhido não tem a coluna "${DMED_FIELD_LABELS[required]}".`);
    }
  }

  // Header sanity check: warn when the header row does not look like the chosen model.
  const headerRow = ws.getRow(config.headerRow);
  const mismatched = config.mappings.filter((m) => {
    if (!m.headerLabel) return false;
    const found = normalizeAsciiUpper(asText(plainCellValue(headerRow.getCell(m.columnLetter).value)));
    return found !== normalizeAsciiUpper(m.headerLabel);
  });
  if (mismatched.length > 0 && mismatched.length === config.mappings.filter((m) => m.headerLabel).length) {
    issues.push({
      nivel: 'erro',
      mensagem: `O cabeçalho da linha ${config.headerRow} não corresponde ao modelo "${config.name}". Confira se escolheu o modelo usado para exportar a planilha.`,
    });
    return { entries: [], issues, linhasVazias: 0, totalPlanilhaCents: 0 };
  }
  if (mismatched.length > 0) {
    issues.push({
      nivel: 'aviso',
      mensagem: `Cabeçalho diferente do modelo nas colunas ${mismatched.map((m) => m.columnLetter).join(', ')}. Confira se as colunas não foram movidas.`,
    });
  }

  const get = (row: ExcelJS.Row, field: DmedField): CellText => {
    const letter = col.get(field);
    return letter ? plainCellValue(row.getCell(letter).value) : undefined;
  };

  const entries: SheetEntry[] = [];
  let linhasVazias = 0;
  let totalPlanilhaCents = 0;
  const last = ws.actualRowCount > 0 ? ws.rowCount : 0;

  for (let r = config.dataStartRow; r <= last; r++) {
    const row = ws.getRow(r);
    const raw = {
      nota: asText(get(row, 'nota')),
      cpfTitular: get(row, 'cpf_titular'),
      nomeTitular: cleanName(get(row, 'nome_titular')),
      valorTitular: get(row, 'valor_titular'),
      nasc: get(row, 'nasc_dependente'),
      cpfDep: get(row, 'cpf_dependente'),
      nomeDep: cleanName(get(row, 'nome_dependente')),
      valorDep: get(row, 'valor_dependente'),
    };
    const isEmpty = [raw.cpfTitular, raw.valorTitular, raw.nasc, raw.cpfDep, raw.valorDep].every(
      (v) => v === undefined || (typeof v === 'string' && v.trim() === ''),
    ) && !raw.nomeTitular && !raw.nomeDep;
    if (isEmpty) {
      if (raw.nota === '') linhasVazias++;
      continue;
    }

    const entry: SheetEntry = {
      linha: r,
      nota: raw.nota,
      cpfTitular: readCpf(raw.cpfTitular),
      nomeTitular: raw.nomeTitular,
    };

    const vt = readMoneyCents(raw.valorTitular);
    if (vt === 'invalido') {
      issues.push({ nivel: 'erro', linha: r, mensagem: `Valor do titular ilegível: "${asText(raw.valorTitular)}".` });
    } else if (vt !== undefined) {
      entry.valorTitularCents = vt;
      totalPlanilhaCents += vt;
    }

    const vd = readMoneyCents(raw.valorDep);
    if (vd === 'invalido') {
      issues.push({ nivel: 'erro', linha: r, mensagem: `Valor do dependente ilegível: "${asText(raw.valorDep)}".` });
    } else if (vd !== undefined) {
      entry.valorDependenteCents = vd;
      totalPlanilhaCents += vd;
    }

    const nasc = readBrDate(raw.nasc, anoCalendario);
    if (nasc === 'invalido') {
      issues.push({ nivel: 'erro', linha: r, mensagem: `Data de nascimento do dependente inválida: "${asText(raw.nasc)}".` });
    } else if (nasc) {
      entry.nascDependente = nasc;
    }

    const cpfDep = readCpf(raw.cpfDep);
    if (cpfDep) entry.cpfDependente = cpfDep;
    if (raw.nomeDep) entry.nomeDependente = raw.nomeDep;

    entries.push(entry);
  }

  return { entries, issues, linhasVazias, totalPlanilhaCents };
}
