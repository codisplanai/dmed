import { useEffect, useRef, type ReactNode } from 'react';
import { LogOut, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { Logo, APP_NAME } from '@/components/Logo';
import { Toaster } from '@/components/Toaster';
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
      <span className="hidden lg:inline">{label}</span>
    </Button>
  );
}

export function Layout({ children, userEmail, onSignOut, hideNav = false }: LayoutProps) {
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  // On phones the tabs scroll sideways: keep the current page's tab in view
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (active && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [pathname]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        {/*
          One nav for every width: beside the logo on desktop, a full-width row
          of scrollable tabs under it on phones, so nothing overflows the page.
        */}
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 px-4 sm:px-6 lg:px-8">
          <NavLink
            to="/"
            aria-label={`${APP_NAME} — início`}
            className="flex h-14 shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30"
          >
            <Logo />
          </NavLink>

          {!hideNav && (
            <nav
              ref={navRef}
              aria-label="Navegação principal"
              className="order-last -mx-4 flex w-[calc(100%+2rem)] items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-1.5 [scrollbar-width:none] sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 md:order-none md:mx-0 md:w-auto md:overflow-visible md:border-t-0 md:p-0 [&::-webkit-scrollbar]:hidden"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onPointerEnter={() => prefetchRoute(item.to)}
                  onFocus={() => prefetchRoute(item.to)}
                  className={({ isActive }) =>
                    cn(
                      'shrink-0 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 pointer-coarse:py-2',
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

          <div className="ml-auto flex h-14 items-center gap-1 sm:gap-2">
            <div
              className="hidden items-center gap-1.5 px-2 text-xs text-slate-500 sm:flex"
              title="Nenhum XML ou dado de paciente sai do navegador"
            >
              <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
              <span className="hidden xl:inline">Processamento local</span>
            </div>

            <ThemeToggle />

            {userEmail && (
              <div className="flex items-center gap-2 border-l border-slate-200 pl-2 text-xs sm:pl-3">
                <span
                  className="hidden max-w-[200px] truncate text-slate-700 lg:inline"
                  title={userEmail}
                >
                  {userEmail}
                </span>
                {onSignOut && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onSignOut}
                    title={`Sair (${userEmail})`}
                    className="text-slate-600"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Sair</span>
                    <span className="sr-only sm:hidden">Sair</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      <Toaster />
    </div>
  );
}
