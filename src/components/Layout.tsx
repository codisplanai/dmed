import type { ReactNode } from 'react';
import { LogOut, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Logo, APP_NAME } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { prefetchRoute } from '@/lib/lazyModules';
import { useTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: 'Processar XMLs' },
  { to: '/empresas', label: 'Empresas' },
  { to: '/modelos', label: 'Modelos' },
  { to: '/gerar-dmed', label: 'Gerar Dmed (.txt)' },
] as const;

export type LayoutProps = {
  children: ReactNode;
  userEmail?: string | null;
  onSignOut?: () => void;
  hideNav?: boolean;
};

const THEME_OPTIONS: Record<ThemePreference, { label: string; Icon: typeof Sun }> = {
  system: { label: 'Sistema', Icon: Monitor },
  light: { label: 'Claro', Icon: Sun },
  dark: { label: 'Escuro', Icon: Moon },
};

function ThemeToggle() {
  const { preference, cycleTheme } = useTheme();
  const { label, Icon } = THEME_OPTIONS[preference];
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={cycleTheme}
      aria-label={`Tema: ${label}. Clique para alternar`}
      title={`Tema: ${label}`}
      className="text-slate-500 hover:text-slate-900"
    >
      <Icon className="h-4 w-4" strokeWidth={1.5} />
      <span className="hidden sm:inline">{label}</span>
    </Button>
  );
}

export function Layout({ children, userEmail, onSignOut, hideNav = false }: LayoutProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <NavLink to="/" aria-label={`${APP_NAME} — início`} className="rounded-md">
              <Logo />
            </NavLink>

            {!hideNav && (
              <nav aria-label="Navegação principal" className="flex items-center gap-1">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onPointerEnter={() => prefetchRoute(item.to)}
                    onFocus={() => prefetchRoute(item.to)}
                    className={({ isActive }) =>
                      cn(
                        'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-slate-100 text-slate-900'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ThemeToggle />
            <div
              className="flex items-center gap-1.5 text-xs text-slate-500"
              title="Nenhum XML ou dado de paciente sai do navegador"
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
              <span>Processamento local</span>
            </div>

            {userEmail && (
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="max-w-[200px] truncate text-slate-700">
                  {userEmail}
                </span>
                {onSignOut && (
                  <Button variant="outline" size="sm" onClick={onSignOut}>
                    <LogOut className="h-3.5 w-3.5" />
                    Sair
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
