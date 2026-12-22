import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  description,
  maxWidth = 'max-w-lg',
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dg-dialog-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`dg-sheet-enter sm:dg-modal-enter w-full ${maxWidth} rounded-t-2xl sm:rounded-xl border border-[#E4E4E7] bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E4E4E7] px-5 py-3.5 dark:border-zinc-800">
          <div>
            <h2 id="dg-dialog-title" className="text-sm font-semibold text-[#18181B] dark:text-zinc-100">
              {title}
            </h2>
            {description && (
              <p className="mt-0.5 text-xs text-[#71717A] dark:text-zinc-400">{description}</p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="dg-btn rounded-md p-1 text-[#71717A] hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-xs">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[#E4E4E7] bg-[#F8F9FB]/60 px-5 py-3 rounded-b-xl dark:border-zinc-800 dark:bg-zinc-950/40">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
