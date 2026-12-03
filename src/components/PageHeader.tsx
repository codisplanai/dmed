import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type PageHeaderProps = {
  /** Small line above the title, e.g. the step of the Dmed flow. */
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Actions or links aligned to the right on wide screens. */
  aside?: ReactNode;
  className?: string;
};

/** Page title block shared by every screen, so each page opens the same way. */
export function PageHeader({ eyebrow, title, description, aside, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{eyebrow}</p>
        )}
        <h1 className="text-xl leading-tight font-semibold tracking-tight text-slate-900 sm:text-2xl">
          {title}
        </h1>
        {description && (
          <p className="max-w-3xl text-sm leading-relaxed text-slate-500">{description}</p>
        )}
      </div>
      {aside && <div className="flex shrink-0 flex-wrap items-center gap-2">{aside}</div>}
    </div>
  );
}
