import type { ReactNode } from 'react';
import { FileSpreadsheet, LogOut, ShieldCheck } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/', label: 'Processar XMLs' },
  { to: '/empresas', label: 'Empresas' },
  { to: '/modelos', label: 'Modelos' },
] as const;

export type LayoutProps = {
  children: ReactNode;
  userEmail?: string | null;
  onSignOut?: () => void;
  hideNav?: boolean;
};

export function Layout({ children, userEmail, onSignOut, hideNav = false }: LayoutProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <NavLink to="/" className="flex items-center gap-2.5 font-semibold text-slate-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-900 text-white">
                <FileSpreadsheet className="h-4 w-4" />
              </span>
              <span className="text-base">Dmed NFS-e</span>
            </NavLink>

            {!hideNav && (
              <nav aria-label="Navegação principal" className="flex items-center gap-1">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-slate-900 text-white'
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
