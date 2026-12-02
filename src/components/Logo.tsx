import { cn } from '@/lib/utils';

export const APP_NAME = 'DmedCheck';

export type LogoProps = {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const SIZES = {
  sm: { text: 'text-sm', stamp: 'ml-0.5 rounded-[4px] px-1 py-px' },
  md: { text: 'text-[17px]', stamp: 'ml-0.5 rounded-[5px] px-1.5 py-0.5' },
  lg: { text: 'text-2xl', stamp: 'ml-1 rounded-md px-2 py-0.5' },
} as const;

/**
 * Wordmark only: "Dmed" in the interface sans, "Check" set in mono inside an
 * ink block, like a "conferido" stamp. No icon or symbol.
 */
export function Logo({ size = 'md', className }: LogoProps) {
  const s = SIZES[size];
  return (
    <span
      className={cn('inline-flex items-center leading-none whitespace-nowrap', s.text, className)}
    >
      <span className="font-sans font-semibold text-slate-900">Dmed</span>
      <span className={cn('bg-slate-900 font-mono font-medium text-slate-50', s.stamp)}>Check</span>
    </span>
  );
}
