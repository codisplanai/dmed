export type ToastTone = 'success' | 'error' | 'info';

export type ToastItem = {
  id: number;
  message: string;
  description?: string;
  tone: ToastTone;
};

type Listener = (toast: ToastItem) => void;

const listeners = new Set<Listener>();
let nextId = 1;

/**
 * Short confirmation shown by the <Toaster /> in the layout. Without a mounted
 * Toaster (unit tests, isolated pages) it does nothing.
 */
export function toast(message: string, options: { description?: string; tone?: ToastTone } = {}): void {
  const item: ToastItem = { id: nextId++, message, description: options.description, tone: options.tone ?? 'success' };
  listeners.forEach((listener) => listener(item));
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
