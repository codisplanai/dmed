import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { describe, expect, it, vi } from 'vitest';
import type { BatchResult, DmedRow, TemplateConfig } from '@/engine/types';
import { exportAuditXlsx } from '../audit';
import { exportDmedCsv } from '../csv';
import { DEFAULT_TEMPLATE_CONFIG, DMED_FIELD_LABELS } from '../defaultTemplate';
import { buildExportFilename, triggerBrowserDownload } from '../download';
import { detectTemplateHeaders } from '../headers';
import { exportDmedXlsx } from '../template';

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function buildNapeLikeTemplateBuffer(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Dmed 2026');

  // Column widths
  ws.getColumn('A').width = 12;
  ws.getColumn('B').width = 18;
  ws.getColumn('C').width = 32;
  ws.getColumn('D').width = 15;
  ws.getColumn('E').width = 16;
  ws.getColumn('F').width = 18;
  ws.getColumn('G').width = 32;
  ws.getColumn('H').width = 15;

  // Title rows 1-2 (merged single cell with keywords to make sure single-cell title isn't misread as header)
  ws.mergeCells('A1:H1');
  ws.getCell('A1').value = 'RELATORIO DMED 2026 - NOTA, CPF, NOME E VALOR';
  ws.getCell('A2').value = 'CLINICA EXEMPLO LTDA';

  // Row 3 intentionally blank

  // Row 4 headers with leading spaces and dual VALOR columns
  const headers = [
    'NFS',
    '      CPF TITULAR',
    'NOME TITULAR',
    'VALOR',
    'DT NASC.DEP.',
    '    CPF/DEP.',
    'NOME DEPENDENTE',
    'VALOR',
  ];
  const headerRow = ws.getRow(4);
  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.font = { bold: true };
  });

  // Pre-format 50 empty rows (rows 5..54) to mimic templates like Nape 2026-2027.xlsx
  for (let r = 5; r <= 54; r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= 8; c++) {
      const cell = row.getCell(c);
      cell.border = {
        top: { style: 'thin' },
        bottom: { style: 'thin' },
      };
      if (c === 8) {
        // Pre-existing custom currency format on H column should be preserved
        cell.numFmt = 'R$ #,##0.00';
      }
    }
  }

  // Hidden second worksheet that must remain hidden
  const hiddenWs = wb.addWorksheet('TabelaAuxiliar', { state: 'hidden' });
  hiddenWs.getCell('A1').value = 'AUX';

  const raw = await wb.xlsx.writeBuffer();
  return toArrayBuffer(new Uint8Array(raw));
}

const SAMPLE_ROWS: DmedRow[] = [
  {
    id: 'row-1',
    nota: '8',
    numeroCompleto: '202600000000008',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'MARIA SILVA TESTE',
    valorTitularCents: 127000,
    flags: [],
    discriminacao: 'CONSULTA MEDICA',
    arquivo: 'nfse-8.xml',
  },
  {
    id: 'row-2',
    nota: '48',
    numeroCompleto: '202600000000048',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'MARIA SILVA TESTE',
    nascDependente: '08/02/2025',
    cpfDependente: undefined,
    nomeDependente: 'ANA SILVA TESTE',
    valorDependenteCents: 50000,
    flags: ['so_nome'],
    discriminacao: 'CONSULTA; PACIENTE: ANA SILVA TESTE (D.N. 08/02/2025)',
    arquivo: 'nfse-48.xml',
  },
];

describe('DEFAULT_TEMPLATE_CONFIG & DMED_FIELD_LABELS', () => {
  it('defines Nape default layout and PT-BR field labels', () => {
    expect(DMED_FIELD_LABELS).toEqual({
      nota: 'Número da Nota',
      cpf_titular: 'CPF do Titular',
      nome_titular: 'Nome do Titular',
      valor_titular: 'Valor do Serviço (Titular)',
      nasc_dependente: 'Data de Nascimento do Dependente',
      cpf_dependente: 'CPF do Dependente',
      nome_dependente: 'Nome do Dependente',
      valor_dependente: 'Valor do Serviço (Dependente)',
    });

    expect(DEFAULT_TEMPLATE_CONFIG).toEqual({
      name: 'Dmed padrão (Nape)',
      fileType: 'xlsx',
      headerRow: 4,
      dataStartRow: 5,
      mappings: [
        { field: 'nota', columnLetter: 'A', headerLabel: 'NFS' },
        { field: 'cpf_titular', columnLetter: 'B', headerLabel: 'CPF TITULAR' },
        { field: 'nome_titular', columnLetter: 'C', headerLabel: 'NOME TITULAR' },
        { field: 'valor_titular', columnLetter: 'D', headerLabel: 'VALOR' },
        { field: 'nasc_dependente', columnLetter: 'E', headerLabel: 'DT NASC.DEP.' },
        { field: 'cpf_dependente', columnLetter: 'F', headerLabel: 'CPF/DEP.' },
        { field: 'nome_dependente', columnLetter: 'G', headerLabel: 'NOME DEPENDENTE' },
        { field: 'valor_dependente', columnLetter: 'H', headerLabel: 'VALOR' },
      ],
    });
  });
});

describe('detectTemplateHeaders', () => {
  it('detects row 4 headers and maps dual VALOR columns to titular then dependente', async () => {
    const buffer = await buildNapeLikeTemplateBuffer();
    const detected = detectTemplateHeaders(buffer, 'xlsx');

    expect(detected.sheetNames).toEqual(['Dmed 2026', 'TabelaAuxiliar']);
    expect(detected.sheetName).toBe('Dmed 2026');
    expect(detected.headerRow).toBe(4);
    expect(detected.dataStartRow).toBe(5);
    expect(detected.columns).toEqual([
      { letter: 'A', label: 'NFS' },
      { letter: 'B', label: 'CPF TITULAR' },
      { letter: 'C', label: 'NOME TITULAR' },
      { letter: 'D', label: 'VALOR' },
      { letter: 'E', label: 'DT NASC.DEP.' },
      { letter: 'F', label: 'CPF/DEP.' },
      { letter: 'G', label: 'NOME DEPENDENTE' },
      { letter: 'H', label: 'VALOR' },
    ]);
    expect(detected.suggestedMappings).toEqual([
      { field: 'nota', columnLetter: 'A', headerLabel: 'NFS' },
      { field: 'cpf_titular', columnLetter: 'B', headerLabel: 'CPF TITULAR' },
      { field: 'nome_titular', columnLetter: 'C', headerLabel: 'NOME TITULAR' },
      { field: 'valor_titular', columnLetter: 'D', headerLabel: 'VALOR' },
      { field: 'nasc_dependente', columnLetter: 'E', headerLabel: 'DT NASC.DEP.' },
      { field: 'cpf_dependente', columnLetter: 'F', headerLabel: 'CPF/DEP.' },
      { field: 'nome_dependente', columnLetter: 'G', headerLabel: 'NOME DEPENDENTE' },
      { field: 'valor_dependente', columnLetter: 'H', headerLabel: 'VALOR' },
    ]);
  });

  it('respects preferredSheet and preferredHeaderRow overrides and supports wide columns', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Resumo');
    const target = wb.addWorksheet('Lancamentos');
    target.getCell('AA2').value = 'Nota Fiscal';
    target.getCell('AB2').value = 'CPF do Titular';
    target.getCell('AC2').value = 'Nome Completo';
    target.getCell('AD2').value = 'D/N Dep';

    const raw = await wb.xlsx.writeBuffer();
    const buffer = toArrayBuffer(new Uint8Array(raw));

    const detected = detectTemplateHeaders(buffer, 'xlsx', 'Lancamentos', 2);
    expect(detected.sheetName).toBe('Lancamentos');
    expect(detected.headerRow).toBe(2);
    expect(detected.dataStartRow).toBe(3);
    expect(detected.columns.map((c) => c.letter)).toEqual(['AA', 'AB', 'AC', 'AD']);
    expect(detected.suggestedMappings.map((m) => [m.columnLetter, m.field])).toEqual([
      ['AA', 'nota'],
      ['AB', 'cpf_titular'],
      ['AC', 'nome_titular'],
      ['AD', 'nasc_dependente'],
    ]);
  });

  it('detects headers in semicolon-delimited UTF-8 CSV without BOM and falls back to first non-empty row', () => {
    const csv = 'Observação geral\nNúmero Nota;CPF Titular;Nome Titular;Valor\n1;52998224725;MARIA;100,00\n';
    const bytes = new TextEncoder().encode(csv);
    const detected = detectTemplateHeaders(toArrayBuffer(bytes), 'csv');

    expect(detected.headerRow).toBe(2);
    expect(detected.dataStartRow).toBe(3);
    expect(detected.columns).toEqual([
      { letter: 'A', label: 'Número Nota' },
      { letter: 'B', label: 'CPF Titular' },
      { letter: 'C', label: 'Nome Titular' },
      { letter: 'D', label: 'Valor' },
    ]);
    expect(detected.suggestedMappings.map((m) => [m.columnLetter, m.field])).toEqual([
      ['A', 'nota'],
      ['B', 'cpf_titular'],
      ['C', 'nome_titular'],
      ['D', 'valor_titular'],
    ]);

    const unknownCsv = '\nCOL_X;COL_Y\n1;2\n';
    const fallback = detectTemplateHeaders(
      toArrayBuffer(new TextEncoder().encode(unknownCsv)),
      'csv',
    );
    expect(fallback.headerRow).toBe(2);
    expect(fallback.dataStartRow).toBe(3);
    expect(fallback.suggestedMappings).toEqual([]);
  });

  it('keeps exact 1-based headerRow when rows 1..3 are completely empty and does not map VALOR DA NOTA to nota', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Planilha');
    // Rows 1..3 have zero cells at all, so SheetJS !ref starts at row 4
    ws.getCell('A4').value = 'VALOR DA NOTA';
    ws.getCell('B4').value = 'CPF';
    ws.getCell('C4').value = 'NOME';
    ws.getCell('D4').value = 'NFS';

    const raw = await wb.xlsx.writeBuffer();
    const detected = detectTemplateHeaders(toArrayBuffer(new Uint8Array(raw)), 'xlsx');

    expect(detected.headerRow).toBe(4);
    expect(detected.dataStartRow).toBe(5);
    expect(detected.suggestedMappings.map((m) => [m.columnLetter, m.field])).toEqual([
      ['A', 'valor_titular'],
      ['B', 'cpf_titular'],
      ['C', 'nome_titular'],
      ['D', 'nota'],
    ]);
  });
});

describe('exportDmedXlsx', () => {
  it('fills existing template via getRow without shifting past pre-styled rows and preserves styles/hidden sheets', async () => {
    const templateBuffer = await buildNapeLikeTemplateBuffer();
    const config: TemplateConfig = {
      ...DEFAULT_TEMPLATE_CONFIG,
      sheetName: 'Dmed 2026',
    };

    const output = await exportDmedXlsx(SAMPLE_ROWS, config, templateBuffer);
    expect(output).toBeInstanceOf(Uint8Array);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toArrayBuffer(output));

    const ws = wb.getWorksheet('Dmed 2026');
    expect(ws).toBeDefined();
    expect(ws!.getCell('A1').value).toBe('RELATORIO DMED 2026 - NOTA, CPF, NOME E VALOR');
    expect(ws!.getCell('A1').isMerged).toBe(true);
    expect(ws!.model.merges).toContain('A1:H1');
    expect(ws!.rowCount).toBe(54);
    expect(ws!.getCell('A4').value).toBe('NFS');
    expect(ws!.getCell('D4').value).toBe('VALOR');
    expect(ws!.getColumn('B').width).toBe(18);
    expect(ws!.getColumn('C').width).toBe(32);

    const hidden = wb.getWorksheet('TabelaAuxiliar');
    expect(hidden).toBeDefined();
    expect(hidden!.state).toBe('hidden');

    // Row 5 (first data row, NOT row 55)
    expect(ws!.getCell('A5').value).toBe('8');
    expect(ws!.getCell('B5').value).toBe('529.982.247-25');
    expect(ws!.getCell('C5').value).toBe('MARIA SILVA TESTE');
    expect(ws!.getCell('D5').value).toBe(1270);
    expect(ws!.getCell('D5').numFmt).toBe('#,##0.00');
    expect(ws!.getCell('E5').value).toBeNull();
    expect(ws!.getCell('F5').value).toBeNull();
    expect(ws!.getCell('G5').value).toBeNull();
    expect(ws!.getCell('H5').value).toBeNull();

    // Row 6 (dependent row with absent CPF)
    expect(ws!.getCell('A6').value).toBe('48');
    expect(ws!.getCell('B6').value).toBe('529.982.247-25');
    expect(ws!.getCell('C6').value).toBe('MARIA SILVA TESTE');
    expect(ws!.getCell('D6').value).toBeNull();
    expect(ws!.getCell('E6').value).toBe('08/02/2025');
    expect(ws!.getCell('F6').value).toBeNull();
    expect(ws!.getCell('G6').value).toBe('ANA SILVA TESTE');
    expect(ws!.getCell('H6').value).toBe(500);
    // Preserves pre-existing template numFmt when already set
    expect(ws!.getCell('H6').numFmt).toBe('R$ #,##0.00');
    // Preserves pre-existing border style on filled cells
    expect(ws!.getCell('A5').border?.top?.style).toBe('thin');

    // Did NOT append after row 54
    expect(ws!.getCell('A55').value).toBeNull();
    expect(ws!.getCell('D55').value).toBeNull();
  });

  it('builds default workbook when templateBuffer is omitted', async () => {
    const output = await exportDmedXlsx(SAMPLE_ROWS, DEFAULT_TEMPLATE_CONFIG);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toArrayBuffer(output));

    const ws = wb.getWorksheet('Dmed');
    expect(ws).toBeDefined();
    expect(ws!.getCell('A4').value).toBe('NFS');
    expect(ws!.getCell('A4').font?.bold).toBe(true);
    expect(ws!.getCell('H4').value).toBe('VALOR');
    expect(ws!.getCell('A5').value).toBe('8');
    expect(ws!.getCell('D5').value).toBe(1270);
    expect(ws!.getCell('H6').value).toBe(500);
    expect(ws!.getCell('F6').value).toBeNull();
  });
});

describe('exportDmedCsv', () => {
  it('writes UTF-8 BOM, semicolon delimiter, CRLF, comma decimal, blank absent fields, and escapes special chars', () => {
    const rows: DmedRow[] = [
      ...SAMPLE_ROWS,
      {
        id: 'row-3',
        nota: '90',
        numeroCompleto: '202600000000090',
        cpfTitular: '529.982.247-25',
        nomeTitular: 'CARLOS; "JR" TESTE',
        valorTitularCents: 0,
        flags: [],
        discriminacao: 'EXAME',
        arquivo: 'nfse-90.xml',
      },
    ];

    const csv = exportDmedCsv(rows, DEFAULT_TEMPLATE_CONFIG);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).not.toContain('N/A');
    expect(csv).not.toContain('000.000.000-00');

    const lines = csv.slice(1).split('\r\n');
    expect(lines).toEqual([
      'NFS;CPF TITULAR;NOME TITULAR;VALOR;DT NASC.DEP.;CPF/DEP.;NOME DEPENDENTE;VALOR',
      '8;529.982.247-25;MARIA SILVA TESTE;1270,00;;;;',
      '48;529.982.247-25;MARIA SILVA TESTE;;08/02/2025;;ANA SILVA TESTE;500,00',
      '90;529.982.247-25;"CARLOS; ""JR"" TESTE";0,00;;;;',
    ]);
  });

  it('sorts columns numerically by column index (B before AA)', () => {
    const config: TemplateConfig = {
      name: 'Wide',
      fileType: 'csv',
      headerRow: 1,
      dataStartRow: 2,
      mappings: [
        { field: 'valor_titular', columnLetter: 'AA' },
        { field: 'nota', columnLetter: 'B' },
      ],
    };
    const csv = exportDmedCsv([SAMPLE_ROWS[0]], config);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Número da Nota;Valor do Serviço (Titular)');
    expect(lines[1]).toBe('8;1270,00');
  });
});

describe('exportAuditXlsx', () => {
  it('generates Ignoradas, Revisão, and Erros sheets with expected rows', () => {
    const flaggedRow: DmedRow = {
      ...SAMPLE_ROWS[1],
      flags: ['so_nome', 'cpf_invalido'],
      invalidCpfs: ['111.111.111-11'],
    };
    const soloAutoRow: DmedRow = {
      ...SAMPLE_ROWS[0],
      id: 'solo-auto',
      flags: ['valor_total_atribuido'],
    };
    const batchResult: BatchResult = {
      rows: [SAMPLE_ROWS[0], soloAutoRow, flaggedRow],
      skipped: [
        {
          arquivo: 'cancelada.xml',
          nota: '42',
          numeroCompleto: '202600000000042',
          motivo: 'cancelada',
          mensagem: 'Nota cancelada no XML',
        },
      ],
      errors: [{ arquivo: 'quebrado.xml', erro: 'XML malformado' }],
      stats: {
        arquivosLidos: 4,
        notasValidas: 2,
        notasIgnoradas: 1,
        linhasComRevisao: 1,
        valorTotalCents: 177000,
      },
    };

    const bytes = exportAuditXlsx(batchResult);
    expect(bytes).toBeInstanceOf(Uint8Array);

    const wb = XLSX.read(bytes, { type: 'array' });
    expect(wb.SheetNames).toEqual(['Ignoradas', 'Revisão', 'Erros']);

    const ignoradas = XLSX.utils.sheet_to_json(wb.Sheets['Ignoradas'], { header: 1 });
    expect(ignoradas).toEqual([
      ['Arquivo', 'Nota', 'Número Completo', 'Motivo', 'Mensagem'],
      ['cancelada.xml', '42', '202600000000042', 'cancelada', 'Nota cancelada no XML'],
    ]);

    const revisao = XLSX.utils.sheet_to_json(wb.Sheets['Revisão'], { header: 1 });
    expect(revisao).toEqual([
      ['Arquivo', 'Nota', 'Flags', 'CPF Inválido', 'Discriminação Original'],
      [
        'nfse-48.xml',
        '48',
        'so_nome, cpf_invalido',
        '111.111.111-11',
        'CONSULTA; PACIENTE: ANA SILVA TESTE (D.N. 08/02/2025)',
      ],
    ]);

    const erros = XLSX.utils.sheet_to_json(wb.Sheets['Erros'], { header: 1 });
    expect(erros).toEqual([
      ['Arquivo', 'Erro'],
      ['quebrado.xml', 'XML malformado'],
    ]);
  });
});

describe('download helpers', () => {
  it('builds slugified export filenames with local YYYY-MM-DD date', () => {
    expect(buildExportFilename('NAPE Pediatria Ltda', 'xlsx', new Date(2026, 11, 2))).toBe(
      'Dmed_nape-pediatria-ltda_2026-12-02.xlsx',
    );
    expect(buildExportFilename('Clínica São José & Filhos', 'csv', new Date(2026, 0, 9))).toBe(
      'Dmed_clinica-sao-jose-filhos_2026-01-09.csv',
    );
    expect(buildExportFilename(undefined, 'xlsx', new Date(2026, 5, 15))).toBe(
      'Dmed_empresa_2026-06-15.xlsx',
    );
    expect(buildExportFilename('---', 'csv', new Date(2026, 5, 15))).toBe(
      'Dmed_empresa_2026-06-15.csv',
    );
  });

  it('triggers browser Blob download and revokes object URL', () => {
    const createObjectURL = vi.fn(() => 'blob:mock-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      triggerBrowserDownload(new Uint8Array([1, 2, 3]), 'Dmed_teste.xlsx', 'application/octet-stream');

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const createdBlob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
      expect(createdBlob).toBeInstanceOf(Blob);
      expect(createdBlob.type).toBe('application/octet-stream');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    } finally {
      clickSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
