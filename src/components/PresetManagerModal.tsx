import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FolderOpen, Play, Save, Trash2, X } from 'lucide-react';
import { isFactoryPresetName, PresetEntry } from '../types/plugin';

interface PresetManagerModalProps {
  open: boolean;
  initialName: string;
  userPresets: PresetEntry[];
  activePresetName: string;
  activePresetIsUser: boolean;
  onClose: () => void;
  onSave: (name: string) => Promise<{ ok: boolean; error?: string }>;
  onRecall: (name: string) => void;
  onRequestDelete: (name: string) => void;
}

const MAX_NAME = 64;

/**
 * User preset manager: save the current settings under a custom name, list all
 * saved user presets, recall any of them and delete any of them (deletion asks
 * for confirmation in a separate Confirm / Cancel pop-up).
 */
export const PresetManagerModal: React.FC<PresetManagerModalProps> = ({
  open,
  initialName,
  userPresets,
  activePresetName,
  activePresetIsUser,
  onClose,
  onSave,
  onRecall,
  onRequestDelete,
}) => {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setError(null);
    setNotice(null);
    setConfirmOverwrite(null);
    setSaving(false);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || saving) return;
      if (confirmOverwrite) setConfirmOverwrite(null);
      else onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, confirmOverwrite, onClose]);

  if (!open) return null;

  const executeSave = async (cleanName: string) => {
    setSaving(true);
    setError(null);
    const res = await onSave(cleanName);
    setSaving(false);
    setConfirmOverwrite(null);
    if (res.ok) {
      setNotice(`Saved "${cleanName}".`);
    } else {
      setError(res.error || 'Could not save preset.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const cleaned = name.trim().replace(/\s+/g, ' ');
    if (!cleaned) return setError('Please enter a preset name.');
    if (cleaned.length > MAX_NAME) return setError(`Preset name must be ${MAX_NAME} characters or fewer.`);
    if (isFactoryPresetName(cleaned)) return setError('Factory preset names are reserved. Choose a different name.');

    const exists = userPresets.some((p) => p.name.toLowerCase() === cleaned.toLowerCase());
    if (exists) {
      setError(null);
      setConfirmOverwrite(cleaned);
      return;
    }
    await executeSave(cleaned);
  };

  const btn =
    'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap disabled:opacity-50';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preset-manager-title"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="flex max-h-[540px] w-[460px] flex-col rounded-2xl border border-zinc-700/80 bg-[#121318] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.92)]">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-3">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-red-400" />
            <h3
              id="preset-manager-title"
              className="font-display text-[17px] font-bold uppercase tracking-[0.12em] text-zinc-100"
            >
              User Presets
            </h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close preset manager"
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 outline-none focus-visible:ring-1 focus-visible:ring-red-500"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Save current settings */}
        {confirmOverwrite ? (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-red-900/60 bg-red-950/20 p-3">
            <div className="flex items-start gap-2 text-[12px] leading-relaxed text-zinc-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>
                A user preset named <span className="font-mono font-semibold">&ldquo;{confirmOverwrite}&rdquo;</span>{' '}
                already exists. Overwrite it with the current settings?
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmOverwrite(null)}
                className={`${btn} border border-zinc-700/80 bg-zinc-900 text-zinc-200 hover:bg-zinc-800`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => executeSave(confirmOverwrite)}
                className={`${btn} bg-red-600 text-white hover:bg-red-500`}
              >
                {saving ? 'Saving...' : 'Overwrite'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-1.5">
            <label htmlFor="user-preset-name-input" className="text-xs font-medium text-zinc-300">
              Save current settings as
            </label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                id="user-preset-name-input"
                type="text"
                maxLength={MAX_NAME}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                  setNotice(null);
                }}
                placeholder="Enter a preset name..."
                autoComplete="off"
                className="min-w-0 flex-1 rounded-lg border border-zinc-700/90 bg-[#090a0d] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)] outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500"
              />
              <button type="submit" disabled={saving} className={`${btn} flex items-center gap-1.5 bg-red-600 text-white hover:bg-red-500`}>
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
            {error && (
              <p role="alert" className="text-[11px] font-medium text-red-400">
                {error}
              </p>
            )}
            {notice && <p className="text-[11px] font-medium text-emerald-400">{notice}</p>}
          </form>
        )}

        {/* Saved presets list */}
        <div className="mt-4 flex items-center justify-between border-b border-white/[0.07] pb-1.5">
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
            Saved presets ({userPresets.length})
          </span>
        </div>

        <ul aria-label="Saved user presets" className="mt-2 flex min-h-[80px] flex-col gap-1 overflow-y-auto pr-1">
          {userPresets.length === 0 && (
            <li className="px-2 py-3 text-[12px] text-zinc-500">No user presets saved yet.</li>
          )}
          {userPresets.map((preset) => {
            const isActive = activePresetIsUser && preset.name.toLowerCase() === activePresetName.toLowerCase();
            return (
              <li
                key={preset.name}
                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ${
                  isActive ? 'bg-red-900/30 ring-1 ring-red-700/60' : 'bg-black/30 hover:bg-zinc-900/80'
                }`}
              >
                <span className="truncate font-mono text-[12px] text-zinc-100" title={preset.name}>
                  {preset.name}
                  {isActive && <span className="ml-2 text-[10px] uppercase tracking-wider text-red-400">active</span>}
                </span>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRecall(preset.name)}
                    aria-label={`Recall preset ${preset.name}`}
                    className={`${btn} flex items-center gap-1 border border-zinc-700/80 bg-zinc-900 text-zinc-200 hover:bg-zinc-800`}
                  >
                    <Play className="h-3 w-3" />
                    Recall
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDelete(preset.name)}
                    aria-label={`Delete preset ${preset.name}`}
                    className={`${btn} flex items-center gap-1 border border-red-900/70 bg-red-950/40 text-red-200 hover:bg-red-900/70`}
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
