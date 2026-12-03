import { describe, expect, it } from 'vitest';
import { allocateNfse } from '../allocate';
import type { DiscriminacaoResult, NfseDoc } from '../types';

function makeDoc(overrides: Partial<NfseDoc> = {}): NfseDoc {
  return {
    fileName: 'nota.xml',
    numeroCompleto: '202600000000008',
    numero: '8',
    prestadorCnpj: '11222333000181',
    tomador: {
      tipo: 'CPF',
      doc: '52998224725',
      nome: 'MARIA CLARA TESTE',
    },
    valorTotalCents: 100000,
    discriminacao: 'CONSULTA MEDICA',
    cancelada: false,
    layout: 'abrasf',
    ...overrides,
  };
}

describe('allocateNfse', () => {
  it('Scenario A: no dependents generates 1 titular row with valorTotalCents and ignores preamble titularValorCents', () => {
    const doc = makeDoc({ valorTotalCents: 127000 });
    const parsed: DiscriminacaoResult = {
      titularValorCents: 90000,
      dependentes: [],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: 'nota.xml:202600000000008:0',
      nota: '8',
      numeroCompleto: '202600000000008',
      cpfTitular: '529.982.247-25',
      nomeTitular: 'MARIA CLARA TESTE',
      valorTitularCents: 127000,
      valorNotaCents: 127000,
      flags: [],
      discriminacao: 'CONSULTA MEDICA',
      arquivo: 'nota.xml',
    });
    expect(rows[0].nomeDependente).toBeUndefined();
    expect(rows[0].cpfDependente).toBeUndefined();
    expect(rows[0].nascDependente).toBeUndefined();
    expect(rows[0].valorDependenteCents).toBeUndefined();
  });

  it('Scenario B exact: all dependents with values summing T emits only dependent rows without titular row', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        {
          nome: 'DEP UM',
          cpf: '111.444.777-35',
          nascimento: '10/05/2015',
          valorCents: 60000,
          trecho: 'DEP UM 600,00',
          flags: [],
        },
        {
          nome: 'DEP DOIS',
          nascimento: '20/08/2018',
          valorCents: 40000,
          trecho: 'DEP DOIS 400,00',
          flags: [],
        },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      id: 'nota.xml:202600000000008:0',
      nota: '8',
      numeroCompleto: '202600000000008',
      cpfTitular: '529.982.247-25',
      nomeTitular: 'MARIA CLARA TESTE',
      nascDependente: '10/05/2015',
      cpfDependente: '111.444.777-35',
      nomeDependente: 'DEP UM',
      valorDependenteCents: 60000,
      valorNotaCents: 100000,
      flags: [],
      discriminacao: 'CONSULTA MEDICA',
      arquivo: 'nota.xml',
    });
    expect(rows[0].valorTitularCents).toBeUndefined();
    expect(rows[1].cpfDependente).toBeUndefined();
    expect(rows[1].valorDependenteCents).toBe(40000);
    expect(rows[1].valorTitularCents).toBeUndefined();
  });

  it('Scenario B difference: 3 dependents summing 167000 < T=181000 adds titular remainder row with rateio_diferenca', () => {
    const doc = makeDoc({ valorTotalCents: 181000, numero: '313', numeroCompleto: '202600000000313' });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        { nome: 'DEP A', valorCents: 14000, trecho: 'A', flags: [] },
        { nome: 'DEP B', valorCents: 139000, trecho: 'B', flags: [] },
        { nome: 'DEP C', valorCents: 14000, trecho: 'C', flags: [] },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(4);
    expect(rows.slice(0, 3).map((r) => r.valorDependenteCents)).toEqual([14000, 139000, 14000]);
    expect(rows.slice(0, 3).every((r) => r.flags.length === 0)).toBe(true);
    expect(rows[3]).toEqual({
      id: 'nota.xml:202600000000313:3',
      nota: '313',
      numeroCompleto: '202600000000313',
      cpfTitular: '529.982.247-25',
      nomeTitular: 'MARIA CLARA TESTE',
      valorTitularCents: 14000,
      valorNotaCents: 181000,
      flags: ['rateio_diferenca'],
      discriminacao: 'CONSULTA MEDICA',
      arquivo: 'nota.xml',
    });
    expect(rows[3].nomeDependente).toBeUndefined();
    expect(rows[3].valorDependenteCents).toBeUndefined();
  });

  it('Scenario C1: 1 dependent without value gets valorTotalCents and valor_total_atribuido preserving dep flags', () => {
    const doc = makeDoc({ valorTotalCents: 190000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        {
          nome: 'DEP UNICO',
          trecho: 'DEP UNICO',
          flags: ['so_nome', 'cpf_invalido'],
          invalidCpfs: ['111.111.111-11'],
        },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(1);
    expect(rows[0].valorDependenteCents).toBe(190000);
    expect(rows[0].valorTitularCents).toBeUndefined();
    expect(rows[0].flags).toEqual(['so_nome', 'cpf_invalido', 'valor_total_atribuido']);
    expect(rows[0].invalidCpfs).toEqual(['111.111.111-11']);
  });

  it('Scenario C2: 2 dependents without values emits titular T + 2 blank dependents, all flagged multiplos_sem_valor', () => {
    const doc = makeDoc({ valorTotalCents: 114000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        { nome: 'DEP UM', cpf: '111.444.777-35', trecho: '1', flags: [] },
        { nome: 'DEP DOIS', trecho: '2', flags: ['so_nome'] },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(3);
    expect(rows[0].valorTitularCents).toBe(114000);
    expect(rows[0].nomeDependente).toBeUndefined();
    expect(rows[0].valorDependenteCents).toBeUndefined();
    expect(rows[0].flags).toEqual(['multiplos_sem_valor']);

    expect(rows[1].nomeDependente).toBe('DEP UM');
    expect(rows[1].valorDependenteCents).toBeUndefined();
    expect(rows[1].flags).toEqual(['multiplos_sem_valor']);

    expect(rows[2].nomeDependente).toBe('DEP DOIS');
    expect(rows[2].valorDependenteCents).toBeUndefined();
    expect(rows[2].flags).toEqual(['so_nome', 'multiplos_sem_valor']);
  });

  it('Mixed: 1 dependent with 40000, 1 without, T=100000 -> dep1 40000, dep2 undefined, titular 60000, all flagged valores_parciais', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        { nome: 'DEP COM VALOR', valorCents: 40000, trecho: '1', flags: [] },
        { nome: 'DEP SEM VALOR', trecho: '2', flags: ['so_nome'] },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(3);
    expect(rows[0].nomeDependente).toBe('DEP COM VALOR');
    expect(rows[0].valorDependenteCents).toBe(40000);
    expect(rows[0].flags).toEqual(['valores_parciais']);

    expect(rows[1].nomeDependente).toBe('DEP SEM VALOR');
    expect(rows[1].valorDependenteCents).toBeUndefined();
    expect(rows[1].flags).toEqual(['so_nome', 'valores_parciais']);

    expect(rows[2].valorTitularCents).toBe(60000);
    expect(rows[2].nomeDependente).toBeUndefined();
    expect(rows[2].flags).toEqual(['valores_parciais']);
  });

  it('Mixed with exact remainder zero (S === T) omits titular row and still flags dependents valores_parciais', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        { nome: 'DEP COM VALOR', valorCents: 100000, trecho: '1', flags: [] },
        { nome: 'DEP SEM VALOR', trecho: '2', flags: [] },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(2);
    expect(rows[0].valorDependenteCents).toBe(100000);
    expect(rows[1].valorDependenteCents).toBeUndefined();
    expect(rows.every((r) => r.flags.includes('valores_parciais'))).toBe(true);
  });

  it('Overflow S > T with 2 dependents discards individual values and applies C2 + soma_excede_total', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        { nome: 'DEP A', valorCents: 60000, trecho: 'A', flags: [] },
        { nome: 'DEP B', valorCents: 60000, trecho: 'B', flags: [] },
      ],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(3);
    expect(rows[0].valorTitularCents).toBe(100000);
    expect(rows[0].flags).toEqual(['multiplos_sem_valor', 'soma_excede_total']);
    expect(rows[1].valorDependenteCents).toBeUndefined();
    expect(rows[1].flags).toEqual(['multiplos_sem_valor', 'soma_excede_total']);
    expect(rows[2].valorDependenteCents).toBeUndefined();
    expect(rows[2].flags).toEqual(['multiplos_sem_valor', 'soma_excede_total']);
  });

  it('Overflow S > T with 1 dependent discards individual value and applies C1 + soma_excede_total', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [{ nome: 'DEP A', valorCents: 120000, trecho: 'A', flags: [] }],
    };

    const rows = allocateNfse(doc, parsed);

    expect(rows).toHaveLength(1);
    expect(rows[0].valorDependenteCents).toBe(100000);
    expect(rows[0].flags).toEqual(['valor_total_atribuido', 'soma_excede_total']);
  });

  it('keeps absent fields strictly undefined (never empty string or N/A) and formats/fallbacks cpfTitular', () => {
    const doc = makeDoc({
      tomador: { tipo: 'CPF', doc: '12345', nome: 'TOMADOR CURTO' },
    });
    const parsed: DiscriminacaoResult = {
      dependentes: [{ nome: 'DEP SEM DADOS', cpf: '', nascimento: '', trecho: 'DEP', flags: ['so_nome'] }],
    };

    const rows = allocateNfse(doc, parsed);
    expect(rows[0].cpfTitular).toBe('12345');
    expect(rows[0].cpfDependente).toBeUndefined();
    expect(rows[0].nascDependente).toBeUndefined();
    expect(rows[0].valorTitularCents).toBeUndefined();
    expect(rows[0].invalidCpfs).toBeUndefined();
  });
});

describe('allocateNfse with parser settings', () => {
  const sameService: DiscriminacaoResult = {
    dependentes: [
      { nome: 'DEP UM', cpf: '111.444.777-35', trecho: 'DEP UM DN 01/01/2020 PNEUMO 20V', flags: [] },
      { nome: 'DEP DOIS', trecho: 'DEP DOIS DN 02/02/2021 PNEUMO 20V', flags: [] },
      { nome: 'DEP TRES', trecho: 'DEP TRES DN 03/03/2022 PNEUMO 20V', flags: [] },
    ],
  };
  const diffService: DiscriminacaoResult = {
    dependentes: [
      { nome: 'DEP UM', trecho: 'DEP UM DN 01/01/2020 HEXA', flags: [] },
      { nome: 'DEP DOIS', trecho: 'DEP DOIS DN 02/02/2021 INFLUENZA', flags: [] },
    ],
  };

  it('keeps the original behavior when settings are omitted or disabled', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const original = allocateNfse(doc, sameService);
    expect(allocateNfse(doc, sameService, { dividirMultiplosDependentes: false })).toEqual(original);
    expect(original[0].valorTitularCents).toBe(100000);
    expect(original.every((r) => r.flags.includes('multiplos_sem_valor'))).toBe(true);
  });

  it('splits total equally among dependents with the same service, remainder cents to the first ones', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const rows = allocateNfse(doc, sameService, { dividirMultiplosDependentes: true });

    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.valorDependenteCents)).toEqual([33334, 33333, 33333]);
    expect(rows.map((r) => r.nomeDependente)).toEqual(['DEP UM', 'DEP DOIS', 'DEP TRES']);
    expect(rows.every((r) => r.valorTitularCents === undefined)).toBe(true);
    expect(rows.map((r) => r.id)).toEqual([
      'nota.xml:202600000000008:0',
      'nota.xml:202600000000008:1',
      'nota.xml:202600000000008:2',
    ]);
    expect(rows[0].flags).toEqual(['rateio_igual']);
    expect(rows[0].cpfDependente).toBe('111.444.777-35');
  });

  it('keeps titular total and blank dependents flagged consultar_emitente when services differ', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const rows = allocateNfse(doc, diffService, { dividirMultiplosDependentes: true });

    expect(rows).toHaveLength(3);
    expect(rows[0].valorTitularCents).toBe(100000);
    expect(rows[1].valorDependenteCents).toBeUndefined();
    expect(rows[2].valorDependenteCents).toBeUndefined();
    expect(rows.every((r) => r.flags.join() === 'multiplos_sem_valor,consultar_emitente')).toBe(true);
  });

  it('does not change overflow handling when enabled', () => {
    const doc = makeDoc({ valorTotalCents: 100000 });
    const parsed: DiscriminacaoResult = {
      dependentes: [
        { nome: 'DEP A', valorCents: 60000, trecho: 'DEP A PNEUMO', flags: [] },
        { nome: 'DEP B', valorCents: 60000, trecho: 'DEP B PNEUMO', flags: [] },
      ],
    };
    expect(allocateNfse(doc, parsed, { dividirMultiplosDependentes: true })).toEqual(
      allocateNfse(doc, parsed),
    );
  });
});
