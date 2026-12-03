import type { DmedRow } from '@/engine/types';

function makeId(prefix: string): string {
  const suffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}:${suffix}`;
}

/** Stable grouping key per NFS-e; manual rows without XML origin stay isolated by id. */
export function getNoteKey(row: DmedRow): string {
  if (row.arquivo || row.numeroCompleto) {
    return `${row.arquivo}::${row.numeroCompleto}`;
  }
  return row.id;
}

export function getUniqueNoteKeys(rows: DmedRow[]): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const row of rows) {
    const key = getNoteKey(row);
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

export function getRowsForNote(rows: DmedRow[], noteKey: string): DmedRow[] {
  return rows.filter((row) => getNoteKey(row) === noteKey);
}

function hasDependentInfo(row: DmedRow): boolean {
  return Boolean(
    row.nomeDependente ||
      row.cpfDependente ||
      row.nascDependente ||
      row.valorDependenteCents !== undefined ||
      row.id.startsWith('dep:'),
  );
}

export function classifyNoteRows(noteRows: DmedRow[]): {
  titularRow: DmedRow | undefined;
  dependentRows: DmedRow[];
} {
  let titularRow: DmedRow | undefined;
  const dependentRows: DmedRow[] = [];
  for (const row of noteRows) {
    if (!titularRow && !hasDependentInfo(row)) {
      titularRow = row;
    } else {
      dependentRows.push(row);
    }
  }
  return { titularRow, dependentRows };
}

export function getNoteTotalCents(noteRows: DmedRow[]): number | undefined {
  for (const row of noteRows) {
    if (row.valorNotaCents !== undefined) return row.valorNotaCents;
  }
  return undefined;
}

export function getNoteAllocatedCents(noteRows: DmedRow[]): number {
  return noteRows.reduce(
    (sum, row) => sum + (row.valorTitularCents ?? 0) + (row.valorDependenteCents ?? 0),
    0,
  );
}

export function splitTotalEqually(totalCents: number, count: number): number[] {
  if (count <= 0) return [];
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

function buildCloneTemplate(base: DmedRow, id: string): DmedRow {
  return {
    id,
    nota: base.nota,
    numeroCompleto: base.numeroCompleto,
    cpfTitular: base.cpfTitular,
    nomeTitular: base.nomeTitular,
    ...(base.valorNotaCents !== undefined ? { valorNotaCents: base.valorNotaCents } : {}),
    flags: [],
    discriminacao: base.discriminacao,
    arquivo: base.arquivo,
  };
}

function insertAfterNote(allRows: DmedRow[], noteKey: string, newRow: DmedRow): DmedRow[] {
  let lastIdx = -1;
  for (let i = 0; i < allRows.length; i++) {
    if (getNoteKey(allRows[i]) === noteKey) lastIdx = i;
  }
  if (lastIdx < 0) return [...allRows, newRow];
  return [...allRows.slice(0, lastIdx + 1), newRow, ...allRows.slice(lastIdx + 1)];
}

export function addDependentRowToNote(
  allRows: DmedRow[],
  noteKey: string,
  createId: () => string = () => makeId('dep'),
): DmedRow[] {
  const noteRows = getRowsForNote(allRows, noteKey);
  if (noteRows.length === 0) return allRows;
  return insertAfterNote(allRows, noteKey, buildCloneTemplate(noteRows[0], createId()));
}

export function addTitularRowToNote(
  allRows: DmedRow[],
  noteKey: string,
  valorTitularCents?: number,
  createId: () => string = () => makeId('tit'),
): DmedRow[] {
  const noteRows = getRowsForNote(allRows, noteKey);
  if (noteRows.length === 0) return allRows;
  const { titularRow } = classifyNoteRows(noteRows);
  if (titularRow) return allRows;
  const newRow: DmedRow = {
    ...buildCloneTemplate(noteRows[0], createId()),
    ...(valorTitularCents !== undefined ? { valorTitularCents } : {}),
  };
  return insertAfterNote(allRows, noteKey, newRow);
}

/** Divide note total equally among dependents and drop placeholder titular row so sum stays exact. */
export function splitNoteAmongDependents(allRows: DmedRow[], noteKey: string): DmedRow[] {
  const noteRows = getRowsForNote(allRows, noteKey);
  const { titularRow, dependentRows } = classifyNoteRows(noteRows);
  if (dependentRows.length < 2) return allRows;

  const total = getNoteTotalCents(noteRows) ?? getNoteAllocatedCents(noteRows);
  if (total <= 0) return allRows;

  const shares = splitTotalEqually(total, dependentRows.length);
  const shareById = new Map(dependentRows.map((row, idx) => [row.id, shares[idx]]));

  return allRows
    .filter((row) => !titularRow || row.id !== titularRow.id)
    .map((row) => {
      const share = shareById.get(row.id);
      if (share === undefined) return row;
      return { ...row, valorTitularCents: undefined, valorDependenteCents: share };
    });
}

/** Divide note total equally among titular and all dependents. */
export function splitNoteAmongAll(allRows: DmedRow[], noteKey: string): DmedRow[] {
  const noteRows = getRowsForNote(allRows, noteKey);
  const { titularRow, dependentRows } = classifyNoteRows(noteRows);
  if (!titularRow || dependentRows.length === 0) return allRows;

  const total = getNoteTotalCents(noteRows) ?? getNoteAllocatedCents(noteRows);
  if (total <= 0) return allRows;

  const shares = splitTotalEqually(total, 1 + dependentRows.length);
  const depShareById = new Map(dependentRows.map((row, idx) => [row.id, shares[idx + 1]]));

  return allRows.map((row) => {
    if (row.id === titularRow.id) {
      return { ...row, valorTitularCents: shares[0] };
    }
    const share = depShareById.get(row.id);
    if (share === undefined) return row;
    return { ...row, valorTitularCents: undefined, valorDependenteCents: share };
  });
}

/** Put (noteTotal - sum(dependents)) on the titular row, creating it if absent. */
export function allocateRemainderToTitular(
  allRows: DmedRow[],
  noteKey: string,
  createId: () => string = () => makeId('tit'),
): DmedRow[] {
  const noteRows = getRowsForNote(allRows, noteKey);
  const total = getNoteTotalCents(noteRows);
  if (total === undefined) return allRows;

  const { titularRow, dependentRows } = classifyNoteRows(noteRows);
  const depSum = dependentRows.reduce((sum, row) => sum + (row.valorDependenteCents ?? 0), 0);
  const remainder = total - depSum;
  if (remainder <= 0) return allRows;

  if (titularRow) {
    return allRows.map((row) =>
      row.id === titularRow.id ? { ...row, valorTitularCents: remainder } : row,
    );
  }
  return addTitularRowToNote(allRows, noteKey, remainder, createId);
}

/** Safe recursive-descent evaluator for basic + - * / () expressions (no eval/Function). */
export function evaluateCalculatorExpression(input: string): number | null {
  const normalized = input.replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').trim();
  if (!normalized) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;
  };

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = normalized[pos];
      if (op !== '+' && op !== '-') break;
      pos++;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseUnary();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = normalized[pos];
      if (op !== '*' && op !== '/') break;
      pos++;
      const right = parseUnary();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseUnary = (): number | null => {
    skipWs();
    const ch = normalized[pos];
    if (ch === '+') {
      pos++;
      return parseUnary();
    }
    if (ch === '-') {
      pos++;
      const val = parseUnary();
      return val === null ? null : -val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number | null => {
    skipWs();
    if (normalized[pos] === '(') {
      pos++;
      const inner = parseExpr();
      skipWs();
      if (inner === null || normalized[pos] !== ')') return null;
      pos++;
      return inner;
    }
    const start = pos;
    let dots = 0;
    while (pos < normalized.length && (/[0-9]/.test(normalized[pos]) || normalized[pos] === '.')) {
      if (normalized[pos] === '.') dots++;
      pos++;
    }
    if (pos === start || dots > 1) return null;
    const num = Number(normalized.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpr();
  skipWs();
  if (result === null || pos !== normalized.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.round(result * 1e6) / 1e6;
}

