import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Save, Trash2 } from 'lucide-react';
import { FACTORY_PRESETS, PresetEntry } from '../types/plugin';

interface PresetBarProps {
  activePresetName: string;
  activePresetIsUser: boolean;
  activePresetModified: boolean;
  userPresets: PresetEntry[];
  onSelectPreset: (name: string, isUser: boolean) => void;
  onRefreshPresets: () => void;
  onOpenSaveModal: () => void;
  onOpenDeleteModal: () => void;
}

export const PresetBar: React.FC<PresetBarProps> = ({
  activePresetName,
  activePresetIsUser,
  activePresetModified,
  userPresets,
  onSelectPreset,
  onRefreshPresets,
  onOpenSaveModal,
  onOpenDeleteModal,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const allPresets: PresetEntry[] = [...FACTORY_PRESETS, ...userPresets];

  const activeUserPresetExists =
    activePresetIsUser &&
    userPresets.some((p) => p.name.toLowerCase() === activePresetName.toLowerCase());

  const canDelete = activeUserPresetExists;

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const toggleMenu = () => {
    const next = !menuOpen;
    if (next) {
      // Trigger fresh disk rescan when opening dropdown so presets saved in other tracks appear immediately
      onRefreshPresets();
    }
    setMenuOpen(next);
  };

  const stepPreset = (delta: number) => {
    if (allPresets.length === 0) return;
    const currentIdx = allPresets.findIndex(
      (p) =>
        p.isUser === activePresetIsUser &&
        p.name.toLowerCase() === activePresetName.toLowerCase()
    );
    const startIdx = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = (startIdx + delta + allPresets.length) % allPresets.length;
    const target = allPresets[nextIdx];
    onSelectPreset(target.name, target.isUser);
  };

  const displayLabel = `${activePresetName}${activePresetModified ? ' *' : ''}`;

  return (
    <div
      ref={containerRef}
      className="relative flex items-center gap-1 rounded-lg border border-zinc-800/90 bg-[#0a0b0e]/95 p-1 shadow-[inset_0_2px_5px_rgba(0,0,0,0.85)]"
    >
      {/* Previous Preset */}
      <button
        type="button"
        onClick={() => stepPreset(-1)}
        aria-label="Previous preset"
        title="Previous preset"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100 outline-none focus-visible:ring-1 focus-visible:ring-red-500"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      {/* Preset Dropdown Trigger */}
      <button
        type="button"
        onClick={toggleMenu}
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        aria-label={`Preset: ${displayLabel}`}
        title={activePresetModified ? `${activePresetName} (Modified)` : activePresetName}
        className="flex h-7 min-w-[176px] max-w-[216px] items-center justify-between gap-2 rounded-md px-2.5 text-left font-mono text-[11px] font-medium tracking-wide text-zinc-100 transition-colors hover:bg-zinc-800/60 outline-none focus-visible:ring-1 focus-visible:ring-red-500"
      >
        <span className="truncate">
          {activePresetName}
          {activePresetModified && <span className="ml-1 text-red-400">*</span>}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ${
            menuOpen ? 'rotate-180 text-zinc-200' : ''
          }`}
        />
      </button>

      {/* Next Preset */}
      <button
        type="button"
        onClick={() => stepPreset(1)}
        aria-label="Next preset"
        title="Next preset"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-800/80 hover:text-zinc-100 outline-none focus-visible:ring-1 focus-visible:ring-red-500"
      >
        <ChevronRight className="h-4 w-4" />
      </button>

      <div className="mx-0.5 h-4 w-px bg-zinc-800" aria-hidden="true" />

      {/* Save User Preset Button */}
      <button
        type="button"
        onClick={() => {
          setMenuOpen(false);
          onOpenSaveModal();
        }}
        aria-label="Save user preset"
        title="Save current settings as a user preset"
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold tracking-[0.04em] text-zinc-200 whitespace-nowrap transition-colors hover:bg-red-700/90 hover:text-white outline-none focus-visible:ring-1 focus-visible:ring-red-500"
      >
        <Save className="h-3.5 w-3.5 shrink-0" />
        <span>Save</span>
      </button>

      {/* Delete User Preset Button (Protected for Factory Presets) */}
      <button
        type="button"
        disabled={!canDelete}
        onClick={() => {
          if (!canDelete) return;
          setMenuOpen(false);
          onOpenDeleteModal();
        }}
        aria-label={
          canDelete
            ? `Delete user preset ${activePresetName}`
            : 'Factory presets cannot be deleted'
        }
        title={
          canDelete
            ? `Delete "${activePresetName}"`
            : 'Factory presets are protected and cannot be deleted'
        }
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-1 focus-visible:ring-red-500 ${
          canDelete
            ? 'text-zinc-300 hover:bg-red-900/70 hover:text-red-200 cursor-pointer'
            : 'text-zinc-700 cursor-not-allowed'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      {/* Custom Dark Hardware Popover Menu (consistent across macOS/Windows/Linux WebViews) */}
      {menuOpen && (
        <div
          role="listbox"
          aria-label="Presets"
          className="absolute right-0 top-[calc(100%+6px)] z-40 w-[264px] max-h-[300px] overflow-y-auto rounded-xl border border-zinc-700/80 bg-[#101116]/98 p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.92)]"
        >
          {/* User Presets Section */}
          <div className="px-2.5 pb-1 pt-1 text-[10px] font-display font-bold uppercase tracking-[0.16em] text-red-400/90">
            User Presets ({userPresets.length})
          </div>

          {userPresets.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-zinc-500">
              No saved user presets yet
            </div>
          ) : (
            <div className="flex flex-col gap-0.5 mb-1.5">
              {userPresets.map((preset) => {
                const isSelected =
                  activePresetIsUser &&
                  preset.name.toLowerCase() === activePresetName.toLowerCase();
                return (
                  <button
                    key={`user:${preset.name}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelectPreset(preset.name, true);
                      setMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-red-500 ${
                      isSelected
                        ? 'bg-red-700/85 text-white font-semibold'
                        : 'text-zinc-200 hover:bg-zinc-800/85'
                    }`}
                  >
                    <span className="truncate">{preset.name}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          <div className="my-1 h-px bg-zinc-800/90" />

          {/* Factory Presets Section */}
          <div className="px-2.5 pb-1 pt-1 text-[10px] font-display font-bold uppercase tracking-[0.16em] text-zinc-400">
            Factory Presets
          </div>

          <div className="flex flex-col gap-0.5">
            {FACTORY_PRESETS.map((preset) => {
              const isSelected =
                !activePresetIsUser &&
                preset.name.toLowerCase() === activePresetName.toLowerCase();
              return (
                <button
                  key={`factory:${preset.name}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onSelectPreset(preset.name, false);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left font-mono text-[11px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-red-500 ${
                    isSelected
                      ? 'bg-zinc-800 text-white font-semibold'
                      : 'text-zinc-300 hover:bg-zinc-800/75 hover:text-zinc-100'
                  }`}
                >
                  <span className="truncate">{preset.name}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-red-400" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
