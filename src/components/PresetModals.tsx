import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Save, Trash2, X } from 'lucide-react';
import { isFactoryPresetName, PresetEntry } from '../types/plugin';

interface SavePresetModalProps {
  open: boolean;
  initialName: string;
  userPresets: PresetEntry[];
  onClose: () => void;
  onConfirmSave: (name: string) => Promise<{ ok: boolean; error?: string }>;
}

/**
 * Clean hardware-styled modal for naming and saving a custom User Preset,
 * including a confirmation step if the entered name overwrites an existing user preset.
 */
export const SavePresetModal: React.FC<SavePresetModalProps> = ({
  open,
  initialName,
  userPresets,
  onClose,
  onConfirmSave,
}) => {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [confirmOverwriteName, setConfirmOverwriteName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setError(null);
    setConfirmOverwriteName(null);
    setSaving(false);

    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => window.clearTimeout(id);
  }, [open, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        if (confirmOverwriteName) {
          setConfirmOverwriteName(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, confirmOverwriteName, onClose]);

  if (!open) return null;

  const executeSave = async (cleanName: string) => {
    setSaving(true);
    setError(null);
    const res = await onConfirmSave(cleanName);
    setSaving(false);
    if (res.ok) {
      onClose();
    } else {
      setConfirmOverwriteName(null);
      setError(res.error || 'Could not save preset.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setError('Please enter a preset name.');
      return;
    }
    if (cleaned.length > 64) {
      setError('Preset name must be 64 characters or fewer.');
      return;
    }
    if (isFactoryPresetName(cleaned)) {
      setError('Factory presets are protected. Please choose a different custom name.');
      return;
    }

    const existingMatch = userPresets.find(
      (p) => p.name.toLowerCase() === cleaned.toLowerCase()
    );
    if (existingMatch && !confirmOverwriteName) {
      setError(null);
      setConfirmOverwriteName(cleaned);
      return;
    }

    await executeSave(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-preset-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-[380px] rounded-2xl border border-zinc-700/80 bg-[#121318] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.92)]">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            {confirmOverwriteName ? (
              <AlertTriangle className="h-4 w-4 text-red-400" />
            ) : (
              <Save className="h-4 w-4 text-red-400" />
            )}
            <h3
              id="save-preset-title"
              className="font-display text-[17px] font-bold tracking-[0.12em] uppercase text-zinc-100"
            >
              {confirmOverwriteName ? 'Overwrite Existing Preset' : 'Save User Preset'}
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 outline-none focus-visible:ring-1 focus-visible:ring-red-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {confirmOverwriteName ? (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[13px] leading-relaxed text-zinc-300">
              A saved preset named{' '}
              <span className="font-mono font-semibold text-zinc-100">
                &ldquo;{confirmOverwriteName}&rdquo;
              </span>{' '}
              already exists. Are you sure you want to overwrite it with your current settings?
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmOverwriteName(null)}
                className="rounded-lg border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap"
              >
                Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => executeSave(confirmOverwriteName)}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-red-400 whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Overwrite'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="user-preset-name-input"
                className="text-xs font-medium text-zinc-300"
              >
                Preset Name
              </label>
              <input
                ref={inputRef}
                id="user-preset-name-input"
                type="text"
                maxLength={64}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Enter a custom preset name..."
                autoComplete="off"
                className="w-full rounded-lg border border-zinc-700/90 bg-[#090a0d] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)] outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500"
              />
              {error && (
                <p role="alert" className="text-[11px] font-medium text-red-400">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-lg border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-red-400 whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save Preset'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface DeletePresetModalProps {
  open: boolean;
  presetName: string;
  onClose: () => void;
  onConfirmDelete: () => Promise<{ ok: boolean; error?: string }>;
}

/**
 * Safety confirmation pop-up before permanently deleting a saved User Preset from disk.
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
            ? This preset will be removed from disk and cannot be recovered.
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
