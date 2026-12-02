import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Layout } from '@/components/Layout';
import { APP_NAME, Logo } from '@/components/Logo';

describe('Logo', () => {
  it('renders the DmedCheck wordmark as text, with "Check" set apart', () => {
    const { container } = render(<Logo />);
    expect(container.textContent).toBe('DmedCheck');
    expect(screen.getByText('Check')).toHaveClass('font-mono', 'bg-slate-900');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('is the home link in the header', () => {
    render(
      <MemoryRouter>
        <Layout>conteúdo</Layout>
      </MemoryRouter>,
    );
    const home = screen.getByRole('link', { name: `${APP_NAME} — início` });
    expect(home).toHaveAttribute('href', '/');
    expect(home.textContent).toBe('DmedCheck');
  });
});
