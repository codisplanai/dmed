import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { DmedRow } from '@/engine/types';
import { DEFAULT_TEMPLATE_CONFIG } from '@/export/defaultTemplate';
import { exportDmedXlsx } from '@/export/template';
import { readBrDate, readCorrectedSheet, readCpf, readMoneyCents } from '../sheetReader';
import { gerarDmedTxt } from '../txt';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function dmedRow(partial: Partial<DmedRow>): DmedRow {
  return {
    id: Math.random().toString(36),
    nota: '10',
    numeroCompleto: '10',
    cpfTitular: '111.444.777-35',
    nomeTitular: 'Maria Souza',
    flags: [],
    discriminacao: '',
    arquivo: 'a.xml',
    ...partial,
  };
}

describe('readCorrectedSheet', () => {
  it('lê de volta a planilha exportada pelo app, inclusive com correções do usuário', async () => {
    const exported = await exportDmedXlsx(
      [
        dmedRow({ valorTitularCents: 12000 }),
        dmedRow({ nomeDependente: 'Pedro Souza', nascDependente: '03/04/2015', valorDependenteCents: 8000 }),
        dmedRow({ cpfTitular: '', nomeTitular: 'Sem CPF', valorTitularCents: 5000 }),
      ],
      DEFAULT_TEMPLATE_CONFIG,
    );

    // Simula a correção feita no Excel: CPF digitado como número (perde o zero à esquerda),
    // valor digitado como texto e data como data do Excel.
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toArrayBuffer(exported));
    const ws = wb.worksheets[0];
    ws.getCell('B7').value = 52998224725;
    ws.getCell('D7').value = '1.050,50';
    ws.getCell('E6').value = new Date(Date.UTC(2015, 3, 3));
    ws.getCell('A9').value = null; // linha vazia no fim
    const corrected = toArrayBuffer(new Uint8Array(await wb.xlsx.writeBuffer()));

    const result = await readCorrectedSheet(corrected, DEFAULT_TEMPLATE_CONFIG, 2026);
    expect(result.issues).toEqual([]);
    expect(result.entries).toEqual([
      { linha: 5, nota: '10', cpfTitular: '11144477735', nomeTitular: 'Maria Souza', valorTitularCents: 12000 },
      {
        linha: 6,
        nota: '10',
        cpfTitular: '11144477735',
        nomeTitular: 'Maria Souza',
        nascDependente: '03/04/2015',
        nomeDependente: 'Pedro Souza',
        valorDependenteCents: 8000,
      },
      { linha: 7, nota: '10', cpfTitular: '52998224725', nomeTitular: 'Sem CPF', valorTitularCents: 105050 },
    ]);
    expect(result.totalPlanilhaCents).toBe(12000 + 8000 + 105050);

    const txt = gerarDmedTxt(
      result.entries,
      {
        anoCalendario: 2026,
        anoReferencia: 2027,
        retificadora: false,
        situacaoEspecial: false,
        cnpj: '11222333000181',
        nomeEmpresarial: 'Clinica',
        cpfResponsavelCnpj: '12345678909',
        respoCpf: '12345678909',
        respoNome: 'Resp',
        respoDdd: '11',
        respoTelefone: '33334444',
      },
      { totalPlanilhaCents: result.totalPlanilhaCents, today: new Date(2027, 0, 5) },
    );
    expect(txt.issues.filter((i) => i.nivel === 'erro')).toEqual([]);
    expect(txt.txt).toContain('RPPSS|11144477735|MARIA SOUZA|12000|\r\nBRPPSS||20150403|PEDRO SOUZA|8000|\r\n');
    expect(txt.txt).toContain('RPPSS|52998224725|SEM CPF|105050|');
  });

  it('recusa planilha com cabeçalho de outro modelo', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('X');
    ws.getCell('A4').value = 'Qualquer';
    ws.getCell('B5').value = '11144477735';
    const buf = toArrayBuffer(new Uint8Array(await wb.xlsx.writeBuffer()));
    const result = await readCorrectedSheet(buf, DEFAULT_TEMPLATE_CONFIG);
    expect(result.entries).toEqual([]);
    expect(result.issues[0].nivel).toBe('erro');
  });

  it('aponta valores e datas ilegíveis com o número da linha', async () => {
    const exported = await exportDmedXlsx([dmedRow({ valorTitularCents: 100 })], DEFAULT_TEMPLATE_CONFIG);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toArrayBuffer(exported));
    wb.worksheets[0].getCell('D5').value = 'cem reais';
    wb.worksheets[0].getCell('E5').value = '31/02/2015';
    const buf = toArrayBuffer(new Uint8Array(await wb.xlsx.writeBuffer()));
    const result = await readCorrectedSheet(buf, DEFAULT_TEMPLATE_CONFIG);
    expect(result.issues.map((i) => [i.linha, i.nivel])).toEqual([
      [5, 'erro'],
      [5, 'erro'],
    ]);
  });

  it('rejeita arquivo que não é xlsx', async () => {
    await expect(readCorrectedSheet(new TextEncoder().encode('a;b').buffer as ArrayBuffer, DEFAULT_TEMPLATE_CONFIG)).rejects.toThrow(
      /Não foi possível ler/,
    );
  });
});

describe('conversões de célula', () => {
  it('readCpf', () => {
    expect(readCpf(1234567809)).toBe('01234567809');
    expect(readCpf('123.456.789-09')).toBe('12345678909');
    expect(readCpf(undefined)).toBe('');
  });

  it('readMoneyCents', () => {
    expect(readMoneyCents(80.5)).toBe(8050);
    expect(readMoneyCents('R$ 1.270,50')).toBe(127050);
    expect(readMoneyCents('80.5')).toBe(8050);
    expect(readMoneyCents('-10,00')).toBe(-1000);
    expect(readMoneyCents('')).toBeUndefined();
    expect(readMoneyCents('abc')).toBe('invalido');
  });

  it('readBrDate', () => {
    expect(readBrDate('3/4/15', 2026)).toBe('03/04/2015');
    expect(readBrDate('2015-04-03')).toBe('03/04/2015');
    expect(readBrDate(42097)).toBe('03/04/2015');
    expect(readBrDate('xx')).toBe('invalido');
  });
});
