import { describe, expect, it } from 'vitest';
import type { DmedRow } from '@/engine/types';
import { countByFilter, hasEmptyRequiredInfo, matchesRowFilter } from '../rowFilters';

function row(overrides: Partial<DmedRow> = {}): DmedRow {
  return {
    id: 'r',
    nota: '1',
    numeroCompleto: '1',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'TITULAR',
    flags: [],
    discriminacao: '',
    arquivo: 'a.xml',
    ...overrides,
  };
}

describe('hasEmptyRequiredInfo', () => {
  it('titular-only row needs nota, cpf, nome and valor titular; blank dependent fields are fine', () => {
    expect(hasEmptyRequiredInfo(row({ valorTitularCents: 1000 }))).toBe(false);
    expect(hasEmptyRequiredInfo(row())).toBe(true);
    expect(hasEmptyRequiredInfo(row({ valorTitularCents: 1000, cpfTitular: ' ' }))).toBe(true);
    expect(hasEmptyRequiredInfo(row({ valorTitularCents: 1000, nota: '' }))).toBe(true);
    expect(hasEmptyRequiredInfo(row({ valorTitularCents: 1000, nomeTitular: '' }))).toBe(true);
  });

  it('dependent row needs valor dep and at least one of CPF dep / nasc dep', () => {
    const dep = { nomeDependente: 'DEP', valorDependenteCents: 500 };
    expect(hasEmptyRequiredInfo(row({ ...dep, nascDependente: '01/01/2020' }))).toBe(false);
    expect(hasEmptyRequiredInfo(row({ ...dep, cpfDependente: '111.444.777-35' }))).toBe(false);
    expect(hasEmptyRequiredInfo(row(dep))).toBe(true);
    expect(
      hasEmptyRequiredInfo(row({ nomeDependente: 'DEP', nascDependente: '01/01/2020' })),
    ).toBe(true);
  });
});

describe('matchesRowFilter / countByFilter', () => {
  const ok = row({ id: 'ok', valorTitularCents: 1000 });
  const flagged = row({ id: 'f', valorTitularCents: 1000, flags: ['so_nome'] });
  const flaggedEmpty = row({ id: 'fe', nomeDependente: 'DEP', flags: ['multiplos_sem_valor'] });
  const rows = [ok, flagged, flaggedEmpty];

  it('classifies rows per filter (a row may match several)', () => {
    expect(rows.filter((r) => matchesRowFilter(r, 'todos')).map((r) => r.id)).toEqual(['ok', 'f', 'fe']);
    expect(rows.filter((r) => matchesRowFilter(r, 'revisar')).map((r) => r.id)).toEqual(['f', 'fe']);
    expect(rows.filter((r) => matchesRowFilter(r, 'ok')).map((r) => r.id)).toEqual(['ok']);
    expect(rows.filter((r) => matchesRowFilter(r, 'vazias')).map((r) => r.id)).toEqual(['fe']);
  });

  it('counts rows per filter', () => {
    expect(countByFilter(rows)).toEqual({ todos: 3, revisar: 2, ok: 1, vazias: 1 });
  });

  it('treats solo valor_total_atribuido as ok, while keeping valor_total_atribuido with other flags in revisar', () => {
    const solo = row({ id: 'solo', nomeDependente: 'DEP', valorDependenteCents: 1000, cpfDependente: '111.444.777-35', flags: ['valor_total_atribuido'] });
    const withOther = row({ id: 'both', nomeDependente: 'DEP', valorDependenteCents: 1000, cpfDependente: '111.111.111-11', flags: ['cpf_invalido', 'valor_total_atribuido'] });

    expect(matchesRowFilter(solo, 'ok')).toBe(true);
    expect(matchesRowFilter(solo, 'revisar')).toBe(false);
    expect(matchesRowFilter(withOther, 'ok')).toBe(false);
    expect(matchesRowFilter(withOther, 'revisar')).toBe(true);
    expect(countByFilter([solo, withOther])).toEqual({ todos: 2, revisar: 1, ok: 1, vazias: 0 });
  });
});
