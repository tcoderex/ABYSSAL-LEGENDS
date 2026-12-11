import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Volume2,
  Settings,
  X,
  Layers,
  Flame,
  Maximize2,
  Eye,
  ChevronDown,
  Sparkles,
  Layout,
  Upload,
} from 'lucide-react';
import type { GameSettings } from '../types/game';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../game/cardLogic';
import { soundEngine } from '../audio/soundEngine';

const FadeSlider: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}> = ({ label, value, onChange, min = 0, max = 2000, step = 50 }) => (
  <div>
    <div className="flex items-center justify-between mb-1">
      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">{label}</span>
      <span className="font-mono-nums text-[11px] font-bold text-amber-200">{value}ms</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      className="fantasy-slider w-full cursor-pointer"
      style={{
        background: `linear-gradient(90deg, #e59a34 ${((value - min) / (max - min)) * 100}%, #14100d ${
          ((value - min) / (max - min)) * 100
        }%)`,
      }}
    />
  </div>
);

/** Collapsible options block. Its open/closed state is saved with the settings. */
const OptionsSection: React.FC<{
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, icon, isOpen, onToggle, children }) => {
  const panelId = `options-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

  return (
    <div className="fantasy-inset rounded-lg">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={panelId}
        className="w-full flex items-center gap-2 px-4 py-3 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
      >
        {icon}
        <span className="flex-1 font-display text-sm font-bold tracking-wider text-[#f3cf88]">
          {title}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#e6b96d] transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>
      {isOpen && (
        <div id={panelId} className="px-4 pb-4">
          {children}
        </div>
      )}
    </div>
  );
};

interface OptionsModalProps {
  isOpen: boolean;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onClose: () => void;
  onOpenCardForge: () => void;
  onOpenLibraries: () => void;
  /** When true, modal is draggable with transparent background for in-battle adjustments */
  battleMode?: boolean;
}

export const OptionsModal: React.FC<OptionsModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onClose,
  onOpenCardForge,
  onOpenLibraries,
  battleMode = false,
}) => {
  const [position, setPosition] = useState(() => ({
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 0,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 0,
  }));
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  const [isDragging, setIsDragging] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const dragStartRef = useRef({ x: 0, y: 0 });

  // Update position to center when opening in battle mode,
  // and follow mouse when scrolling so it doesn't disappear
  useEffect(() => {
    if (isOpen && battleMode) {
      const handleScroll = () => {
        setPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        });
      };
      const handleResize = () => {
        setPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        });
      };
      window.addEventListener('scroll', handleScroll, { passive: true });
      window.addEventListener('resize', handleResize);
      return () => {
        window.removeEventListener('scroll', handleScroll);
        window.removeEventListener('resize', handleResize);
      };
    }
  }, [isOpen, battleMode]);

  // Keep the newest settings here, so two fast clicks cannot overwrite each other.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // Drag handlers for battle mode
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!battleMode) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('input')) return;

    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };
  };

  const handleMouseMove = (e: any) => {
    if (!isDragging || !battleMode) return;
    setPosition({
      x: e.clientX - dragStartRef.current.x,
      y: e.clientY - dragStartRef.current.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (battleMode) {
      window.addEventListener('mousemove', handleMouseMove as any);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove as any);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [battleMode, isDragging, position]);

  if (!isOpen) return null;

  const handleVolumeChange = (value: number) => {
    soundEngine.setVolume(value);
    onUpdateSettings({ ...settings, soundVolume: value });
  };

  const handleToggleAdmin = () => {
    const nextAdmin = !settings.adminActivated;
    soundEngine.playToggle(nextAdmin);
    onUpdateSettings({ ...settings, adminActivated: nextAdmin });
  };

  const handleResetAll = () => {
    soundEngine.playToggle(false);
    soundEngine.setVolume(DEFAULT_SETTINGS.soundVolume);
    onUpdateSettings({
      ...DEFAULT_SETTINGS,
      optionsSectionsOpen: { ...DEFAULT_SETTINGS.optionsSectionsOpen },
    });
  };

  const handleExportSettings = () => {
    try {
      const backup = {
        format: 'abyssal-legends-settings',
        version: 1,
        exportedAt: new Date().toISOString(),
        settings,
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `abyssal-legends-settings-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      soundEngine.playClick();
      setBackupError(null);
      setBackupMessage('Settings backup downloaded.');
    } catch {
      setBackupMessage(null);
      setBackupError('Could not create the settings backup.');
    }
  };

  const handleImportSettings = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as { format?: string; settings?: unknown };
        if (parsed.format !== 'abyssal-legends-settings' || parsed.settings === undefined) {
          throw new Error('Invalid backup format');
        }
        const restored = sanitizeSettings(parsed.settings);
        soundEngine.setVolume(restored.soundVolume);
        onUpdateSettings(restored);
        soundEngine.playClick();
        setBackupError(null);
        setBackupMessage('Settings imported successfully.');
      } catch {
        setBackupMessage(null);
        setBackupError('This file is not a valid Abyssal Legends settings backup.');
      }
    };
    reader.onerror = () => {
      setBackupMessage(null);
      setBackupError('Could not read the selected backup file.');
    };
    reader.readAsText(file);
  };

  const isSectionOpen = (id: string) => settings.optionsSectionsOpen?.[id] ?? true;

  const handleToggleSection = (id: string) => {
    const current = settingsRef.current;
    const nextOpen = !(current.optionsSectionsOpen?.[id] ?? true);
    const nextSettings = {
      ...current,
      optionsSectionsOpen: { ...current.optionsSectionsOpen, [id]: nextOpen },
    };
    settingsRef.current = nextSettings;
    soundEngine.playToggle(nextOpen);
    onUpdateSettings(nextSettings);
  };

  return (
    <div
      className={`fixed inset-0 z-[9999] overflow-y-auto p-3 sm:p-4 pt-10 sm:pt-4 ${battleMode ? 'bg-transparent pointer-events-none' : 'bg-black/75 flex items-start justify-center sm:items-center'}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="options-modal-title"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      style={{
        scrollBehavior: 'auto',
        // Constrain modal position to viewport when in battle mode
        ...(battleMode && {
          left: Math.max(0, Math.min(position.x - 230, viewportWidth - 460)),
          top: Math.max(0, Math.min(position.y - 230, viewportHeight - 680)),
        }),
      }}
    >
      <div
        className={`relative w-full max-w-[460px] my-auto fantasy-panel rounded-xl p-5 sm:p-6 text-[#f3ead8] max-h-[calc(100vh-2rem)] overflow-y-auto overscroll-contain ${
          battleMode ? 'pointer-events-auto' : ''
        }`}
        style={
          battleMode
            ? {
                position: 'fixed',
                left: `${position.x}px`,
                top: `${position.y}px`,
                transform: 'translate(-50%, -50%)',
                background: 'rgba(28, 22, 16, 0.95)',
                border: '2px solid #8a6a3e',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                opacity: 1,
              }
            : undefined
        }
        onMouseDown={handleMouseDown}
      >
        {/* Corner sapphire jewel rivets matching mockup */}
        <span className="pointer-events-none absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-2.5 h-2.5 rounded-full bg-cyan-400 border border-cyan-100 shadow-[0_0_8px_#22d3ee]" />

        {/* Keep the close control inside the panel and visible while this panel scrolls. */}
        <div className="sticky top-0 z-[10000] -mx-2 -mt-2 mb-1 flex h-8 justify-end pointer-events-none">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            aria-label="Close options"
            className="pointer-events-auto w-8 h-8 rounded flex items-center justify-center bg-gradient-to-b from-[#99382f] to-[#631e18] border border-[#d69f5c] text-amber-100 hover:brightness-115 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 shadow-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Draggable handle indicator in battle mode */}
        {battleMode && (
          <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2 py-1 rounded bg-[#1c1612]/80 border border-[#8a6a3e]/60 text-[#a99a82] text-[10px] font-semibold cursor-move">
            <Settings className="w-3 h-3" />
            <span>DRAG TO MOVE</span>
          </div>
        )}

        {/* Title Plaque */}
        <div className="flex justify-center -mt-10 mb-5">
          <div className="px-8 py-2 rounded-lg bg-gradient-to-b from-[#3d3126] to-[#211a14] border-2 border-[#b78c4f] shadow-[0_6px_18px_rgba(0,0,0,0.8)]">
            <h2
              id="options-modal-title"
              className="font-display text-xl font-bold tracking-[0.14em] text-[#f5cf87]"
            >
              OPTIONS
            </h2>
          </div>
        </div>

        <div className="space-y-3">
          {/* SOUND Slider Section */}
          <OptionsSection
            title="SOUND"
            icon={<Volume2 className="w-5 h-5 text-[#e6b96d]" />}
            isOpen={isSectionOpen('sound')}
            onToggle={() => handleToggleSection('sound')}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs text-[#cbb89a]">Adjust Sound</span>
            </div>

            <div className="flex items-center gap-3">
              <input
                id="sound-volume-slider"
                type="range"
                min={0}
                max={100}
                value={settings.soundVolume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Adjust Sound Volume"
                className="fantasy-slider flex-1 cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${settings.soundVolume}%, #14100d ${settings.soundVolume}%)`,
                }}
              />
              <span className="w-12 text-right font-mono-nums text-sm font-bold text-amber-200">
                {settings.soundVolume}%
              </span>
            </div>

            <div className="mt-3 pt-3 border-t border-[#3b2d1f] flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wide text-[#d9ccb4]">
                AMBIENT SOUNDSCAPE
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.ambientEnabled}
                aria-label="Ambient Soundscape"
                onClick={() => {
                  const next = !settings.ambientEnabled;
                  soundEngine.playToggle(next);
                  onUpdateSettings({ ...settings, ambientEnabled: next });
                }}
                className={`px-3 py-1 rounded text-[11px] font-display font-bold tracking-wider border cursor-pointer transition-colors ${
                  settings.ambientEnabled
                    ? 'bg-emerald-900/80 border-emerald-400/70 text-emerald-200'
                    : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82]'
                }`}
              >
                {settings.ambientEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </OptionsSection>

          {/* HAND CARD HOVER Behaviour Section */}
          <OptionsSection
            title="HAND CARD HOVER"
            icon={
              settings.handPreviewMode === 'enlarge' ? (
                <Maximize2 className="w-4 h-4 text-[#e6b96d]" />
              ) : (
                <Eye className="w-4 h-4 text-[#e6b96d]" />
              )
            }
            isOpen={isSectionOpen('hand-card-hover')}
            onToggle={() => handleToggleSection('hand-card-hover')}
          >
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={settings.handPreviewMode === 'preview'}
                onClick={() => {
                  soundEngine.playToggle(false);
                  onUpdateSettings({ ...settings, handPreviewMode: 'preview' });
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-display font-bold tracking-wider cursor-pointer transition-colors flex flex-col items-center gap-1 ${
                  settings.handPreviewMode === 'preview'
                    ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                    : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82] hover:border-[#8e6e43]'
                }`}
              >
                <Eye className="w-4 h-4" />
                PREVIEW CARD
              </button>
              <button
                type="button"
                aria-pressed={settings.handPreviewMode === 'enlarge'}
                onClick={() => {
                  soundEngine.playToggle(true);
                  onUpdateSettings({ ...settings, handPreviewMode: 'enlarge' });
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-display font-bold tracking-wider cursor-pointer transition-colors flex flex-col items-center gap-1 ${
                  settings.handPreviewMode === 'enlarge'
                    ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                    : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82] hover:border-[#8e6e43]'
                }`}
              >
                <Maximize2 className="w-4 h-4" />
                ENLARGE
              </button>
            </div>
          </OptionsSection>

          {/* BATTLE FIELD SIZES Section */}
          <OptionsSection
            title="BATTLE FIELD SIZES"
            icon={<Layout className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('battle-field-sizes')}
            onToggle={() => handleToggleSection('battle-field-sizes')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              Adjust the size of cards and elements on the battlefield. Range: 60% to 150%.
            </p>
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">MONSTER SLOTS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.monsterSlotScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.monsterSlotScale}
                onChange={(e) => onUpdateSettings({ ...settings, monsterSlotScale: Number(e.target.value) })}
                aria-label="Monster Slot Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.monsterSlotScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.monsterSlotScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HERO SLOTS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.heroSlotScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.heroSlotScale}
                onChange={(e) => onUpdateSettings({ ...settings, heroSlotScale: Number(e.target.value) })}
                aria-label="Hero Slot Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.heroSlotScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.heroSlotScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HAND CARDS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.handCardScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.handCardScale}
                onChange={(e) => onUpdateSettings({ ...settings, handCardScale: Number(e.target.value) })}
                aria-label="Hand Card Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.handCardScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.handCardScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">ENEMY HAND CARDS</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.enemyHandCardScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.enemyHandCardScale}
                onChange={(e) => onUpdateSettings({ ...settings, enemyHandCardScale: Number(e.target.value) })}
                aria-label="Enemy Hand Card Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.enemyHandCardScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.enemyHandCardScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">DECK PILES</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.deckScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.deckScale}
                onChange={(e) => onUpdateSettings({ ...settings, deckScale: Number(e.target.value) })}
                aria-label="Deck Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.deckScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.deckScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">GRAVEYARD PILES</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.graveyardScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.1}
                value={settings.graveyardScale}
                onChange={(e) => onUpdateSettings({ ...settings, graveyardScale: Number(e.target.value) })}
                aria-label="Graveyard Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.graveyardScale - 0.6) / 0.9) * 100}%, #14100d ${((settings.graveyardScale - 0.6) / 0.9) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>60%</span>
                <span>150%</span>
              </div>

              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">SLOT GAP SPACING</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.slotGapScale * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.slotGapScale}
                onChange={(e) => onUpdateSettings({ ...settings, slotGapScale: Number(e.target.value) })}
                aria-label="Slot Gap Scale"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.slotGapScale - 0.5) / 1.5) * 100}%, #14100d ${((settings.slotGapScale - 0.5) / 1.5) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>50%</span>
                <span>200%</span>
              </div>

              <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">PREVIEW POSITION</span>
                  <span className="font-mono-nums text-[10px] font-bold text-amber-200">
                    {settings.previewPositionMode === 'follow-card' ? 'FOLLOW CARD' : 'CENTER SCREEN'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={settings.previewPositionMode === 'center'}
                    onClick={() => onUpdateSettings({ ...settings, previewPositionMode: 'center' })}
                    className={`py-2 px-2 rounded-lg border text-[10px] font-display font-bold tracking-wider cursor-pointer transition-colors ${
                      settings.previewPositionMode === 'center'
                        ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                        : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82] hover:border-[#8e6e43]'
                    }`}
                  >
                    CENTER SCREEN
                  </button>
                  <button
                    type="button"
                    aria-pressed={settings.previewPositionMode === 'follow-card'}
                    onClick={() => onUpdateSettings({ ...settings, previewPositionMode: 'follow-card' })}
                    className={`py-2 px-2 rounded-lg border text-[10px] font-display font-bold tracking-wider cursor-pointer transition-colors ${
                      settings.previewPositionMode === 'follow-card'
                        ? 'bg-amber-900/70 border-amber-400/70 text-amber-100'
                        : 'bg-[#251f1b] border-[#5f4b32] text-[#a99a82] hover:border-[#8e6e43]'
                    }`}
                  >
                    FOLLOW CARD
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">RIGHT-CLICK PREVIEW SIZE</span>
                  <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.rightClickPreviewScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.rightClickPreviewScale}
                  onChange={(e) => onUpdateSettings({ ...settings, rightClickPreviewScale: Number(e.target.value) })}
                  aria-label="Right-Click Preview Size"
                  className="fantasy-slider w-full cursor-pointer"
                  style={{
                    background: `linear-gradient(90deg, #e59a34 ${((settings.rightClickPreviewScale - 0.5) / 1.5) * 100}%, #14100d ${((settings.rightClickPreviewScale - 0.5) / 1.5) * 100}%)`,
                  }}
                />
                <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                  <span>50%</span>
                  <span>200%</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HOVER PREVIEW SIZE</span>
                  <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round(settings.hoverPreviewScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.1}
                  value={settings.hoverPreviewScale}
                  onChange={(e) => onUpdateSettings({ ...settings, hoverPreviewScale: Number(e.target.value) })}
                  aria-label="Hover Preview Size"
                  className="fantasy-slider w-full cursor-pointer"
                  style={{
                    background: `linear-gradient(90deg, #e59a34 ${((settings.hoverPreviewScale - 0.5) / 1.5) * 100}%, #14100d ${((settings.hoverPreviewScale - 0.5) / 1.5) * 100}%)`,
                  }}
                />
                <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                  <span>50%</span>
                  <span>200%</span>
                </div>
              </div>

              {/* Enlarge mode settings - only shown when enlarge is active */}
              {settings.handPreviewMode === 'enlarge' && (
                <div className="mt-4 pt-4 border-t border-[#3b2d1f]">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">ENLARGE SIZE</span>
                    <span className="font-mono-nums text-[11px] font-bold text-amber-200">{Math.round((settings.handEnlargeScale - 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={2.0}
                    step={0.1}
                    value={settings.handEnlargeScale}
                    onChange={(e) => onUpdateSettings({ ...settings, handEnlargeScale: Number(e.target.value) })}
                    aria-label="Enlarge Size"
                    className="fantasy-slider w-full cursor-pointer"
                    style={{
                      background: `linear-gradient(90deg, #e59a34 ${((settings.handEnlargeScale - 1.0) / 1.0) * 100}%, #14100d ${((settings.handEnlargeScale - 1.0) / 1.0) * 100}%)`,
                    }}
                  />
                  <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                    <span>100%</span>
                    <span>200%</span>
                  </div>
                </div>
              )}
            </div>
          </OptionsSection>

          {/* CARD PREVIEW TIMING Section (hover appear/disappear, detected per card source) */}
          <OptionsSection
            title="CARD PREVIEW TIMING"
            icon={<Eye className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('card-preview-timing')}
            onToggle={() => handleToggleSection('card-preview-timing')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How long to hover before the big card preview appears, and how long it stays after
              you move away. Hand cards default to 1s, field cards to 2s.
            </p>
            <div className="space-y-3">
              <FadeSlider
                label="HAND — APPEAR AFTER"
                value={settings.handPreviewAppearMs}
                max={3000}
                step={100}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, handPreviewAppearMs: value })
                }
              />
              <FadeSlider
                label="HAND — DISAPPEAR AFTER"
                value={settings.handPreviewDisappearMs}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, handPreviewDisappearMs: value })
                }
              />
              <FadeSlider
                label="FIELD — APPEAR AFTER"
                value={settings.fieldPreviewAppearMs}
                max={3000}
                step={100}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, fieldPreviewAppearMs: value })
                }
              />
              <FadeSlider
                label="FIELD — DISAPPEAR AFTER"
                value={settings.fieldPreviewDisappearMs}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, fieldPreviewDisappearMs: value })
                }
              />
            </div>
          </OptionsSection>

          {/* FADE OPTIONS Section (collapsed by default) */}
          <OptionsSection
            title="FADE OPTIONS"
            icon={<Eye className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('fade-options')}
            onToggle={() => handleToggleSection('fade-options')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How fast the big card preview fades in and out. Hand cards default to 400ms, field
              cards to 1000ms in and 500ms out.
            </p>
            <div className="space-y-3">
              <FadeSlider
                label="HAND FADE IN"
                value={settings.handPreviewFadeInMs}
                onChange={(value) => onUpdateSettings({ ...settings, handPreviewFadeInMs: value })}
              />
              <FadeSlider
                label="HAND FADE OUT"
                value={settings.handPreviewFadeOutMs}
                onChange={(value) => onUpdateSettings({ ...settings, handPreviewFadeOutMs: value })}
              />
              <FadeSlider
                label="FIELD FADE IN"
                value={settings.fieldPreviewFadeInMs}
                onChange={(value) => onUpdateSettings({ ...settings, fieldPreviewFadeInMs: value })}
              />
              <FadeSlider
                label="FIELD FADE OUT"
                value={settings.fieldPreviewFadeOutMs}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, fieldPreviewFadeOutMs: value })
                }
              />
            </div>
          </OptionsSection>

          {/* SPEED DRAW CARD Section (collapsed by default) */}
          <OptionsSection
            title="SPEED DRAW CARD"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('speed-draw-card')}
            onToggle={() => handleToggleSection('speed-draw-card')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How long the card takes to fly from your deck into your hand, and how long the cards
              already in your hand take to spread aside for it. A lower value is faster. Defaults
              are 2800ms (2.8s) for the draw and 2600ms for the hand.
            </p>
            <FadeSlider
              label="CARD DRAW SPEED"
              value={settings.cardDrawSpeedMs}
              min={600}
              max={6000}
              step={100}
              onChange={(value) => onUpdateSettings({ ...settings, cardDrawSpeedMs: value })}
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>FASTER</span>
              <span>SLOWER</span>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">DRAW MULTIPLE SPEED</span>
                <span className="font-mono-nums text-[11px] font-bold text-amber-200">{settings.drawMultipleSpeed}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                step={1}
                value={settings.drawMultipleSpeed}
                onChange={(e) => onUpdateSettings({ ...settings, drawMultipleSpeed: Number(e.target.value) })}
                aria-label="Draw Multiple Speed"
                className="fantasy-slider w-full cursor-pointer"
                style={{
                  background: `linear-gradient(90deg, #e59a34 ${((settings.drawMultipleSpeed - 1) / 19) * 100}%, #14100d ${((settings.drawMultipleSpeed - 1) / 19) * 100}%)`,
                }}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82] mt-1">
                <span>SLOWER</span>
                <span>FASTER</span>
              </div>
              <p className="text-[10px] leading-relaxed text-[#a99a82] mt-2">
                When drawing several cards at once (e.g. Abyssal Oracle), per-card draw speed is divided by (this value × number of cards). Default 2 gives 10x for 5 cards.
              </p>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="CARD DRAG SPEED (ENEMY)"
                value={settings.cardDragSpeedMs}
                min={100}
                max={1500}
                step={50}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, cardDragSpeedMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="HAND SPREAD SPEED"
                value={settings.handSpreadSpeedMs}
                min={400}
                max={4000}
                step={100}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, handSpreadSpeedMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
          </OptionsSection>

          {/* AI CONTROL SPEED Section */}
          <OptionsSection
            title="AI CONTROL SPEED"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('ai-control-speed')}
            onToggle={() => handleToggleSection('ai-control-speed')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              How fast the enemy AI acts between draws, summons, and attacks. A lower value is
              faster. Default is 520ms.
            </p>
            <FadeSlider
              label="AI ACTION DELAY"
              value={settings.aiControlSpeedMs}
              min={200}
              max={2000}
              step={20}
              onChange={(value) =>
                onUpdateSettings({ ...settings, aiControlSpeedMs: value })
              }
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>FASTER</span>
              <span>SLOWER</span>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="AI SUMMON DELAY"
                value={settings.aiSummonDelayMs}
                min={100}
                max={3000}
                step={20}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, aiSummonDelayMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="AI ATTACK DELAY"
                value={settings.aiAttackDelayMs}
                min={100}
                max={3000}
                step={20}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, aiAttackDelayMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="AI TURN TRANSITION DELAY"
                value={settings.aiTransitionDelayMs}
                min={100}
                max={3000}
                step={20}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, aiTransitionDelayMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
          </OptionsSection>

          {/* BATTLE START INTRO Section */}
          <OptionsSection
            title="BATTLE START INTRO"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('battle-start-intro')}
            onToggle={() => handleToggleSection('battle-start-intro')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              Cinematic intro: the battlefield fades in, both heroes appear as cards inside rising smoke, then travel into the field and summon. Lower values are faster.
            </p>

            {/* Play the intro, or skip it and go straight to the first draw */}
            <div className="mb-3 pb-3 border-b border-[#3b2d1f] flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                  PLAY BATTLE INTRO
                </span>
                <p className="text-[10px] leading-relaxed text-[#a99a82]">
                  ON shows the hero intro. OFF skips it and goes straight to the first card draw.
                </p>
              </div>
              <button
                type="button"
                aria-pressed={settings.playBattleIntro}
                onClick={() => {
                  soundEngine.playToggle(false);
                  onUpdateSettings({ ...settings, playBattleIntro: !settings.playBattleIntro });
                }}
                className={`shrink-0 px-3 py-1.5 rounded-lg border font-display text-[11px] font-bold tracking-wider cursor-pointer transition-colors ${
                  settings.playBattleIntro
                    ? 'border-amber-300 bg-gradient-to-b from-[#4a3620] to-[#241a10] text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                    : 'border-[#5a442e] bg-[#181310] text-[#a99a82] hover:border-amber-400/70'
                }`}
              >
                {settings.playBattleIntro ? 'ON' : 'OFF'}
              </button>
            </div>
            <FadeSlider
              label="FADE IN SPEED"
              value={settings.introFadeInMs}
              min={300}
              max={3000}
              step={50}
              onChange={(value) => onUpdateSettings({ ...settings, introFadeInMs: value })}
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>FASTER</span>
              <span>SLOWER</span>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="HERO CARD TRANSFORM"
                value={settings.heroCardTransformMs}
                min={300}
                max={3000}
                step={50}
                onChange={(value) => onUpdateSettings({ ...settings, heroCardTransformMs: value })}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="HERO PORTRAIT SHOW TIME"
                value={settings.heroPortraitShowMs}
                min={1000}
                max={8000}
                step={100}
                onChange={(value) => onUpdateSettings({ ...settings, heroPortraitShowMs: value })}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>SHORTER</span>
                <span>LONGER</span>
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="HERO SUMMON TRANSITION"
                value={settings.heroSummonTransitionMs}
                min={300}
                max={4000}
                step={50}
                onChange={(value) => onUpdateSettings({ ...settings, heroSummonTransitionMs: value })}
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>FASTER</span>
                <span>SLOWER</span>
              </div>
            </div>
          </OptionsSection>

          {/* SUMMON GROW ANIMATION Section */}
          <OptionsSection
            title="SUMMON GROW ANIMATION"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('summon-grow')}
            onToggle={() => handleToggleSection('summon-grow')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              A summoned monster now lands at normal size, then grows and settles. Set how long it waits after the summon before that grow starts.
            </p>
            <FadeSlider
              label="GROW START DELAY"
              value={settings.summonEnlargeDelayMs}
              min={0}
              max={2000}
              step={10}
              onChange={(value) => onUpdateSettings({ ...settings, summonEnlargeDelayMs: value })}
            />
            <div className="flex justify-between text-[10px] text-[#a99a82]">
              <span>SOONER</span>
              <span>LATER</span>
            </div>
          </OptionsSection>

          {/* EXPLAIN BANNER & SCROLL WHEEL Section */}
          <OptionsSection
            title="EXPLAIN BANNER & SCROLL WHEEL"
            icon={<Sparkles className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('explain-banner')}
            onToggle={() => handleToggleSection('explain-banner')}
          >
            <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
              Configure the top battlefield explain text (turn counter, effect mode, and card hover banner) and the field mouse-wheel selector.
            </p>

            {/* Explain Text Style */}
            <div className="space-y-1.5 mb-3">
              <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                EXPLAIN TEXT STYLE
              </span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'hover-nameplate', label: 'Hover Nameplate (Gold/Onyx)' },
                  { id: 'classic-bronze', label: 'Classic Bronze Plaque' },
                  { id: 'runic-stone', label: 'Runic Dark Stone' },
                  { id: 'minimal-onyx', label: 'Minimal Obsidian' },
                ].map((item) => {
                  const active = (settings.explainTextStyle ?? 'hover-nameplate') === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          explainTextStyle: item.id as GameSettings['explainTextStyle'],
                        })
                      }
                      className={`px-2.5 py-1.5 rounded text-[10px] font-display font-bold tracking-wider text-left transition-all cursor-pointer border ${
                        active
                          ? 'bg-[#2f2214] border-amber-400 text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.4)]'
                          : 'bg-[#181310] border-[#5a442e] text-[#a99a82] hover:border-[#8f6e43] hover:text-[#d6c4a8]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Explain Text Font */}
            <div className="space-y-1.5 mb-3 pt-3 border-t border-[#3b2d1f]">
              <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                EXPLAIN TEXT FONT
              </span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'display', label: 'Cinzel Display' },
                  { id: 'serif', label: 'Classic Serif' },
                  { id: 'gothic', label: 'Medieval Gothic' },
                  { id: 'sans', label: 'Modern Sans' },
                ].map((item) => {
                  const active = (settings.explainTextFont ?? 'display') === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          explainTextFont: item.id as GameSettings['explainTextFont'],
                        })
                      }
                      className={`px-2.5 py-1.5 rounded text-[10px] font-bold tracking-wider text-left transition-all cursor-pointer border ${
                        item.id === 'display' ? 'font-display' : item.id === 'serif' ? 'font-serif' : item.id === 'sans' ? 'font-sans' : 'font-display tracking-[0.18em]'
                      } ${
                        active
                          ? 'bg-[#2f2214] border-amber-400 text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.4)]'
                          : 'bg-[#181310] border-[#5a442e] text-[#a99a82] hover:border-[#8f6e43] hover:text-[#d6c4a8]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Show Card Hover in Banner Toggle */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#3b2d1f] mb-3">
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                  SHOW CARD HOVER IN BANNER
                </div>
                <div className="text-[9.5px] text-[#a99a82]">
                  Hovering hand/field cards explains their name in the top banner.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.explainTextHoverEnabled ?? true}
                aria-label="Show Card Hover In Banner"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    explainTextHoverEnabled: !(settings.explainTextHoverEnabled ?? true),
                  })
                }
                className={`relative inline-flex items-center w-12 h-6 rounded-full border transition-colors cursor-pointer shrink-0 ${
                  (settings.explainTextHoverEnabled ?? true)
                    ? 'bg-amber-600 border-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.5)]'
                    : 'bg-[#221c17] border-[#59432d]'
                }`}
              >
                <span
                  className={`inline-block w-4 h-4 rounded-full transition-transform duration-150 ${
                    (settings.explainTextHoverEnabled ?? true)
                      ? 'translate-x-6 bg-gradient-to-b from-[#fff3c4] to-[#f59e0b]'
                      : 'translate-x-1 bg-[#837666]'
                  }`}
                />
              </button>
            </div>

            {/* Show Card Hover Nameplates Toggle */}
            <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#3b2d1f] mb-3">
              <div>
                <div className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                  SHOW CARD HOVER NAMEPLATES
                </div>
                <div className="text-[9.5px] text-[#a99a82]">
                  Display floating name tag directly over cards on the field and hand on hover.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.showCardHoverNameplates ?? false}
                aria-label="Show Card Hover Nameplates"
                onClick={() =>
                  onUpdateSettings({
                    ...settings,
                    showCardHoverNameplates: !(settings.showCardHoverNameplates ?? false),
                  })
                }
                className={`relative inline-flex items-center w-12 h-6 rounded-full border transition-colors cursor-pointer shrink-0 ${
                  (settings.showCardHoverNameplates ?? false)
                    ? 'bg-amber-600 border-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.5)]'
                    : 'bg-[#221c17] border-[#59432d]'
                }`}
              >
                <span
                  className={`inline-block w-4 h-4 rounded-full transition-transform duration-150 ${
                    (settings.showCardHoverNameplates ?? false)
                      ? 'translate-x-6 bg-gradient-to-b from-[#fff3c4] to-[#f59e0b]'
                      : 'translate-x-1 bg-[#837666]'
                  }`}
                />
              </button>
            </div>

            {/* Wheel Display Time Slider */}
            <div className="pt-3 border-t border-[#3b2d1f]">
              <FadeSlider
                label="WHEEL DISPLAY TIME"
                value={settings.scrollWheelDurationMs ?? 2000}
                min={500}
                max={10000}
                step={250}
                onChange={(value) =>
                  onUpdateSettings({ ...settings, scrollWheelDurationMs: value })
                }
              />
              <div className="flex justify-between text-[10px] text-[#a99a82]">
                <span>SHORTER (0.5s)</span>
                <span>LONGER (10s)</span>
              </div>
            </div>
          </OptionsSection>

          {/* ADMIN Toggle Section */}
          <OptionsSection
            title="ADMIN"
            icon={<Settings className="w-4 h-4 text-[#e6b96d]" />}
            isOpen={isSectionOpen('admin')}
            onToggle={() => handleToggleSection('admin')}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-bold tracking-wide text-[#f3ead8]">
                ADMIN ACTIVATE
              </span>

              <button
                type="button"
                role="switch"
                aria-checked={settings.adminActivated}
                aria-label="Admin Activate"
                onClick={handleToggleAdmin}
                className={`relative inline-flex items-center w-16 h-8 rounded-full border-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                  settings.adminActivated
                    ? 'bg-emerald-600 border-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.55)]'
                    : 'bg-[#2a2420] border-[#6e563a]'
                }`}
              >
                <span
                  className={`inline-block w-6 h-6 rounded-full border border-amber-100 shadow-md transition-transform duration-150 ${
                    settings.adminActivated
                      ? 'translate-x-8 bg-gradient-to-b from-[#fff3c4] to-[#eab308]'
                      : 'translate-x-1 bg-gradient-to-b from-[#9ca3af] to-[#4b5563]'
                  }`}
                />
              </button>
            </div>

            {/* Revealed Admin Buttons when ADMIN ACTIVATE is ON */}
            {settings.adminActivated && (
              <div className="mt-4 pt-4 border-t border-[#4b3a26] space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onOpenCardForge();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg btn-bronze-crimson flex items-center justify-center gap-2.5 font-display text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
                >
                  <Flame className="w-4 h-4 text-amber-300" />
                  CARD FORGE
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onOpenLibraries();
                  }}
                  className="w-full py-2.5 px-4 rounded-lg btn-bronze-gold flex items-center justify-center gap-2.5 font-display text-sm font-bold tracking-wider text-amber-100 cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-4 h-4 text-amber-300" />
                  CARDS LIBRARIES
                </button>

                {/* POWER badge tuning for the big card views */}
                <div className="pt-3 border-t border-[#4b3a26] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                      POWER BADGE TUNING
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playToggle(false);
                        onUpdateSettings({
                          ...settings,
                          powerBadgeScale: 1.0,
                          powerBadgeOffsetX: 0,
                          powerBadgeOffsetY: 0,
                        });
                      }}
                      className="px-2 py-1 rounded border border-[#6e563a] bg-[#2a2420] text-[10px] font-display font-bold tracking-wider text-[#d9ccb4] hover:border-[#8e6e43] cursor-pointer"
                    >
                      RESET
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-[#a99a82]">
                    Move and resize the blue POWER circle on the big card previews.
                  </p>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">BADGE SIZE</span>
                      <span className="font-mono-nums text-[11px] font-bold text-amber-200">
                        {Math.round(settings.powerBadgeScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={settings.powerBadgeScale}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, powerBadgeScale: Number(e.target.value) })
                      }
                      aria-label="Power Badge Size"
                      className="fantasy-slider w-full cursor-pointer"
                      style={{
                        background: `linear-gradient(90deg, #e59a34 ${((settings.powerBadgeScale - 0.6) / 1.0) * 100}%, #14100d ${((settings.powerBadgeScale - 0.6) / 1.0) * 100}%)`,
                      }}
                    />
                    <div className="flex justify-between text-[10px] text-[#a99a82]">
                      <span>60%</span>
                      <span>160%</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">HORIZONTAL POSITION</span>
                      <span className="font-mono-nums text-[11px] font-bold text-amber-200">
                        {settings.powerBadgeOffsetX}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      step={1}
                      value={settings.powerBadgeOffsetX}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, powerBadgeOffsetX: Number(e.target.value) })
                      }
                      aria-label="Power Badge Horizontal Position"
                      className="fantasy-slider w-full cursor-pointer"
                      style={{
                        background: `linear-gradient(90deg, #e59a34 ${((settings.powerBadgeOffsetX + 60) / 120) * 100}%, #14100d ${((settings.powerBadgeOffsetX + 60) / 120) * 100}%)`,
                      }}
                    />
                    <div className="flex justify-between text-[10px] text-[#a99a82]">
                      <span>LEFT -60px</span>
                      <span>RIGHT +60px</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">VERTICAL POSITION</span>
                      <span className="font-mono-nums text-[11px] font-bold text-amber-200">
                        {settings.powerBadgeOffsetY}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      step={1}
                      value={settings.powerBadgeOffsetY}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, powerBadgeOffsetY: Number(e.target.value) })
                      }
                      aria-label="Power Badge Vertical Position"
                      className="fantasy-slider w-full cursor-pointer"
                      style={{
                        background: `linear-gradient(90deg, #e59a34 ${((settings.powerBadgeOffsetY + 60) / 120) * 100}%, #14100d ${((settings.powerBadgeOffsetY + 60) / 120) * 100}%)`,
                      }}
                    />
                    <div className="flex justify-between text-[10px] text-[#a99a82]">
                      <span>UP -60px</span>
                      <span>DOWN +60px</span>
                    </div>
                  </div>
                </div>

                {/* Scroll wheel size and opacity beside field cards */}
                <div className="pt-3 border-t border-[#4b3a26] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                      SCROLL WHEEL TUNING
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playToggle(false);
                        onUpdateSettings({
                          ...settings,
                          scrollWheelScale: 1.0,
                          scrollWheelOpacity: 1.0,
                        });
                      }}
                      className="px-2 py-1 rounded border border-[#6e563a] bg-[#2a2420] text-[10px] font-display font-bold tracking-wider text-[#d9ccb4] hover:border-[#8e6e43] cursor-pointer"
                    >
                      RESET
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-[#a99a82]">
                    Size and opacity of the effect wheel that opens when you scroll on a field card.
                    It shows above every card, on the side that has room.
                  </p>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                        WHEEL SIZE
                      </span>
                      <span className="font-mono-nums text-[11px] font-bold text-amber-200">
                        {Math.round(settings.scrollWheelScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.8}
                      step={0.1}
                      value={settings.scrollWheelScale}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, scrollWheelScale: Number(e.target.value) })
                      }
                      aria-label="Scroll Wheel Size"
                      className="fantasy-slider w-full cursor-pointer"
                      style={{
                        background: `linear-gradient(90deg, #e59a34 ${
                          ((settings.scrollWheelScale - 0.6) / 1.2) * 100
                        }%, #14100d ${((settings.scrollWheelScale - 0.6) / 1.2) * 100}%)`,
                      }}
                    />
                    <div className="flex justify-between text-[10px] text-[#a99a82]">
                      <span>60%</span>
                      <span>180%</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                        WHEEL OPACITY
                      </span>
                      <span className="font-mono-nums text-[11px] font-bold text-amber-200">
                        {Math.round(settings.scrollWheelOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={settings.scrollWheelOpacity}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, scrollWheelOpacity: Number(e.target.value) })
                      }
                      aria-label="Scroll Wheel Opacity"
                      className="fantasy-slider w-full cursor-pointer"
                      style={{
                        background: `linear-gradient(90deg, #e59a34 ${
                          ((settings.scrollWheelOpacity - 0.2) / 0.8) * 100
                        }%, #14100d ${((settings.scrollWheelOpacity - 0.2) / 0.8) * 100}%)`,
                      }}
                    />
                    <div className="flex justify-between text-[10px] text-[#a99a82]">
                      <span>20%</span>
                      <span>100%</span>
                    </div>
                  </div>
                </div>

                {/* Which side the wheel opens on, set per board slot */}
                <div className="pt-3 border-t border-[#4b3a26] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wide text-[#d9ccb4]">
                      WHEEL SIDE PER SLOT
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playToggle(false);
                        onUpdateSettings({
                          ...settings,
                          scrollWheelSideBySlot: ['auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto'],
                        });
                      }}
                      className="px-2 py-1 rounded border border-[#6e563a] bg-[#2a2420] text-[10px] font-display font-bold tracking-wider text-[#d9ccb4] hover:border-[#8e6e43] cursor-pointer"
                    >
                      RESET
                    </button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-[#a99a82]">
                    Pick where the wheel opens for each board slot. AUTO uses the side that has room.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {Array.from({ length: 9 }).map((_, slotIndex) => {
                      const side = settings.scrollWheelSideBySlot?.[slotIndex] ?? 'auto';
                      return (
                        <div key={slotIndex} className="flex items-center gap-1.5">
                          <span className="w-10 shrink-0 text-[10px] font-display font-bold tracking-wide text-[#a99a82]">
                            SLOT {slotIndex + 1}
                          </span>
                          <div className="flex-1 grid grid-cols-3 gap-0.5">
                            {(['auto', 'left', 'right'] as const).map((option) => (
                              <button
                                key={option}
                                type="button"
                                aria-pressed={side === option}
                                onClick={() => {
                                  soundEngine.playClick();
                                  const next: ('auto' | 'left' | 'right')[] = [
                                    ...(settings.scrollWheelSideBySlot ?? []),
                                  ];
                                  next[slotIndex] = option;
                                  onUpdateSettings({ ...settings, scrollWheelSideBySlot: next });
                                }}
                                className={`px-0.5 py-1 rounded border font-display text-[9px] font-bold tracking-wider cursor-pointer transition-colors ${
                                  side === option
                                    ? 'border-amber-300 bg-gradient-to-b from-[#4a3620] to-[#241a10] text-amber-100'
                                    : 'border-[#5a442e] bg-[#181310] text-[#a99a82] hover:border-amber-400/70'
                                }`}
                              >
                                {option === 'auto' ? 'AUTO' : option === 'left' ? 'LEFT' : 'RIGHT'}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </OptionsSection>
        </div>

        {/* Settings backup controls */}
        <div className="mt-5 fantasy-inset rounded-lg p-4">
          <div className="flex items-center justify-between gap-3 mb-1">
            <span className="font-display text-sm font-bold tracking-wider text-[#f3cf88]">
              SETTINGS BACKUP
            </span>
            <span className="text-[10px] text-[#a99a82]">JSON FILE</span>
          </div>
          <p className="text-[10px] leading-relaxed text-[#a99a82] mb-3">
            Export your settings before changing browsers, then import the file on the other browser.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportSettings}
              className="btn-bronze-gold py-2 px-2 rounded-md flex items-center justify-center gap-1.5 font-display text-[10px] font-bold tracking-wider text-amber-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              EXPORT
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="btn-bronze-stone py-2 px-2 rounded-md flex items-center justify-center gap-1.5 font-display text-[10px] font-bold tracking-wider text-[#f3ead8] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              IMPORT
            </button>
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportSettings}
            className="hidden"
            aria-label="Import settings backup"
          />
          {backupMessage && (
            <p role="status" className="mt-2 text-[10px] text-emerald-300">
              {backupMessage}
            </p>
          )}
          {backupError && (
            <p role="alert" className="mt-2 text-[10px] text-rose-300">
              {backupError}
            </p>
          )}
        </div>

        {/* Bottom Buttons */}
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onClose();
            }}
            className="btn-bronze-stone px-8 py-2 rounded-md font-display text-sm font-bold tracking-widest text-[#f3ead8] cursor-pointer"
          >
            BACK
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Reset all settings to default"
            className="btn-bronze-crimson px-6 py-2 rounded-md font-display text-sm font-bold tracking-widest text-[#f3ead8] cursor-pointer"
          >
            RESET ALL
          </button>
        </div>
      </div>
    </div>
  );
};
