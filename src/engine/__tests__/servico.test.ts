import { describe, expect, it } from 'vitest';
import { parseDiscriminacao } from '../discriminacao';
import { haveSameService, serviceSignature } from '../servico';

describe('serviceSignature', () => {
  it('strips name, DN, CPF, markers and money keeping only the service', () => {
    expect(
      serviceSignature('MARIA CLARA SILVA DN 10/04/2023 CPF 529.982.247-25\nPNEUMO 20V', 'MARIA CLARA SILVA'),
    ).toBe('20V PNEUMO');
    expect(
      serviceSignature('PARA A MENOR BIA LIMA GOTO DN.11/03/2016 CPF.529.982.247-25\nACWY  500,00', 'BIA LIMA GOTO'),
    ).toBe('ACWY');
    expect(serviceSignature('PARA A MENOR - ALICE SILVA DN. 03/05/2021\nINFLUENZA R$ 140,00', 'ALICE SILVA')).toBe(
      'INFLUENZA',
    );
  });

  it('returns empty signature when the block has only identification data', () => {
    expect(serviceSignature('ANA SOUZA DN 01/02/2020', 'ANA SOUZA')).toBe('');
  });

  it('is accent and order insensitive', () => {
    expect(serviceSignature('JOÃO DN 01/01/2020 VACINA PNEUMOCÓCICA 20V', 'JOÃO')).toBe(
      serviceSignature('JOAO DN 01/01/2020 20V VACINA PNEUMOCOCICA', 'JOAO'),
    );
  });
});

describe('haveSameService', () => {
  it('detects equal services from a real discriminacao (PNEUMO 20V for both)', () => {
    const raw =
      'VACINAS PARA AS MENORES\\s\\nMARIA CLARA SILVA DN 10/04/2023 CPF 529.982.247-25\\s\\nPNEUMO 20V\\s\\nMARIA JULIA SILVA DN.21/08/2025 CPF. 111 444 777 35\\s\\nPNEUMO 20V';
    const { dependentes } = parseDiscriminacao(raw, 'RAFAEL SILVA');
    expect(haveSameService(dependentes)).toBe(true);
  });

  it('detects different services', () => {
    const raw =
      'VACINA PARA A MENOR, SOFIA SOUZA DN 30/03/2016\\s\\nMENINGO B\\s\\n\\s\\nLARA SOUZA DN.07/11/2024\\s\\nTRIPLICE VIRAL';
    const { dependentes } = parseDiscriminacao(raw, 'BRUNO SOUZA');
    expect(dependentes).toHaveLength(2);
    expect(haveSameService(dependentes)).toBe(false);
  });

  it('treats all-empty signatures (service only in shared header) as equal', () => {
    expect(
      haveSameService([
        { nome: 'ANA SOUZA', trecho: 'ANA SOUZA DN 01/02/2020', flags: [] },
        { nome: 'BIA SOUZA', trecho: 'BIA SOUZA DN 03/04/2021', flags: [] },
      ]),
    ).toBe(true);
  });

  it('treats a mix of empty and non-empty signatures as different', () => {
    expect(
      haveSameService([
        { nome: 'ANA SOUZA', trecho: 'ANA SOUZA DN 01/02/2020 HEXA', flags: [] },
        { nome: 'BIA SOUZA', trecho: 'BIA SOUZA DN 03/04/2021', flags: [] },
      ]),
    ).toBe(false);
  });
});

describe('normalizeParserSettings', () => {
  it('defaults to original behavior for empty or invalid values', async () => {
    const { normalizeParserSettings, DEFAULT_PARSER_SETTINGS } = await import('../settings');
    expect(normalizeParserSettings(null)).toEqual(DEFAULT_PARSER_SETTINGS);
    expect(normalizeParserSettings({})).toEqual({ dividirMultiplosDependentes: false });
    expect(normalizeParserSettings({ dividirMultiplosDependentes: 'yes' })).toEqual({
      dividirMultiplosDependentes: false,
    });
    expect(normalizeParserSettings({ dividirMultiplosDependentes: true })).toEqual({
      dividirMultiplosDependentes: true,
    });
  });
});
