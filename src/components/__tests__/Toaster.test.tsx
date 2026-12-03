import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@/components/Toaster';
import { toast } from '@/lib/toast';

describe('Toaster', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows a toast and hides it after a few seconds', () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => toast('Planilha XLSX exportada', { description: 'Dmed_empresa.xlsx' }));
    expect(screen.getByRole('status')).toHaveTextContent('Planilha XLSX exportada');
    expect(screen.getByText('Dmed_empresa.xlsx')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4100));
    expect(screen.queryByText('Planilha XLSX exportada')).not.toBeInTheDocument();
  });

  it('does nothing when no Toaster is mounted', () => {
    expect(() => toast('sem ouvinte')).not.toThrow();
  });
});
