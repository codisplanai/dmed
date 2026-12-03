import { describe, expect, it } from 'vitest';
import type { DmedRow } from '@/engine/types';
import {
  allocateRemainderToTitular,
  classifyNoteRows,
  evaluateCalculatorExpression,
  getNoteAllocatedCents,
  getNoteKey,
  getNoteTotalCents,
  getRowsForNote,
  getUniqueNoteKeys,
  splitNoteAmongAll,
  splitNoteAmongDependents,
} from '../noteGroups';

function makeRow(overrides: Partial<DmedRow>): DmedRow {
  return {
    id: 'r1',
    nota: '100',
    numeroCompleto: '2026000000100',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'MARIA TITULAR',
    flags: [],
    discriminacao: 'CONSULTA',
    arquivo: 'nota-100.xml',
    ...overrides,
  };
}

describe('noteGroups', () => {
  it('groups XML rows by arquivo + numeroCompleto and isolates manual rows by id', () => {
    const a1 = makeRow({ id: 'a:1:0', arquivo: 'a.xml', numeroCompleto: '2026001', nota: '1' });
    const a2 = makeRow({ id: 'a:1:1', arquivo: 'a.xml', numeroCompleto: '2026001', nota: '1', nomeDependente: 'DEP' });
    const m1 = makeRow({ id: 'manual:1', arquivo: '', numeroCompleto: '', nota: '' });
    const m2 = makeRow({ id: 'manual:2', arquivo: '', numeroCompleto: '', nota: '' });

    expect(getNoteKey(a1)).toBe(getNoteKey(a2));
    expect(getNoteKey(m1)).not.toBe(getNoteKey(m2));
    expect(getUniqueNoteKeys([a1, a2, m1, m2])).toEqual([getNoteKey(a1), getNoteKey(m1), getNoteKey(m2)]);
    expect(getRowsForNote([a1, a2, m1, m2], getNoteKey(a1))).toEqual([a1, a2]);
  });

  it('classifies titular row and dependent rows, including blank added dependent rows', () => {
    const tit = makeRow({ id: 'a:1:0', valorTitularCents: 30000 });
    const dep1 = makeRow({ id: 'a:1:1', nomeDependente: 'ANA' });
    const blankDep = makeRow({ id: 'dep:new-1' });

    const { titularRow, dependentRows } = classifyNoteRows([tit, dep1, blankDep]);
    expect(titularRow).toBe(tit);
    expect(dependentRows).toEqual([dep1, blankDep]);
  });

  it('computes note total from valorNotaCents and allocated sum across rows', () => {
    const rows = [
      makeRow({ id: '1', valorTitularCents: 10000, valorNotaCents: 50000 }),
      makeRow({ id: '2', nomeDependente: 'ANA', valorDependenteCents: 25000, valorNotaCents: 50000 }),
    ];
    expect(getNoteTotalCents(rows)).toBe(50000);
    expect(getNoteAllocatedCents(rows)).toBe(35000);
  });

  it('splits total equally among dependents (remainder cents first) and removes titular placeholder row', () => {
    const other = makeRow({ id: 'other:0', arquivo: 'b.xml', numeroCompleto: '2', valorTitularCents: 9999 });
    const tit = makeRow({ id: 'a:1:0', valorTitularCents: 10000, valorNotaCents: 10000 });
    const d1 = makeRow({ id: 'a:1:1', nomeDependente: 'DEP 1', valorNotaCents: 10000 });
    const d2 = makeRow({ id: 'a:1:2', nomeDependente: 'DEP 2', valorNotaCents: 10000 });
    const d3 = makeRow({ id: 'a:1:3', nomeDependente: 'DEP 3', valorNotaCents: 10000 });

    const next = splitNoteAmongDependents([other, tit, d1, d2, d3], getNoteKey(tit));
    expect(next).toHaveLength(4);
    expect(next[0]).toBe(other);
    expect(next.slice(1).map((r) => r.nomeDependente)).toEqual(['DEP 1', 'DEP 2', 'DEP 3']);
    expect(next.slice(1).map((r) => r.valorDependenteCents)).toEqual([3334, 3333, 3333]);
    expect(next.slice(1).every((r) => r.valorTitularCents === undefined)).toBe(true);
  });

  it('splits total equally among titular and dependents', () => {
    const tit = makeRow({ id: 'a:1:0', valorTitularCents: 10000, valorNotaCents: 10000 });
    const d1 = makeRow({ id: 'a:1:1', nomeDependente: 'DEP 1', valorNotaCents: 10000 });
    const d2 = makeRow({ id: 'a:1:2', nomeDependente: 'DEP 2', valorNotaCents: 10000 });

    const next = splitNoteAmongAll([tit, d1, d2], getNoteKey(tit));
    expect(next).toHaveLength(3);
    expect(next[0].valorTitularCents).toBe(3334);
    expect(next[1].valorDependenteCents).toBe(3333);
    expect(next[2].valorDependenteCents).toBe(3333);
  });

  it('allocates remainder to existing titular row or creates one when absent', () => {
    const d1 = makeRow({ id: 'a:1:0', nomeDependente: 'DEP 1', valorDependenteCents: 30000, valorNotaCents: 50000 });
    const d2 = makeRow({ id: 'a:1:1', nomeDependente: 'DEP 2', valorDependenteCents: 10000, valorNotaCents: 50000 });
    const nextCreated = allocateRemainderToTitular([d1, d2], getNoteKey(d1), () => 'tit:created');

    expect(nextCreated).toHaveLength(3);
    expect(nextCreated[2].id).toBe('tit:created');
    expect(nextCreated[2].valorTitularCents).toBe(10000);
    expect(nextCreated[2].nomeDependente).toBeUndefined();
    expect(nextCreated[2].cpfTitular).toBe(d1.cpfTitular);

    const updated = allocateRemainderToTitular(
      [{ ...d1, valorDependenteCents: 20000 }, d2, nextCreated[2]],
      getNoteKey(d1),
    );
    expect(updated).toHaveLength(3);
    expect(updated[2].valorTitularCents).toBe(20000);
  });

  it('evaluates calculator expressions safely with Brazilian decimal commas', () => {
    expect(evaluateCalculatorExpression('150,50 + 49,50')).toBe(200);
    expect(evaluateCalculatorExpression('(1000 - 250,50) / 2')).toBe(374.75);
    expect(evaluateCalculatorExpression('3 * 33,33')).toBe(99.99);
    expect(evaluateCalculatorExpression('-50 + 120')).toBe(70);
    expect(evaluateCalculatorExpression('10 / 0')).toBeNull();
    expect(evaluateCalculatorExpression('alert(1)')).toBeNull();
    expect(evaluateCalculatorExpression('')).toBeNull();
  });
});

