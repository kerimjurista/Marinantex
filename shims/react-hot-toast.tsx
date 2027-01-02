'use client';

import * as React from 'react';

type ToastRenderer = (ctx: { visible: boolean }) => React.ReactNode;
type ToastOptions = { id?: string; duration?: number } & Record<string, unknown>;
type ToastKind = 'plain' | 'success' | 'error' | 'loading';
type ToastItem = { id: string; kind: ToastKind; content: React.ReactNode };
type ToastFn = ((message?: string, options?: ToastOptions) => string) & {
  success: (message?: string, options?: ToastOptions) => string;
  error: (message?: string, options?: ToastOptions) => string;
  loading: (message?: string, options?: ToastOptions) => string;
  custom: (renderer: ToastRenderer, options?: ToastOptions) => string;
  dismiss: (id?: string) => void;
};

const NONE: ToastItem[] = [];
let items: ToastItem[] = NONE;
let next = 0;
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function update(value: ToastItem[]) {
  items = value;
  listeners.forEach((listener) => listener());
}

function dismiss(id?: string) {
  for (const [key, timer] of timers) {
    if (id && key !== id) continue;
    clearTimeout(timer);
    timers.delete(key);
  }
  update(id ? items.filter((item) => item.id !== id) : NONE);
}

function show(kind: ToastKind, content: React.ReactNode, options?: ToastOptions) {
  const id = options?.id ?? `toast-${++next}`;
  if (!content || typeof window === 'undefined') return id;
  clearTimeout(timers.get(id));
  timers.delete(id);
  update([...items.filter((item) => item.id !== id), { id, kind, content }].slice(-3));
  // Süren iş, bitince aynı kimlikle değiştirilir ya da kapatılır.
  if (kind !== 'loading') timers.set(id, setTimeout(() => dismiss(id), options?.duration ?? (kind === 'error' ? 6000 : 3500)));
  return id;
}

const toast = ((message, options) => show('plain', message, options)) as ToastFn;
toast.success = (message, options) => show('success', message, options);
toast.error = (message, options) => show('error', message, options);
toast.loading = (message, options) => show('loading', message, options);
toast.custom = (renderer, options) => show('plain', renderer({ visible: true }), options);
toast.dismiss = dismiss;

type ToasterProps = {
  position?: 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
  reverseOrder?: boolean;
  gutter?: number;
  containerClassName?: string;
  toastOptions?: Record<string, unknown>;
};

const MARKS: Record<ToastKind, string> = { plain: '', success: '✓', error: '!', loading: '…' };

export function Toaster({ position = 'top-center' }: ToasterProps) {
  const shown = React.useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => items,
    () => NONE,
  );
  const [side, align] = position.split('-');
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed z-[200] flex flex-col gap-2"
      style={{ left: '1rem', right: '1rem', [side]: '1rem', alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center' }}
    >
      {shown.map((item) => (
        <div
          key={item.id}
          className="pointer-events-auto flex max-w-md items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          {MARKS[item.kind] && (
            <span aria-hidden className={item.kind === 'error' ? 'font-bold text-rose-300' : 'font-bold text-emerald-300'}>
              {MARKS[item.kind]}
            </span>
          )}
          <div>{item.content}</div>
        </div>
      ))}
    </div>
  );
}

export { toast };

export default toast;
