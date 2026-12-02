import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DmedRow } from '@/engine/types';
import { DEFAULT_TEMPLATE_CONFIG } from '@/export/defaultTemplate';
import { exportDmedCsv } from '@/export/csv';

// Security audit, block C: CSV formula injection (E2), sign-out fallback (18), PKCE (14).
const mockState = vi.hoisted(() => {
  const getSession = vi.fn();
  const onAuthStateChange = vi.fn();
  const signOut = vi.fn();
  return {
    getSession,
    onAuthStateChange,
    signOut,
    client: { auth: { getSession, onAuthStateChange, signOut } },
  };
});

vi.mock('@/lib/supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/supabase')>();
  return {
    ...actual,
    supabase: mockState.client,
    isSupabaseConfigured: () => true,
  };
});

import { AuthGate } from '@/features/auth/AuthGate';
import { createSupabaseClient } from '@/lib/supabase';

function row(overrides: Partial<DmedRow>): DmedRow {
  return {
    id: 'r1',
    nota: '1',
    numeroCompleto: '1',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'TITULAR',
    valorTitularCents: 10000,
    flags: [],
    discriminacao: '',
    arquivo: 'a.xml',
    ...overrides,
  };
}

describe('security block C', () => {
  afterEach(cleanup);

  it('CSV export neutralizes text that would run as a spreadsheet formula, keeping money as numbers', () => {
    const csv = exportDmedCsv(
      [row({ nomeTitular: '=HYPERLINK("http://x","clique")' }), row({ id: 'r2', nomeTitular: '@SUM(A1)' })],
      DEFAULT_TEMPLATE_CONFIG,
    );
    expect(csv).toContain(`"'=HYPERLINK(""http://x"",""clique"")"`);
    expect(csv).toContain("'@SUM(A1)");
    expect(csv).not.toMatch(/;=HYPERLINK/);
    expect(csv).toContain('100,00');
  });

  it('signs this device out locally when the global sign-out fails', async () => {
    const user = userEvent.setup();
    mockState.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    mockState.getSession.mockResolvedValue({
      data: { session: { user: { id: 'u1', email: 'contador@clinica.com.br' } } },
      error: null,
    });
    mockState.signOut
      .mockResolvedValueOnce({ error: { message: 'Failed to fetch', status: 0 } })
      .mockResolvedValueOnce({ error: null });

    render(<AuthGate>conteúdo</AuthGate>);
    await user.click(await screen.findByRole('button', { name: /sair/i }));

    await waitFor(() => expect(mockState.signOut).toHaveBeenCalledTimes(2));
    expect(mockState.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
    expect(await screen.findByText(/você saiu deste dispositivo/i)).toBeInTheDocument();
  });

  it('creates the Supabase client with the PKCE flow', () => {
    const client = createSupabaseClient('https://example.supabase.co', 'sb_publishable_test');
    expect((client?.auth as unknown as { flowType: string }).flowType).toBe('pkce');
  });
});
