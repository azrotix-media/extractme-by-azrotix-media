import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Download, Info, Loader2, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info' | 'processing' | 'download';

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

interface ToastContextValue {
  notify: (type: ToastType, title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastType, title: string, description?: string) => {
    const id = `${type}:${title}`;
    setToasts((prev) => {
      // Prevent duplicate notifications and cap stack at 3
      const filtered = prev.filter((t) => t.id !== id);
      return [...filtered.slice(-2), { id, type, title, description }];
    });
    if (type !== 'processing') {
      setTimeout(() => dismiss(id), 4200);
    }
  }, [dismiss]);

  const iconFor = (type: ToastType) => {
    switch (type) {
      case 'success':
        return <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />;
      case 'error':
        return <AlertCircle className="h-4 w-4 text-[#DC2626] shrink-0" />;
      case 'warning':
        return <AlertTriangle className="h-4 w-4 text-[#D97706] shrink-0" />;
      case 'download':
        return <Download className="h-4 w-4 text-[#166534] dark:text-emerald-400 shrink-0" />;
      case 'processing':
        return <Loader2 className="h-4 w-4 text-[#166534] animate-spin shrink-0" />;
      default:
        return <Info className="h-4 w-4 text-[#71717A] shrink-0" />;
    }
  };

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="dg-toast-enter pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-zinc-200/80 bg-white/95 p-3.5 shadow-lg backdrop-blur-md dark:border-zinc-700/80 dark:bg-zinc-900/95"
          >
            <div className="mt-0.5">{iconFor(t.type)}</div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-[#18181B] dark:text-zinc-100">{t.title}</div>
              {t.description && (
                <div className="mt-0.5 text-[11px] text-[#71717A] dark:text-zinc-400">{t.description}</div>
              )}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
