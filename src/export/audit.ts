import * as XLSX from 'xlsx';
import { rowNeedsReview } from '@/engine/flags';
import type { BatchResult } from '@/engine/types';

/** Generate a 3-sheet audit workbook (Ignoradas, Revisão, Erros) with SheetJS. */
export function exportAuditXlsx(result: BatchResult): Uint8Array {
  const wb = XLSX.utils.book_new();

  const skippedSheet = XLSX.utils.aoa_to_sheet([
    ['Arquivo', 'Nota', 'Número Completo', 'Motivo', 'Mensagem'],
    ...result.skipped.map((s) => [s.arquivo, s.nota, s.numeroCompleto, s.motivo, s.mensagem]),
  ]);
  XLSX.utils.book_append_sheet(wb, skippedSheet, 'Ignoradas');

  const reviewRows = result.rows.filter(rowNeedsReview);
  const reviewSheet = XLSX.utils.aoa_to_sheet([
    ['Arquivo', 'Nota', 'Flags', 'CPF Inválido', 'Discriminação Original'],
    ...reviewRows.map((r) => [
      r.arquivo,
      r.nota,
      r.flags.join(', '),
      (r.invalidCpfs ?? []).join(', '),
      r.discriminacao,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, reviewSheet, 'Revisão');

  const errorSheet = XLSX.utils.aoa_to_sheet([
    ['Arquivo', 'Erro'],
    ...result.errors.map((e) => [e.arquivo, e.erro]),
  ]);
  XLSX.utils.book_append_sheet(wb, errorSheet, 'Erros');

  const output = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return output instanceof Uint8Array ? output : new Uint8Array(output);
}
