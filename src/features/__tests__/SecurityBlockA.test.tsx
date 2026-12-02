import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Security audit, block A: password policy on sign-up, text limits, CSV content type.
const mockState = vi.hoisted(() => {
  const getSession = vi.fn();
  const onAuthStateChange = vi.fn();
  const signInWithPassword = vi.fn();
  const signUp = vi.fn();
  const signOut = vi.fn();
  const from = vi.fn();
  const storageFrom = vi.fn();
  return {
    getSession,
    onAuthStateChange,
    signInWithPassword,
    signUp,
    signOut,
    from,
    storageFrom,
    client: {
      auth: { getSession, onAuthStateChange, signInWithPassword, signUp, signOut },
      from,
      storage: { from: storageFrom },
    },
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: mockState.client,
  isSupabaseConfigured: () => true,
  createSupabaseClient: () => mockState.client,
}));

import { AuthGate } from '@/features/auth/AuthGate';
import { upsertCompany } from '@/features/companies/companiesApi';
import { uploadAndSaveTemplate } from '@/features/templates/templatesApi';

describe('security block A', () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    mockState.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mockState.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it('sign-up requires 8+ characters without calling Supabase; sign-in still accepts older 6-char passwords', async () => {
    const user = userEvent.setup();
    mockState.signUp.mockResolvedValue({ data: { session: null }, error: null });
    mockState.signInWithPassword.mockResolvedValue({ error: null });
    render(<AuthGate>conteúdo</AuthGate>);

    await user.click(await screen.findByRole('tab', { name: /criar conta/i }));
    const password = screen.getByLabelText(/senha/i);
    expect(password).toHaveAttribute('minLength', '8');
    expect(password).toHaveAttribute('maxLength', '72');

    await user.type(screen.getByLabelText(/e-mail/i), 'novo@clinica.com.br');
    await user.type(password, 'abc1234');
    password.removeAttribute('minLength'); // bypass browser check to exercise the JS guard
    await user.click(screen.getByRole('button', { name: /cadastrar/i }));
    expect(await screen.findByText(/pelo menos 8 caracteres/i)).toBeInTheDocument();
    expect(mockState.signUp).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: /entrar/i }));
    expect(screen.getByLabelText(/senha/i)).not.toHaveAttribute('minLength');
    await user.clear(screen.getByLabelText(/senha/i));
    await user.type(screen.getByLabelText(/senha/i), 'abc123');
    await user.click(screen.getByRole('button', { name: /^entrar$/i }));
    await waitFor(() =>
      expect(mockState.signInWithPassword).toHaveBeenCalledWith({
        email: 'novo@clinica.com.br',
        password: 'abc123',
      }),
    );
  });

  it('upsertCompany rejects oversized text before reaching the database', async () => {
    await expect(
      upsertCompany({
        cnpj: '11222333000181',
        razaoSocial: 'x'.repeat(151),
        padraoXml: 'auto',
      }),
    ).rejects.toThrow(/tamanho máximo/i);
    expect(mockState.from).not.toHaveBeenCalled();
  });

  it('CSV templates are uploaded as plain text/csv (matches bucket allow-list) and long names are rejected', async () => {
    const upload = vi.fn().mockResolvedValue({ error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    mockState.storageFrom.mockReturnValue({ upload, remove });
    mockState.from.mockReturnValue({
      insert: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'x' } }) }) }),
    });
    const base = {
      userId: 'user-1',
      file: new File(['a;b'], 'm.csv', { type: 'text/csv' }),
      fileType: 'csv' as const,
      headerRow: 1,
      dataStartRow: 2,
      mappings: [],
    };

    await expect(uploadAndSaveTemplate({ ...base, name: 'n'.repeat(101) })).rejects.toThrow(/no máximo 100/);
    expect(upload).not.toHaveBeenCalled();

    await expect(uploadAndSaveTemplate({ ...base, name: 'Modelo CSV' })).rejects.toThrow();
    expect(upload.mock.calls[0][2]).toMatchObject({ contentType: 'text/csv', upsert: false });
  });
});
