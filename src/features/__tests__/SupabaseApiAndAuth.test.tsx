import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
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

import { App } from '@/App';
import { AuthGate } from '@/features/auth/AuthGate';
import { recordProcessingBatch, upsertCompany } from '@/features/companies/companiesApi';
import { uploadAndSaveTemplate } from '@/features/templates/templatesApi';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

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

  it('App deduplicates initial catalog load and ignores stale refreshCatalog resolution after sign-out', async () => {
    window.history.pushState({}, '', '/');

    let authCallback: ((event: string, session: unknown) => void) | undefined;
    mockState.onAuthStateChange.mockImplementation((cb: (event: string, session: unknown) => void) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    const userASession = { user: { id: 'user-a', email: 'a@clinica.com' } };
    mockState.getSession.mockResolvedValueOnce({ data: { session: userASession }, error: null });

    const companiesDeferred = createDeferred<{ data: unknown[]; error: null }>();
    const templatesDeferred = createDeferred<{ data: unknown[]; error: null }>();

    mockState.from.mockImplementation((table: string) => {
      if (table === 'companies') {
        return { select: () => ({ order: () => companiesDeferred.promise }) };
      }
      if (table === 'spreadsheet_templates') {
        return {
          select: () => ({
            order: () => ({ order: () => templatesDeferred.promise }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    render(<App />);

    // Wait for getSession to resolve and start the initial catalog fetch
    await waitFor(() => {
      expect(mockState.from).toHaveBeenCalledWith('companies');
    });

    // Emitting INITIAL_SESSION for the same user right after mount must not trigger a duplicate fetch
    await act(async () => {
      authCallback?.('INITIAL_SESSION', userASession);
    });
    expect(mockState.from.mock.calls.filter(([t]) => t === 'companies')).toHaveLength(1);
    expect(mockState.from.mock.calls.filter(([t]) => t === 'spreadsheet_templates')).toHaveLength(1);

    // User signs out before the in-flight catalog request finishes
    await act(async () => {
      authCallback?.('SIGNED_OUT', null);
    });

    expect(await screen.findByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/empresa/i)).not.toBeInTheDocument();

    // Now the stale catalog request resolves with User A's company
    await act(async () => {
      companiesDeferred.resolve({
        data: [
          {
            id: 'c-stale-a',
            owner_id: 'user-a',
            cnpj: '11222333000181',
            razao_social: 'Empresa Stale A',
            nome_fantasia: 'Empresa Stale A',
            municipio: null,
            uf: null,
            padrao_xml: 'auto',
          },
        ],
        error: null,
      });
      templatesDeferred.resolve({ data: [], error: null });
    });

    // Still on login screen, and if User A signs back in with empty fresh catalog, stale company is absent
    expect(screen.queryByText('Empresa Stale A')).not.toBeInTheDocument();
  });

  it('App shows login screen first on / when configured and unauthenticated, then unlocks after sign-in', async () => {
    window.history.pushState({}, '', '/');

    let authCallback: ((event: string, session: unknown) => void) | undefined;
    mockState.onAuthStateChange.mockImplementation((cb: (event: string, session: unknown) => void) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    mockState.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    mockState.from.mockImplementation((table: string) => {
      if (table === 'companies') {
        return { select: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) };
      }
      if (table === 'spreadsheet_templates') {
        return {
          select: () => ({
            order: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    render(<App />);

    expect(await screen.findByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/empresa/i)).not.toBeInTheDocument();

    await act(async () => {
      authCallback?.('SIGNED_IN', { user: { id: 'u-admin', email: 'admin@dmed.app' } });
    });

    expect(await screen.findByLabelText(/empresa/i)).toBeInTheDocument();
    expect(screen.getByText('admin@dmed.app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sair/i })).toBeInTheDocument();
  });

  it('App ignores slow previous-account refreshCatalog resolution after switching accounts', async () => {
    window.history.pushState({}, '', '/');

    let authCallback: ((event: string, session: unknown) => void) | undefined;
    mockState.onAuthStateChange.mockImplementation((cb: (event: string, session: unknown) => void) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    mockState.getSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'user-a', email: 'a@clinica.com' } } },
      error: null,
    });

    const companiesA = createDeferred<{ data: unknown[]; error: null }>();
    const templatesA = createDeferred<{ data: unknown[]; error: null }>();
    const companiesB = createDeferred<{ data: unknown[]; error: null }>();
    const templatesB = createDeferred<{ data: unknown[]; error: null }>();

    let companiesCalls = 0;
    let templatesCalls = 0;
    mockState.from.mockImplementation((table: string) => {
      if (table === 'companies') {
        companiesCalls += 1;
        const p = companiesCalls === 1 ? companiesA.promise : companiesB.promise;
        return { select: () => ({ order: () => p }) };
      }
      if (table === 'spreadsheet_templates') {
        templatesCalls += 1;
        const p = templatesCalls === 1 ? templatesA.promise : templatesB.promise;
        return { select: () => ({ order: () => ({ order: () => p }) }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    render(<App />);

    await waitFor(() => {
      expect(companiesCalls).toBe(1);
    });

    // Switch to User B while User A's request is still pending
    await act(async () => {
      authCallback?.('SIGNED_IN', { user: { id: 'user-b', email: 'b@clinica.com' } });
    });

    await waitFor(() => {
      expect(companiesCalls).toBe(2);
    });

    // User B resolves first
    await act(async () => {
      companiesB.resolve({
        data: [
          {
            id: 'c-b',
            owner_id: 'user-b',
            cnpj: '12345678000195',
            razao_social: 'Empresa Atual B',
            nome_fantasia: 'Empresa Atual B',
            municipio: null,
            uf: null,
            padrao_xml: 'auto',
          },
        ],
        error: null,
      });
      templatesB.resolve({ data: [], error: null });
    });

    const companySelect = screen.getByLabelText(/empresa/i);
    await waitFor(() => {
      expect(companySelect).toHaveTextContent('Empresa Atual B');
    });

    // Slow User A resolves afterwards -> must NOT overwrite User B's catalog
    await act(async () => {
      companiesA.resolve({
        data: [
          {
            id: 'c-a',
            owner_id: 'user-a',
            cnpj: '11222333000181',
            razao_social: 'Empresa Antiga A',
            nome_fantasia: 'Empresa Antiga A',
            municipio: null,
            uf: null,
            padrao_xml: 'auto',
          },
        ],
        error: null,
      });
      templatesA.resolve({ data: [], error: null });
    });

    expect(companySelect).toHaveTextContent('Empresa Atual B');
    expect(companySelect).not.toHaveTextContent('Empresa Antiga A');
  });
});
