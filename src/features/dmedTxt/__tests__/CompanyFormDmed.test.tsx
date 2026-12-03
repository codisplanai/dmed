import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompanyForm } from '@/features/companies/CompaniesPage';

describe('CompanyForm: dados da Dmed', () => {
  afterEach(cleanup);

  it('envia os dados da Dmed normalizados e recusa CPF inválido', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<CompanyForm initial={{ cnpj: '11222333000181', razaoSocial: 'Clínica', padraoXml: 'auto' }} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText('CPF de quem preenche a Dmed'), '111.111.111-11');
    await user.click(screen.getByRole('button', { name: 'Salvar empresa' }));
    expect(await screen.findByText('CPF de quem preenche a Dmed inválido.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('CPF de quem preenche a Dmed'));
    await user.type(screen.getByLabelText('CPF de quem preenche a Dmed'), '123.456.789-09');
    await user.type(screen.getByLabelText('Nome de quem preenche'), 'José');
    await user.type(screen.getByLabelText('DDD'), '11');
    await user.type(screen.getByLabelText('Telefone'), '3333-4444');
    await user.click(screen.getByRole('button', { name: 'Salvar empresa' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        dmedDeclarante: { respoCpf: '12345678909', respoNome: 'José', respoDdd: '11', respoTelefone: '33334444' },
      }),
    );
  });
});
