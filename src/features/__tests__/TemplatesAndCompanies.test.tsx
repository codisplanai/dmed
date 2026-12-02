import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetectedTemplate } from '@/export/headers';
import { AuthGate } from '@/features/auth/AuthGate';
import { CompanyForm } from '@/features/companies/CompaniesPage';
import { ColumnMapperForm } from '@/features/templates/TemplatesPage';

describe('Task 8: AuthGate, CompanyForm e ColumnMapperForm', () => {
  afterEach(() => {
    cleanup();
  });

  it('AuthGate renders "Supabase não configurado" and .env / npx supabase start instructions when unconfigured', () => {
    render(
      <AuthGate>
        <div>Conteúdo protegido</div>
      </AuthGate>,
    );

    expect(screen.getByText(/Supabase não configurado/i)).toBeInTheDocument();
    expect(screen.getByText(/\.env/i)).toBeInTheDocument();
    expect(screen.getByText(/npx supabase start/i)).toBeInTheDocument();
    expect(screen.queryByText('Conteúdo protegido')).not.toBeInTheDocument();
  });

  it('CompanyForm rejects invalid CNPJ and submits normalized 14-digit CNPJ on valid input', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(<CompanyForm onSubmit={onSubmit} />);

    const cnpjInput = screen.getByLabelText(/cnpj/i);
    const razaoInput = screen.getByLabelText(/razão social/i);
    const submitBtn = screen.getByRole('button', { name: /salvar/i });

    await user.type(cnpjInput, '11.111.111/1111-11');
    await user.type(razaoInput, 'Clínica Exemplo Ltda');
    await user.click(submitBtn);

    expect(await screen.findByText(/cnpj inválido/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(cnpjInput);
    await user.type(cnpjInput, '11.222.333/0001-81');
    await user.click(submitBtn);

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        cnpj: '11222333000181',
        razaoSocial: 'Clínica Exemplo Ltda',
        padraoXml: 'auto',
      }),
    );
  });

  it('CompanyForm defaults parser rules off and submits enabled dependent split setting', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    render(
      <CompanyForm
        initial={{ id: 'c1', cnpj: '11222333000181', razaoSocial: 'Clínica', padraoXml: 'auto' }}
        onSubmit={onSubmit}
      />,
    );

    const checkbox = screen.getByLabelText(/dividir o valor da nota/i);
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: /salvar/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'c1', settings: { dividirMultiplosDependentes: true } }),
      );
    });
  });

  it('ColumnMapperForm pre-selects dual VALOR columns (D & H), allows remapping, and submits updated ColumnMapping[]', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();

    const detected: DetectedTemplate = {
      sheetNames: ['DMED'],
      sheetName: 'DMED',
      headerRow: 4,
      dataStartRow: 5,
      columns: [
        { letter: 'A', label: 'NFS' },
        { letter: 'B', label: 'CPF TITULAR' },
        { letter: 'C', label: 'NOME TITULAR' },
        { letter: 'D', label: 'VALOR' },
        { letter: 'E', label: 'DT NASC.DEP.' },
        { letter: 'F', label: 'CPF/DEP.' },
        { letter: 'G', label: 'NOME DEPENDENTE' },
        { letter: 'H', label: 'VALOR' },
        { letter: 'I', label: 'OBSERVACAO' },
      ],
      suggestedMappings: [
        { field: 'nota', columnLetter: 'A', headerLabel: 'NFS' },
        { field: 'cpf_titular', columnLetter: 'B', headerLabel: 'CPF TITULAR' },
        { field: 'nome_titular', columnLetter: 'C', headerLabel: 'NOME TITULAR' },
        { field: 'valor_titular', columnLetter: 'D', headerLabel: 'VALOR' },
        { field: 'nasc_dependente', columnLetter: 'E', headerLabel: 'DT NASC.DEP.' },
        { field: 'cpf_dependente', columnLetter: 'F', headerLabel: 'CPF/DEP.' },
        { field: 'nome_dependente', columnLetter: 'G', headerLabel: 'NOME DEPENDENTE' },
        { field: 'valor_dependente', columnLetter: 'H', headerLabel: 'VALOR' },
      ],
    };

    render(<ColumnMapperForm detected={detected} initialName="Modelo Nape" onSubmit={onSubmit} />);

    const valorTitularSelect = screen.getByLabelText(
      'Valor do Serviço (Titular)',
    ) as HTMLSelectElement;
    const valorDepSelect = screen.getByLabelText(
      'Valor do Serviço (Dependente)',
    ) as HTMLSelectElement;

    expect(valorTitularSelect).toHaveValue('D');
    expect(valorTitularSelect.selectedOptions[0]?.textContent).toBe('D — VALOR');
    expect(valorDepSelect).toHaveValue('H');
    expect(valorDepSelect.selectedOptions[0]?.textContent).toBe('H — VALOR');

    // Remap Valor do Serviço (Dependente) to I — OBSERVACAO and unmap Data de Nascimento do Dependente
    await user.selectOptions(valorDepSelect, 'I');
    await user.selectOptions(screen.getByLabelText('Data de Nascimento do Dependente'), '');

    await user.click(screen.getByRole('button', { name: /salvar modelo/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    const submitted = onSubmit.mock.calls[0][0];
    expect(submitted.name).toBe('Modelo Nape');
    expect(submitted.sheetName).toBe('DMED');
    expect(submitted.headerRow).toBe(4);
    expect(submitted.dataStartRow).toBe(5);
    expect(submitted.mappings).toEqual(
      expect.arrayContaining([
        { field: 'valor_titular', columnLetter: 'D', headerLabel: 'VALOR' },
        { field: 'valor_dependente', columnLetter: 'I', headerLabel: 'OBSERVACAO' },
      ]),
    );
    expect(
      submitted.mappings.find((m: { field: string }) => m.field === 'nasc_dependente'),
    ).toBeUndefined();
  });
});
