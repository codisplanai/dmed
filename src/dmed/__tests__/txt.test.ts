import { describe, expect, it } from 'vitest';
import type { DeclaracaoInfo, SheetEntry } from '../types';
import {
  agruparPlanilha,
  anoCalendarioSugerido,
  dmedTxtFilename,
  encodeDmedTxt,
  gerarDmedTxt,
  textoCampo,
  validarDeclaracao,
} from '../txt';

// CPFs/CNPJ válidos de teste (dígitos verificadores corretos, gerados para teste).
const CPF_A = '11144477735';
const CPF_B = '52998224725';
const CPF_C = '39053344705';
const CPF_RESP = '12345678909';
const CNPJ = '11222333000181';

const TODAY = new Date(2027, 1, 10);

function info(overrides: Partial<DeclaracaoInfo> = {}): DeclaracaoInfo {
  return {
    anoCalendario: 2026,
    anoReferencia: 2027,
    retificadora: false,
    situacaoEspecial: false,
    cnpj: CNPJ,
    nomeEmpresarial: 'Clínica Exemplo Ltda',
    cnes: '1234567',
    cpfResponsavelCnpj: CPF_RESP,
    respoCpf: CPF_RESP,
    respoNome: 'José da Silva',
    respoDdd: '11',
    respoTelefone: '987654321',
    respoEmail: 'contato@exemplo.com.br',
    ...overrides,
  };
}

let linha = 5;
function row(e: Partial<SheetEntry>): SheetEntry {
  return { linha: linha++, nota: '1', cpfTitular: CPF_A, nomeTitular: 'Maria Souza', ...e };
}

describe('gerarDmedTxt', () => {
  it('gera o arquivo no leiaute oficial, agrupando e ordenando por CPF', () => {
    const entries = [
      row({ cpfTitular: CPF_B, nomeTitular: 'Ana Lima', valorTitularCents: 15000 }),
      row({ valorTitularCents: 10000 }),
      row({ valorTitularCents: 5050 }),
      row({ nomeDependente: 'Pedro Souza', nascDependente: '03/04/2015', valorDependenteCents: 20000 }),
      row({ nomeDependente: 'Lucas Souza', cpfDependente: CPF_C, valorDependenteCents: 7000 }),
      row({ cpfTitular: CPF_B, nomeTitular: 'Ana Lima', nomeDependente: 'Bia Lima', nascDependente: '01/01/2020', valorDependenteCents: 9900 }),
    ];
    const result = gerarDmedTxt(entries, info(), { today: TODAY });
    expect(result.issues.filter((i) => i.nivel === 'erro')).toEqual([]);
    expect(result.txt).toBe(
      [
        'Dmed|2027|2026|N|||',
        `RESPO|${CPF_RESP}|JOSE DA SILVA|11|987654321|||contato@exemplo.com.br|`,
        `DECPJ|${CNPJ}|CLINICA EXEMPLO LTDA|1||1234567|${CPF_RESP}|N|||`,
        'PSS|',
        `RPPSS|${CPF_A}|MARIA SOUZA|15050|`,
        'BRPPSS||20150403|PEDRO SOUZA|20000|',
        `BRPPSS|${CPF_C}||LUCAS SOUZA|7000|`,
        `RPPSS|${CPF_B}|ANA LIMA|15000|`,
        'BRPPSS||20200101|BIA LIMA|9900|',
        'FIMDmed|',
        '',
      ].join('\r\n'),
    );
    expect(result.resumo).toEqual({
      responsaveis: 2,
      beneficiarios: 3,
      totalArquivoCents: 15050 + 20000 + 7000 + 15000 + 9900,
      totalPlanilhaCents: 15050 + 20000 + 7000 + 15000 + 9900,
    });
  });

  it('deixa o valor próprio vazio quando o titular só pagou por dependentes', () => {
    const result = gerarDmedTxt(
      [row({ nomeDependente: 'Pedro', cpfDependente: CPF_C, valorDependenteCents: 100 })],
      info(),
      { today: TODAY },
    );
    expect(result.txt).toContain(`RPPSS|${CPF_A}|MARIA SOUZA||\r\nBRPPSS|${CPF_C}||PEDRO|100|`);
  });

  it('soma o mesmo dependente em várias notas', () => {
    const result = gerarDmedTxt(
      [
        row({ nomeDependente: 'Pedro', cpfDependente: CPF_C, valorDependenteCents: 100 }),
        row({ nomeDependente: 'Pedro', cpfDependente: CPF_C, valorDependenteCents: 250 }),
      ],
      info(),
      { today: TODAY },
    );
    expect(result.txt).toContain(`BRPPSS|${CPF_C}||PEDRO|350|`);
  });

  it('usa no cabeçalho o ano-referência escolhido', () => {
    const result = gerarDmedTxt([row({ valorTitularCents: 100 })], info({ anoReferencia: 2026, anoCalendario: 2025 }), { today: TODAY });
    expect(result.txt?.startsWith('Dmed|2026|2025|N|||\r\n')).toBe(true);
  });

  it('preenche retificadora e situação especial', () => {
    const result = gerarDmedTxt([row({ valorTitularCents: 100 })], info({
      retificadora: true,
      numeroRecibo: '1234.5678.9012',
      situacaoEspecial: true,
      dataEvento: '30/06/2026',
    }), { today: TODAY });
    expect(result.txt?.startsWith('Dmed|2027|2026|S|123456789012||\r\n')).toBe(true);
    expect(result.txt).toContain(`|${CPF_RESP}|S|20260630||`);
  });

  it('bloqueia a geração com CPF inválido, dependente sem CPF e sem nascimento, e linha sem valor', () => {
    const result = gerarDmedTxt(
      [
        row({ cpfTitular: '11111111111', valorTitularCents: 100 }),
        row({ nomeDependente: 'Sem Dados', valorDependenteCents: 100 }),
        row({}),
        row({ nomeDependente: 'Pedro', cpfDependente: '12345678900', valorDependenteCents: 100 }),
        row({ nomeDependente: 'Igual', cpfDependente: CPF_A, valorDependenteCents: 100 }),
        row({ nomeDependente: 'Zero', cpfDependente: CPF_C }),
      ],
      info(),
      { today: TODAY },
    );
    expect(result.txt).toBeUndefined();
    const msgs = result.issues.map((i) => i.mensagem).join('\n');
    expect(msgs).toContain('CPF do titular inválido');
    expect(msgs).toContain('Dependente sem CPF precisa da data de nascimento');
    expect(msgs).toContain('Linha sem valor');
    expect(msgs).toContain('CPF do dependente inválido');
    expect(msgs).toContain('CPF do dependente igual ao do titular');
    expect(msgs).toContain('Valor do dependente em branco ou zerado');
  });

  it('bloqueia valor acima de 9 posições e nascimento depois do ano-calendário', () => {
    const result = gerarDmedTxt(
      [
        row({ valorTitularCents: 1_000_000_000 }),
        row({ nomeDependente: 'Bebê', nascDependente: '05/01/2027', valorDependenteCents: 100 }),
      ],
      info(),
      { today: TODAY },
    );
    expect(result.txt).toBeUndefined();
    expect(result.issues.map((i) => i.mensagem).join('\n')).toMatch(/máximo do leiaute[\s\S]*posterior ao ano-calendário/);
  });

  it('acusa total do arquivo diferente do total lido da planilha', () => {
    const result = gerarDmedTxt([row({ valorTitularCents: 100 })], info(), {
      totalPlanilhaCents: 200,
      today: TODAY,
    });
    expect(result.txt).toBeUndefined();
    expect(result.issues.some((i) => i.mensagem.includes('não bate com o total da planilha'))).toBe(true);
  });

  it('bloqueia planilha vazia', () => {
    const result = gerarDmedTxt([], info(), { today: TODAY });
    expect(result.txt).toBeUndefined();
  });
});

describe('agruparPlanilha', () => {
  it('avisa quando o mesmo CPF aparece com nomes diferentes e usa o mais frequente', () => {
    const { responsaveis, issues } = agruparPlanilha(
      [
        row({ nomeTitular: 'Maria Souza', valorTitularCents: 1 }),
        row({ nomeTitular: 'Maria Souza', valorTitularCents: 1 }),
        row({ nomeTitular: 'Maria S.', valorTitularCents: 1 }),
      ],
      2026,
    );
    expect(responsaveis[0].nome).toBe('MARIA SOUZA');
    expect(issues).toHaveLength(1);
    expect(issues[0].nivel).toBe('aviso');
  });
});

describe('validarDeclaracao', () => {
  it('aceita dados completos para o PGD Dmed já publicado', () => {
    expect(validarDeclaracao(info({ anoReferencia: 2026, anoCalendario: 2025 }), TODAY)).toEqual([]);
  });

  it('avisa (sem bloquear) quando o PGD escolhido ainda não foi publicado', () => {
    const issues = validarDeclaracao(info(), TODAY);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ nivel: 'aviso', campo: 'anoReferencia' });
    expect(issues[0].mensagem).toContain('Ano referência não permitido');
  });

  it('recusa ano-calendário que o PGD escolhido não aceita (o erro do PGD Dmed 2026 com dados de 2026)', () => {
    const issues = validarDeclaracao(info({ anoReferencia: 2026, anoCalendario: 2026 }), TODAY);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ nivel: 'erro', campo: 'anoCalendario' });
    expect(issues[0].mensagem).toBe(
      'O PGD Dmed 2026 aceita ano-calendário de 2020 a 2025 (2026 só em situação especial). Para ano-calendário 2026, use o PGD Dmed 2027.',
    );
    // Em situação especial o PGD 2026 aceita o próprio 2026.
    expect(
      validarDeclaracao(info({ anoReferencia: 2026, anoCalendario: 2026, situacaoEspecial: true, dataEvento: '30/06/2026' }), TODAY),
    ).toEqual([]);
  });

  it('acusa CNPJ, CPFs, telefone e e-mail inválidos', () => {
    const issues = validarDeclaracao(
      info({
        cnpj: '11222333000100',
        cpfResponsavelCnpj: '123',
        respoCpf: '00000000000',
        respoNome: ' ',
        respoDdd: '1',
        respoTelefone: '1234',
        respoEmail: 'sem-arroba',
        cnes: '12',
      }),
      TODAY,
    );
    expect(issues.filter((i) => i.nivel === 'erro').map((i) => i.campo).sort()).toEqual(
      ['cnes', 'cnpj', 'cpfResponsavelCnpj', 'respoCpf', 'respoDdd', 'respoEmail', 'respoNome', 'respoTelefone'].sort(),
    );
  });

  it('exige data do evento no ano-calendário para situação especial e avisa retificadora sem recibo', () => {
    const issues = validarDeclaracao(info({ situacaoEspecial: true, dataEvento: '01/01/2025', retificadora: true }), TODAY);
    expect(issues.find((i) => i.campo === 'dataEvento')?.nivel).toBe('erro');
    expect(issues.find((i) => i.campo === 'numeroRecibo')?.nivel).toBe('aviso');
  });

  it('recusa ano-calendário fora do leiaute', () => {
    expect(validarDeclaracao(info({ anoReferencia: 2026, anoCalendario: 2019 }), TODAY)[0].campo).toBe('anoCalendario');
    expect(validarDeclaracao(info({ anoReferencia: 2025, anoCalendario: 2024 }), TODAY)[0].campo).toBe('anoReferencia');
    expect(validarDeclaracao(info({ anoReferencia: 2029, anoCalendario: 2028 }), TODAY)[0].campo).toBe('anoReferencia');
  });
});

describe('helpers', () => {
  it('textoCampo tira acentos, pipe e corta no tamanho', () => {
    expect(textoCampo('  João | Conceição  ', 60)).toBe('JOAO CONCEICAO');
    expect(textoCampo('a'.repeat(70), 60)).toHaveLength(60);
  });

  it('anoCalendarioSugerido usa o ano corrente a partir de outubro', () => {
    expect(anoCalendarioSugerido(new Date(2026, 11, 3))).toBe(2026);
    expect(anoCalendarioSugerido(new Date(2027, 1, 10))).toBe(2026);
  });

  it('nome do arquivo e codificação', () => {
    expect(dmedTxtFilename({ cnpj: '11.222.333/0001-81', anoCalendario: 2026, retificadora: false })).toBe(
      'DMED_11222333000181_2026.txt',
    );
    expect(Array.from(encodeDmedTxt('A|\r\n'))).toEqual([65, 124, 13, 10]);
  });
});

describe('normalizeDmedDeclarante', () => {
  it('guarda só dígitos nos campos numéricos e descarta vazios e lixo', async () => {
    const { normalizeDmedDeclarante, sameDmedDeclarante } = await import('../declarante');
    expect(
      normalizeDmedDeclarante({ respoCpf: '123.456.789-09', respoTelefone: '(11) 3333-4444', respoNome: '  José  da Silva ', cnes: '', x: 1, respoDdd: 11 }),
    ).toEqual({ respoCpf: '12345678909', respoTelefone: '1133334444', respoNome: 'José da Silva' });
    expect(normalizeDmedDeclarante(null)).toEqual({});
    expect(sameDmedDeclarante({ respoCpf: '123.456.789-09' }, { respoCpf: '12345678909', cnes: '' })).toBe(true);
  });
});
