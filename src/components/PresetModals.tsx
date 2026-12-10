import React, { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';

interface DeletePresetModalProps {
  open: boolean;
  presetName: string;
  onClose: () => void;
  onConfirmDelete: () => Promise<{ ok: boolean; error?: string }>;
}

/**
 * Confirmation pop-up (Confirm / Cancel) before permanently deleting a saved user preset.
 */
export const DeletePresetModal: React.FC<DeletePresetModalProps> = ({
  open,
  presetName,
  onClose,
  onConfirmDelete,
}) => {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDeleting(false);
    setError(null);
    const id = window.setTimeout(() => cancelBtnRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, deleting, onClose]);

  if (!open) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    setError(null);
    const res = await onConfirmDelete();
    setDeleting(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error || 'Could not delete preset.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-preset-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
    >
      <div className="w-full max-w-[380px] rounded-2xl border border-zinc-700/80 bg-[#121318] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.92)]">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 text-red-400" />
            <h3
              id="delete-preset-title"
              className="font-display text-[17px] font-bold tracking-[0.12em] uppercase text-zinc-100"
            >
              Delete User Preset
            </h3>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 outline-none focus-visible:ring-1 focus-visible:ring-red-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-4">
          <p className="text-[13px] leading-relaxed text-zinc-300">
            Are you sure you want to permanently delete{' '}
            <span className="font-mono font-semibold text-zinc-100">
              &ldquo;{presetName}&rdquo;
            </span>
            ? This user preset will be removed and cannot be recovered.
          </p>

          {error && (
            <p role="alert" className="text-[11px] font-medium text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              ref={cancelBtnRef}
              type="button"
              disabled={deleting}
              onClick={onClose}
              className="rounded-lg border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirm}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-red-400 whitespace-nowrap"
            >
              {deleting ? 'Deleting...' : 'Confirm'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
