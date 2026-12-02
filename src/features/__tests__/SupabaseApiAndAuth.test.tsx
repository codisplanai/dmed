import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
      auth: {
        getSession,
        onAuthStateChange,
        signInWithPassword,
        signUp,
        signOut,
      },
      from,
      storage: {
        from: storageFrom,
      },
    },
  };
});

vi.mock('@/lib/supabase', () => ({
  supabase: mockState.client,
  isSupabaseConfigured: () => true,
  createSupabaseClient: () => mockState.client,
}));

import { AuthGate } from '@/features/auth/AuthGate';
import { recordProcessingBatch, upsertCompany } from '@/features/companies/companiesApi';
import { uploadAndSaveTemplate } from '@/features/templates/templatesApi';

describe('AuthGate (configured), companiesApi & templatesApi', () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockState.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it('AuthGate renders sign-in form when unauthenticated and renders children when authenticated', async () => {
    const user = userEvent.setup();
    mockState.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    mockState.signInWithPassword.mockResolvedValueOnce({ error: null });

    render(
      <AuthGate>
        {(authedUser) => <div>Área logada: {authedUser.email}</div>}
      </AuthGate>,
    );

    expect(await screen.findByRole('heading', { name: /entrar na conta/i })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/e-mail/i), 'contador@clinica.com.br');
    await user.type(screen.getByLabelText(/senha/i), 'segredo123');
    await user.click(screen.getByRole('button', { name: /^entrar$/i }));

    await waitFor(() => {
      expect(mockState.signInWithPassword).toHaveBeenCalledWith({
        email: 'contador@clinica.com.br',
        password: 'segredo123',
      });
    });

    cleanup();

    mockState.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'u1', email: 'contador@clinica.com.br' } } },
      error: null,
    });
    mockState.signOut.mockResolvedValueOnce({ error: null });

    render(
      <AuthGate>
        {(authedUser) => <div>Área logada: {authedUser.email}</div>}
      </AuthGate>,
    );

    expect(await screen.findByText('Área logada: contador@clinica.com.br')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /sair/i }));
    expect(mockState.signOut).toHaveBeenCalledTimes(1);
  });

  it('upsertCompany rejects invalid CNPJ and recordProcessingBatch sends only numeric summary metadata', async () => {
    await expect(
      upsertCompany({
        cnpj: '11.111.111/1111-11',
        razaoSocial: 'Inválida Ltda',
        padraoXml: 'auto',
      }),
    ).rejects.toThrow(/cnpj inválido/i);

    expect(mockState.from).not.toHaveBeenCalled();

    const insertMock = vi.fn().mockResolvedValue({ error: null });
    mockState.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'u1' } } },
    });
    mockState.from.mockReturnValueOnce({ insert: insertMock });

    await recordProcessingBatch({
      companyId: 'c1',
      templateId: 't1',
      stats: {
        arquivosLidos: 5,
        notasValidas: 4,
        notasIgnoradas: 1,
        linhasComRevisao: 2,
        valorTotalCents: 123456,
      },
    });

    expect(mockState.from).toHaveBeenCalledWith('processing_batches');
    expect(insertMock).toHaveBeenCalledWith({
      company_id: 'c1',
      template_id: 't1',
      total_files: 5,
      valid_notes: 4,
      skipped_notes: 1,
      flagged_rows: 2,
      total_value: 1234.56,
    });
  });

  it('uploadAndSaveTemplate cleans up uploaded storage object if metadata insert fails', async () => {
    const uploadMock = vi.fn().mockResolvedValue({ error: null });
    const removeMock = vi.fn().mockResolvedValue({ error: null });
    mockState.storageFrom.mockReturnValue({ upload: uploadMock, remove: removeMock });

    const singleMock = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'violates row-level security policy' },
    });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const insertMock = vi.fn(() => ({ select: selectMock }));
    mockState.from.mockReturnValue({ insert: insertMock });

    const file = new File([new Uint8Array([1, 2, 3])], 'modelo.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    await expect(
      uploadAndSaveTemplate({
        userId: 'user-123',
        name: 'Modelo Teste',
        file,
        fileType: 'xlsx',
        sheetName: 'DMED',
        headerRow: 4,
        dataStartRow: 5,
        mappings: [{ field: 'nota', columnLetter: 'A', headerLabel: 'NFS' }],
      }),
    ).rejects.toThrow(/Erro ao salvar metadados do modelo/);

    expect(uploadMock).toHaveBeenCalledTimes(1);
    const uploadedPath = uploadMock.mock.calls[0][0] as string;
    expect(uploadedPath).toMatch(/^user-123\/.+\.xlsx$/);
    expect(removeMock).toHaveBeenCalledWith([uploadedPath]);
  });
});
