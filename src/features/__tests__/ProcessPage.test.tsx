import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import {
  ABRASF_10_PREFIXED_XML,
  TOMADOR_CNPJ_XML,
} from '@/engine/__fixtures__/nfseSamples';
import * as batchMod from '@/engine/batch';
import type { CompanyOption, TemplateOption } from '@/engine/types';
import * as downloadMod from '@/export/download';
import { ProcessPage } from '@/features/upload/ProcessPage';

const NAME_ONLY_DEP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000900</Numero>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>200.00</ValorServicos></Valores>
            <Discriminacao>CONSULTA; PACIENTE: LUCAS TESTE</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>MARIA CLARA TESTE</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

const INVALID_CPF_DEP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000901</Numero>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>300.00</ValorServicos></Valores>
            <Discriminacao>CONSULTA; DEPENDENTE: PEDRO INVALIDO CPF 123.456.789-00 R$ 300,00</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>MARIA CLARA TESTE</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

function buildSyntheticBatchFiles(): File[] {
  return [
    new File([ABRASF_10_PREFIXED_XML], 'titular-puro.xml', { type: 'text/xml' }),
    new File([NAME_ONLY_DEP_XML], 'dep-so-nome.xml', { type: 'text/xml' }),
    new File([TOMADOR_CNPJ_XML], 'tomador-cnpj.xml', { type: 'text/xml' }),
  ];
}

describe('ProcessPage', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uploads XMLs, renders 5 summary cards, audit popover, skipped notes, inline edits, add/delete row, CSV export, and reprocess', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'triggerBrowserDownload')
      .mockImplementation(() => {});

    render(<ProcessPage />);

    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, buildSyntheticBatchFiles());

    // 5 summary cards with exact counts & formatted BRL total (420.00 + 200.00 = 620.00)
    const xmlsCard = await screen.findByTestId('summary-xmls-lidos');
    expect(xmlsCard).toHaveTextContent('XMLs lidos');
    expect(xmlsCard).toHaveTextContent('3');

    const validasCard = screen.getByTestId('summary-notas-validas');
    expect(validasCard).toHaveTextContent('Notas válidas (CPF)');
    expect(validasCard).toHaveTextContent('2');

    const ignoradasCard = screen.getByTestId('summary-notas-ignoradas');
    expect(ignoradasCard).toHaveTextContent('Notas ignoradas');
    expect(ignoradasCard).toHaveTextContent('1');

    const revisaoCard = screen.getByTestId('summary-revisao');
    expect(revisaoCard).toHaveTextContent('Revisão sugerida');
    expect(revisaoCard).toHaveTextContent('1');

    const totalCard = screen.getByTestId('summary-valor-total');
    expect(totalCard).toHaveTextContent('Valor total');
    expect(totalCard).toHaveTextContent('R$ 620,00');

    // Notas ignoradas panel displays skipped Tomador CNPJ note
    expect(screen.getByText(/Nota 201 ignorada: Tomador CNPJ/i)).toBeInTheDocument();

    // Grid renders 2 rows, 1 flagged and 1 unflagged
    const table = screen.getByRole('table');
    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(bodyRows).toHaveLength(2);

    const flaggedRow = bodyRows.find((r) => r.getAttribute('data-flagged') === 'true');
    const cleanRow = bodyRows.find((r) => r.getAttribute('data-flagged') !== 'true');
    expect(flaggedRow).toBeDefined();
    expect(cleanRow).toBeDefined();

    // Hovering flag badge opens Radix Popover with original <Discriminacao> and human-readable reason
    const flagButton = within(flaggedRow!).getByRole('button', { name: /auditoria|revisar/i });
    await user.hover(flagButton);

    const popoverContent = await screen.findByText(/CONSULTA; PACIENTE: LUCAS TESTE/);
    expect(popoverContent).toBeInTheDocument();
    expect(screen.getByText(/Só nome/i)).toBeInTheDocument();
    expect(screen.getByText(/Valor total atribuído/i)).toBeInTheDocument();

    // Close popover before continuing
    await user.unhover(flagButton);
    await user.keyboard('{Escape}');

    // Inline edit on Nome do Dependente, CPF do Dependente, and Valor do Serviço (Dependente)
    const depNomeInput = within(flaggedRow!).getByLabelText('Nome do Dependente');
    await user.clear(depNomeInput);
    await user.type(depNomeInput, 'LUCAS EDITADO');
    expect(depNomeInput).toHaveValue('LUCAS EDITADO');

    const depCpfInput = within(flaggedRow!).getByLabelText('CPF do Dependente');
    await user.type(depCpfInput, '111.444.777-35');
    expect(depCpfInput).toHaveValue('111.444.777-35');

    const depValorInput = within(flaggedRow!).getByLabelText('Valor do Serviço (Dependente)');
    await user.clear(depValorInput);
    await user.type(depValorInput, '500,00');
    await user.tab();
    expect(depValorInput).toHaveValue('500,00');

    // Clear titular value on clean row -> exports blank (never 0 or N/A)
    const titularValorInput = within(cleanRow!).getByLabelText('Valor do Serviço (Titular)');
    await user.clear(titularValorInput);
    expect(titularValorInput).toHaveValue('');

    // Add blank row and then delete it
    await user.click(screen.getByRole('button', { name: /adicionar linha/i }));
    await waitFor(() => {
      expect(within(table).getAllByRole('row').slice(1)).toHaveLength(3);
    });

    const addedRow = within(table).getAllByRole('row').slice(1)[2];
    expect(within(addedRow).getByRole('button', { name: /editar nota/i })).toHaveTextContent('—');
    const deleteButtons = within(addedRow).getByRole('button', { name: /excluir linha/i });
    await user.click(deleteButtons);
    await waitFor(() => {
      expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2);
    });

    // Export CSV exports the edited grid values (not stale parsed values)
    await user.click(screen.getByRole('button', { name: /exportar csv/i }));
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    const [csvPayload, csvFilename, csvMime] = downloadSpy.mock.calls[0];
    expect(typeof csvPayload).toBe('string');
    expect(csvFilename).toMatch(/^Dmed_empresa_\d{4}-\d{2}-\d{2}\.csv$/);
    expect(csvMime).toContain('text/csv');
    expect(csvPayload as string).toContain('LUCAS EDITADO');
    expect(csvPayload as string).toContain('111.444.777-35');
    expect(csvPayload as string).toContain('500,00');
    expect(csvPayload as string).not.toContain('LUCAS TESTE');
    // Cleared titular value on row 1045 must remain blank, never 0,00 or N/A
    expect(csvPayload as string).toContain('1045;111.444.777-35;JOAO PEDRO TESTE;;;;;');

    // Reprocessar with confirm = false keeps inline edits
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: /reprocessar/i }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(within(table).getAllByLabelText('Nome do Dependente')[1]).toHaveValue('LUCAS EDITADO');

    // Reprocessar with confirm = true restores original parsed rows from retained files
    confirmSpy.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: /reprocessar/i }));
    await waitFor(() => {
      expect(within(table).getAllByLabelText('Nome do Dependente')[1]).toHaveValue('LUCAS TESTE');
    });
    expect(within(table).getAllByLabelText('CPF do Dependente')[1]).toHaveValue('');
    expect(within(table).getAllByLabelText('Valor do Serviço (Titular)')[0]).toHaveValue('420,00');
  });

  it('exports XLSX and Audit report, calls onBatchProcessed, and fetches Supabase template buffer when configured', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'triggerBrowserDownload')
      .mockImplementation(() => {});

    const companies: CompanyOption[] = [
      { id: 'c1', cnpj: '11222333000181', razaoSocial: 'Clínica Alpha', nomeFantasia: 'Clínica Alpha' },
    ];
    const templates: TemplateOption[] = [
      {
        id: 't1',
        name: 'Modelo Alpha',
        fileType: 'xlsx',
        companyId: 'c1',
        storagePath: 'templates/alpha.xlsx',
        headerRow: 1,
        dataStartRow: 2,
        mappings: [
          { field: 'nota', columnLetter: 'A', headerLabel: 'NFS' },
          { field: 'cpf_titular', columnLetter: 'B', headerLabel: 'CPF TITULAR' },
          { field: 'nome_titular', columnLetter: 'C', headerLabel: 'NOME TITULAR' },
          { field: 'valor_titular', columnLetter: 'D', headerLabel: 'VALOR' },
        ],
      },
    ];

    const loadTemplateBuffer = vi.fn(async () => {
      // Build a minimal valid XLSX buffer via exportDmedXlsx
      const { exportDmedXlsx } = await import('@/export/template');
      const bytes = await exportDmedXlsx([], templates[0]);
      return bytes.slice().buffer;
    });
    const onBatchProcessed = vi.fn();

    render(
      <ProcessPage
        companies={companies}
        templates={templates}
        loadTemplateBuffer={loadTemplateBuffer}
        onBatchProcessed={onBatchProcessed}
      />,
    );

    await user.selectOptions(screen.getByLabelText(/empresa/i), 'c1');
    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, [
      new File([ABRASF_10_PREFIXED_XML], 'nota.xml', { type: 'text/xml' }),
    ]);

    await waitFor(() => {
      expect(onBatchProcessed).toHaveBeenCalledWith({
        companyId: 'c1',
        templateId: 't1',
        stats: {
          arquivosLidos: 1,
          notasValidas: 1,
          notasIgnoradas: 0,
          linhasComRevisao: 0,
          valorTotalCents: 42000,
        },
      });
    });

    await user.click(screen.getByRole('button', { name: /exportar xlsx/i }));
    await waitFor(() => {
      expect(loadTemplateBuffer).toHaveBeenCalledWith('templates/alpha.xlsx');
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    expect(downloadSpy.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
    expect(downloadSpy.mock.calls[0][1]).toMatch(/^Dmed_clinica-alpha_\d{4}-\d{2}-\d{2}\.xlsx$/);

    await user.click(screen.getByRole('button', { name: /relatório auditoria/i }));
    expect(downloadSpy).toHaveBeenCalledTimes(2);
    expect(downloadSpy.mock.calls[1][0]).toBeInstanceOf(Uint8Array);
  });

  it('displays invalidCpfs in popover, clears optional fields to blank, and supports local session XLSX template', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'triggerBrowserDownload')
      .mockImplementation(() => {});

    // Create a local XLSX template file with ExcelJS
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('ModeloCustom');
    ws.getRow(2).values = ['NFS', 'CPF TITULAR', 'NOME TITULAR', 'VALOR', 'NOME DEPENDENTE'];
    const xlsxBytes = new Uint8Array(await wb.xlsx.writeBuffer());
    const templateFile = new File([xlsxBytes], 'meu-modelo.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    render(<ProcessPage />);

    const templateInput = screen.getByLabelText(/modelo local para esta sessão/i);
    await user.upload(templateInput, templateFile);
    expect(await screen.findByText(/Aba: ModeloCustom \| Linha cabeçalho: 2/i)).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, [
      new File([INVALID_CPF_DEP_XML], 'invalid-cpf.xml', { type: 'text/xml' }),
    ]);

    const table = await screen.findByRole('table');
    const flaggedRow = within(table).getAllByRole('row')[1];
    expect(flaggedRow).toHaveAttribute('data-flagged', 'true');

    const auditBtn = within(flaggedRow).getByRole('button', { name: /revisar auditoria/i });
    await user.hover(auditBtn);
    expect(await screen.findByText('CPFs inválidos:')).toBeInTheDocument();
    expect(screen.getByText('123.456.789-00')).toBeInTheDocument();
    expect(screen.getByText(/CPF inválido/i)).toBeInTheDocument();
    await user.unhover(auditBtn);
    await user.keyboard('{Escape}');

    // Clear optional dependent name -> CSV export keeps column empty
    const depNomeInput = within(flaggedRow).getByLabelText('Nome do Dependente');
    await user.clear(depNomeInput);
    expect(depNomeInput).toHaveValue('');

    await user.click(screen.getByRole('button', { name: /exportar csv/i }));
    const csvOut = downloadSpy.mock.calls[0][0] as string;
    expect(csvOut).toContain('NFS;CPF TITULAR;NOME TITULAR;VALOR;NOME DEPENDENTE');
    expect(csvOut).toContain('901;529.982.247-25;MARIA CLARA TESTE;;');
    expect(csvOut).not.toContain('N/A');

    await user.click(screen.getByRole('button', { name: /exportar xlsx/i }));
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(2);
    });
    expect(downloadSpy.mock.calls[1][0]).toBeInstanceOf(Uint8Array);
  });

  it('renders App routes including /empresas and /modelos offline notice when Supabase is not configured', async () => {
    window.history.pushState({}, '', '/empresas');
    render(<App />);
    expect(await screen.findByText(/Supabase não configurado/i)).toBeInTheDocument();

    window.history.pushState({}, '', '/');
  });

  it('does not fetch storagePath buffer for remote CSV template on XLSX export', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'triggerBrowserDownload')
      .mockImplementation(() => {});
    const loadTemplateBuffer = vi.fn(async () => new ArrayBuffer(8));

    const templates: TemplateOption[] = [
      {
        id: 't-csv',
        name: 'Modelo CSV Remoto',
        fileType: 'csv',
        isGlobal: true,
        storagePath: 'templates/modelo.csv',
        headerRow: 1,
        dataStartRow: 2,
        mappings: [
          { field: 'nota', columnLetter: 'A', headerLabel: 'NOTA' },
          { field: 'cpf_titular', columnLetter: 'B', headerLabel: 'CPF' },
          { field: 'valor_titular', columnLetter: 'C', headerLabel: 'VALOR' },
        ],
      },
    ];

    render(<ProcessPage templates={templates} loadTemplateBuffer={loadTemplateBuffer} />);

    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, [
      new File([ABRASF_10_PREFIXED_XML], 'nota.xml', { type: 'text/xml' }),
    ]);

    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: /exportar xlsx/i }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    expect(loadTemplateBuffer).not.toHaveBeenCalled();
    expect(downloadSpy.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
  });

  it('passes the selected company parser settings to batch processing (default when none)', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(batchMod, 'processBatchFiles');
    const companies: CompanyOption[] = [
      {
        id: 'c1',
        cnpj: '11222333000181',
        razaoSocial: 'Clínica Alpha',
        settings: { dividirMultiplosDependentes: true },
      },
    ];

    render(<ProcessPage companies={companies} />);
    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    const file = new File([ABRASF_10_PREFIXED_XML], 'a.xml', { type: 'text/xml' });

    await user.upload(fileInput, [file]);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0][1]).toEqual({ dividirMultiplosDependentes: false });

    await user.selectOptions(screen.getByLabelText(/empresa/i), 'c1');
    await user.upload(fileInput, [file]);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(spy.mock.calls[1][1]).toEqual({ dividirMultiplosDependentes: true });
  });

  it('catches unexpected errors when reading uploaded files and shows a user-visible alert', async () => {
    const user = userEvent.setup();
    vi.spyOn(batchMod, 'processBatchFiles').mockRejectedValueOnce(
      new Error('Arquivo ilegível: permissão negada'),
    );

    render(<ProcessPage />);

    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, [
      new File([ABRASF_10_PREFIXED_XML], 'ilegivel.xml', { type: 'text/xml' }),
    ]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Arquivo ilegível: permissão negada');
    expect(fileInput).not.toBeDisabled();
  });

  it('trims whitespace on required grid cells on blur and exports blank CSV cells for whitespace-only input', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadMod, 'triggerBrowserDownload')
      .mockImplementation(() => {});

    render(<ProcessPage />);

    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, [
      new File([ABRASF_10_PREFIXED_XML], 'nota.xml', { type: 'text/xml' }),
    ]);

    const table = await screen.findByRole('table');
    const row = within(table).getAllByRole('row')[1];

    // Edit Nota inside modal and verify whitespace-only trims to blank
    await user.click(within(row).getByRole('button', { name: /editar nota 1045/i }));
    const dialog = await screen.findByRole('dialog');
    const notaInput = within(dialog).getByLabelText('Número da Nota');
    await user.clear(notaInput);
    await user.type(notaInput, '   ');
    await user.tab();
    expect(notaInput).toHaveValue('');
    await user.keyboard('{Escape}');

    const cpfInput = within(row).getByLabelText('CPF do Titular');
    const nomeInput = within(row).getByLabelText('Nome do Titular');

    await user.clear(cpfInput);
    await user.type(cpfInput, '   ');
    await user.tab();
    expect(cpfInput).toHaveValue('');

    await user.clear(nomeInput);
    await user.type(nomeInput, '  JOAO TRIM  ');
    await user.tab();
    expect(nomeInput).toHaveValue('JOAO TRIM');

    await user.click(screen.getByRole('button', { name: /exportar csv/i }));
    const csvOut = downloadSpy.mock.calls[0][0] as string;
    expect(csvOut).toContain(';;JOAO TRIM;420,00;;;;');
  });

  it('shows 0 in Revisão sugerida card when the only flag is valor_total_atribuido', async () => {
    const user = userEvent.setup();
    const soloAutoXml = NAME_ONLY_DEP_XML.replace(
      'CONSULTA; PACIENTE: LUCAS TESTE',
      'CONSULTA; PACIENTE: LUCAS TESTE CPF 111.444.777-35 DN 01/02/2020',
    );

    render(<ProcessPage />);
    const fileInput = screen.getByLabelText(/arraste arquivos \.xml ou \.zip/i);
    await user.upload(fileInput, [new File([soloAutoXml], 'solo.xml', { type: 'text/xml' })]);

    const revisaoCard = await screen.findByTestId('summary-revisao');
    expect(revisaoCard).toHaveTextContent('0');
  });
});
