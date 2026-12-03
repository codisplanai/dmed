import { useEffect, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { subscribeToasts, type ToastItem } from '@/lib/toast';
import { cn } from '@/lib/utils';

const DURATION_MS = 4000;
const MAX_VISIBLE = 3;

const ICONS = {
  success: { Icon: CheckCircle2, className: 'text-emerald-500' },
  error: { Icon: XCircle, className: 'text-red-600' },
  info: { Icon: Info, className: 'text-slate-500' },
} as const;

/** Bottom-right stack (bottom-center on phones) of short confirmations. */
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(
    () =>
      subscribeToasts((item) => {
        setItems((prev) => [...prev, item].slice(-MAX_VISIBLE));
        window.setTimeout(() => {
          setItems((prev) => prev.filter((t) => t.id !== item.id));
        }, DURATION_MS);
      }),
    [],
  );

  const dismiss = (id: number) => setItems((prev) => prev.filter((t) => t.id !== id));

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
    >
      {items.map((item) => {
        const { Icon, className } = ICONS[item.tone];
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className="animate-rise-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm shadow-lg"
          >
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', className)} strokeWidth={2} />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">{item.message}</p>
              {item.description && (
                <p className="mt-0.5 truncate text-xs text-slate-500" title={item.description}>
                  {item.description}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Fechar aviso"
              onClick={() => dismiss(item.id)}
              className="-m-1 cursor-pointer rounded p-1 text-slate-400 transition-colors hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
