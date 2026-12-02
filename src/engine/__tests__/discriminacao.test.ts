import { describe, expect, it } from 'vitest';
import { parseDiscriminacao } from '../discriminacao';

describe('parseDiscriminacao', () => {
  it('sums titular items when no dependent is present and normalizes literal \\s\\n and R $', () => {
    const raw = 'VACINAS \\s\\n\\s\\nMENINGITE B R $ 770,00\\s\\n\\s\\nACWY R$ 500,00';
    const result = parseDiscriminacao(raw, 'CARLOS ALBERTO LIMA');

    expect(result.dependentes).toEqual([]);
    expect(result.titularValorCents).toBe(127000);
  });

  it('extracts a single dependent with DN and CPF and no individual value', () => {
    const raw =
      'VACINA ABRYSVO PARA  A  JOVEM CLARA NUNES ROCHA DN 15/02/1999 CPF 529.982.247-25';
    const result = parseDiscriminacao(raw, 'ROBERTO ROCHA');

    expect(result.titularValorCents).toBeUndefined();
    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'CLARA NUNES ROCHA',
      nascimento: '15/02/1999',
      cpf: '529.982.247-25',
      valorCents: undefined,
      flags: [],
    });
    expect(result.dependentes[0].invalidCpfs).toBeUndefined();
    expect(result.dependentes[0].trecho).toContain('CLARA NUNES ROCHA');
  });

  it('excludes professional with CRM/RQN and ignores CRM/RQN numbers as money', () => {
    const raw =
      'CONSULTA COM GASTROPEDIATRA HELENA COSTA DIAS CRM 13671 E RQN 7523 / 7718\\s\\n\\s\\nPARA O MENOR, PEDRO ALVES LIMA DN 15/01/2019 CPF 111.444.777-35';
    const result = parseDiscriminacao(raw, 'ROBERTO ALVES LIMA');

    expect(result.titularValorCents).toBeUndefined();
    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'PEDRO ALVES LIMA',
      nascimento: '15/01/2019',
      cpf: '111.444.777-35',
      valorCents: undefined,
      flags: [],
    });
  });

  it('excludes professionals preceded by DR/DRA/PEDIATRA or followed by CRO/CRP/RQE', () => {
    const raw = [
      'ATENDIMENTO PARA DR. MARCOS PEREIRA',
      'CONSULTA - DRA. FERNANDA SOUZA CRP 06/12345',
      'ATENDIMENTO DE *PEDIATRA BRUNA DIAS RQE 4421',
      'PARA O MENOR LUCAS MENDES DN 10/02/2020 R$ 350,00',
    ].join(' | ');
    const result = parseDiscriminacao(raw, 'CARLOS MENDES');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'LUCAS MENDES',
      nascimento: '10/02/2020',
      valorCents: 35000,
    });
  });

  it('extracts two dependents with individual R$ and standalone decimal prices', () => {
    const raw =
      'VACINA PARA A MENOR ANA LIMA GOTO DN.08/02/2025\\s\\nACWY R$ 500,00\\s\\nPARA A MENOR BIA LIMA GOTO DN.22/04/2016 CPF.529.982.247-25\\s\\nACWY  500,00';
    const result = parseDiscriminacao(raw, 'PAULO GOTO');

    expect(result.titularValorCents).toBeUndefined();
    expect(result.dependentes).toHaveLength(2);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'ANA LIMA GOTO',
      nascimento: '08/02/2025',
      cpf: undefined,
      valorCents: 50000,
      flags: [],
    });
    expect(result.dependentes[1]).toMatchObject({
      nome: 'BIA LIMA GOTO',
      nascimento: '22/04/2016',
      cpf: '529.982.247-25',
      valorCents: 50000,
      flags: [],
    });
  });

  it('handles plural header PARA AS MENORES, space-separated CPF, and ignores 20V dosage', () => {
    const raw =
      'VACINAS PARA AS MENORES\\s\\nMARIA CLARA SILVA DN 15/09/2023 CPF 529.982.247-25\\s\\nPNEUMO 20V\\s\\nMARIA JULIA SILVA DN.08/05/2025 CPF. 111 444 777 35\\s\\nPNEUMO 20V';
    const result = parseDiscriminacao(raw, 'RAFAEL SILVA');

    expect(result.titularValorCents).toBeUndefined();
    expect(result.dependentes).toHaveLength(2);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'MARIA CLARA SILVA',
      nascimento: '15/09/2023',
      cpf: '529.982.247-25',
      valorCents: undefined,
      flags: [],
    });
    expect(result.dependentes[1]).toMatchObject({
      nome: 'MARIA JULIA SILVA',
      nascimento: '08/05/2025',
      cpf: '111.444.777-35',
      valorCents: undefined,
      flags: [],
    });
  });

  it('detects second dependent starting on new line with Name + DN without repeated PARA', () => {
    const raw =
      'VACINA PARA A MENOR, SOFIA SOUZA DN 15/04/2016 CPF 529.982.247-25\\s\\nMENINGO B R$ 770,00\\s\\n\\s\\nLARA SOUZA DN.22/08/2024\\s\\nTRIPLICE VIRAL R$ 160,00';
    const result = parseDiscriminacao(raw, 'BRUNO SOUZA');

    expect(result.titularValorCents).toBeUndefined();
    expect(result.dependentes).toHaveLength(2);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'SOFIA SOUZA',
      nascimento: '15/04/2016',
      cpf: '529.982.247-25',
      valorCents: 77000,
    });
    expect(result.dependentes[1]).toMatchObject({
      nome: 'LARA SOUZA',
      nascimento: '22/08/2024',
      cpf: undefined,
      valorCents: 16000,
    });
  });

  it('detects dependent under PARA A SENHORA marker', () => {
    const raw = 'CONSULTA PARA A SENHORA BEATRIZ OLIVEIRA DN 12/04/1958 R$ 420,00';
    const result = parseDiscriminacao(raw, 'MARCOS OLIVEIRA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'BEATRIZ OLIVEIRA',
      nascimento: '12/04/1958',
      valorCents: 42000,
      flags: [],
    });
  });

  it('recognizes PARA O TOMADOR without dependent name as titular only', () => {
    const raw = 'REFERENTE A 2 (duas doses) DA VACINA HERPES ZOSTER PARA O TOMADOR';
    const result = parseDiscriminacao(raw, 'FERNANDO COSTA');

    expect(result.dependentes).toEqual([]);
    expect(result.titularValorCents).toBeUndefined();
  });

  it('handles tomador with accent mismatch, typo PARA O MENO, and summed multi-item blocks', () => {
    const raw =
      'VACINA PARA O TOMADOR JOAO SILVA INFLUENZA R$ 140,00\\s\\nVACINA PARA LUANA MELO DN.01/04/1993 CPF 529 982 247 25\\s\\nINFLUENZA R$ 140,00\\s\\nVACINA PARA O MENO LUCAS SILVA DN. 01/06/2026\\s\\nHEXA R$ 490,00\\s\\nPNEUMO 20V R$ 570,00\\s\\nROTA VIRUS R$ 330,00\\s\\nVACINA PARA A MENOR - ALICE SILVA DN. 22/02/2021\\s\\nINFLUENZA R$ 140,00';
    const result = parseDiscriminacao(raw, 'JOÃO SILVA');

    expect(result.titularValorCents).toBe(14000);
    expect(result.dependentes).toHaveLength(3);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'LUANA MELO',
      nascimento: '01/04/1993',
      cpf: '529.982.247-25',
      valorCents: 14000,
      flags: [],
    });
    expect(result.dependentes[1]).toMatchObject({
      nome: 'LUCAS SILVA',
      nascimento: '01/06/2026',
      cpf: undefined,
      valorCents: 139000,
      flags: [],
    });
    expect(result.dependentes[2]).toMatchObject({
      nome: 'ALICE SILVA',
      nascimento: '22/02/2021',
      cpf: undefined,
      valorCents: 14000,
      flags: [],
    });
  });

  it('treats block whose name matches tomadorNome (accent-insensitive) as titular even without TOMADOR keyword', () => {
    const raw =
      'VACINA PARA A MENOR ANA CLARA R$ 200,00; ATENDIMENTO PARA JOAO PEDRO R$ 300,00';
    const result = parseDiscriminacao(raw, 'JOÃO PEDRO');

    expect(result.titularValorCents).toBe(30000);
    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'ANA CLARA',
      valorCents: 20000,
      flags: ['so_nome'],
    });
  });

  it('detects name-only patterns with so_nome flag and preserves original casing/accents', () => {
    const cases: Array<{ raw: string; expectedName: string }> = [
      { raw: 'Paciente: Maria Silva', expectedName: 'Maria Silva' },
      { raw: 'Atendimento para João Pedro', expectedName: 'João Pedro' },
      { raw: 'Dependente: Ana', expectedName: 'Ana' },
      { raw: 'Consulta - Lucas', expectedName: 'Lucas' },
      { raw: 'Beneficiário: Clara Mendes', expectedName: 'Clara Mendes' },
    ];

    for (const { raw, expectedName } of cases) {
      const result = parseDiscriminacao(raw, 'TITULAR TESTE');
      expect(result.dependentes).toHaveLength(1);
      expect(result.dependentes[0]).toMatchObject({
        nome: expectedName,
        cpf: undefined,
        nascimento: undefined,
        valorCents: undefined,
        flags: ['so_nome'],
      });
    }
  });

  it('flags invalid CPF with cpf_invalido, keeps cpf undefined, and stores raw invalid CPF', () => {
    const raw = 'Paciente: Pedro Rocha CPF 123.456.789-00 DN 01/02/2020';
    const result = parseDiscriminacao(raw, 'MARCOS ROCHA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'Pedro Rocha',
      cpf: undefined,
      nascimento: '01/02/2020',
      flags: ['cpf_invalido'],
      invalidCpfs: ['123.456.789-00'],
    });
  });

  it('parses 2-digit year in DN as 20xx when <= current year % 100', () => {
    const raw = 'Paciente: Enzo Lima DN 15/03/21';
    const result = parseDiscriminacao(raw, 'TIAGO LIMA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'Enzo Lima',
      nascimento: '15/03/2021',
      flags: [],
    });
  });

  it('dedupes repeated dependent across blocks, summing values and merging CPF/DN/trecho', () => {
    const raw =
      'PACIENTE: LUCAS SILVA D/N 14-07-2022 200,00 | DEPENDENTE: LUCAS SILVA CPF 529.982.247-25 R$ 300,00';
    const result = parseDiscriminacao(raw, 'CARLOS SILVA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'LUCAS SILVA',
      nascimento: '14/07/2022',
      cpf: '529.982.247-25',
      valorCents: 50000,
      flags: [],
    });
    expect(result.dependentes[0].trecho).toContain('200,00');
    expect(result.dependentes[0].trecho).toContain('300,00');
  });

  it('handles unlabelled formatted CPF, NASCIDO(A) EM date, and ignores non-patient PARA clauses', () => {
    const raw =
      'SERVICO PARA FINS DE REEMBOLSO 100,00\\s\\nATENDIMENTO DE CLARA MENDES 529.982.247-25 NASCIDO(A) EM 09.11.2018 1.270,50';
    const result = parseDiscriminacao(raw, 'RICARDO MENDES');

    expect(result.titularValorCents).toBe(10000);
    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'CLARA MENDES',
      cpf: '529.982.247-25',
      nascimento: '09/11/2018',
      valorCents: 127050,
      flags: [],
    });
  });

  it('preserves hyphens and apostrophes inside names and supports D.N.: date label', () => {
    const raw = "Paciente: Ana-Clara D'Ávila D.N.: 05/05/2020 R$ 310,00";
    const result = parseDiscriminacao(raw, 'CARLOS AVILA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: "Ana-Clara D'Ávila",
      nascimento: '05/05/2020',
      valorCents: 31000,
      flags: [],
    });
  });

  it('drops so_nome flag when deduped block fills in DN or CPF', () => {
    const raw = 'Paciente: Lucas Silva | Paciente: Lucas Silva DN 14/07/2022';
    const result = parseDiscriminacao(raw, 'CARLOS SILVA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'Lucas Silva',
      nascimento: '14/07/2022',
      flags: [],
    });
  });

  it('preserves Brazilian surname DIAS when extracting patient name', () => {
    const raw = 'PARA O MENOR PEDRO DIAS DN 10/02/2020 R$ 200,00';
    const result = parseDiscriminacao(raw, 'CARLOS DIAS');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'PEDRO DIAS',
      nascimento: '10/02/2020',
      valorCents: 20000,
    });
  });

  it('detects line-start dependent with D.N. / D.N.: and preserves patient before DR CRM', () => {
    const raw = [
      'PARA A MENOR SOFIA SOUZA DN 15/04/2016 R$ 500,00',
      'LARA SOUZA D.N.: 22/08/2024 R$ 160,00',
      'MARINA SOUZA D.N. 12/08/2022 DR CARLOS CRM 12345 R$ 220,00',
    ].join('\n');
    const result = parseDiscriminacao(raw, 'BRUNO SOUZA');

    expect(result.dependentes).toHaveLength(3);
    expect(result.dependentes[1]).toMatchObject({
      nome: 'LARA SOUZA',
      nascimento: '22/08/2024',
      valorCents: 16000,
      flags: [],
    });
    expect(result.dependentes[2]).toMatchObject({
      nome: 'MARINA SOUZA',
      nascimento: '12/08/2022',
      valorCents: 22000,
      flags: [],
    });
  });

  it('closes prior dependent block on ATENDIMENTO PARA O TOMADOR, CONSULTA - TOMADOR, and PARA O TITULAR', () => {
    const raw = [
      'PARA A MENOR ANA LIMA DN 08/02/2025 R$ 500,00',
      'ATENDIMENTO PARA O TOMADOR JOAO SILVA R$ 140,00',
      'CONSULTA - TOMADOR R$ 200,00',
      'PARA O TITULAR JOAO SILVA R$ 100,00',
    ].join('\n');
    const result = parseDiscriminacao(raw, 'JOÃO SILVA');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'ANA LIMA',
      nascimento: '08/02/2025',
      valorCents: 50000,
    });
    expect(result.titularValorCents).toBe(44000);
  });

  it('extracts name when PARA or ATENDIMENTO PARA is followed by :, -, or , without role noun', () => {
    const cases: Array<{ raw: string; expectedName: string }> = [
      { raw: 'PARA: LUANA MELO DN 01/04/1993', expectedName: 'LUANA MELO' },
      { raw: 'PARA - LUANA MELO DN 01/04/1993', expectedName: 'LUANA MELO' },
      { raw: 'PARA, LUANA MELO DN 01/04/1993', expectedName: 'LUANA MELO' },
      { raw: 'ATENDIMENTO PARA: JOAO PEDRO', expectedName: 'JOAO PEDRO' },
      { raw: 'ATENDIMENTO PARA - JOAO PEDRO', expectedName: 'JOAO PEDRO' },
    ];

    for (const { raw, expectedName } of cases) {
      const result = parseDiscriminacao(raw, 'TITULAR TESTE');
      expect(result.dependentes).toHaveLength(1);
      expect(result.dependentes[0].nome).toBe(expectedName);
    }
  });

  it('extracts full surname before slash in JOAO SILVA/DN', () => {
    const slashResult = parseDiscriminacao(
      'PARA O MENOR JOAO SILVA/DN 10/02/2020 R$ 250,00',
      'CARLOS SILVA',
    );
    expect(slashResult.dependentes).toHaveLength(1);
    expect(slashResult.dependentes[0]).toMatchObject({
      nome: 'JOAO SILVA',
      nascimento: '10/02/2020',
      valorCents: 25000,
      flags: [],
    });
  });

  it('normalizes \\u00a0 NBSP spaces when extracting dependent name', () => {
    const nbspResult = parseDiscriminacao(
      'PARA\u00a0A\u00a0MENOR\u00a0MARIA\u00a0SILVA\u00a0DN\u00a015/06/2021',
      'CARLOS SILVA',
    );
    expect(nbspResult.dependentes).toHaveLength(1);
    expect(nbspResult.dependentes[0]).toMatchObject({
      nome: 'MARIA SILVA',
      nascimento: '15/06/2021',
      flags: [],
    });
  });

  it('extracts dependent under DEP: and DEP - labels without leaking DEP into prior name', () => {
    const res1 = parseDiscriminacao(
      'CONSULTA MEDICA; DEP: ANA PAULA (CPF 111.444.777-35) 950,50',
      'MARIA CLARA TESTE',
    );
    expect(res1.titularValorCents).toBeUndefined();
    expect(res1.dependentes).toHaveLength(1);
    expect(res1.dependentes[0]).toMatchObject({
      nome: 'ANA PAULA',
      cpf: '111.444.777-35',
      valorCents: 95050,
      flags: [],
    });

    const res2 = parseDiscriminacao(
      'PARA JOAO SILVA DEP - LUCAS OLIVEIRA DN 01/02/2020 R$ 200,00',
      'CARLOS SILVA',
    );
    expect(res2.dependentes).toHaveLength(2);
    expect(res2.dependentes[0]).toMatchObject({
      nome: 'JOAO SILVA',
      flags: ['so_nome'],
    });
    expect(res2.dependentes[1]).toMatchObject({
      nome: 'LUCAS OLIVEIRA',
      nascimento: '01/02/2020',
      valorCents: 20000,
      flags: [],
    });
  });

  it('returns empty result on blank input', () => {
    expect(parseDiscriminacao('', 'JOAO')).toEqual({
      titularValorCents: undefined,
      dependentes: [],
    });
    expect(parseDiscriminacao('   \\s\\n  ', '')).toEqual({
      titularValorCents: undefined,
      dependentes: [],
    });
  });

  it('extracts dependent from REALIZADOS POR: and supports newline between CPF: and digits while excluding doctor', () => {
    const raw =
      'SERVILOS MEDICOS PRESTADOS POR DRA LUCIANA TESTE - CRM:11462\nREALIZADOS POR: JOANA ROSA DE JESUS TESTE CPF:\n11144477735';
    const result = parseDiscriminacao(raw, 'CARLOS TESTE', '52998224725');

    expect(result.dependentes).toHaveLength(1);
    expect(result.dependentes[0]).toMatchObject({
      nome: 'JOANA ROSA DE JESUS TESTE',
      cpf: '111.444.777-35',
      flags: [],
    });
    expect(result.titularFlags).toBeUndefined();
  });

  it('uses reverse CPF/DN anchors to extract dependents regardless of unknown prefix or line break', () => {
    const r1 = parseDiscriminacao(
      'CONSULTA MEDICA - MARIA CLARA SOUZA CPF 111.444.777-35',
      'CARLOS SOUZA',
      '52998224725',
    );
    expect(r1.dependentes).toHaveLength(1);
    expect(r1.dependentes[0]).toMatchObject({
      nome: 'MARIA CLARA SOUZA',
      cpf: '111.444.777-35',
      flags: [],
    });

    const r2 = parseDiscriminacao(
      'EXAME LABORATORIAL, PEDRO HENRIQUE LIMA DN 10/05/2018',
      'CARLOS LIMA',
      '52998224725',
    );
    expect(r2.dependentes).toHaveLength(1);
    expect(r2.dependentes[0]).toMatchObject({
      nome: 'PEDRO HENRIQUE LIMA',
      nascimento: '10/05/2018',
      flags: [],
    });

    const r3 = parseDiscriminacao(
      'SERVICOS MEDICOS\nANA BEATRIZ COSTA\nCPF: 11144477735',
      'CARLOS COSTA',
      '52998224725',
    );
    expect(r3.dependentes).toHaveLength(1);
    expect(r3.dependentes[0]).toMatchObject({
      nome: 'ANA BEATRIZ COSTA',
      cpf: '111.444.777-35',
      flags: [],
    });

    const r4 = parseDiscriminacao(
      'EM FAVOR DA MENOR JULIA ALVES DN 01/02/2021',
      'CARLOS ALVES',
      '52998224725',
    );
    expect(r4.dependentes).toHaveLength(1);
    expect(r4.dependentes[0]).toMatchObject({
      nome: 'JULIA ALVES',
      nascimento: '01/02/2021',
      flags: [],
    });
  });

  it('does not treat a doctor followed by CPF as a dependent and treats matching tomadorCpf as titular', () => {
    const docCpf = parseDiscriminacao(
      'SERVICOS PRESTADOS POR DRA HELENA COSTA CPF 111.444.777-35',
      'CARLOS TESTE',
      '52998224725',
    );
    expect(docCpf.dependentes).toEqual([]);

    const ownCpf = parseDiscriminacao(
      'PACIENTE: JOAO S. SILVA CPF: 529.982.247-25 R$ 250,00',
      'JOÃO SANTOS SILVA',
      '52998224725',
    );
    expect(ownCpf.dependentes).toEqual([]);
    expect(ownCpf.titularValorCents).toBe(25000);
    expect(ownCpf.titularFlags).toBeUndefined();
  });

  it('flags evidencia_nao_vinculada when non-tomador CPF or unowned DN remains unlinked, but not for tomador CPF', () => {
    const unlinkedCpf = parseDiscriminacao(
      'CONSULTA MEDICA CPF 111.444.777-35',
      'CARLOS TESTE',
      '52998224725',
    );
    expect(unlinkedCpf.dependentes).toEqual([]);
    expect(unlinkedCpf.titularFlags).toEqual(['evidencia_nao_vinculada']);

    const unlinkedDn = parseDiscriminacao(
      'CONSULTA PEDIATRICA DN 10/02/2020',
      'CARLOS TESTE',
      '52998224725',
    );
    expect(unlinkedDn.dependentes).toEqual([]);
    expect(unlinkedDn.titularFlags).toEqual(['evidencia_nao_vinculada']);

    const tomadorOwnCpf = parseDiscriminacao(
      'CONSULTA MEDICA CPF 529.982.247-25',
      'CARLOS TESTE',
      '52998224725',
    );
    expect(tomadorOwnCpf.dependentes).toEqual([]);
    expect(tomadorOwnCpf.titularFlags).toBeUndefined();
  });
});
