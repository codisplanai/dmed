import type { DmedRow } from './types';

/** Solo valor_total_atribuido is unambiguous enough to mark OK without review. */
export function rowNeedsReview(row: Pick<DmedRow, 'flags'>): boolean {
  return row.flags.some((f) => f !== 'valor_total_atribuido');
}

