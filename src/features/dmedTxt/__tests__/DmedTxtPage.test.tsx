import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TEMPLATE_CONFIG } from '@/export/defaultTemplate';
import * as download from '@/export/download';
import { exportDmedXlsx } from '@/export/template';
import { DmedTxtPage } from '../DmedTxtPage';

async function correctedFile(cpf = '111.444.777-35'): Promise<File> {
  const bytes = await exportDmedXlsx(
    [
      {
        id: '1',
        nota: '10',
        numeroCompleto: '10',
        cpfTitular: cpf,
        nomeTitular: 'Maria Souza',
        valorTitularCents: 12000,
        flags: [],
        discriminacao: '',
        arquivo: 'a.xml',
      },
    ],
    DEFAULT_TEMPLATE_CONFIG,
  );
  return new File([new Uint8Array(bytes)], 'dmed-corrigida.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

const company = { id: 'c1', cnpj: '11222333000181', razaoSocial: 'Clínica Exemplo Ltda' };

async function fillDeclaracao(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText('Programa da Receita'), '2026');
  await user.selectOptions(screen.getByLabelText('Ano-calendário'), '2025');
  await user.type(screen.getByLabelText('CPF do responsável perante o CNPJ'), '12345678909');
  await user.type(screen.getByLabelText('CPF do responsável pelo preenchimento'), '12345678909');
  await user.type(screen.getByLabelText('Nome do responsável pelo preenchimento'), 'José');
  await user.type(screen.getByLabelText('DDD'), '11');
  await user.type(screen.getByLabelText('Telefone'), '33334444');
}

describe('DmedTxtPage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('confere a planilha corrigida e baixa o .txt', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(download, 'triggerBrowserDownload').mockImplementation(() => {});
    render(<DmedTxtPage companies={[company]} templates={[]} />);

    await user.selectOptions(screen.getByLabelText('Empresa'), 'c1');
    expect(screen.getByLabelText('CNPJ')).toHaveValue('11.222.333/0001-81');
    expect(screen.getByLabelText('Nome empresarial')).toHaveValue('Clínica Exemplo Ltda');

    await user.upload(screen.getByLabelText('Planilha corrigida (.xlsx)'), await correctedFile());
    await fillDeclaracao(user);
    await user.click(screen.getByRole('button', { name: 'Conferir e gerar' }));

    expect(await screen.findByText('Arquivo pronto para importar no PGD Dmed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Baixar DMED_11222333000181_2025\.txt/ }));

    expect(spy).toHaveBeenCalledTimes(1);
    const [data, name] = spy.mock.calls[0];
    expect(name).toBe('DMED_11222333000181_2025.txt');
    const text = new TextDecoder('latin1').decode(data as Uint8Array);
    expect(text).toBe(
      [
        'Dmed|2026|2025|N|||',
        'RESPO|12345678909|JOSE|11|33334444||||',
        'DECPJ|11222333000181|CLINICA EXEMPLO LTDA|1|||12345678909|N|||',
        'PSS|',
        'RPPSS|11144477735|MARIA SOUZA|12000|',
        'FIMDmed|',
        '',
      ].join('\r\n'),
    );
  });

  it('preenche com os dados da Dmed do cadastro e salva alterações de volta na empresa', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <DmedTxtPage
        companies={[
          {
            ...company,
            dmedDeclarante: {
              cnes: '1234567',
              cpfResponsavelCnpj: '12345678909',
              respoCpf: '12345678909',
              respoNome: 'José',
              respoDdd: '11',
              respoTelefone: '33334444',
            },
          },
        ]}
        templates={[]}
        onSaveDeclarante={onSave}
      />,
    );
    await user.selectOptions(screen.getByLabelText('Empresa'), 'c1');
    expect(screen.getByLabelText(/^CNES/)).toHaveValue('1234567');
    expect(screen.getByLabelText('Nome do responsável pelo preenchimento')).toHaveValue('José');
    expect(screen.queryByRole('button', { name: /Salvar estes dados/ })).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Telefone'));
    await user.type(screen.getByLabelText('Telefone'), '987654321');
    await user.click(screen.getByRole('button', { name: 'Salvar estes dados no cadastro da empresa' }));

    expect(onSave).toHaveBeenCalledWith('c1', {
      cnes: '1234567',
      cpfResponsavelCnpj: '12345678909',
      respoCpf: '12345678909',
      respoDdd: '11',
      respoTelefone: '987654321',
      respoNome: 'José',
    });
    expect(await screen.findByRole('button', { name: 'Salvo no cadastro da empresa' })).toBeDisabled();
  });

  it('mostra os erros da planilha e não oferece o download', async () => {
    const user = userEvent.setup();
    render(<DmedTxtPage companies={[company]} templates={[]} />);
    await user.selectOptions(screen.getByLabelText('Empresa'), 'c1');
    await user.upload(screen.getByLabelText('Planilha corrigida (.xlsx)'), await correctedFile('111.111.111-11'));
    await fillDeclaracao(user);
    await user.click(screen.getByRole('button', { name: 'Conferir e gerar' }));

    await waitFor(() => expect(screen.getByText(/Corrija 1 problema/)).toBeInTheDocument());
    expect(screen.getByText(/Linha 5: CPF do titular inválido/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Baixar/ })).not.toBeInTheDocument();
  });
});

describe('DmedTxtPage: programa da Receita e ano-calendário', () => {
  afterEach(cleanup);

  it('limita o ano-calendário ao que o PGD escolhido aceita e avisa quando o PGD ainda não saiu', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 3));
    try {
      const user = userEvent.setup();
      render(<DmedTxtPage companies={[]} templates={[]} />);
      // Padrão em dezembro/2026: dados de 2026, para o PGD Dmed 2027.
      expect(screen.getByLabelText('Programa da Receita')).toHaveValue('2027');
      expect(screen.getByLabelText('Ano-calendário')).toHaveValue('2026');
      expect(screen.getByText(/O PGD Dmed 2027 ainda não foi publicado/)).toBeInTheDocument();

      await user.selectOptions(screen.getByLabelText('Programa da Receita'), '2026');
      expect(screen.getByLabelText('Ano-calendário')).toHaveValue('2025');
      const anos = Array.from((screen.getByLabelText('Ano-calendário') as HTMLSelectElement).options).map((o) => o.value);
      expect(anos).toEqual(['2025', '2024', '2023', '2022', '2021', '2020']);
      expect(screen.queryByText(/ainda não foi publicado pela Receita/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
