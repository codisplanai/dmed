import * as React from 'react';
import { cn } from '@/lib/utils';

/** Shared look for text inputs and native selects. */
export const inputBaseClass =
  'flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-xs transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 hover:border-slate-300 focus-visible:border-slate-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-slate-900/15 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-red-600';

/**
 * Form fields on touch screens: taller hit area and 16px text (iOS zooms into
 * smaller fields on focus). Dense fields that set their own height, like the
 * grid cells and the note modal, keep their size.
 */
const TOUCH_FIELD_CLASS = 'pointer-coarse:h-11 pointer-coarse:text-base';

/** Native <select> with the same look as Input and a themed chevron. */
export const selectClass = cn(
  inputBaseClass,
  TOUCH_FIELD_CLASS,
  'select-chevron cursor-pointer appearance-none pr-8',
);

const CUSTOM_HEIGHT = /(^|\s)h-/;

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        inputBaseClass,
        !CUSTOM_HEIGHT.test(className ?? '') && TOUCH_FIELD_CLASS,
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
