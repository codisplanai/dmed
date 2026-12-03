import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Shared look for text inputs and native selects. Phones get 16px text (iOS
 * zooms into smaller fields on focus) and a taller hit area.
 */
export const inputBaseClass =
  'flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-base text-slate-900 shadow-xs transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 hover:border-slate-300 focus-visible:border-slate-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-slate-900/15 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-600 sm:text-sm pointer-coarse:h-11';

/** Native <select> with the same look as Input and a themed chevron. */
export const selectClass = cn(inputBaseClass, 'select-chevron cursor-pointer appearance-none pr-8');

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        inputBaseClass,
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
