import { rowNeedsReview } from '@/engine/flags';
import type { DmedRow } from '@/engine/types';

export type RowFilter = 'todos' | 'revisar' | 'ok' | 'vazias';

export const ROW_FILTERS: Array<{ value: RowFilter; label: string }> = [
  { value: 'todos', label: 'Todos' },
  { value: 'revisar', label: 'Revisar' },
  { value: 'ok', label: 'OK' },
  { value: 'vazias', label: 'Informações vazias' },
];

function isBlank(value: string | undefined): boolean {
  return !value || value.trim() === '';
}

/**
 * True when a required field is blank. Always: nota, CPF and nome do titular.
 * Titular-only rows: valor titular. Dependent rows: valor dependente and CPF or nascimento.
 */
export function hasEmptyRequiredInfo(row: DmedRow): boolean {
  if (isBlank(row.nota) || isBlank(row.cpfTitular) || isBlank(row.nomeTitular)) {
    return true;
  }
  if (isBlank(row.nomeDependente)) {
    return row.valorTitularCents === undefined;
  }
  return (
    row.valorDependenteCents === undefined ||
    (isBlank(row.cpfDependente) && isBlank(row.nascDependente))
  );
}

export function matchesRowFilter(row: DmedRow, filter: RowFilter): boolean {
  switch (filter) {
    case 'revisar':
      return rowNeedsReview(row);
    case 'ok':
      return !rowNeedsReview(row);
    case 'vazias':
      return hasEmptyRequiredInfo(row);
    default:
      return true;
  }
}

export function countByFilter(rows: DmedRow[]): Record<RowFilter, number> {
  const counts: Record<RowFilter, number> = { todos: 0, revisar: 0, ok: 0, vazias: 0 };
  for (const row of rows) {
    for (const { value } of ROW_FILTERS) {
      if (matchesRowFilter(row, value)) counts[value]++;
    }
  }
  return counts;
}
